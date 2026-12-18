import { readFile } from 'node:fs/promises'
export async function notices() {
  const text = path => readFile(path, 'utf8')
  const modules = [
    'react',
    'react-dom',
    'scheduler',
    '@xyflow/react',
    '@xyflow/system',
    'zustand',
    'use-sync-external-store',
    'classcat',
    'd3-color',
    'd3-dispatch',
    'd3-drag',
    'd3-ease',
    'd3-interpolate',
    'd3-selection',
    'd3-timer',
    'd3-transition',
    'd3-zoom',
    '@fontsource-variable/inter',
    'lucide-react',
    'fflate',
    'socks',
    'smart-buffer',
    'ip-address',
    'jose',
    'mediabunny',
    '@mediabunny/aac-encoder',
  ]
  const licenses = await Promise.all(
    modules.map(async name => {
      const dir = 'node_modules/' + name + '/'
      const meta = JSON.parse(await text(dir + 'package.json'))
      return (
        name + ' ' + meta.version + '\n\n' + (await text(dir + 'LICENSE').catch(() => text(dir + 'LICENSE.md')))
      )
    }),
  )
  const parts = [
    'FrameWork · third-party acknowledgments',
    'Depth Anything V2 Small by Lihe Yang et al.\nThe onnx-community 8-bit conversion at commit 4472b7362082ad9968fee890ca0f1e5aca36b93d is included without changes to the model.\nhttps://huggingface.co/onnx-community/depth-anything-v2-small\nhttps://github.com/DepthAnything/Depth-Anything-V2\n\n' +
      (await text('docs/licenses/depth-anything.txt')),
    ...licenses,
    'The Mediabunny AAC extension includes the FFmpeg AAC codec compiled to WebAssembly. The sources for the unmodified libraries and instructions to rebuild the extension are available here.\nhttps://github.com/Vanilagy/mediabunny/tree/v1.66.8\nhttps://github.com/Vanilagy/mediabunny/tree/v1.66.8/packages/aac-encoder\nhttps://github.com/FFmpeg/FFmpeg/tree/60a2818f76dcd1fee3155b1791304af104a0fc1b\nRebuild the application with a replacement extension by replacing the installed package under node_modules/@mediabunny/aac-encoder and running npm run package.',
    await text('node_modules/@mediabunny/aac-encoder/licenses/ffmpeg/COPYING.LGPLv2.1'),
    'ONNX Runtime Web 1.23.2\n\n' + (await text('docs/licenses/onnxruntime.txt')),
    await text('docs/licenses/onnxruntime-dependencies.txt'),
  ]
  return parts.join('\n\n' + '-'.repeat(72) + '\n\n')
}
