import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowUpFromLine,
  Check,
  FolderOpen,
  Image as ImageIcon,
  Music2,
  Play,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
} from 'lucide-react'
import {
  findBlock,
  findMedia,
  libraryItems,
  newProject,
  patchBlock,
  sampleProject,
  timecode,
  type Clip,
  type Edit,
  type LibraryItem,
  type Media,
  type Notify,
  type Project,
} from './model'
import { deleteProject, listProjects, loadProject, type ProjectInfo } from './storage'
import { IconButton, Modal, MotionMark } from './ui'
import { thumb, urlFor } from './media/assets'
import { Export, type ExportSpec } from './Export'

type AssetsDialog = { type: 'assets'; slot?: number; replace?: string; board?: boolean; music?: boolean }
export type Dialog =
  | { type: 'new' | 'projects' | 'settings' | 'help' | 'empty-export' }
  | { type: 'sequence'; initial?: string }
  | { type: 'rename' | 'profile' | 'edit'; text: string; id?: string }
  | { type: 'watch'; clips: Clip[]; music: boolean; title: string }
  | { type: 'still'; media: Media }
  | { type: 'confirm-cloud'; run: () => void }
  | AssetsDialog
  | ExportSpec
type Props = {
  p: Project
  edit: Edit
  dialog: Dialog
  setDialog: (d: Dialog | null) => void
  notify: Notify
  openProject: (project: Project) => void
  cloud: boolean
  profile: (name: string) => void
  name: string
  job: boolean
  archive: () => void
  selectAsset: (m: LibraryItem) => void
  upload: () => void
  openBoard: () => void
}
function Library({
  dialog: d,
  p,
  selectAsset,
  upload,
  close,
}: { dialog: AssetsDialog; close: () => void } & Pick<Props, 'p' | 'selectAsset' | 'upload'>) {
  const [search, filter] = useState('')
  const kind = d.music ? 'audio' : d.slot !== undefined ? 'image' : findBlock(p, d.replace)?.kind
  const [tab, setTab] = useState(kind || 'all')
  const media = libraryItems(p).filter(
    m =>
      (tab === 'all' || m.kind === tab) &&
      m.name.toLowerCase().includes(search.toLowerCase()) &&
      (!d.board || m.kind !== 'audio'),
  )
  const title = d.music
    ? 'Choose soundtrack'
    : d.slot === 0
      ? 'Choose a start frame'
      : d.slot === 1
        ? 'Choose an end frame'
        : d.replace
          ? 'Choose media'
          : d.board
            ? 'Add a shot'
            : 'Asset library'
  return (
    <Modal title={title} close={close} className="library-modal">
      <div className="library-search">
        <label>
          <Search size={16} />
          <input
            placeholder="Search assets"
            aria-label="Search assets"
            value={search}
            onChange={e => filter(e.target.value)}
          />
        </label>
        <button className="secondary" onClick={upload}>
          <ArrowUpFromLine />
          Upload
        </button>
      </div>
      {!kind && (
        <div className="library-tabs">
          {['all', 'image', 'video', ...(d.board ? [] : ['audio'])].map(key => (
            <button className={tab === key ? 'selected' : ''} key={key} onClick={() => setTab(key)}>
              {
                (
                  { all: 'All assets', image: 'Images', video: 'Videos', audio: 'Audio' } as Record<
                    string,
                    string
                  >
                )[key]
              }
            </button>
          ))}
        </div>
      )}
      <div className="asset-grid">
        {media.map(m => (
          <div className="asset" key={m.id}>
            <button onClick={() => selectAsset(m)} title={m.name}>
              <span className="asset-photo">
                {m.kind === 'audio' ? (
                  <Music2 />
                ) : (
                  <img alt="" src={thumb(m.take ? findMedia(p, m.take.end || m.take.asset) : m)} />
                )}
                {m.kind === 'video' && <Play size={20} fill="white" />}
                {m.seconds && <small>{timecode(m.seconds)}</small>}
                <span className="choose-icon">
                  <Plus size={18} />
                </span>
              </span>
              <span className="asset-name">{m.name}</span>
            </button>
            {m.kind === 'audio' && <audio controls preload="none" src={urlFor(m)} />}
          </div>
        ))}
      </div>
      {!media.length && (
        <div className="library-none">
          <ImageIcon size={30} />
          <p>{search ? 'No matching assets.' : 'Upload media to add it here.'}</p>
        </div>
      )}
      {d.slot !== undefined && (
        <p>
          Use a still from the library or upload a new image. Depth Motion uses one frame for a camera move, or
          two for a dissolve.
        </p>
      )}
    </Modal>
  )
}
function Projects({
  p,
  openProject,
  notify,
  close,
  create,
}: Pick<Props, 'p' | 'openProject' | 'notify'> & { close: () => void; create: () => void }) {
  const [projects, setProjects] = useState<ProjectInfo[]>()
  const [remove, setRemove] = useState('')
  const [error, fail] = useState(false)
  useEffect(() => {
    void listProjects()
      .then(setProjects)
      .catch(() => fail(true))
  }, [])
  async function load(id: string) {
    try {
      if (id === p.id) return close()
      const next = await loadProject(id)
      if (!next) throw Error()
      openProject(next)
    } catch {
      notify('Could not open that project on this device.')
    }
  }
  async function discard(id: string) {
    try {
      await deleteProject(id)
      setProjects(items => items?.filter(x => x.id !== id))
      setRemove('')
    } catch {
      notify('Could not remove this project.')
    }
  }
  return (
    <Modal title="Projects" close={close} className="project-modal">
      <p>Saved in this browser. Use a project file to move between devices.</p>
      <div className="project-list">
        {projects?.map(info => (
          <div className="project-row" key={info.id}>
            <button className="row-name" onClick={() => load(info.id)}>
              <FolderOpen size={21} />
              <span>
                <strong>{info.name}</strong>
                <small>
                  {info.count} nodes · {new Date(info.updated).toLocaleDateString()}
                </small>
              </span>
            </button>
            {info.id === p.id ? (
              <Check size={17} />
            ) : remove === info.id ? (
              <div>
                <button className="plain" onClick={() => setRemove('')}>
                  Cancel
                </button>
                <button className="plain danger" onClick={() => discard(info.id)}>
                  Delete
                </button>
              </div>
            ) : (
              <IconButton label={'Delete ' + info.name} onClick={() => setRemove(info.id)}>
                <Trash2 />
              </IconButton>
            )}
          </div>
        ))}
        {error && <p className="error">Browser storage unavailable. Save a project file to keep your work.</p>}
      </div>
      <div className="modal-actions">
        <button className="secondary" onClick={() => openProject(sampleProject())}>
          Open fresh sample
        </button>
        <button className="primary" onClick={create}>
          <Plus />
          New project
        </button>
      </div>
    </Modal>
  )
}
const tips = [
  ['Add a node', 'Double-click canvas'],
  ['Build a shot list', 'S'],
  ['Select or pan', 'V / H'],
  ['Add text, image or video', 'T / I / M'],
  ['Open library or upload', 'L / U'],
  ['Select several nodes', 'Shift + drag'],
  ['Duplicate selection', 'Ctrl / ⌘ D'],
  ['Undo or redo', 'Ctrl / ⌘ Z or ⇧ Z'],
  ['Fit or reset zoom', 'F / 0'],
  ['Generate', 'Ctrl / ⌘ Enter'],
  ['Save project file', 'Ctrl / ⌘ S'],
]

export function Dialogs({
  p,
  edit,
  dialog: d,
  setDialog,
  openProject,
  notify,
  profile,
  cloud,
  archive,
  upload,
  selectAsset,
  openBoard,
}: Props) {
  const [text, setText] = useState('text' in d ? d.text : '')
  const close = () => setDialog(null)
  if (d.type === 'assets') return <Library {...{ dialog: d, p, selectAsset, upload, close }} />
  if (d.type === 'projects')
    return <Projects {...{ p, openProject, notify, close }} create={() => setDialog({ type: 'new' })} />
  if (d.type === 'export') return <Export p={p} spec={d} close={close} archive={archive} />
  if (d.type === 'still')
    return (
      <Modal title={d.media.name} close={close} className="preview-modal">
        <img src={urlFor(d.media)} alt={d.media.name} />
      </Modal>
    )
  if (d.type === 'settings')
    return (
      <Modal title="Model settings" close={close} className="model-settings">
        <div className="provider-head">
          <MotionMark />
          On this device<span className="status-badge">Ready</span>
        </div>
        <p>
          <strong>Depth Motion</strong> uses a local depth model to move a camera through a still image.
          Describe a push, pull, pan, rise or orbit. A second image adds a dissolve. It cannot invent new
          objects or animate a person.
        </p>
        <p>
          <strong>Color Studio</strong> crops a reference and applies a color look. Your files stay in this
          browser with both local tools.
        </p>
        <div className="provider-head">
          <Sparkles size={17} />
          Google AI
          <span className={'status-badge' + (cloud ? '' : ' inactive')}>
            {cloud ? 'Configured' : 'Setup required'}
          </span>
        </div>
        <p>
          Choose <strong>Omni Flash</strong> for generated video with sound, or <strong>Nano Banana 3</strong>{' '}
          for images. These models send your prompt and selected frames to Google and may incur charges.
        </p>
        {!cloud && (
          <p>
            To connect, set <code>GEMINI_API_KEY</code> in the project’s local <code>.env</code> file, run{' '}
            <code>npm start</code> and open the address it prints. The standalone HTML keeps cloud generation
            off.
          </p>
        )}
        <div className="modal-actions">
          <button className="primary" onClick={close}>
            Done
          </button>
        </div>
      </Modal>
    )
  if (d.type === 'confirm-cloud')
    return (
      <Modal title="Generate with Google AI?" close={close}>
        <p>
          This sends your prompt and selected reference images to Google. Charges may apply to your API account,
          even if you cancel after submission.
        </p>
        <div className="modal-actions">
          <button className="secondary" onClick={close}>
            Cancel
          </button>
          <button className="primary" onClick={d.run}>
            <Sparkles />
            Generate
          </button>
        </div>
      </Modal>
    )
  if (d.type === 'empty-export')
    return (
      <Modal title="Export project" close={close}>
        <p>Add a video or a storyboard shot to render a film. You can also save your editable project now.</p>
        <div className="modal-actions">
          <button className="secondary" onClick={archive}>
            Save project file
          </button>
          <button className="primary" onClick={openBoard}>
            Open storyboard
          </button>
        </div>
      </Modal>
    )
  if (d.type === 'help')
    return (
      <Modal title="Help and shortcuts" close={close}>
        <p>
          Drag an output dot onto another node to connect it. Click a connection to unlink it. To start a video,
          select an image, describe the camera move, then choose Generate.
        </p>
        <div className="key-list">
          {tips.map(([title, key]) => (
            <div key={key}>
              {title}
              <kbd>{key}</kbd>
            </div>
          ))}
        </div>
        <button className="secondary full" onClick={() => setDialog({ type: 'settings' })}>
          <Settings2 />
          About the models
        </button>
      </Modal>
    )
  if (d.type === 'new' || d.type === 'profile' || d.type === 'rename' || d.type === 'edit') {
    const title =
      d.type === 'new'
        ? 'New project'
        : d.type === 'profile'
          ? 'Edit display name'
          : d.type === 'edit'
            ? 'Edit prompt'
            : 'id' in d && d.id
              ? 'Rename node'
              : 'Rename project'
    function apply() {
      const value = text.trim()
      if (d.type === 'new') {
        openProject(newProject(value || undefined))
        return
      } else if (d.type === 'profile') profile(value)
      else if (d.type === 'edit' && d.id) edit(p => patchBlock(p, d.id!, { text }))
      else if (d.type === 'rename')
        edit(p => (d.id ? patchBlock(p, d.id, { title: value }) : { ...p, name: value }))
      close()
    }
    return (
      <Modal title={title} close={close}>
        <form
          onSubmit={e => {
            e.preventDefault()
            apply()
          }}
        >
          {d.type === 'edit' ? (
            <textarea
              autoFocus
              aria-label="Edit text"
              maxLength={3000}
              className="input"
              value={text}
              onChange={e => setText(e.target.value)}
            />
          ) : (
            <input
              type="text"
              aria-label={title}
              autoFocus
              onFocus={e => e.target.select()}
              maxLength={80}
              placeholder={d.type === 'new' ? 'Untitled project' : 'Name'}
              value={text}
              onChange={e => setText(e.target.value)}
            />
          )}
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={close}>
              Cancel
            </button>
            <button
              className="primary"
              type="submit"
              disabled={d.type !== 'edit' && d.type !== 'new' && !text.trim()}
            >
              {d.type === 'new' ? 'Create project' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
    )
  }
  return null
}
Dialogs.Watch = function Watch({
  dialog,
  children,
  close,
}: {
  dialog: Extract<Dialog, { type: 'watch' }>
  children: ReactNode
  close: () => void
}) {
  return (
    <Modal title={dialog.title} close={close} className="preview-modal">
      {children}
    </Modal>
  )
}
