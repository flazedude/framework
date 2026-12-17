import { duration, findMedia, type Clip, type Media, type Project } from '../model'
import { urlFor } from './assets'

const decoded = new WeakMap<Media, Promise<AudioBuffer | null>>()
function decode(ctx: OfflineAudioContext, m: Media) {
  if (!decoded.has(m)) {
    const task = (async () => {
      const data = m.file ? await m.file.arrayBuffer() : await (await fetch(urlFor(m)!)).arrayBuffer()
      try {
        return await ctx.decodeAudioData(data)
      } catch {
        if (m.kind === 'video') return null // A silent clip has no audio track to decode.
        throw new Error('Could not decode the soundtrack.')
      }
    })()
    decoded.set(m, task)
  }
  return decoded.get(m)!
}
export function hasAudio(p: Project, clips: Clip[], music: boolean) {
  return (
    !!(music && p.music?.volume) || clips.some(c => c.volume > 0 && findMedia(p, c.asset)?.kind === 'video')
  )
}
export async function mixAudio(p: Project, clips: Clip[], music: boolean) {
  if (!hasAudio(p, clips, music)) return null
  const total = duration(clips)
  const ctx = new OfflineAudioContext(2, Math.ceil(total * 44100), 44100)
  let audible = false
  async function schedule(m: Media, volume: number, start: number, length: number, trim = 0, loop = false) {
    const buf = await decode(ctx, m)
    if (!buf) return
    audible = true
    const sound = ctx.createBufferSource()
    const gain = ctx.createGain()
    sound.buffer = buf
    sound.loop = loop
    sound.connect(gain).connect(ctx.destination)
    const fade = loop ? Math.min(0.5, length / 4) : Math.min(0.012, length / 4)
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + fade)
    gain.gain.setValueAtTime(volume, start + length - fade)
    gain.gain.linearRampToValueAtTime(0, start + length)
    sound.start(start, trim, length)
  }
  const tasks: Promise<void>[] = []
  const track = findMedia(p, p.music?.asset)
  if (track && music && p.music?.volume) tasks.push(schedule(track, p.music.volume, 0, total, 0, true))
  let cursor = 0
  for (const clip of clips) {
    const m = findMedia(p, clip.asset)
    if (m?.kind === 'video' && clip.volume > 0)
      tasks.push(schedule(m, clip.volume, cursor, clip.seconds, clip.trim))
    cursor += clip.seconds
  }
  await Promise.all(tasks)
  return audible ? ctx.startRendering() : null
}
