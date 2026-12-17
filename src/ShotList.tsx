import { useEffect, useRef, useState } from 'react'
import { ArrowUpFromLine, Clapperboard, LoaderCircle, Plus } from 'lucide-react'
import { duration, inferMove, moves, timecode, type Media, type Project } from './model'
import { depthUrl, importMedia, releaseBlobs, thumb } from './media/assets'
import { estimateDepth } from './media/generate'
import { createSequence, example, readDirections, type Direction } from './sequence'
import { Modal } from './ui'

type Props = {
  project: Project
  initial?: string
  close: () => void
  commit: (sequence: ReturnType<typeof createSequence>) => void
}
export function ShotList({ project, initial, commit, close }: Props) {
  const [script, write] = useState(initial || '')
  const [added, store] = useState<Media[]>([])
  const [chosen, choose] = useState<Record<number, string>>({})
  const [busy, progress] = useState('')
  const [error, fail] = useState('')
  const stop = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const library = [
    ...added,
    ...project.media.filter(m => m.file && m.kind === 'image').reverse(),
    ...project.media.filter(m => !m.file && m.kind === 'image'),
  ]
  let warning = ''
  let lines: Direction[] = []
  try {
    lines = readDirections(script)
  } catch (err) {
    warning = (err as Error).message
  }
  const plans = library.length
    ? lines.map((line, i) => ({
        ...line,
        image: library.find(m => m.id === chosen[i]) || library[i % library.length],
      }))
    : []
  const count = plans.length
  const time = timecode(plans.reduce((sum, s) => sum + s.seconds, 0))
  const label = count === 1 ? '1 shot' : count + ' shots'
  useEffect(() => () => stop.current?.abort(), [])
  async function addFiles(files: File[]) {
    const controller = new AbortController()
    stop.current = controller
    fail('')
    progress('Loading images')
    try {
      const images: Media[] = []
      for (const file of files) {
        if (!file.type.startsWith('image/')) throw new Error('Choose a still image for each shot.')
        images.push(await importMedia(file, file.name))
        controller.signal.throwIfAborted()
      }
      store([...added, ...images])
    } catch (err) {
      if (!controller.signal.aborted) fail((err as Error).message)
    } finally {
      progress('')
      stop.current = null
    }
  }
  async function build() {
    if (!count || busy) return
    fail('')
    const controller = new AbortController()
    stop.current = controller
    progress('Preparing shots')
    try {
      const sources = new Set(
        plans.filter(row => inferMove(row.prompt) !== 'still' && !depthUrl(row.image)).map(row => row.image),
      )
      const maps = await estimateDepth([...sources], progress, controller.signal)
      controller.signal.throwIfAborted()
      commit(createSequence(project, plans, added, maps))
    } catch (err) {
      if (!controller.signal.aborted) fail((err as Error).message)
    } finally {
      progress('')
      stop.current = null
    }
  }
  return (
    <Modal
      title="Build a shot list"
      className="sequence-modal"
      close={() => {
        releaseBlobs(added)
        close()
      }}
      locked={!!busy}
    >
      <p>
        Write one camera direction per line. Start with a duration like 3s, or leave it out for five seconds.
        Depth Motion animates the image you choose for each shot on this device.
      </p>
      <div className="sequence-label">
        <label htmlFor="directions">Shot directions</label>
        {!script.trim() && (
          <button disabled={!!busy} onClick={() => write(example)}>
            Use example
          </button>
        )}
      </div>
      <textarea
        id="directions"
        className="input"
        value={script}
        disabled={!!busy}
        placeholder={example}
        onChange={e => {
          fail('')
          write(e.target.value)
        }}
      />
      <div className="sequence-label">
        <span>{count ? label + '  ·  ' + time : 'Source images'}</span>
        <button disabled={!!busy} onClick={() => input.current?.click()}>
          <ArrowUpFromLine size={14} />
          Add images
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={e => {
            if (e.target.files?.length) void addFiles([...e.target.files])
            e.target.value = ''
          }}
        />
      </div>
      <div className="sequence-items">
        {!count && (
          <div className="sequence-rail">
            {library.slice(0, 6).map(image => (
              <img key={image.id} src={thumb(image)} alt={image.name} />
            ))}
          </div>
        )}
        {plans.map(({ prompt, seconds, image }, index) => (
          <div className="sequence-shot" key={index}>
            <span>{String(index + 1).padStart(2, '0')}</span>
            <img alt="" src={thumb(image)} />
            <div>
              <strong title={prompt}>{prompt}</strong>
              <small>
                {moves[inferMove(prompt)]} · {seconds}s
              </small>
            </div>
            <select
              aria-label={'Image for shot ' + (index + 1)}
              disabled={!!busy}
              value={image.id}
              onChange={e => choose({ ...chosen, [index]: e.target.value })}
            >
              {library.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {(!library.length || warning || error) && (
        <p className="error" role="alert">
          {warning || error || 'Add at least one still image.'}
        </p>
      )}
      <div className="modal-actions">
        {busy ? (
          <>
            <span role="status">
              <LoaderCircle size={15} className="spin" />
              {busy}
            </span>
            <button className="secondary" onClick={() => stop.current?.abort()}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <span>
              {project.board.length
                ? 'Adds to your ' + timecode(duration(project.board)) + ' cut'
                : 'New storyboard'}{' '}
              · {project.ratio}
            </span>
            <button className="primary" disabled={!count} onClick={build}>
              {count ? <Clapperboard /> : <Plus />}
              {count ? 'Create ' + label : 'Create shots'}
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
