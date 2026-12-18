import { setTimeout as delay } from 'node:timers/promises'
import catalog from '../../src/catalog.json' with { type: 'json' }
import { generate as google } from '../gemini.mjs'
import { InputError, PublicError, providerError } from './errors.mjs'

export const names = { gemini: 'Google AI', openai: 'OpenAI', runway: 'Runway', huggingface: 'Hugging Face' }
const runwayBase = 'https://api.dev.runwayml.com/v1'
const hfBase = 'https://router.huggingface.co/fal-ai'
const queue = '?_subdomain=queue'
const typeJson = { 'Content-Type': 'application/json' }
const auth = key => ({ Authorization: 'Bearer ' + key })
const runwayHeaders = key => ({ ...auth(key), 'X-Runway-Version': '2024-11-06' })
const dataUrl = frame => 'data:image/jpeg;base64,' + frame

export async function checkKey(provider, key, send, signal) {
  if (!key) throw new InputError('Add a key first.')
  const routes = {
    gemini: ['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': key }],
    openai: ['https://api.openai.com/v1/models', auth(key)],
    runway: [runwayBase + '/organization', runwayHeaders(key)],
    huggingface: ['https://huggingface.co/api/whoami-v2', auth(key)],
  }
  if (!Object.hasOwn(routes, provider)) throw new InputError('Unknown provider.')
  const [url, headers] = routes[provider]
  const res = await send(url, { headers, signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) })
  await res.body?.cancel()
  if (!res.ok) throw providerError(names[provider], res.status)
}

export function validateGeneration(input) {
  const { engine, frames, ratio, prompt, size, seconds } = input ?? {}
  if (typeof engine !== 'string' || !Object.hasOwn(catalog, engine) || catalog[engine].provider === 'local')
    throw new InputError('Unknown cloud model.')
  const model = catalog[engine]
  const max = engine === 'runway' ? 1000 : 3000
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > max)
    throw new InputError('Enter a prompt of up to ' + max + ' characters.')
  if (
    !Array.isArray(frames) ||
    frames.length > model.frames ||
    !frames.every(
      f => typeof f === 'string' && f.length < 6000000 && f.startsWith('/9j/') && /^[A-Za-z0-9+/]+=*$/.test(f),
    )
  )
    throw new InputError('This model accepts up to ' + model.frames + ' JPEG reference images.')
  if (!['16:9', '9:16', '1:1'].includes(ratio) || (ratio === '1:1' && ['omni', 'runway'].includes(engine)))
    throw new InputError('Choose a supported aspect ratio.')
  if (
    model.type === 'video' &&
    (!Number.isInteger(seconds) ||
      seconds < 3 ||
      seconds > (engine === 'omni' ? 15 : 10) ||
      !(size === '720p' || (engine === 'omni' && size === '1080p')))
  )
    throw new InputError('Unsupported duration or video resolution.')
  return model.provider
}
async function json(provider, send, url, headers, signal, data) {
  const response = await send(url, {
    signal,
    headers: { ...headers, ...(data ? typeJson : {}) },
    ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}),
  })
  if (!response.ok) throw providerError(names[provider], response.status)
  try {
    return await response.json()
  } catch {
    signal.throwIfAborted()
    throw new PublicError('The provider returned an unreadable response.')
  }
}

async function openAI(input, key, send, signal) {
  const { engine, frames, ratio, prompt } = input
  const images = frames.map(frame => ({ image_url: dataUrl(frame) }))
  const result = await json(
    'openai',
    send,
    'https://api.openai.com/v1/images/' + (images.length ? 'edits' : 'generations'),
    auth(key),
    signal,
    {
      model: 'gpt-image-2.6-' + engine,
      prompt: prompt.trim(),
      size: { '16:9': '1536x864', '9:16': '864x1536', '1:1': '1024x1024' }[ratio],
      output_format: 'png',
      n: 1,
      ...(images.length ? { images } : {}),
    },
  )
  const data = result?.data?.[0]?.b64_json
  if (typeof data !== 'string' || !data)
    throw new PublicError('OpenAI did not return an image. Try a different prompt.')
  return { mime: 'image/png', body: Buffer.from(data, 'base64') }
}

// Only provider-issued media hosts receive unsigned GETs. A media redirect can
// neither receive a bearer token nor turn this service into a generic URL fetcher.
const hosts = {
  runway: [
    'runwayml.com',
    'runwaycdn.com',
    'runway-cdn.com',
    'cloudfront.net',
    'amazonaws.com',
    'runwaystatic.com',
  ],
  huggingface: ['fal.media', 'fal.ai', 'fal.run', 'fal-cdn.com', 'fal-cdn.net', 'storage.googleapis.com'],
}
export async function download(provider, raw, send, signal) {
  let url
  for (let i = 0; i < 4; i++) {
    try {
      url = new URL(raw, url)
    } catch {
      throw new PublicError('The provider did not return a video URL.')
    }
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !hosts[provider].some(host => url.hostname === host || url.hostname.endsWith('.' + host))
    )
      throw new PublicError('The provider returned an unrecognized video host.')
    const res = await send(url.href, { signal, maxBytes: 256 * 1024 * 1024 })
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.get('location')) {
      raw = res.headers.get('location')
      continue
    }
    if (!res.ok) throw providerError(names[provider], res.status)
    const mime = res.headers.get('content-type')?.split(';')[0]?.trim()
    if (mime && !['video/mp4', 'video/webm', 'application/octet-stream', 'binary/octet-stream'].includes(mime))
      throw new PublicError('The provider did not return a video file.')
    const body = Buffer.from(await res.arrayBuffer())
    if (!body.length) throw new PublicError('The downloaded video was empty.')
    return { mime: mime === 'video/webm' ? mime : 'video/mp4', body }
  }
  throw new PublicError('Too many redirects while downloading the video.')
}
async function runway(input, key, send, signal, pause) {
  const { frames, ratio, prompt, seconds } = input
  const headers = runwayHeaders(key)
  const task = await json(
    'runway',
    send,
    runwayBase + (frames.length ? '/image_to_video' : '/text_to_video'),
    headers,
    signal,
    {
      model: 'gen4.5',
      promptText: prompt.trim(),
      duration: seconds,
      ratio: ratio === '16:9' ? '1280:720' : '720:1280',
      ...(frames.length ? { promptImage: dataUrl(frames[0]) } : {}),
    },
  )
  if (typeof task?.id !== 'string' || !/^[\w-]{1,128}$/.test(task.id))
    throw new PublicError('Runway did not return a task ID.')
  const url = runwayBase + '/tasks/' + task.id
  for (;;) {
    await pause(5000, signal)
    const res = await json('runway', send, url, headers, signal)
    if (res.status === 'SUCCEEDED') return download('runway', res.output?.[0], send, signal)
    if (!['THROTTLED', 'PENDING', 'RUNNING', 'PROCESSING'].includes(res.status))
      throw new PublicError('Runway did not complete the shot. Check the task in your Runway account.')
  }
}

async function wan(input, key, send, signal, pause) {
  const { frames, ratio, prompt, seconds } = input
  const endpoint = '/fal-ai/wan/v2.2-a14b/' + (frames.length ? 'image-to-video' : 'text-to-video')
  const headers = auth(key)
  const request = await json('huggingface', send, hfBase + endpoint + queue, headers, signal, {
    prompt: prompt.trim(),
    resolution: '720p',
    aspect_ratio: ratio,
    frames_per_second: 16,
    num_frames: seconds * 16 + 1,
    ...(frames.length ? { image_url: dataUrl(frames[0]) } : {}),
  })
  // fal may return a shorter queue resource than the submitted model route.
  // Only reuse its validated path, always against the Hugging Face router.
  let path
  try {
    path = new URL(request.response_url).pathname
  } catch {
    throw new PublicError('Hugging Face did not return a queue URL.')
  }
  if (
    !/^\/fal-ai\/wan(?:\/[\w.-]+)*\/requests\/[\w-]+$/.test(path) ||
    path.split('/').at(-1) !== request.request_id
  )
    throw new PublicError('Hugging Face returned an invalid task ID.')
  let status = request.status
  while (status !== 'COMPLETED') {
    if (!['IN_QUEUE', 'IN_PROGRESS'].includes(status))
      throw new PublicError('Wan did not complete the shot. Check your Inference Providers usage.')
    await pause(3000, signal)
    status = (await json('huggingface', send, hfBase + path + '/status' + queue, headers, signal)).status
  }
  const result = await json('huggingface', send, hfBase + path + queue, headers, signal)
  return download('huggingface', result.video?.url, send, signal)
}
export async function generateMedia(
  input,
  keys,
  send,
  signal,
  pause = (ms, signal) => delay(ms, undefined, { signal }),
) {
  const provider = validateGeneration(input)
  const key = keys[provider]
  if (!key) throw new InputError('Connect ' + names[provider] + ' in Model settings.')
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15 * 60 * 1000)])
  try {
    deadline.throwIfAborted()
    return await { openai: openAI, runway, huggingface: wan, gemini: (p, k, s, a) => google(p, k, a, s) }[
      provider
    ](input, key, send, deadline, pause)
  } catch (err) {
    deadline.throwIfAborted()
    throw err
  }
}
