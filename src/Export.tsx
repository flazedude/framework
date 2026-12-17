import { useEffect, useRef, useState } from 'react'
import { Check, CircleStop, Download, Film, LoaderCircle } from 'lucide-react'
import { duration, findMedia, frameSize, ratios, timecode, type Clip, type Project, type Ratio } from './model'
import { Modal } from './ui'
import { download, plainName } from './media/files'
import { thumb } from './media/assets'
import { render, type RenderOptions } from './media/render'
import { hasAudio } from './media/audio'

export type ExportSpec = { type: 'export'; clips: Clip[]; name: string; single: boolean }
export function Export({
  p,
  spec,
  close,
  archive,
}: {
  p: Project
  spec: ExportSpec
  close: () => void
  archive: () => void
}) {
  const { single, clips } = spec
  const recipe = clips[0].recipe
  const [options, set] = useState<RenderOptions>({
    size: single && recipe?.size === '720p' ? 720 : 1080,
    ratio: single && recipe ? recipe.ratio : p.ratio,
    sound: true,
    music: !single,
    format: 'mp4',
    fps: 24,
  })
  const [fileName, rename] = useState(plainName(spec.name))
  const [progress, track] = useState<number>()
  const [error, setError] = useState('')
  const [file, setFile] = useState<Blob>()
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  const busy = progress !== undefined
  const { width, height } = frameSize(options.ratio, options.size)
  const audible = hasAudio(p, clips, !single)
  function patch(changes: Partial<RenderOptions>) {
    set({ ...options, ...changes })
    setError('')
    setFile(undefined)
  }
  const save = (blob: Blob) => download(blob, plainName(fileName) + '.' + options.format)
  async function start() {
    if (task.current) return
    const controller = new AbortController()
    task.current = controller
    track(0)
    setError('')
    try {
      const data = await render(p, clips, options, controller.signal, track)
      if (controller.signal.aborted) return
      setFile(data)
      save(data)
    } catch (err) {
      if (!controller.signal.aborted) setError((err as Error).message)
    } finally {
      track(undefined)
      task.current = null
    }
  }
  return (
    <Modal title={single ? 'Export clip' : 'Export video'} locked={busy} close={close} className="export-modal">
      <div className="export-summary">
        <img src={thumb(findMedia(p, clips.at(-1)?.end || clips.at(-1)?.asset))} alt="" />
        <div>
          <strong>{spec.name}</strong>
          <span>
            {timecode(duration(clips))} · {clips.length} {clips.length === 1 ? 'shot' : 'shots'} · {width} ×{' '}
            {height}
          </span>
        </div>
      </div>
      {busy ? (
        <div className="export-progress">
          <div>
            <LoaderCircle className="spin" size={17} />
            Rendering {options.format.toUpperCase()}
            <span>{Math.round(progress * 100)}%</span>
          </div>
          <progress value={progress} max="1" />
          <p>Keep this window open while your browser renders the film.</p>
          <button className="secondary full" onClick={() => task.current?.abort()}>
            <CircleStop />
            Cancel export
          </button>
        </div>
      ) : file ? (
        <div className="export-progress complete">
          <div>
            <Check size={21} />
            Video ready<span>{(file.size / 1024 / 1024).toFixed(1)} MB</span>
          </div>
          <p>Your download has started. You can save another copy below.</p>
          <button className="primary full" onClick={() => save(file)}>
            <Download />
            Download {options.format.toUpperCase()}
          </button>
          <button className="plain full" onClick={() => setFile(undefined)}>
            Change export settings
          </button>
        </div>
      ) : (
        <>
          <label className="field">
            File name
            <input type="text" value={fileName} onChange={e => rename(e.target.value)} maxLength={100} />
          </label>
          <div className="export-controls">
            <label>
              File format
              <select
                value={options.format}
                onChange={e => patch({ format: e.target.value as RenderOptions['format'] })}
              >
                <option value="mp4">MP4 · H.264</option>
                <option value="webm">WebM · VP9</option>
              </select>
            </label>
            <label>
              Resolution
              <select
                value={options.size}
                onChange={e => patch({ size: Number(e.target.value) as RenderOptions['size'] })}
              >
                <option value={1080}>1080p</option>
                <option value={720}>720p</option>
                <option value={540}>540p</option>
              </select>
            </label>
            <label>
              Aspect ratio
              <select value={options.ratio} onChange={e => patch({ ratio: e.target.value as Ratio })}>
                {ratios.map(r => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label>
              Frame rate
              <select
                value={options.fps}
                onChange={e => patch({ fps: Number(e.target.value) as RenderOptions['fps'] })}
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
              </select>
            </label>
            {audible && (
              <label>
                Include audio
                <input
                  type="checkbox"
                  checked={options.sound}
                  onChange={e => patch({ sound: e.target.checked })}
                />
              </label>
            )}
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            {!single && (
              <button className="plain" onClick={archive}>
                Save project file
              </button>
            )}
            <button className="primary" onClick={start}>
              <Film />
              Export {options.format.toUpperCase()}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
