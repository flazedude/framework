import { packager } from '@electron/packager'
import { flipFuses, FuseV1Options as fuse, FuseVersion } from '@electron/fuses'
import { copyFile, cp, readFile, writeFile, mkdir, rm, rename } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { bundleNode } from '../scripts/build.mjs'
import './artwork.mjs'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const folder = resolve('tmp/mac')
const stage = join(folder, 'stage')
await rm(stage, { force: true, recursive: true })
await mkdir(stage, { recursive: true })
const pkg = {
  name: 'framework-studio',
  productName: 'FrameWork',
  version,
  description: 'AI video canvas and storyboard',
  main: 'main.mjs',
  type: 'module',
}
await writeFile(join(stage, 'package.json'), JSON.stringify(pkg, null, 2))
await writeFile(join(stage, 'main.mjs'), await bundleNode('desktop/main.mjs', ['electron']))
await copyFile('desktop/preload.cjs', join(stage, 'preload.cjs'))
for (const asset of ['index.html', 'NOTICE.txt', 'ai/runtime.wasm', 'ai/depth.onnx']) {
  await cp('dist/' + asset, join(stage, 'dist', asset))
}
if (process.argv.includes('--stage-only')) process.exit(0)
if (process.platform !== 'darwin') throw Error('Creating the universal app requires macOS.')
const [output] = await packager({
  dir: stage,
  out: join(folder, 'package'),
  electronVersion: '45.8.2',
  platform: 'darwin',
  arch: 'universal',
  name: 'FrameWork',
  appBundleId: 'com.github.flazedude.framework',
  appVersion: version,
  icon: join(folder, 'FrameWork.icns'),
  overwrite: true,
  prune: false,
  asar: true,
  osxUniversal: { mergeASARs: true },
  darwinDarkModeSupport: true,
  extendInfo: { LSApplicationCategoryType: 'public.app-category.video', NSHighResolutionCapable: true },
})
const app = join(folder, 'FrameWork.app')
await rm(app, { recursive: true, force: true })
await rename(join(output, 'FrameWork.app'), app)
await flipFuses(app, {
  version: FuseVersion.V1,
  [fuse.RunAsNode]: false,
  [fuse.EnableNodeOptionsEnvironmentVariable]: false,
  [fuse.EnableNodeCliInspectArguments]: false,
  [fuse.OnlyLoadAppFromAsar]: true,
  [fuse.GrantFileProtocolExtraPrivileges]: false,
  [fuse.EnableEmbeddedAsarIntegrityValidation]: true,
})
// The universal merge and fuse edits both change signed Mach-O code. Apply a
// local signature and verify every nested executable, including arm64 helpers.
const exec = (name, args) => execFileSync(name, args, { stdio: 'inherit' })
exec('codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', app])
exec('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app])
exec('lipo', [join(app, 'Contents/MacOS/FrameWork'), '-verify_arch', 'arm64', 'x86_64'])
await mkdir('exports', { recursive: true })
exec('dmgbuild', ['-s', 'desktop/dmg.py', 'FrameWork', 'exports/FrameWork.dmg'])
exec('hdiutil', ['verify', 'exports/FrameWork.dmg'])
