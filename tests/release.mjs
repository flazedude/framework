import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { unzipSync } from 'fflate'

// Ensure that opening the standalone file uses exactly the packaged model.
const standalone = await readFile('exports/FrameWork.html', 'utf8')
const files = unzipSync(await readFile('exports/FrameWork.zip'))
assert.deepEqual(Object.keys(files).sort(), [
  '.env.example',
  'README.md',
  'dist/NOTICE.txt',
  'dist/ai/depth.onnx',
  'dist/ai/runtime.wasm',
  'dist/index.html',
  'package.json',
  'scripts/gemini.mjs',
  'scripts/serve.mjs',
])
for (const name of ['depth.onnx', 'runtime.wasm']) {
  const begin = standalone.indexOf('<script id="' + name + '"')
  assert(begin > 0)
  const bytes = gunzipSync(
    Buffer.from(
      standalone.slice(standalone.indexOf('>', begin) + 1, standalone.indexOf('</script>', begin)),
      'base64',
    ),
  )
  assert(bytes.equals(files['dist/ai/' + name]))
}
assert(standalone.includes('FrameWork · third-party acknowledgments'))
assert(standalone.includes('Depth Anything V2 Small'))
assert(!standalone.includes('location.replace(location.protocol'))
const source = unzipSync(await readFile('exports/FrameWork-Source.zip'))
assert(Object.hasOwn(source, 'package-lock.json'))
assert(Object.hasOwn(source, 'src/App.tsx'))
assert(Object.hasOwn(source, 'scripts/build.mjs'))
for (const [name, data] of Object.entries(source)) {
  assert(!name.startsWith('/') && !name.includes('..') && !name.split('/').includes('.env'))
  assert((await readFile(name)).equals(data), name + ' is stale')
}
assert(Buffer.from(source['assets/model/depth-v2-small.onnx']).equals(files['dist/ai/depth.onnx']))
console.log('Verified standalone AI payload, source files and distribution contents')

// Exercise the shipped server from an isolated directory without node_modules.
const folder = await mkdtemp(join(tmpdir(), 'framework-local-'))
const previous = process.cwd()
let server
try {
  for (const [key, bytes] of Object.entries(files)) {
    const path = join(folder, key)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, bytes)
  }
  process.chdir(folder)
  const { studioServer } = await import(pathToFileURL(join(folder, 'scripts/serve.mjs')).href)
  server = studioServer('')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  for (const path of ['/', '/ai/depth.onnx', '/ai/runtime.wasm', '/NOTICE.txt']) {
    const response = await fetch(origin + path)
    assert.equal(response.status, 200)
    const content = Buffer.from(await response.arrayBuffer())
    assert(content.equals(files['dist' + (path === '/' ? '/index.html' : path)]))
  }
  assert.deepEqual(await (await fetch(origin + '/api/models')).json(), { gemini: false })
  assert.equal((await fetch(origin + '/.env.example')).status, 404)
  console.log('Extracted server package serves the complete editor and AI files without installed dependencies')
} finally {
  server?.close()
  server?.closeAllConnections()
  process.chdir(previous)
  await rm(folder, { recursive: true, force: true })
}
