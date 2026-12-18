import { existsSync, watch, createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { fromEnvironment, studioService } from './cloud/service.mjs'
import { InputError, message } from './cloud/errors.mjs'

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/ai/depth.onnx', ['ai/depth.onnx', 'application/octet-stream']],
  ['/ai/runtime.wasm', ['ai/runtime.wasm', 'application/wasm']],
  ['/NOTICE.txt', ['NOTICE.txt', 'text/plain; charset=utf-8']],
])
function json(res, status, object) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(object))
}
export function studioServer(settings = {}, provider) {
  const initial = typeof settings === 'string' ? { keys: { gemini: settings } } : settings
  const service = studioService({
    initial,
    generator: provider ? (input, keys, _send, signal) => provider(input, keys.gemini, signal) : undefined,
  })
  let busy = false
  return createServer(async (req, res) => {
    const pathname = req.url?.split('?')[0]
    const host = req.headers.host
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'SAMEORIGIN')
    if (!host || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host))
      return json(res, 403, { error: 'Only local connections are supported.' })
    try {
      if (req.method === 'GET' && pathname === '/api/models') return json(res, 200, service.info())
      if (req.method === 'POST' && ['/api/generate', '/api/connection'].includes(pathname)) {
        if (pathname === '/api/generate' && !Object.values(initial.keys || {}).some(Boolean))
          return json(res, 503, { error: 'Set a provider key in the server’s private .env file.' })
        if (
          req.headers.origin !== 'http://' + host ||
          req.headers['x-framework'] !== 'studio' ||
          req.headers['content-type'] !== 'application/json'
        )
          return json(res, 403, { error: 'Open the editor on the same local server.' })
        if (busy) return json(res, 409, { error: 'A generation is in progress. Try again when it finishes.' })
        busy = true
        const controller = new AbortController()
        res.on('close', () => controller.abort())
        try {
          const data = []
          let count = 0
          for await (const chunk of req) {
            if ((count += chunk.length) > 13_000_000)
              return json(res, 413, { error: 'The references are too large. Choose smaller images.' })
            data.push(chunk)
          }
          const input = JSON.parse(Buffer.concat(data).toString('utf8'))
          const result = await service.run(pathname.slice(5), input, controller.signal)
          if (pathname === '/api/connection') return json(res, 200, result)
          res.writeHead(200, {
            'Content-Type': result.mime,
            'Cache-Control': 'no-store',
            'Content-Length': result.body.length,
          })
          res.end(result.body)
        } catch (err) {
          if (err instanceof InputError || err instanceof SyntaxError)
            return json(res, 400, { error: err instanceof InputError ? err.message : 'Invalid JSON.' })
          if (!res.destroyed)
            json(res, 502, {
              error:
                err.name === 'TimeoutError'
                  ? 'Cloud generation timed out.'
                  : err.message || 'Cloud generation failed.',
            })
        } finally {
          busy = false
        }
        return
      }
      if (!['GET', 'HEAD'].includes(req.method) || !assets.has(pathname))
        return json(res, 404, { error: 'Not found' })
      const [name, type] = assets.get(pathname)
      const path = 'dist/' + name
      const { size } = await stat(path)
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': size,
        'Cache-Control': pathname.startsWith('/ai/') ? 'private, max-age=3600' : 'no-cache',
      })
      if (req.method === 'HEAD') res.end()
      else
        createReadStream(path)
          .on('error', () => res.destroy())
          .pipe(res)
    } catch {
      if (!res.headersSent) json(res, 404, { error: 'File unavailable. Run npm run build.' })
    }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (existsSync('.env')) process.loadEnvFile('.env')
  const dev = process.argv.includes('--dev')
  if (dev || !existsSync('dist/index.html')) {
    const { compile } = await import('./build.mjs')
    await compile()
    if (dev) {
      let timer
      for (const path of ['src', 'index.html'])
        watch(path, { recursive: path === 'src' }, () => {
          clearTimeout(timer)
          timer = setTimeout(() => compile().catch(err => console.error(err.message)), 100)
        })
    }
  }
  const port = Number(process.env.PORT || 5173)
  const server = studioServer(fromEnvironment(process.env))
  server.listen(port, '127.0.0.1', () => console.log('FrameWork is ready at http://127.0.0.1:' + port + '/'))
}
