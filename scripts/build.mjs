import { build } from 'esbuild'
import { readFile, writeFile, copyFile, mkdir, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { zipSync } from 'fflate'
import { notices } from './notices.mjs'

const opts = {
  bundle: true,
  write: false,
  minify: true,
  format: 'iife',
  target: 'es2022',
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': 'self.location.href' },
  platform: 'browser',
  loader: { '.webp': 'dataurl', '.png': 'dataurl', '.woff2': 'dataurl', '.mp3': 'dataurl' },
}
const cssEscape = text => text.replace(/<\/style/gi, '<\\/style')
const scriptEscape = text => text.replace(/<\/script/gi, '<\\/script')
const runtime = 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'
const model = 'assets/model/depth-v2-small.onnx'
const date = new Date(2026, 11, 17)
async function sourceArchive() {
  const files = {}
  const roots = ['src', 'scripts', 'tests', 'docs', 'assets', 'public']
  for (const root of roots) {
    const paths = await readdir(root, { recursive: true, withFileTypes: true })
    for (const entry of paths) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue
      const path = entry.parentPath + '/' + entry.name
      files[path.replaceAll('\\', '/')] = await readFile(path)
    }
  }
  for (const path of [
    ...(await readdir('desktop', { withFileTypes: true }))
      .filter(entry => entry.isFile() && /\.(mjs|cjs|json|py|plist|txt|svg|sh)$/.test(entry.name))
      .map(entry => 'desktop/' + entry.name),
    '.github/workflows/macos.yml',
    'index.html',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    '.env.example',
    '.prettierrc.json',
    '.gitignore',
    'README.md',
  ]) {
    files[path] = await readFile(path)
  }
  return zipSync(files, { level: 6, mtime: date })
}
export async function bundleNode(entry, external = []) {
  const output = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    target: 'node22',
    platform: 'node',
    external,
    banner: {
      js: "import {createRequire as nodeRequire} from 'node:module';const require=nodeRequire(import.meta.url);",
    },
  })
  return output.outputFiles[0].contents
}
export async function compile(pack = false) {
  await mkdir('dist/ai', { recursive: true })
  const files = { 'depth.onnx': model, 'runtime.wasm': runtime }
  const digest = createHash('sha256')
    .update(await readFile(model))
    .digest('hex')
  if (digest !== 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d')
    throw new Error('The depth model is missing or damaged.')
  const noticeText = await notices()
  await writeFile('dist/NOTICE.txt', noticeText)
  for (const [name, path] of Object.entries(files)) await copyFile(path, 'dist/ai/' + name)
  const worker = await build({ ...opts, entryPoints: ['src/media/worker.ts'] })
  const { outputFiles } = await build({
    ...opts,
    entryPoints: ['src/main.tsx'],
    outfile: 'dist/studio.js',
    define: { ...opts.define, __DEPTH_WORKER__: JSON.stringify(worker.outputFiles[0].text) },
  })
  const js = outputFiles.find(f => f.path.endsWith('.js')).text
  const css = outputFiles.find(f => f.path.endsWith('.css')).text
  const html = (await readFile('index.html', 'utf8'))
    .replace(
      'assets/mark.svg',
      'data:image/svg+xml;base64,' + (await readFile('assets/mark.svg')).toString('base64'),
    )
    .replace('<!-- styles -->', () => '<style>' + cssEscape(css) + '</style>')
    .replace(/<!-- studio -->[\s\S]*?<!-- end studio -->/, () => '<script>' + scriptEscape(js) + '</script>')
  await writeFile('dist/index.html', html)
  if (pack) {
    await mkdir('exports', { recursive: true })
    let offline = ''
    const {
      name,
      version,
      type,
      engines,
      scripts: { start },
    } = JSON.parse(await readFile('package.json', 'utf8'))
    const zip = {
      'dist/index.html': Buffer.from(html),
      'dist/NOTICE.txt': Buffer.from(noticeText),
      'scripts/serve.mjs': await bundleNode('scripts/serve.mjs', ['./build.mjs']),
      '.env.example': await readFile('.env.example'),
      'README.md': await readFile('docs/quick-start.md'),
      'package.json': Buffer.from(
        JSON.stringify({ name, version, type, private: true, engines, scripts: { start } }, null, 2),
      ),
    }
    for (const [name, path] of Object.entries(files)) {
      const bytes = await readFile(path)
      offline +=
        '<script id="' +
        name +
        '" type="application/octet-stream" data-compression="gzip">' +
        gzipSync(bytes, { level: 9 }).toString('base64') +
        '</script>'
      zip['dist/ai/' + name] = bytes
    }
    await writeFile(
      'exports/FrameWork.html',
      html.replace(
        '</body>',
        () =>
          offline + '<script type="text/plain" id="licenses">' + scriptEscape(noticeText) + '</script></body>',
      ),
    )
    await writeFile('exports/FrameWork.zip', zipSync(zip, { level: 6, mtime: date }))
    await writeFile('exports/FrameWork-Source.zip', await sourceArchive())
  }
  console.log('Built dist/index.html' + (pack ? ' and offline exports.' : ''))
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await compile(process.argv.includes('--package'))
