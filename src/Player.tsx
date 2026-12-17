import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Expand,
  LoaderCircle,
  Maximize,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  atTime,
  clamp,
  duration,
  findMedia,
  frameSize,
  timecode,
  type Clip,
  type Project,
  type Ratio,
} from './model'
import { thumb } from './media/assets'
import { Scene } from './media/scene'
import { hasAudio, mixAudio } from './media/audio'
import { IconButton } from './ui'

type PlayerProps = {
  clips: Clip[]
  project: Project
  inline?: boolean
  music?: boolean
  expand?: () => void
  select?: () => void
  ratio?: Ratio
  autoplay?: boolean
  paused?: boolean
  startIndex?: number
  onFrame?: (time: number, index: number) => void
}
export function InlinePlayer({ clip, ...props }: Omit<PlayerProps, 'clips'> & { clip: Clip }) {
  const clips = useMemo(() => [clip], [clip])
  const aspect = findMedia(props.project, clip.asset)?.aspect ?? 16 / 9
  const ratio = clip.recipe?.ratio || (aspect < 0.85 ? '9:16' : aspect < 1.25 ? '1:1' : '16:9')
  return <Player inline clips={clips} ratio={ratio} {...props} />
}
let sound: AudioContext | undefined

export function Player({
  project,
  clips,
  inline = false,
  expand,
  select,
  ratio,
  music = false,
  autoplay = false,
  paused = false,
  startIndex = 0,
  onFrame,
}: PlayerProps) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Scene | null>(null)
  const total = duration(clips)
  const initial = duration(clips.slice(0, startIndex))
  const cursor = useRef(initial)
  const [seconds, setSeconds] = useState(initial)
  const [playing, setPlaying] = useState(autoplay)
  useEffect(() => {
    if (paused) setPlaying(false)
  }, [paused])
  const [started, setStarted] = useState(autoplay || !inline)
  const [ready, setReady] = useState(false)
  const [muted, setMuted] = useState(inline)
  const [error, setError] = useState('')
  const [seek, setSeek] = useState(0)
  const audio = useRef<AudioBuffer | null>(null)
  const withAudio = hasAudio(project, clips, music)
  const fit = ratio || project.ratio
  const { width, height } = frameSize(fit, inline ? 360 : 720)
  const p = useRef(project)
  const report = useRef(onFrame)
  report.current = onFrame
  p.current = project
  // Changes to captions, framing and camera paths need a redraw, not another
  // round of media decoding or a new WebGL context.
  const sources = JSON.stringify([
    clips.map(c => [c.asset, c.end, c.seconds, c.trim, c.volume]),
    project.music,
    fit,
  ])
  const appearance = JSON.stringify(
    clips.map(c => [c.look, c.move, c.strength, c.transition, c.caption, c.framing]),
  )
  const list = useRef(clips)
  list.current = clips
  const gain = useRef<GainNode | null>(null)
  const poster = thumb(findMedia(project, clips[0]?.end || clips[0]?.asset))
  function moveTo(time: number) {
    cursor.current = clamp(time, 0, total)
    setSeconds(cursor.current)
    setStarted(true)
    setSeek(v => v + 1)
  }
  function unlock() {
    if (withAudio) {
      sound ??= new AudioContext()
      if (sound.state === 'suspended') void sound.resume()
    }
  }
  function toggle() {
    select?.()
    if (!playing) {
      if (cursor.current >= total - 0.001) moveTo(0)
      unlock()
      setStarted(true)
    }
    setPlaying(!playing)
  }
  useEffect(() => {
    if (!started || !canvas.current || !list.current.length) return
    const renderer = new Scene(canvas.current)
    let dead = false
    const items = list.current
    audio.current = null
    setReady(false)
    setError('')
    scene.current = renderer
    Promise.all([renderer.prepare(p.current, items), mixAudio(p.current, items, music)])
      .then(async ([, track]) => {
        if (dead) return
        audio.current = track
        cursor.current = clamp(cursor.current, 0, total)
        await renderer.draw(list.current, cursor.current, false, !!report.current)
        if (!dead) setReady(true)
      })
      .catch(cause => {
        if (!dead) {
          setError(cause.message)
          setPlaying(false)
        }
      })
    return () => {
      dead = true
      renderer.dispose()
      scene.current = null
    }
  }, [sources, started, music, total])
  const previousStart = useRef(startIndex)
  useEffect(() => {
    if (previousStart.current !== startIndex) {
      previousStart.current = startIndex
      moveTo(initial)
    }
  }, [initial, startIndex])
  useEffect(() => {
    const renderer = scene.current
    if (!renderer || !ready) return
    const items = list.current
    let id = 0,
      dead = false
    const start = cursor.current
    let source: AudioBufferSourceNode | undefined
    if (playing && audio.current) {
      sound ??= new AudioContext()
      source = sound.createBufferSource()
      gain.current = sound.createGain()
      gain.current.gain.value = muted ? 0 : 1
      source.buffer = audio.current
      source.connect(gain.current).connect(sound.destination)
      source.start(0, start)
    }
    const origin = performance.now()
    async function tick(now: number) {
      const t = playing ? clamp(start + (now - origin) / 1000, 0, total) : start
      try {
        await renderer!.draw(items, t, playing, !playing && !!report.current)
      } catch (err) {
        if (!dead) {
          setPlaying(false)
          setError((err as Error).message)
        }
        return
      }
      if (dead) return
      cursor.current = t
      setSeconds(t)
      report.current?.(t, atTime(items, t)?.index || 0)
      if (playing && t < total) id = requestAnimationFrame(tick)
      else if (playing) setPlaying(false)
    }
    if (playing) id = requestAnimationFrame(tick)
    else void tick(origin)
    return () => {
      dead = true
      cancelAnimationFrame(id)
      source?.stop()
      source?.disconnect()
      gain.current = null
      renderer.pause()
    }
  }, [ready, playing, total, seek, appearance])
  function skip(next: boolean) {
    const { index, start } = atTime(clips, seconds)!
    const target = next ? index + 1 : seconds - start > 1 ? index : index - 1
    moveTo(duration(clips.slice(0, clamp(target, 0, clips.length))))
  }
  const playIcon = playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />
  const clock = (
    <span className="timecode">
      {timecode(seconds >= total ? total : Math.floor(seconds))} <span>/</span> {timecode(total)}
    </span>
  )
  const seekbar = (
    <input
      className="scrubber"
      aria-label="Seek"
      type="range"
      min="0"
      max={Math.max(0.01, total)}
      step="0.01"
      value={seconds}
      style={{
        background: 'linear-gradient(to right, #f5f5fa ' + (100 * seconds) / total + '%, #ffffff55 0%)',
      }}
      onChange={e => moveTo(Number(e.target.value))}
    />
  )
  const volume = withAudio && (
    <IconButton
      label={muted ? 'Unmute' : 'Mute'}
      onClick={() => {
        unlock()
        if (gain.current) gain.current.gain.value = muted ? 1 : 0
        setMuted(!muted)
      }}
    >
      {muted ? <VolumeX /> : <Volume2 />}
    </IconButton>
  )
  const fullscreen = (
    <IconButton
      label={expand ? 'Expand video' : 'Full screen'}
      onClick={() => {
        if (expand) {
          setPlaying(false)
          expand()
          return
        }
        if (document.fullscreenElement) void document.exitFullscreen()
        else if (wrap.current?.requestFullscreen)
          void wrap.current.requestFullscreen().catch(() => setError('Full screen unavailable'))
      }}
    >
      {inline ? <Maximize /> : <Expand />}
    </IconButton>
  )
  return (
    <div
      ref={wrap}
      className={'player ' + (inline ? 'inline-player' : 'view-player')}
      onDoubleClick={e => e.stopPropagation()}
    >
      <div className="screen" style={{ aspectRatio: fit.replace(':', '/') }}>
        {poster && (!started || !ready) && (
          <img alt="" className="player-poster" draggable="false" src={poster} />
        )}
        <canvas
          ref={canvas}
          width={width}
          height={height}
          style={{ visibility: started && ready ? 'visible' : 'hidden' }}
        />
        {error ? (
          <div className="player-error">{error}</div>
        ) : started && !ready ? (
          <LoaderCircle className="spin load-ring" />
        ) : (
          <button
            type="button"
            aria-label={playing ? 'Pause video' : 'Play video'}
            className={'nodrag nopan play-disc' + (playing ? ' playing' : '')}
            onClick={toggle}
          >
            {playIcon}
          </button>
        )}
      </div>
      {inline ? (
        <div className="inline-controls nodrag nopan">
          {clock}
          {seekbar}
          {volume}
          {fullscreen}
        </div>
      ) : (
        <div className="player-controls">
          <IconButton label="Previous shot" onClick={() => skip(false)}>
            <SkipBack fill="currentColor" />
          </IconButton>
          <IconButton label={playing ? 'Pause' : 'Play'} onClick={toggle}>
            {playIcon}
          </IconButton>
          <IconButton label="Next shot" onClick={() => skip(true)}>
            <SkipForward fill="currentColor" />
          </IconButton>
          {clock}
          {seekbar}
          {volume}
          {fullscreen}
        </div>
      )}
    </div>
  )
}
