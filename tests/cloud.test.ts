import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { studioService, fromEnvironment } from '../scripts/cloud/service.mjs'
import { generateMedia, validateGeneration, download, checkKey } from '../scripts/cloud/generation.mjs'
import { InputError, message } from '../scripts/cloud/errors.mjs'
import { parseProxy, proxySummary } from '../scripts/cloud/transport.mjs'
import { vault } from '../desktop/vault.mjs'
import { appProtocol, origin } from '../desktop/protocol.mjs'
import { defaultRecipe, newProject, resolveRecipe, formatFor } from '../src/model'

const signal = new AbortController().signal
const sample = { frames: [], ratio: '16:9', size: '720p', seconds: 5, prompt: 'A falling star' }
const frame = '/9j/QQ=='
const noDelay = async () => {}
const post = (action: string, data = {}) => ({ action, ...data })
test('accepts authenticated proxy URLs, masks credentials and keeps SOCKS5 DNS inside the route', () => {
  assert.equal(proxySummary('socks5://name:p%40ss@127.0.0.1:1080'), 'socks5h://127.0.0.1:1080')
  assert.equal(parseProxy('socks5h://[::1]:8080/').hostname, '[::1]')
  assert.equal(proxySummary('https://user:secret@proxy.example:8443/'), 'https://proxy.example:8443')
  for (const raw of [
    'host:8080',
    'file:///tmp',
    'socks4://host',
    'ftp://site',
    'https://u:%0a@proxy',
    'http://host:70000',
    'https://proxy/path',
    'https://proxy?token=bad',
    'socks5://host:0',
    'https://:pw@proxy',
    'https://example.org#user',
    'http://invalid host',
  ]) {
    assert.throws(() => parseProxy(raw), InputError)
  }
  assert.throws(() => fromEnvironment({ FRAMEWORK_PROXY: 'broken' }), InputError)
})
test('every provider key check uses a fixed HTTPS API without generation', async () => {
  const seen = []
  for (const provider of ['gemini', 'openai', 'runway', 'huggingface']) {
    await checkKey(
      provider,
      'example',
      async (url, { headers, method }) => {
        assert(!method || method === 'GET')
        assert(!url.includes('example'))
        assert(JSON.stringify(headers).includes('example'))
        seen.push(new URL(url).hostname)
        return Response.json({})
      },
      signal,
    )
  }
  assert.deepEqual(seen, [
    'generativelanguage.googleapis.com',
    'api.openai.com',
    'api.dev.runwayml.com',
    'huggingface.co',
  ])
})
test('OpenAI picks the proper generation or edit endpoint, size, model and key', async () => {
  for (const engine of ['flare', 'sunburst'])
    for (const frames of [[], [frame, frame]]) {
      const record = await generateMedia(
        { ...sample, ratio: '9:16', engine, frames },
        { openai: 'private-key', gemini: 'unused' },
        async (url, init) => {
          assert.equal(url, 'https://api.openai.com/v1/images/' + (frames.length ? 'edits' : 'generations'))
          assert.equal(init.headers.Authorization, 'Bearer private-key')
          assert(!init.body.includes('private-key'))
          const body = JSON.parse(init.body)
          assert.equal(body.model, 'gpt-image-2.6-' + engine)
          assert.equal(body.size, '864x1536')
          assert.equal(body.images?.length || 0, frames.length)
          if (frames.length) assert.equal(body.images[0].image_url, 'data:image/jpeg;base64,' + frame)
          return Response.json({ data: [{ b64_json: 'QkNE' }] })
        },
        signal,
      )
      assert.equal(record.mime, 'image/png')
      assert.equal(record.body.toString(), 'BCD')
    }
})
test('Runway sends a request once, polls with the version header and downloads without authorization', async () => {
  for (const frames of [[], [frame]]) {
    const seen = []
    const result = await generateMedia(
      { ...sample, engine: 'runway', frames },
      { runway: 'test' },
      async (url, opts) => {
        seen.push(url)
        if (url.includes('cloudfront.net')) {
          assert(!opts.headers)
          return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'video/mp4' } })
        }
        assert.equal(opts.headers.Authorization, 'Bearer test')
        assert.equal(opts.headers['X-Runway-Version'], '2024-11-06')
        if (opts.method === 'POST') {
          assert.equal(
            url,
            'https://api.dev.runwayml.com/v1/' + (frames.length ? 'image_to_video' : 'text_to_video'),
          )
          const body = JSON.parse(opts.body)
          assert.equal(body.promptText, sample.prompt)
          assert.equal(body.duration, 5)
          assert.equal(body.ratio, '1280:720')
          assert.equal(!!body.promptImage, !!frames.length)
          return Response.json({ id: 'task-1' })
        }
        assert.equal(url, 'https://api.dev.runwayml.com/v1/tasks/task-1')
        return Response.json(
          seen.length === 2
            ? { status: 'RUNNING' }
            : { status: 'SUCCEEDED', output: ['https://cdn.cloudfront.net/film.mp4'] },
        )
      },
      signal,
      noDelay,
    )
    assert.equal(seen.length, 4)
    assert.equal(result.body.length, 3)
  }
})
test('Wan routes both input modes, status and results through Hugging Face, even with a different response host', async () => {
  for (const frames of [[], [frame]]) {
    const seen = []
    const result = await generateMedia(
      { ...sample, engine: 'wan', frames },
      { huggingface: 'token' },
      async (url, opts) => {
        seen.push(url)
        if (url.startsWith('https://video.fal.media/')) {
          assert(!opts.headers)
          return new Response(Buffer.from('movie'))
        }
        assert.equal(opts.headers.Authorization, 'Bearer token')
        assert(url.startsWith('https://router.huggingface.co/fal-ai/fal-ai/wan/'))
        assert(url.endsWith('?_subdomain=queue'))
        if (opts.method === 'POST') {
          assert(url.includes(frames.length ? 'image-to-video' : 'text-to-video'))
          const body = JSON.parse(opts.body)
          assert.equal(body.num_frames, 81)
          assert.equal(body.frames_per_second, 16)
          assert.equal(!!body.image_url, !!frames.length)
          return Response.json({
            request_id: 'req-123',
            status: 'IN_QUEUE',
            response_url: 'https://external.example/fal-ai/wan/requests/req-123',
          })
        }
        return Response.json(
          url.includes('/status?')
            ? { status: 'COMPLETED' }
            : { video: { url: 'https://video.fal.media/clip.mp4' } },
        )
      },
      signal,
      noDelay,
    )
    assert.equal(seen.length, 4)
    assert.equal(result.body.toString(), 'movie')
  }
})
test('unsupported parameters, unknown URLs, private error details and repeated jobs are rejected', async () => {
  for (const item of [
    { engine: 'unknown' },
    { engine: 'runway', seconds: 11 },
    { engine: 'runway', ratio: '1:1' },
    { engine: 'runway', prompt: 'z'.repeat(1001) },
    { engine: 'wan', frames: [frame, frame] },
    { engine: 'wan', size: '1080p' },
    { engine: 'flare', frames: ['https://evil.example'] },
  ])
    assert.throws(() => validateGeneration({ ...sample, ...item }), InputError)
  for (const target of [
    'https://127.0.0.1/p',
    'https://fal.media.attacker.test',
    'http://v.fal.media',
    'https://test@f.fal.media',
    'https://a.fal.media:8443/',
  ]) {
    await assert.rejects(
      download('huggingface', target, () => assert.fail('Unexpected network access'), signal),
      /unrecognized/,
    )
  }
  await assert.rejects(
    download(
      'runway',
      'https://assets.runwayml.com/a',
      () => Response.redirect('https://127.0.0.1/private'),
      signal,
    ),
    /unrecognized/,
  )
  assert(!message(Error('secret')).includes('secret'))
  let count = 0
  await assert.rejects(
    generateMedia(
      { ...sample, engine: 'runway' },
      { runway: 'private' },
      async () => {
        count++
        return Response.json({ details: 'private detail' }, { status: 429 })
      },
      signal,
    ),
    err => err.message.includes('usage') && !err.message.includes('private'),
  )
  assert.equal(count, 1)
})
test('a proxy setting applies to every request, survives restart and can be removed without exposing a secret', async () => {
  let stored
  const calls = []
  const args = {
    persist: async state => (stored = state),
    network: route => async (url, options) => {
      calls.push([route, url])
      return Response.json({})
    },
  }
  const app = studioService(args)
  const proxy = 'socks5://user:confidential@localhost:1080'
  await app.run('connection', post('saveProxy', { enabled: true, value: proxy }), signal)
  for (const provider of ['gemini', 'openai', 'runway', 'huggingface']) {
    const reply = await app.run('connection', post('saveKey', { provider, value: 'example-key' }), signal)
    assert(!JSON.stringify(reply).includes('example-key'))
    assert(!JSON.stringify(reply).includes('confidential'))
    await app.run('connection', post('testKey', { provider }), signal)
  }
  const fresh = studioService({ ...args, initial: structuredClone(stored) })
  const reply = await fresh.run('connection', post('probe'), signal)
  assert(Object.values(reply.results).every(Boolean))
  assert.equal(calls.length, 9)
  assert(calls.every(([route]) => route.includes('confidential')))
  await fresh.run('connection', post('saveProxy', { enabled: false }), signal)
  await fresh.run('connection', post('testKey', { provider: 'openai' }), signal)
  assert.equal(calls.at(-1)[0], '')
  await fresh.run('connection', post('clearProxy'), signal)
  await fresh.run('connection', post('clearKey', { provider: 'openai' }), signal)
  assert(!fresh.info().proxy.address && !fresh.info().openai)
  assert(!JSON.stringify(stored).includes('confidential'))
  await assert.rejects(
    studioService().run('connection', post('saveKey', { provider: 'openai', value: 'x' }), signal),
    /private/,
  )
  await assert.rejects(
    studioService({ ...args, locked: true }).run('connection', post('probe'), signal),
    /locked/,
  )
})
test('cancelling a generation aborts its network job without cancelling other requests', async () => {
  const service = studioService({
    generator: async (_input, _keys, _send, signal) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  })
  const job = service.run('generate', {}, signal, 'active-request')
  await assert.rejects(service.run('generate', {}, signal), /Another request/)
  service.cancel('wrong-id')
  await assert.rejects(service.run('generate', {}, signal), /Another request/)
  service.cancel('active-request')
  await assert.rejects(job, { name: 'AbortError' })
})
test('the desktop protocol isolates settings, requires a local POST and refuses filesystem paths', async () => {
  const proto = appProtocol('.', studioService({ persist: async () => {} }))
  const request = (path, options = {}) => proto(new Request(origin + path, options))
  assert.equal((await request('/package.json')).status, 404)
  assert.equal((await request('/api/connection', { method: 'POST' })).status, 403)
  const headers = {
    'Content-Type': 'application/json',
    'X-FrameWork': 'studio',
    'X-Request-Id': crypto.randomUUID(),
    Origin: origin,
  }
  const body = JSON.stringify(post('saveKey', { provider: 'openai', value: 'private-key' }))
  assert.equal(
    (
      await request('/api/connection', {
        method: 'POST',
        body,
        headers: { ...headers, Origin: 'https://different.example' },
      })
    ).status,
    403,
  )
  const reply = await request('/api/connection', { method: 'POST', body, headers })
  assert.equal(reply.status, 200)
  assert(!(await reply.text()).includes('private-key'))
  assert.equal((await (await request('/api/models')).json()).openai, true)
})
test('desktop storage remains closed when encryption is unavailable or the stored file is damaged', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'framework-vault-'))
  try {
    const disabled = { isAsyncEncryptionAvailable: async () => false }
    await assert.rejects(vault(dir, disabled), /keychain/)
    const enabled = {
      isAsyncEncryptionAvailable: async () => true,
      encryptStringAsync: async data => Buffer.from(data).reverse(),
      decryptStringAsync: async data => ({ result: data.reverse().toString(), shouldReEncrypt: false }),
    }
    await (await vault(dir, enabled)).persist({ proxy: 'secret' })
    const path = join(dir, 'connections.enc')
    assert.equal((await stat(path)).mode & 0o777, 0o600)
    assert(!(await readFile(path)).includes('secret'))
    assert.equal((await vault(dir, enabled)).initial.proxy, 'secret')
    const original = await readFile(path)
    await assert.rejects(
      vault(dir, { ...enabled, decryptStringAsync: async () => ({ result: '{' }) }),
      /keychain/,
    )
    const locked = { ...enabled, isAsyncEncryptionAvailable: async () => false }
    await assert.rejects(vault(dir, locked), /keychain/)
    assert.deepEqual(await readFile(path), original)
    let rotations = 0
    await vault(dir, {
      ...enabled,
      decryptStringAsync: async data => ({
        ...(await enabled.decryptStringAsync(data)),
        shouldReEncrypt: true,
      }),
      encryptStringAsync: async data => {
        rotations++
        return enabled.encryptStringAsync(data)
      },
    })
    assert.equal(rotations, 1)
    assert.equal((await vault(dir, enabled)).initial.proxy, 'secret')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('each model constrains new settings and preserves the original saved recipe', () => {
  const p = newProject()
  const saved = {
    ...defaultRecipe(p),
    engine: 'runway',
    size: '1080p',
    ratio: '1:1',
    frames: ['a', 'b'],
    seconds: 15,
  }
  const r = formatFor(saved)
  assert.equal(r.frames.length, 1)
  assert.equal(r.ratio, '16:9')
  assert.equal(r.size, '720p')
  assert.equal(r.seconds, 10)
  assert.equal(saved.frames.length, 2)
  assert.equal(resolveRecipe(p, undefined, { huggingface: true }).engine, 'wan')
})
