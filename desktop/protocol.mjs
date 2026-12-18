import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { InputError, message } from '../scripts/cloud/errors.mjs'

export const origin = 'framework://studio'
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/ai/runtime.wasm', ['ai/runtime.wasm', 'application/wasm']],
  ['/ai/depth.onnx', ['ai/depth.onnx', 'application/octet-stream']],
  ['/NOTICE.txt', ['NOTICE.txt', 'text/plain; charset=utf-8']],
])
const noCache = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}
const json = (data, status = 200) => Response.json(data, { status, headers: noCache })

function policy(content) {
  const script = content.toString('utf8').match(/<script>([\s\S]*?)<\/script>/)?.[1]
  if (!script) throw new Error('Missing studio bundle.')
  const hash = createHash('sha256').update(script.replace(/\r\n?/g, '\n')).digest('base64')
  return [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "script-src 'sha256-" + hash + "' 'wasm-unsafe-eval' blob:",
    "style-src 'unsafe-inline'",
    "connect-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "img-src 'self' data: blob:",
    "media-src 'self' blob: data:",
    'font-src data:',
  ].join('; ')
}

export function appProtocol(dir, service) {
  return async request => {
    try {
      const url = new URL(request.url)
      const { method, headers } = request
      if (url.protocol !== 'framework:' || url.host !== 'studio' || url.username || url.password)
        return json({ error: 'Invalid origin.' }, 403)
      if (method === 'GET' && files.has(url.pathname)) {
        const [file, mime] = files.get(url.pathname)
        const body = await readFile(join(dir, file))
        const csp = file === 'index.html' ? { 'Content-Security-Policy': policy(body) } : {}
        return new Response(body, { headers: { ...noCache, 'Content-Type': mime, ...csp } })
      }
      if (method === 'GET' && url.pathname === '/api/models') return json(service.info())
      if (
        method !== 'POST' ||
        !['/api/connection', '/api/plan', '/api/generate', '/api/cancel'].includes(url.pathname)
      )
        return json({ error: 'Not found.' }, 404)
      const id = headers.get('x-request-id')
      if (
        headers.get('x-framework') !== 'studio' ||
        headers.get('content-type') !== 'application/json' ||
        (headers.has('origin') && headers.get('origin') !== origin) ||
        !id ||
        !/^[a-f0-9-]{36}$/i.test(id)
      )
        return json({ error: 'Only the local editor can use these settings.' }, 403)
      if (url.pathname === '/api/cancel') {
        service.cancel(id)
        return json({ cancelled: true })
      }
      const limit = url.pathname === '/api/generate' ? 13000000 : 24000
      if (Number(headers.get('content-length')) > limit) throw new InputError('The request was too large.')
      const data = await request.text()
      if (data.length > limit) throw new InputError('The request was too large.')
      const result = await service.run(url.pathname.slice(5), JSON.parse(data), request.signal, id)
      return result.mime
        ? new Response(result.body, { headers: { ...noCache, 'Content-Type': result.mime } })
        : json(result)
    } catch (error) {
      return json({ error: message(error) }, error instanceof InputError ? 400 : 502)
    }
  }
}
