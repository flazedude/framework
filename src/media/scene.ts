import { atTime, clamp, findMedia, type Clip, type Look, type Project } from '../model'
import { depthUrl, loadImage, loadVideo, onMedia, urlFor } from './assets'
import { Camera, filters, motion } from './camera'

type Frame = { img: HTMLImageElement; depth?: HTMLImageElement } | { video: HTMLVideoElement }
type Context = CanvasRenderingContext2D
export function drawCover(
  ctx: Context,
  img: CanvasImageSource,
  w: number,
  h: number,
  zoom = 1,
  px = 0,
  py = 0,
  framing = 0.5,
) {
  const { width, height } = ctx.canvas
  const scale = zoom * Math.max(width / w, height / h)
  const dw = w * scale,
    dh = h * scale
  const x = (width * (1 - zoom)) / 2 + (width * zoom - dw) * framing
  const y = (height * (1 - zoom)) / 2 + (height * zoom - dh) * framing
  ctx.drawImage(img, x - (px * width) / 2, y - (py * height) / 2, dw, dh)
}
export function tint(ctx: Context, look: Look) {
  if (look !== 'arctic') return
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = 'rgba(37,112,174,.15)'
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.restore()
}
function caption(ctx: Context, text: string) {
  const { width: w, height: h } = ctx.canvas
  const size = Math.min(w * 0.056, h * 0.049)
  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.font = '550 ' + size + 'px Inter, system-ui, sans-serif'
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let current = ''
    for (const word of paragraph.split(' ')) {
      const next = current ? current + ' ' + word : word
      if (current && ctx.measureText(next).width > w * 0.82) {
        lines.push(current)
        current = word
      } else current = next
    }
    lines.push(current)
  }
  ctx.shadowColor = '#000'
  ctx.shadowBlur = size * 0.21
  ctx.lineWidth = size * 0.1
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#0009'
  ctx.fillStyle = 'white'
  lines.forEach((line, i) => {
    const y = h * 0.89 - (lines.length - i - 1) * size * 1.23
    ctx.strokeText(line, w / 2, y, w * 0.9)
    ctx.fillText(line, w / 2, y, w * 0.9)
  })
  ctx.restore()
}
function blend(t: number) {
  const v = clamp(t, 0, 1)
  return v * v * (3 - 2 * v)
}

export class Scene {
  private ctx: Context
  private camera?: Camera
  private frames = new Map<string, Frame>()
  private disposed = false
  constructor(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!
    this.ctx.imageSmoothingQuality = 'high'
  }
  async prepare(p: Project, clips: Clip[]) {
    const ids = new Set(clips.flatMap(c => (c.end ? [c.asset, c.end] : [c.asset])))
    await Promise.all(
      [...ids].map(async id => {
        const m = findMedia(p, id)
        const src = urlFor(m)
        if (!m || !src) throw new Error('One of the source files is missing.')
        if (m.kind === 'video') {
          const video = await loadVideo(src)
          if (!this.disposed) this.frames.set(id, { video })
        } else {
          const d = depthUrl(m)
          const [img, depth] = await Promise.all([
            loadImage(src),
            d ? loadImage(d) : Promise.resolve(undefined),
          ])
          if (!this.disposed) this.frames.set(id, { img, depth })
        }
      }),
    )
    if (this.disposed) return
    if ([...this.frames.values()].some(f => 'depth' in f && f.depth)) {
      const { width, height } = this.ctx.canvas
      try {
        this.camera = new Camera(width, height)
      } catch {
        /* Use the same camera path with flat depth on devices without WebGL. */
      }
    }
  }
  private async frame(id: string, clip: Clip, t: number, alpha: number, realtime: boolean) {
    const source = this.frames.get(id)
    if (!source || this.disposed || !alpha) return
    const ctx = this.ctx
    const { width, height } = ctx.canvas
    const focus = id === 'ridge' ? 0.29 : id === 'eclipse' ? 0.65 : 0.5
    const ratio =
      'video' in source
        ? source.video.videoWidth / source.video.videoHeight
        : source.img.width / source.img.height
    const visible = width / height / ratio
    const framing =
      clip.framing !== undefined
        ? clip.framing / 100
        : visible < 0.8
          ? clamp((focus - visible / 2) / (1 - visible), 0, 1)
          : 0.5
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.filter = filters[clip.look]
    if ('video' in source) {
      const v = source.video
      const target = clamp(clip.trim + t * clip.seconds, 0, Math.max(0, v.duration - 0.02))
      if (realtime) {
        if (Math.abs(v.currentTime - target) > 0.16) v.currentTime = target
        if (v.paused && !v.ended) void v.play().catch(() => {})
      } else {
        v.pause()
        if (Math.abs(v.currentTime - target) > 0.0001 || v.seeking) {
          const ready = onMedia(v, 'seeked')
          v.currentTime = target
          await ready
        }
      }
      ctx.filter = filters[clip.look]
      drawCover(ctx, v, v.videoWidth, v.videoHeight, 1, 0, 0, framing)
    } else {
      const { img, depth } = source
      if (depth && this.camera && clip.move !== 'still') {
        const frame = this.camera.draw(img, depth, clip.move, t, clip.strength, id === 'eclipse', framing)
        ctx.drawImage(frame, 0, 0, width, height)
      } else {
        const path = motion(clip.move, t, clip.strength)
        drawCover(
          ctx,
          img,
          img.width,
          img.height,
          path.zoom + path.z * 0.62,
          path.x * 0.75,
          path.y * 0.75,
          framing,
        )
      }
    }
    ctx.filter = 'none'
    tint(ctx, clip.look)
    ctx.restore()
  }
  private async shot(clip: Clip, t: number, live: boolean) {
    const mix = clip.end ? blend((t - 0.36) / 0.23) : 0
    if (mix < 1) await this.frame(clip.asset, clip, clip.end ? t / 0.61 : t, 1, live)
    if (clip.end && mix > 0) await this.frame(clip.end, clip, (t - 0.36) / 0.64, mix, live)
  }
  async draw(clips: Clip[], time: number, live = false, inspect = false) {
    const position = atTime(clips, time)
    if (!position || this.disposed) return
    const { index, t, clip } = position
    const prev = clips[index - 1]
    // When selecting a shot for editing, show its first frame even if its
    // transition would initially obscure it. Playback and export use the cut.
    const fade = inspect && t === 0 ? 1 : blend((t * clip.seconds) / Math.min(0.6, clip.seconds * 0.34))
    for (const [id, f] of this.frames) if ('video' in f && id !== clip.asset && !f.video.paused) f.video.pause()
    const ctx = this.ctx
    const { width, height } = ctx.canvas
    ctx.fillStyle = 'black'
    ctx.fillRect(0, 0, width, height)
    await this.shot(clip, t, live)
    if (clip.transition === 'dissolve' && prev && fade < 1) {
      await this.frame(prev.end || prev.asset, prev, 1, 1 - fade, false)
    }
    if (clip.transition === 'fade' && fade < 1) {
      ctx.fillStyle = 'rgba(0,0,0,' + (1 - fade) + ')'
      ctx.fillRect(0, 0, width, height)
    }
    if (clip.caption) caption(ctx, clip.caption)
  }
  pause() {
    for (const f of this.frames.values()) if ('video' in f) f.video.pause()
  }
  dispose() {
    this.disposed = true
    this.camera?.dispose()
    this.pause()
    for (const f of this.frames.values())
      if ('video' in f) {
        f.video.removeAttribute('src')
        f.video.load()
      }
    this.frames.clear()
  }
}
