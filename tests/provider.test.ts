import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { payload, generate, InputError } from '../scripts/gemini.mjs'
import { studioServer } from '../scripts/serve.mjs'
const req = {
  engine: 'omni',
  frames: ['/9j/AA==', '/9j/AA=='],
  prompt: 'An orange sky',
  ratio: '9:16',
  size: '720p',
  seconds: 6,
}
test('video generation encodes both references, duration and aspect ratio', () => {
  const body = payload(req)
  assert.equal(body.model, 'gemini-omni-1.2-flash')
  assert.equal(body.store, false)
  assert.equal(body.input.length, 3)
  assert.equal(body.input[0].mime_type, 'image/jpeg')
  assert.equal(body.input[1].type, 'image')
  assert.match(body.input[2].text, /final frame/)
  assert.deepEqual(body.response_format, {
    type: 'video',
    duration: '6s',
    resolution: '720p',
    aspect_ratio: '9:16',
  })
})
test('text-only image generation uses the image model and square output', () => {
  const body = payload({ ...req, engine: 'banana', ratio: '1:1', frames: [] })
  assert.equal(body.model, 'gemini-nano-banana-3')
  assert.equal(body.input, req.prompt)
  assert.deepEqual(body.response_format, {
    type: 'image',
    image_size: '1K',
    mime_type: 'image/png',
    aspect_ratio: '1:1',
  })
})
test('cannot send unsupported or malformed payloads', () => {
  for (const invalid of [
    null,
    {},
    { engine: 'depth' },
    { prompt: '' },
    { prompt: 'x'.repeat(3001) },
    { ratio: '1:1' },
    { size: '4k' },
    { seconds: 18 },
    { frames: ['https://example.org/photo.jpg'] },
    { frames: [...req.frames, ...req.frames] },
  ]) {
    assert.throws(
      () => payload(invalid == null ? null : Object.keys(invalid).length ? { ...req, ...invalid } : invalid),
      InputError,
    )
  }
})
test('provider is called at a fixed endpoint with a server-only header', async () => {
  const signal = new AbortController().signal
  const sent = async (url: string, options: RequestInit) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions')
    assert.equal(new Headers(options.headers).get('x-goog-api-key'), 'test-key')
    assert(!String(options.body).includes('test-key'))
    return Response.json({
      steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', data: 'QUJD' }] }],
    })
  }
  const out = await generate(req, 'test-key', signal, sent)
  assert.equal(out.mime, 'video/mp4')
  assert.equal(out.body.toString(), 'ABC')
})
test('missing files, invalid types, rate limits and missing credentials surface useful errors', async () => {
  const s = new AbortController().signal
  await assert.rejects(generate(req, '', s), /GEMINI_API_KEY/)
  await assert.rejects(
    generate(req, 'test', s, () => Response.json({ steps: [] })),
    /No video/,
  )
  await assert.rejects(
    generate(req, 'test', s, () => Response.json({ output_video: { mime_type: 'image/png', data: 'QQ==' } })),
    /format/,
  )
  await assert.rejects(
    generate(req, 'test', s, () => Response.json({ error: 'private upstream detail' }, { status: 429 })),
    error => error.message.includes('quota') && !error.message.includes('private'),
  )
})
test('a cancelled operation propagates to the provider', async () => {
  const c = new AbortController()
  const pending = generate(
    req,
    'test',
    c.signal,
    (_url: string, options: RequestInit) =>
      new Promise((_, reject) => {
        options.signal?.addEventListener('abort', () => reject(options.signal?.reason))
      }),
  )
  c.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})
async function local(key: string, check: (origin: string) => Promise<void>) {
  const server = studioServer(key, async (body: unknown, token: string) => {
    assert.equal(token, key)
    payload(body)
    return { mime: 'video/mp4', body: Buffer.from('generated') }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    await check('http://127.0.0.1:' + server.address().port)
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
test('local server does not expose files or relay a generation without setup', async () => {
  await local('', async origin => {
    assert.equal((await (await fetch(origin + '/api/models')).json()).gemini, false)
    assert.equal((await fetch(origin + '/api/generate', { method: 'POST' })).status, 503)
    for (const path of ['/.env', '/src/App.tsx', '/scripts/serve.mjs'])
      assert.equal((await fetch(origin + path)).status, 404)
  })
})
test('local server redacts unexpected errors from a provider or proxy', async () => {
  const marker = crypto.randomUUID()
  const server = studioServer(marker, async (_body: unknown, token: string) => {
    throw Error('Upstream error containing ' + token)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const origin = 'http://127.0.0.1:' + server.address().port
    const response = await fetch(origin + '/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-FrameWork': 'studio', Origin: origin },
      body: JSON.stringify(req),
    })
    assert.equal(response.status, 502)
    const text = await response.text()
    assert(!text.includes(marker))
    assert.match(text, /Check the connection/)
  } finally {
    server.close()
    server.closeAllConnections()
  }
})
test('cloud generation is limited to same-origin studio submissions', async () => {
  await local('test-only', async origin => {
    const info = await (await fetch(origin + '/api/models')).json()
    assert.equal(info.gemini, true)
    assert.equal(info.mode, 'server')
    assert(!JSON.stringify(info).includes('test-only'))
    const post = (extra: Record<string, string>, body = req) =>
      fetch(origin + '/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-FrameWork': 'studio', Origin: origin, ...extra },
        body: JSON.stringify(body),
      })
    assert.equal((await post({ Origin: 'https://unrelated.example' })).status, 403)
    assert.equal((await post({ 'X-FrameWork': '' })).status, 403)
    assert.equal((await post({}, { ...req, seconds: 99 })).status, 400)
    const ok = await post({})
    assert.equal(ok.headers.get('content-type'), 'video/mp4')
    assert.equal(await ok.text(), 'generated')
  })
})
