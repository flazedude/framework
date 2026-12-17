// Keep model initialization and CPU inference off the editor thread.
import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm'
import { normalizeDepth, prepareInput } from './depth'
let session: InferenceSession | undefined
env.wasm.numThreads = 1
env.logLevel = 'error'
self.onmessage = async ({ data }) => {
  try {
    if (!session) {
      // A blob worker has no base URL for Emscripten to resolve a relative WASM file.
      env.wasm.wasmPaths = { wasm: URL.createObjectURL(new Blob([data.runtime], { type: 'application/wasm' })) }
      session = await InferenceSession.create(new Uint8Array(data.model), { executionProviders: ['wasm'] })
    }
    const input = new Tensor('float32', prepareInput(data.pixels), [1, 3, data.height, data.width])
    const [depth] = Object.values(await session.run({ [session.inputNames[0]]: input }))
    const out = normalizeDepth(depth.data as Float32Array)
    self.postMessage({ out }, { transfer: [out.buffer] })
    input.dispose()
    depth.dispose()
  } catch (err) {
    self.postMessage({ error: (err as Error).message })
  }
}
