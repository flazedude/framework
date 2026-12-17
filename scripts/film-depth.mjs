import * as ort from 'onnxruntime-web'
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
import { inferenceSize, normalizeDepth, prepareInput } from '../src/media/depth.ts'
ort.env.wasm.numThreads = 1
const session = await ort.InferenceSession.create(await readFile('assets/model/depth-v2-small.onnx'), {
  executionProviders: ['wasm'],
})
console.log(session.inputMetadata, session.outputMetadata)
for (const name of ['ridge', 'highlands', 'eclipse']) {
  console.time(name)
  const source = sharp('public/film/' + name + '.webp')
  const image = await source.metadata()
  const { width, height } = inferenceSize(image.width, image.height)
  const raw = await source.resize(width, height, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
  const input = new ort.Tensor('float32', prepareInput(raw), [1, 3, height, width])
  const [result] = Object.values(await session.run({ [session.inputNames[0]]: input }))
  const data = normalizeDepth(result.data)
  const output = await sharp(data, { raw: { width, height, channels: 1 } })
    .toColourspace('b-w')
    .png()
    .toFile('public/film/' + name + '-depth.png')
  console.log(result.dims, output)
  console.timeEnd(name)
}
await session.release()
