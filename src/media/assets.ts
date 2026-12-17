import score from '../../public/film/signal.mp3'
import highlands from '../../public/film/highlands.webp'
import ridge from '../../public/film/ridge.webp'
import eclipse from '../../public/film/eclipse.webp'
import highlandsDepth from '../../public/film/highlands-depth.png'
import ridgeDepth from '../../public/film/ridge-depth.png'
import eclipseDepth from '../../public/film/eclipse-depth.png'
import { makeId, type Media } from '../model'

const plates: Record<string, string> = { highlands, ridge, eclipse, score }
const depths: Record<string, string> = { highlands: highlandsDepth, ridge: ridgeDepth, eclipse: eclipseDepth }
const urls = new Map<Blob, string>()

export function urlFor(m?: Media) {
  if (!m) return undefined
  if (!m.file) return plates[m.id]
  if (!urls.has(m.file)) urls.set(m.file, URL.createObjectURL(m.file))
  return urls.get(m.file)!
}
export function thumb(m?: Media) {
  return m?.thumbnail || (m?.kind === 'image' ? urlFor(m) : undefined)
}
export const depthUrl = (m: Media) => m.depth ?? depths[m.id]
export function releaseBlobs(media?: Media[]) {
  if (media) {
    for (const { file } of media)
      if (file && urls.has(file)) {
        URL.revokeObjectURL(urls.get(file)!)
        urls.delete(file)
      }
    return
  }
  for (const url of urls.values()) URL.revokeObjectURL(url)
  urls.clear()
}
export const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not decode this image. Try a PNG, JPEG or WebP.'))
    image.src = url
  })
export function surface(width: number, height: number, read = false) {
  const el = document.createElement('canvas')
  el.width = Math.max(1, Math.round(width))
  el.height = Math.max(1, Math.round(height))
  const ctx = el.getContext('2d', { willReadFrequently: read })
  if (!ctx) throw new Error('Could not open a drawing surface in this browser.')
  return ctx
}
export async function toBlob(canvas: HTMLCanvasElement, type = 'image/jpeg', quality = 0.95): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('The image could not be encoded.'))),
      type,
      quality,
    ),
  )
}
export function onMedia(el: HTMLMediaElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer)
      el.removeEventListener(event, done)
      el.removeEventListener('error', error)
    }
    const done = () => {
      cleanup()
      resolve()
    }
    const error = () => {
      cleanup()
      reject(new Error('Cannot read this media. Try H.264 MP4, WebM, MP3 or WAV.'))
    }
    const timer = window.setTimeout(error, 15000)
    el.addEventListener(event, done)
    el.addEventListener('error', error)
  })
}
export async function loadVideo(url: string) {
  const video = document.createElement('video')
  video.playsInline = true
  video.preload = 'auto'
  video.muted = true
  const ready = onMedia(video, 'loadeddata')
  video.src = url
  await ready
  return video
}
export async function importMedia(file: Blob, name: string): Promise<Media> {
  const mime = file.type.split(';')[0].toLowerCase()
  const kind = mime.split('/')[0]
  if (mime !== file.type) file = file.slice(0, file.size, mime)
  if (!['image', 'video', 'audio'].includes(kind) || file.type === 'image/svg+xml')
    throw new Error('Choose an image, video or audio file.')
  if (file.size > 150 * 1024 ** 2) throw new Error('Please import a file smaller than 150 MB.')
  name = name.slice(0, 260)
  const id = makeId()
  const url = URL.createObjectURL(file)
  try {
    if (kind === 'image') {
      const image = await loadImage(url)
      const scale = Math.min(1, 2560 / Math.max(image.width, image.height))
      if (scale < 1 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        const ctx = surface(image.width * scale, image.height * scale)
        ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height)
        file = await toBlob(ctx.canvas, 'image/webp')
      }
      return { id, name, kind, file, aspect: image.width / image.height }
    }
    const video = await loadVideo(url)
    const seconds = video.duration
    if (!Number.isFinite(seconds) || seconds < 0.001 || seconds > 86400)
      throw new Error('Could not find a valid duration.')
    if (kind === 'audio') return { id, name, kind, file, seconds }
    const aspect = video.videoWidth / video.videoHeight
    if (!Number.isFinite(aspect) || aspect <= 0) throw new Error('Could not read a video track.')
    const ctx = surface(Math.min(640, 640 * aspect), Math.min(640, 640 / aspect))
    ctx.drawImage(video, 0, 0, ctx.canvas.width, ctx.canvas.height)
    return {
      id,
      name,
      kind: 'video',
      file,
      thumbnail: ctx.canvas.toDataURL('image/jpeg', 0.88),
      seconds,
      aspect,
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}
