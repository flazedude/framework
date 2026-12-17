import {
  findMedia,
  frameSize,
  inferMove,
  isCloud,
  isImage,
  makeClip,
  type Clip,
  type Media,
  type Project,
  type Recipe,
} from '../model'
import { depthUrl, importMedia, loadImage, surface, toBlob, urlFor } from './assets'
import { inferenceSize } from './depth'
import { filters, inferLook } from './camera'
import { drawCover, Scene, tint } from './scene'
import { localTake } from '../sequence'

type Progress = (message: string) => void
type Result = { media?: Media; asset?: string; take?: Clip; maps: Record<string, string> }
async function binary(name: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const embedded = document.getElementById(name)
  if (embedded) {
    const data = atob(embedded.textContent!)
    const bytes = new Uint8Array(data.length)
    for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i)
    if (embedded.dataset.compression === 'gzip') {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'), { signal })
      return new Response(stream).arrayBuffer()
    }
    return bytes.buffer
  }
  try {
    const response = await fetch('./ai/' + name, { signal })
    if (response.ok) return await response.arrayBuffer()
  } catch {
    signal.throwIfAborted()
  }
  throw new Error('Open the standalone FrameWork.html file or run the studio server to animate a new upload.')
}

export async function estimateDepth(images: Media[], progress: Progress, signal: AbortSignal) {
  const maps: Record<string, string> = {}
  if (!images.length) return maps
  progress('Loading AI')
  const [runtime, model] = await Promise.all([binary('runtime.wasm', signal), binary('depth.onnx', signal)])
  signal.throwIfAborted()
  const path = URL.createObjectURL(new Blob([__DEPTH_WORKER__], { type: 'text/javascript' }))
  const worker = new Worker(path)
  try {
    for (const [n, m] of images.entries()) {
      const img = await loadImage(urlFor(m)!)
      const { width, height } = inferenceSize(img.width, img.height)
      const ctx = surface(width, height, true)
      ctx.drawImage(img, 0, 0, width, height)
      const pixels = ctx.getImageData(0, 0, width, height).data
      progress(images.length > 1 ? 'Depth ' + (n + 1) + '/' + images.length : 'Depth map')
      signal.throwIfAborted()
      const values = await new Promise<Uint8ClampedArray>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('The local model timed out. Try a smaller image.')),
          120000,
        )
        const cancelled = () => {
          clearTimeout(timer)
          reject(signal.reason)
        }
        const clean = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', cancelled)
        }
        signal.addEventListener('abort', cancelled, { once: true })
        worker.onmessage = e => {
          clean()
          if (e.data.error) reject(new Error('Depth estimation failed. ' + e.data.error.slice(0, 150)))
          else resolve(e.data.out)
        }
        worker.onerror = () => {
          clean()
          reject(new Error('Could not run the local depth model in this browser.'))
        }
        if (n === 0)
          worker.postMessage({ pixels, width, height, runtime, model }, [pixels.buffer, runtime, model])
        else worker.postMessage({ pixels, width, height }, [pixels.buffer])
      })
      const rgba = ctx.createImageData(width, height)
      for (let i = 0; i < values.length; i++) {
        rgba.data.set([values[i], values[i], values[i], 255], 4 * i)
      }
      ctx.putImageData(rgba, 0, 0)
      maps[m.id] = ctx.canvas.toDataURL('image/png')
    }
    return maps
  } finally {
    worker.terminate()
    URL.revokeObjectURL(path)
  }
}
async function requestCloud(r: Recipe, images: Media[], progress: Progress, signal: AbortSignal) {
  progress('Sending')
  const frames = await Promise.all(
    images.map(async m => {
      const img = await loadImage(urlFor(m)!)
      const k = Math.min(1, 1920 / Math.max(img.width, img.height))
      const ctx = surface(img.width * k, img.height * k)
      ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height)
      return ctx.canvas.toDataURL('image/jpeg', 0.91).split(',')[1]
    }),
  )
  progress('Generating')
  const res = await fetch('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-FrameWork': 'studio' },
    body: JSON.stringify({
      engine: r.engine,
      frames,
      prompt: r.prompt,
      ratio: r.ratio,
      seconds: r.seconds,
      size: r.size,
    }),
    signal,
  })
  if (!res.ok) {
    const reason = await res.json().catch(() => ({}))
    throw new Error(reason.error || 'The generation service is unavailable.')
  }
  progress('Importing')
  return importMedia(await res.blob(), r.prompt.trim().slice(0, 46) || 'Generated shot')
}
export async function run(
  project: Project,
  r: Recipe,
  progress: Progress,
  signal: AbortSignal,
): Promise<Result> {
  const images = r.frames.map(id => findMedia(project, id)).filter((m): m is Media => m?.kind === 'image')
  const name = r.prompt.trim().slice(0, 44) || 'New shot'
  if (isCloud(r.engine)) {
    const media = await requestCloud(r, images, progress, signal)
    if (isImage(r.engine)) return { media, asset: media.id, maps: {} }
    const take = makeClip(name, media.id, { seconds: media.seconds ?? r.seconds, move: 'still', recipe: r })
    return { media, take, maps: {} }
  }
  if (!images.length) throw new Error('Choose an image from your assets first.')
  const look = r.look === 'natural' ? inferLook(r.prompt) : r.look
  if (r.engine === 'grade') {
    const img = await loadImage(urlFor(images[0])!)
    const { width, height } = frameSize(r.ratio, 1080)
    const ctx = surface(width, height)
    ctx.filter = filters[look]
    drawCover(ctx, img, img.width, img.height)
    ctx.filter = 'none'
    tint(ctx, look)
    const media = await importMedia(await toBlob(ctx.canvas), name)
    return { media, asset: media.id, maps: {} }
  }
  const move = r.move === 'auto' ? inferMove(r.prompt) : r.move
  const maps = await estimateDepth(
    move === 'still' ? [] : [...new Set(images)].filter(m => !depthUrl(m)),
    progress,
    signal,
  )
  const take = localTake(r)
  return { take, maps }
}
export async function saveFrame(p: Project, clip: Clip) {
  const { width, height } = frameSize(clip.recipe?.ratio ?? p.ratio, 1080)
  const ctx = surface(width, height)
  const scene = new Scene(ctx.canvas)
  try {
    await scene.prepare(p, [clip])
    await scene.draw([clip], Math.max(0, clip.seconds - 0.043))
    return await importMedia(await toBlob(ctx.canvas), 'Last frame')
  } finally {
    scene.dispose()
  }
}
