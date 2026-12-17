/** Feed the RGB channels in NCHW order, using the model's ImageNet normalization. */
export function prepareInput(pixels: Uint8ClampedArray | Uint8Array): Float32Array {
  const plane = pixels.length / 4
  const result = new Float32Array(plane * 3)
  for (let i = 0; i < plane; i++) {
    result[i] = (pixels[i * 4] / 255 - 0.485) / 0.229
    result[i + plane] = (pixels[i * 4 + 1] / 255 - 0.456) / 0.224
    result[i + plane * 2] = (pixels[i * 4 + 2] / 255 - 0.406) / 0.225
  }
  return result
}

// Avoid letting single-pixel outliers flatten the rest of the scene.
export function normalizeDepth(values: Float32Array) {
  const sorted = values.slice().sort()
  const near = sorted[Math.floor(0.998 * sorted.length)]
  const far = sorted[Math.floor(0.002 * sorted.length)]
  const range = Math.max(0.001, near - far)
  const bytes = new Uint8ClampedArray(values.length)
  for (let i = 0; i < values.length; i++) bytes[i] = (255 * (values[i] - far)) / range
  return bytes
}

// Keep both dimensions divisible by the transformer's patch size.
export function inferenceSize(width: number, height: number) {
  const scale = 518 / Math.max(width, height)
  const fit = (v: number) => Math.max(140, 14 * Math.round((v * scale) / 14))
  return { width: fit(width), height: fit(height) }
}
