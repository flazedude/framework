import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  canEncodeAudio,
  canEncodeVideo,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
} from 'mediabunny'
import { registerAacEncoder } from '@mediabunny/aac-encoder'
import { duration, frameSize, type Clip, type Project, type Ratio } from '../model'
import { mixAudio } from './audio'
import { Scene } from './scene'
import { surface } from './assets'

export type RenderOptions = {
  ratio: Ratio
  size: 540 | 720 | 1080
  fps: 24 | 30
  format: 'mp4' | 'webm'
  sound: boolean
  music: boolean
}
export async function render(
  project: Project,
  clips: Clip[],
  o: RenderOptions,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const { width, height } = frameSize(o.ratio, o.size)
  const canvas = surface(width, height).canvas
  const scene = new Scene(canvas)
  const mp4 = o.format === 'mp4'
  const codec = mp4 ? 'avc' : 'vp9'
  const bitrate = o.size === 1080 ? 9_000_000 : o.size === 720 ? 5_000_000 : 2_500_000
  if (!(await canEncodeVideo(codec, { width, height, bitrate, frameRate: o.fps }))) {
    throw new Error(
      'This browser cannot encode ' +
        (mp4 ? 'H.264. Try WebM or use desktop Chrome.' : 'VP9. Try MP4 or use desktop Chrome.'),
    )
  }
  const output = new Output({
    format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  })
  const video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 })
  output.addVideoTrack(video, { frameRate: o.fps })
  output.setMetadataTags({ title: project.name })
  try {
    const [, audioBuffer] = await Promise.all([
      scene.prepare(project, clips),
      o.sound ? mixAudio(project, clips, o.music) : null,
    ])
    signal.throwIfAborted()
    if (mp4 && audioBuffer && !(await canEncodeAudio('aac'))) registerAacEncoder()
    const audio = audioBuffer
      ? new AudioBufferSource({ codec: mp4 ? 'aac' : 'opus', bitrate: 160_000 })
      : undefined
    if (audio) output.addAudioTrack(audio)
    await output.start()
    if (audio && audioBuffer) {
      await audio.add(audioBuffer)
      audio.close()
    }
    const total = duration(clips)
    const frames = Math.max(1, Math.ceil(total * o.fps))
    let last = performance.now()
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted()
      await scene.draw(clips, i / o.fps)
      await video.add(i / o.fps, 1 / o.fps)
      if (performance.now() - last > 90) {
        progress((i + 1) / frames)
        await new Promise(resolve => setTimeout(resolve, 0))
        last = performance.now()
      }
    }
    video.close()
    await output.finalize()
    progress(1)
    return new Blob([output.target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' })
  } catch (err) {
    if (output.state === 'started') await output.cancel().catch(() => {})
    throw err
  } finally {
    scene.dispose()
  }
}
