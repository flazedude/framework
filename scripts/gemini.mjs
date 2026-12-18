import { InputError, PublicError } from './cloud/errors.mjs'
export { InputError } from './cloud/errors.mjs'
const endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions'
const models = { omni: 'gemini-omni-1.2-flash', banana: 'gemini-nano-banana-3' }
export function payload(params) {
  if (!params || typeof params !== 'object') throw new InputError('Missing generation settings.')
  const { engine, frames, prompt, size, seconds, ratio } = params
  const video = engine === 'omni'
  if (!video && engine !== 'banana') throw new InputError('Unknown generation model.')
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 3000)
    throw new InputError('Enter a prompt of at most 3,000 characters.')
  if (
    !Array.isArray(frames) ||
    frames.length > 2 ||
    !frames.every(
      f => typeof f === 'string' && f.startsWith('/9j/') && f.length < 6000000 && /^[A-Za-z0-9+/]+=*$/.test(f),
    )
  )
    throw new InputError('Expected up to two JPEG frames.')
  if (!['16:9', '9:16', ...(video ? [] : ['1:1'])].includes(ratio))
    throw new InputError('Unsupported aspect ratio.')
  if (video && (!['720p', '1080p'].includes(size) || !Number.isInteger(seconds) || seconds < 3 || seconds > 15))
    throw new InputError('Unsupported duration or resolution.')
  const type = video ? 'video' : 'image'
  const format = video
    ? { duration: seconds + 's', resolution: size }
    : { image_size: '1K', mime_type: 'image/png' }
  const lead = video
    ? frames.length === 2
      ? 'Use the first image as the opening frame and the second as the final frame. '
      : frames.length
        ? 'Start the shot with the supplied image. '
        : ''
    : ''
  const input = frames.length
    ? [
        ...frames.map(data => ({ type: 'image', mime_type: 'image/jpeg', data })),
        { type: 'text', text: lead + prompt.trim() },
      ]
    : prompt.trim()
  return {
    model: models[engine],
    store: false,
    input,
    response_format: { type, aspect_ratio: ratio, ...format },
  }
}
export async function generate(params, key, signal, send = fetch) {
  if (!key) throw new PublicError('Set GEMINI_API_KEY on the local server to use cloud generation.')
  const body = payload(params)
  const res = await send(endpoint, {
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(300000)]),
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const message =
      {
        400: 'Check the prompt, references and model settings.',
        401: 'Check your Google API key.',
        403: 'Check provider access and billing for this model.',
        404: 'The selected model is unavailable for this account.',
        429: 'The provider reached a quota or rate limit.',
      }[res.status] || 'The generation service was unavailable.'
    throw new PublicError('Google returned ' + res.status + '. ' + message)
  }
  const item = await res.json()
  const type = body.response_format.type
  const found =
    (item.steps || [])
      .filter(s => s.type === 'model_output')
      .flatMap(s => s.content || [])
      .find(part => part.type === type && part.data) ??
    (type === 'image' ? item.output_image : item.output_video)
  if (!found?.data || typeof found.data !== 'string')
    throw new PublicError('No ' + type + ' was returned. Try another prompt or reference.')
  const mime = found.mime_type || (type === 'image' ? 'image/png' : 'video/mp4')
  if (
    !(type === 'image' ? ['image/png', 'image/jpeg', 'image/webp'] : ['video/mp4', 'video/webm']).includes(mime)
  )
    throw new PublicError('The generated file format could not be read.')
  return { mime, body: Buffer.from(found.data, 'base64') }
}
