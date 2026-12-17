import { useState } from 'react'
import {
  ArrowUpFromLine,
  ChevronDown,
  CircleStop,
  Clock3,
  Image as ImageIcon,
  ImagePlus,
  Images,
  LoaderCircle,
  Monitor,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  SlidersHorizontal,
  Sparkles,
  Square,
  Video,
  WandSparkles,
  X,
} from 'lucide-react'
import {
  engines,
  findMedia,
  inferMove,
  isCloud,
  isImage,
  looks,
  moves,
  ratios,
  type Engine,
  type Look,
  type Move,
  type Project,
  type Recipe,
} from './model'
import { thumb } from './media/assets'
import { anchorOf, Divider, IconButton, MenuItem, MotionMark, Popup, type Anchor } from './ui'

type Pop = 'kind' | 'model' | 'ratio' | 'duration' | 'settings' | 'size' | 'frame'
const labels: Record<Engine, string> = {
  depth: 'Animate one or two stills with on-device AI depth',
  grade: 'Crop and color a reference image locally',
  omni: 'Generate video and audio from text or images',
  banana: 'Create an image from text and references',
}
export type Job = { label: string; cancel: () => void }
type Props = {
  recipe: Recipe
  p: Project
  patch: (changes: Partial<Recipe>) => void
  pick: (slot: number) => void
  upload: (slot: number) => void
  submit: () => void
  cloud: boolean
  job: Job | null
  settings: () => void
}
export default function Composer({ recipe: r, p, patch, pick, upload, submit, cloud, job, settings }: Props) {
  const [popup, setPopup] = useState<{ type: Pop; anchor: Anchor; slot: number } | null>(null)
  function open(type: Pop, event: { currentTarget: Element }, slot = 0) {
    setPopup({ type, anchor: anchorOf(event), slot })
  }
  function choose(update: Partial<Recipe>) {
    patch(update)
    setPopup(null)
  }
  const kind = isImage(r.engine) ? 'image' : 'video'
  const hosted = isCloud(r.engine)
  const isVideo = kind === 'video'
  const camera = r.move === 'auto' ? inferMove(r.prompt) : r.move
  function engineChange(engine: Engine) {
    choose({
      engine,
      ratio: engine === 'omni' && r.ratio === '1:1' ? '16:9' : r.ratio,
      ...(engine === 'grade' && r.frames.length > 1 ? { frames: r.frames.slice(0, 1) } : {}),
    })
  }
  function mode(video: boolean) {
    if (video === isVideo) {
      setPopup(null)
      return
    }
    engineChange(video ? (hosted ? 'omni' : 'depth') : hosted ? 'banana' : 'grade')
  }
  const finish = (n: number) =>
    n === 0 ? (isVideo ? 'Start frame' : 'Reference image') : isVideo ? 'End frame' : 'Second reference'
  const Icon = isVideo ? Video : ImageIcon
  const FrameIcon = r.ratio === '16:9' ? RectangleHorizontal : r.ratio === '9:16' ? RectangleVertical : Square
  const place =
    r.engine === 'depth'
      ? 'Describe a camera move, like “slow push in”…'
      : r.engine === 'grade'
        ? 'Describe a look, like “warm vintage film”…'
        : isVideo
          ? 'Describe the shot, action, and camera movement…'
          : 'Describe the image you want to create…'
  return (
    <section className="composer glass" aria-label="Generation controls">
      <div className="prompt-line">
        <div className="frame-inputs">
          {[0, 1].slice(0, r.engine === 'grade' || !r.frames[0] ? 1 : 2).map(slot => {
            const media = findMedia(p, r.frames[slot])
            return (
              <button
                key={slot}
                className={'frame-slot' + (media ? ' with-image' : '')}
                aria-label={finish(slot)}
                title={finish(slot)}
                onClick={e => open('frame', e, slot)}
              >
                {media ? (
                  <img src={thumb(media)} alt={media.name} />
                ) : slot === 0 ? (
                  <ImagePlus size={20} />
                ) : (
                  <Plus size={19} />
                )}
              </button>
            )
          })}
        </div>
        <textarea
          key="direction"
          aria-label="Generation prompt"
          className="direction"
          maxLength={3000}
          value={r.prompt}
          onChange={e => patch({ prompt: e.target.value })}
          placeholder={place}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !job) {
              e.preventDefault()
              submit()
            }
          }}
        />
      </div>
      <div className="composer-controls">
        <button
          className="control kind-control"
          title="Generation type"
          aria-label="Generation type"
          onClick={e => open('kind', e)}
        >
          <Icon size={16} />
          <span>{isVideo ? 'Video' : 'Image'}</span>
          <ChevronDown />
        </button>
        <span className="vline" />
        <button
          className="control model-control"
          aria-label="Model"
          title={labels[r.engine]}
          onClick={e => open('model', e)}
        >
          {hosted ? <Sparkles size={16} /> : r.engine === 'depth' ? <MotionMark /> : <WandSparkles size={16} />}
          {engines[r.engine]}
          <ChevronDown />
        </button>
        <button className="control ratio-control" aria-label="Aspect ratio" onClick={e => open('ratio', e)}>
          <FrameIcon size={16} />
          {r.ratio}
        </button>
        {isVideo && (
          <button className="control duration-control" aria-label="Duration" onClick={e => open('duration', e)}>
            <Clock3 size={15} />
            {r.seconds}s
          </button>
        )}
        {isVideo && (
          <button className="control size-control" aria-label="Resolution" onClick={e => open('size', e)}>
            {r.size}
          </button>
        )}
        <IconButton className="advanced" label="Generation settings" onClick={e => open('settings', e)}>
          <SlidersHorizontal />
        </IconButton>
        {job ? (
          <button className="primary generate busy" onClick={job.cancel} title="Cancel generation">
            <LoaderCircle className="spin" />
            <span>{job.label}</span>
            <CircleStop />
          </button>
        ) : (
          <button
            className="primary generate"
            aria-label="Generate"
            onClick={submit}
            title="Generate  ⌘ / Ctrl + Enter"
          >
            <Sparkles size={17} />
            <span>Generate</span>
          </button>
        )}
      </div>
      {popup && (
        <Popup
          anchor={popup.anchor}
          dismiss={() => setPopup(null)}
          placement="above"
          className={'composer-menu ' + popup.type + '-menu'}
        >
          {popup.type === 'kind' && (
            <>
              <MenuItem icon={<Video />} active={isVideo} onClick={() => mode(true)}>
                Video
              </MenuItem>
              <MenuItem icon={<ImageIcon />} active={!isVideo} onClick={() => mode(false)}>
                Image
              </MenuItem>
            </>
          )}
          {popup.type === 'model' && (
            <>
              <div className="menu-caption">{isVideo ? 'Video' : 'Image'} models</div>
              {(Object.keys(engines) as Engine[])
                .filter(key => isImage(key) === !isVideo)
                .map(key => (
                  <MenuItem
                    key={key}
                    icon={isCloud(key) ? <Sparkles /> : <MotionMark />}
                    active={key === r.engine}
                    onClick={() => engineChange(key)}
                  >
                    {engines[key]}
                    <small>
                      {labels[key]}
                      {isCloud(key) ? (cloud ? ' · Configured' : ' · Setup required') : ''}
                    </small>
                  </MenuItem>
                ))}
              <Divider />
              <MenuItem
                icon={<SlidersHorizontal />}
                onClick={() => {
                  setPopup(null)
                  settings()
                }}
              >
                Model settings
              </MenuItem>
            </>
          )}
          {popup.type === 'frame' && (
            <>
              <div className="menu-caption">{finish(popup.slot)}</div>
              <MenuItem
                icon={<Images />}
                onClick={() => {
                  pick(popup.slot)
                  setPopup(null)
                }}
              >
                Choose from assets
              </MenuItem>
              <MenuItem
                icon={<ArrowUpFromLine />}
                onClick={() => {
                  upload(popup.slot)
                  setPopup(null)
                }}
              >
                Upload image
              </MenuItem>
              {r.frames[popup.slot] && (
                <MenuItem
                  danger
                  icon={<X />}
                  onClick={() => choose({ frames: r.frames.filter((_, i) => i !== popup.slot) })}
                >
                  Remove frame
                </MenuItem>
              )}
            </>
          )}
          {popup.type === 'ratio' && (
            <>
              <div className="menu-caption">Aspect ratio</div>
              {ratios
                .filter(ratio => ratio !== '1:1' || r.engine !== 'omni')
                .map(ratio => (
                  <MenuItem
                    key={ratio}
                    active={r.ratio === ratio}
                    icon={
                      ratio === '16:9' ? (
                        <RectangleHorizontal />
                      ) : ratio === '9:16' ? (
                        <RectangleVertical />
                      ) : (
                        <Square />
                      )
                    }
                    onClick={() => choose({ ratio })}
                  >
                    {ratio}
                  </MenuItem>
                ))}
            </>
          )}
          {popup.type === 'duration' && (
            <>
              <div className="menu-caption">Duration</div>
              {[3, 4, 5, 6, 8, 10, 12, 15].map(seconds => (
                <MenuItem key={seconds} active={r.seconds === seconds} onClick={() => choose({ seconds })}>
                  {seconds} seconds
                </MenuItem>
              ))}
            </>
          )}
          {popup.type === 'size' && (
            <>
              <div className="menu-caption">Resolution</div>
              {(['720p', '1080p'] as const).map(size => (
                <MenuItem
                  key={size}
                  icon={<Monitor />}
                  active={r.size === size}
                  onClick={() => choose({ size })}
                >
                  {size}
                </MenuItem>
              ))}
            </>
          )}
          {popup.type === 'settings' && (
            <div className="settings-body">
              <div className="settings-heading">
                <SlidersHorizontal size={16} />
                Generation settings
              </div>
              {r.engine === 'depth' && (
                <>
                  <label>
                    Camera motion
                    <select value={r.move} onChange={e => patch({ move: e.target.value as Move | 'auto' })}>
                      <option value="auto">Auto · {moves[camera]}</option>
                      {Object.entries(moves).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Strength{' '}
                    <span className="range-wrap">
                      <input
                        aria-label="Motion strength"
                        type="range"
                        min="1"
                        max="100"
                        value={r.strength}
                        onChange={e => patch({ strength: Number(e.target.value) })}
                      />
                      {r.strength}%
                    </span>
                  </label>
                </>
              )}
              {!hosted && (
                <label>
                  Color look
                  <select value={r.look} onChange={e => patch({ look: e.target.value as Look })}>
                    {Object.entries(looks).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {isVideo && (
                <label>
                  Resolution
                  <select value={r.size} onChange={e => patch({ size: e.target.value as Recipe['size'] })}>
                    <option>720p</option>
                    <option>1080p</option>
                  </select>
                </label>
              )}
              <label>
                Aspect ratio
                <select value={r.ratio} onChange={e => patch({ ratio: e.target.value as Recipe['ratio'] })}>
                  {ratios
                    .filter(a => r.engine !== 'omni' || a !== '1:1')
                    .map(a => (
                      <option key={a}>{a}</option>
                    ))}
                </select>
              </label>
              <p>
                {hosted
                  ? 'This model sends the prompt and selected frames to Google. Generation can incur charges.'
                  : isVideo
                    ? 'Depth Motion estimates scene depth on this device. It reads camera moves from your prompt. Add an end frame for a dissolve.'
                    : 'Use a reference image and a color look. Try “warm”, “cool”, “vivid”, “film” or “black and white”.'}
              </p>
              <button className="secondary full" onClick={() => setPopup(null)}>
                Done
              </button>
            </div>
          )}
        </Popup>
      )}
    </section>
  )
}
