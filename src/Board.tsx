import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpFromLine,
  AudioLines,
  Clapperboard,
  Copy,
  GripVertical,
  Music2,
  Plus,
  SlidersHorizontal,
  Trash2,
  Volume2,
  Workflow,
  X,
} from 'lucide-react'
import {
  clamp,
  duration,
  findBlock,
  findMedia,
  looks,
  makeId,
  moves,
  ratios,
  timecode,
  type Block,
  type Clip,
  type Edit,
  type Look,
  type Move,
  type Notify,
  type Project,
} from './model'
import { thumb } from './media/assets'
import { Player } from './Player'
import { IconButton } from './ui'

type BoardProps = {
  p: Project
  edit: Edit
  shotId?: string
  add: () => void
  sound: () => void
  upload: () => void
  back: () => void
  reveal: (b: Block) => void
  notify: Notify
}
type NumberFieldProps = { value: number; min: number; max: number; update: (v: number) => void; label: string }
function NumberField({ value, min, max, update, label }: NumberFieldProps) {
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  function commit() {
    setEditing(false)
    if (Number.isFinite(Number(text)) && text.trim()) update(clamp(Number(text), min, max))
  }
  return (
    <label>
      {label}
      <span className="number-wrap">
        <input
          type="number"
          step=".1"
          min={min}
          max={max}
          onFocus={() => {
            setText(String(Number(value.toFixed(2))))
            setEditing(true)
          }}
          value={editing ? text : Number(value.toFixed(2))}
          onChange={e => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={e => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        s
      </span>
    </label>
  )
}
export function Board({ p, edit, shotId, add, sound, upload, back, reveal, notify }: BoardProps) {
  const clips = p.board
  const [chosen, choose] = useState(shotId || clips[0]?.id)
  const [playing, playingAt] = useState(0)
  const [dragged, drag] = useState<string>()
  const [hover, highlight] = useState<number>()
  const [playerId, refresh] = useState(0)
  const strip = useRef<HTMLDivElement>(null)
  const index = Math.max(
    0,
    clips.findIndex(c => c.id === chosen),
  )
  const c = clips[index]
  const track = findMedia(p, p.music?.asset)
  const source = findBlock(p, c?.source)
  const asset = findMedia(p, c?.asset)
  const video = asset?.kind === 'video'
  useEffect(() => {
    if (shotId) choose(shotId)
  }, [shotId])
  useEffect(() => {
    strip.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [chosen])
  function change(diff: Partial<Clip>, group?: string) {
    edit(
      p => ({ ...p, board: p.board.map(s => (s.id === c.id ? { ...s, ...diff } : s)) }),
      group && group + c.id,
    )
  }
  function reorder(from: number, to: number) {
    if (to < 0 || to >= clips.length || from < 0 || from === to) return
    const next = [...clips]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    edit(p => ({ ...p, board: next }))
    choose(moved.id)
    refresh(x => x + 1)
  }
  function duplicate() {
    const next = { ...c, id: makeId(), source: undefined, name: c.name + ' copy' }
    edit(p => ({ ...p, board: [...p.board.slice(0, index + 1), next, ...p.board.slice(index + 1)] }))
    choose(next.id)
  }
  function remove() {
    const next = clips.filter(s => s.id !== c.id)
    edit(p => ({ ...p, board: next }))
    choose(next[Math.min(index, next.length - 1)]?.id)
    refresh(x => x + 1)
    notify('Shot removed from storyboard')
  }
  if (!c)
    return (
      <div className="board-empty">
        <div className="empty-symbol">
          <Clapperboard size={36} />
        </div>
        <h2>Your storyboard is empty</h2>
        <p>Add a shot from the canvas or choose an asset to start your cut.</p>
        <div>
          <button className="secondary" onClick={back}>
            <Workflow />
            Canvas
          </button>
          <button className="primary" onClick={add}>
            <Plus />
            Add shot
          </button>
        </div>
        <button className="plain" onClick={upload}>
          <ArrowUpFromLine />
          Upload media
        </button>
      </div>
    )
  return (
    <div className="storyboard">
      <div className="viewer">
        <div className="board-heading">
          <h2>Storyboard</h2>
          <span>
            {clips.length} {clips.length === 1 ? 'shot' : 'shots'}
            <b>·</b>
            {timecode(duration(clips))}
          </span>
          <div className="segmented" aria-label="Film aspect ratio">
            {ratios.map(r => (
              <button
                key={r}
                className={p.ratio === r ? 'selected' : ''}
                onClick={() => edit(p => ({ ...p, ratio: r }))}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className="monitor">
          <Player
            key={playerId}
            clips={clips}
            project={p}
            music
            startIndex={index}
            onFrame={(_, i) => playingAt(i)}
          />
        </div>
      </div>
      <aside className="inspector">
        <div className="board-heading">
          <SlidersHorizontal size={16} />
          <h2>Shot settings</h2>
          {source && (
            <IconButton label="Find on canvas" side="bottom" onClick={() => reveal(source)}>
              <Workflow />
            </IconButton>
          )}
        </div>
        <div className="edit-fields" key={c.id}>
          <label className="stacked">
            Shot name
            <input
              type="text"
              maxLength={90}
              value={c.name}
              onChange={e => change({ name: e.target.value }, 'name')}
            />
          </label>
          <NumberField
            value={c.seconds}
            min={Math.min(0.25, asset?.seconds ?? 0.25)}
            max={video ? Math.max(0.01, (asset?.seconds ?? 90) - c.trim) : 60}
            label="Duration"
            update={seconds => change({ seconds })}
          />
          {video ? (
            <>
              <NumberField
                label="Trim start"
                min={0}
                value={c.trim}
                max={Math.max(0, asset.seconds! - 0.25)}
                update={trim => change({ trim, seconds: Math.min(c.seconds, asset.seconds! - trim) })}
              />
              <label>
                Clip audio
                <span className="range-wrap">
                  <input
                    aria-label="Clip volume"
                    type="range"
                    min="0"
                    max="100"
                    value={c.volume * 100}
                    onChange={e => change({ volume: Number(e.target.value) / 100 }, 'audio')}
                  />
                  {Math.round(c.volume * 100)}%
                </span>
              </label>
            </>
          ) : (
            <>
              <label>
                Camera
                <select value={c.move} onChange={e => change({ move: e.target.value as Move })}>
                  {Object.entries(moves).map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {c.move !== 'still' && (
                <label>
                  Motion
                  <span className="range-wrap">
                    <input
                      aria-label="Shot motion"
                      type="range"
                      min="1"
                      max="100"
                      value={c.strength}
                      onChange={e => change({ strength: Number(e.target.value) }, 'motion')}
                    />
                    {c.strength}%
                  </span>
                </label>
              )}
            </>
          )}
          <label>
            Color look
            <select value={c.look} onChange={e => change({ look: e.target.value as Look })}>
              {Object.entries(looks).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {(p.ratio !== '16:9' || asset?.file) && (
            <label title="For wide shots, drag left or right to keep the subject in the crop. For tall shots this moves the crop vertically.">
              Crop position
              <span className="range-wrap">
                <input
                  aria-label="Crop position"
                  type="range"
                  min="0"
                  max="100"
                  value={c.framing ?? 50}
                  onChange={e => change({ framing: Number(e.target.value) }, 'crop')}
                />
                <button
                  className="reset-crop"
                  type="button"
                  aria-label="Reset crop"
                  onClick={e => {
                    e.preventDefault()
                    change({ framing: undefined })
                  }}
                >
                  {c.framing === undefined ? 'Auto' : 'Reset'}
                </button>
              </span>
            </label>
          )}
          <label>
            Transition
            <select
              value={c.transition}
              onChange={e => change({ transition: e.target.value as Clip['transition'] })}
            >
              <option value="cut">Cut</option>
              <option value="fade">Fade in</option>
              <option value="dissolve" disabled={!index}>
                Dissolve
              </option>
            </select>
          </label>
          <label className="stacked">
            Caption
            <textarea
              className="input"
              placeholder="Add a caption…"
              maxLength={180}
              rows={2}
              value={c.caption}
              onChange={e => change({ caption: e.target.value }, 'caption')}
            />
          </label>
          <div className="clip-edits">
            <IconButton label="Move earlier" disabled={index === 0} onClick={() => reorder(index, index - 1)}>
              <ArrowLeft />
            </IconButton>
            <IconButton
              label="Move later"
              disabled={index === clips.length - 1}
              onClick={() => reorder(index, index + 1)}
            >
              <ArrowRight />
            </IconButton>
            <IconButton label="Duplicate shot" onClick={duplicate}>
              <Copy />
            </IconButton>
            <IconButton label="Remove shot" onClick={remove}>
              <Trash2 />
            </IconButton>
          </div>
        </div>
      </aside>
      <section className="cut">
        <div className="shots" ref={strip}>
          {clips.map((shot, i) => (
            <button
              draggable
              key={shot.id}
              className={
                'shot' +
                (i === index ? ' selected' : '') +
                (hover === i ? ' hover' : '') +
                (dragged === shot.id ? ' moving' : '')
              }
              onDragStart={e => {
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', shot.id)
                drag(shot.id)
              }}
              onDragOver={e => {
                if (dragged) {
                  e.preventDefault()
                  highlight(i)
                }
              }}
              onDragEnd={() => {
                drag(undefined)
                highlight(undefined)
              }}
              onDrop={e => {
                e.preventDefault()
                if (dragged)
                  reorder(
                    clips.findIndex(s => s.id === dragged),
                    i,
                  )
                drag(undefined)
                highlight(undefined)
              }}
              aria-pressed={index === i}
              onClick={() => {
                choose(shot.id)
                if (i === index) refresh(v => v + 1)
              }}
            >
              <img alt="" draggable="false" src={thumb(findMedia(p, shot.end || shot.asset))} />
              <span className="shot-index">{String(i + 1).padStart(2, '0')}</span>
              <span className="shot-length">{Number(shot.seconds.toFixed(1))}s</span>
              <span className="shot-name">
                <GripVertical size={14} />
                <span>{shot.name}</span>
                {playing === i && <span className="play-indicator" />}
              </span>
            </button>
          ))}
          <button className="add-shot" onClick={add}>
            <Plus size={20} />
            Add shot
          </button>
        </div>
        <div className={'soundtrack' + (track ? ' has-track' : '')}>
          <button className="music-name" onClick={sound}>
            {track ? <AudioLines size={18} /> : <Music2 size={17} />}
            <span>{track?.name || 'Add soundtrack'}</span>
          </button>
          {track && p.music && (
            <>
              <Volume2 size={15} />
              <input
                aria-label="Soundtrack volume"
                type="range"
                min={0}
                max={100}
                value={p.music.volume * 100}
                onChange={e => {
                  const volume = Number(e.target.value) / 100
                  edit(p => ({ ...p, music: { asset: track.id, volume } }), 'music')
                }}
              />
              <span>{Math.round(p.music.volume * 100)}%</span>
              <IconButton label="Remove soundtrack" onClick={() => edit(p => ({ ...p, music: undefined }))}>
                <X />
              </IconButton>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
