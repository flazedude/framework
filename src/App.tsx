import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  CircleAlert,
  CheckCheck,
  Download,
  Loader2,
  PanelsTopLeft,
  Play,
  Redo2,
  Undo2,
  Workflow,
  X,
} from 'lucide-react'
import Graph from './Graph'
import Composer, { type Job } from './Composer'
import { Board } from './Board'
import { ShotList } from './ShotList'
import { offline, configured, readConnections, providerOf, currentAccount } from './connections'
import { Connections, WebPlan } from './ModelSettings'
import { Player } from './Player'
import { Brand, IconButton, Modal } from './ui'
import { Menus } from './Menus'
import { Dialogs, type Dialog } from './Dialogs'
import { useProject, copyProject } from './storage'
import { download, plainName } from './media/files'
import { importMedia, releaseBlobs, urlFor } from './media/assets'
import { run, saveFrame } from './media/generate'
import { saveArchive } from './archive'
import {
  appendTake,
  arrange,
  blockWidth,
  connect,
  currentTake,
  findBlock,
  findMedia,
  freePosition,
  isCloud,
  isImage,
  makeClip,
  makeId,
  patchBlock,
  patchDraft,
  poster,
  removeBlocks,
  resolveRecipe,
  syncBoard,
  type Block,
  type Clip,
  type Kind,
  type LibraryItem,
  type Media,
  type Position,
  type Project,
  type Recipe,
} from './model'
import type { BlockAction, BoardAPI, Menu } from './actions'

const editable = (element: EventTarget | null) =>
  element instanceof HTMLElement && (element.matches('textarea,input,select') || element.isContentEditable)
type Picker = { slot?: number; replace?: string; position?: Position; board?: boolean; music?: boolean }
function fromMedia(m: LibraryItem): Block {
  const title = m.name.replace(/\.[A-Za-z0-9]{2,5}$/, '')
  const shared = { id: makeId(), title, x: 0, y: 0, aspect: m.aspect }
  const take = m.take ? { ...m.take, id: makeId(), source: undefined } : undefined
  return m.kind === 'video'
    ? {
        ...shared,
        kind: 'video',
        takes: [take ?? makeClip(title, m.id, { move: 'still', seconds: m.seconds ?? 5 })],
      }
    : { ...shared, kind: 'image', asset: m.id }
}
export default function App({ initial }: { initial: Project }) {
  const { project: p, edit, undo, redo, canUndo, canRedo, status, open } = useProject(initial)
  const [view, setView] = useState<'canvas' | 'board'>('canvas')
  const [hand, setHand] = useState(false)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [chosen, select] = useState<string[]>(() => (findBlock(initial, 'reveal') ? ['reveal'] : []))
  const active = chosen.filter(id => !!findBlock(p, id))
  const block = active.length === 1 ? findBlock(p, active[0]) : undefined
  const [cloud, setCloud] = useState(offline)
  const [job, setJob] = useState<Job | null>(null)
  const [shotId, setShotId] = useState<string | undefined>()
  const [autoPlay, setAutoPlay] = useState<string>()
  const [notice, setNotice] = useState('')
  const toastTimer = useRef<number>(0)
  const notify = useCallback((text: string) => {
    clearTimeout(toastTimer.current)
    setNotice(text)
    toastTimer.current = window.setTimeout(() => setNotice(''), 3800)
  }, [])
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('framework-name') || 'Alex'
    } catch {
      return 'Alex'
    }
  })
  function profile(value: string) {
    try {
      localStorage.setItem('framework-name', value)
    } catch {
      notify('Name changed for this session only')
    }
    setName(value)
  }
  const graph = useRef<BoardAPI | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const archiveInput = useRef<HTMLInputElement>(null)
  const pick = useRef<Picker>({})
  const r = resolveRecipe(p, block, cloud)
  const patch = (changes: Partial<Recipe>) =>
    edit(
      p => patchDraft(p, block?.id, changes),
      'recipe-' + (block?.id || 'canvas') + '-' + Object.keys(changes).join(),
    )
  useEffect(() => {
    if (dialog || view !== 'canvas' || currentTake(block)?.id !== autoPlay) setAutoPlay(undefined)
  }, [block, dialog, view, autoPlay])
  const current = useRef(p)
  current.current = p
  useEffect(() => {
    document.title = p.name + ' — FrameWork'
  }, [p.name])
  useEffect(() => {
    void readConnections()
      .then(setCloud)
      .catch(() => notify('Could not load your model settings.'))
    const nativeSettings = () => {
      if (!document.querySelector('[role=dialog]')) {
        setMenu(null)
        setDialog({ type: 'settings' })
      }
    }
    window.addEventListener('framework-settings', nativeSettings)
    return () => window.removeEventListener('framework-settings', nativeSettings)
  }, [])
  function openProject(project: Project) {
    if (job) {
      notify('Finish or cancel the current generation first.')
      return
    }
    open(project)
    select(findBlock(project, 'reveal') ? ['reveal'] : [])
    setView('canvas')
    setDialog(null)
    setMenu(null)
    setHand(false)
    setShotId(undefined)
    releaseBlobs()
  }
  function reveal(b: Block) {
    setView('canvas')
    select([b.id])
    requestAnimationFrame(() => graph.current?.reveal(b))
  }
  function locate(b: Block, near?: Position, source?: Block, blocks = p.blocks) {
    const at = graph.current?.center() || { x: 0, y: 0 }
    const ideal =
      near ??
      (source
        ? { x: source.x + blockWidth(source) + 106, y: source.y }
        : { x: at.x - blockWidth(b) / 2, y: at.y - 105 })
    return { ...b, ...freePosition(blocks, ideal, b) }
  }
  function add(kind: Kind, near?: Position, source?: string, assetId?: string) {
    const asset = findMedia(p, assetId)
    const title = { image: 'Image', video: 'Video', text: 'Text prompt' }[kind]
    const b = locate(
      asset
        ? fromMedia(asset)
        : { id: makeId(), title, x: 0, y: 0, kind, text: kind === 'text' ? '' : undefined },
      near,
      findBlock(p, source),
    )
    edit(p => {
      const next = { ...p, blocks: [...p.blocks, b] }
      return source ? connect(next, source, b.id) : next
    })
    setHand(false)
    reveal(b)
  }
  function openAssets(options: Picker = {}) {
    pick.current = options
    setDialog({ type: 'assets', ...options })
  }
  function upload(options: Picker = {}) {
    pick.current = options
    const el = fileInput.current!
    const target = findBlock(p, options.replace)
    el.accept = options.music
      ? 'audio/*'
      : options.slot !== undefined || target?.kind === 'image'
        ? 'image/*'
        : target?.kind === 'video'
          ? 'video/*'
          : 'image/*,video/*,audio/*'
    el.multiple = !options.music && options.slot === undefined && !target
    el.value = ''
    el.click()
  }
  const showBoard = (id?: string) => {
    setShotId(id)
    setView('board')
    setDialog(null)
  }
  function placeMedia(media: LibraryItem[], options: Picker) {
    if (!media.length) return
    const existing = current.current
    const fresh = media.filter(m => !m.take && !findMedia(existing, m.id))
    const { slot, replace, board, music, position } = options
    const first = media[0]
    const target = findBlock(existing, replace)
    const addMedia = (p: Project) => (fresh.length ? { ...p, media: [...p.media, ...fresh] } : p)
    setDialog(null)
    if (slot !== undefined) {
      if (first.kind !== 'image') {
        notify('Choose a still image for this frame.')
        return
      }
      const frames = r.frames.slice()
      frames[slot] = first.id
      edit(p => patchDraft(addMedia(p), block?.id, { frames: frames.filter(Boolean) }))
      return
    }
    if (target) {
      if (first.kind !== target.kind) {
        notify('Choose a matching ' + target.kind + ' file.')
        return
      }
      const change =
        first.kind === 'image'
          ? { ...target, asset: first.id, aspect: first.aspect, draft: undefined }
          : appendTake({ ...target, aspect: first.aspect, draft: undefined }, currentTake(fromMedia(first))!)
      edit(p => syncBoard(patchBlock(addMedia(p), target.id, change), change))
      reveal(target)
      return
    }
    const score = media.find(m => m.kind === 'audio')
    const visual = media.filter(m => m.kind !== 'audio')
    const blocks: Block[] = []
    const shots: Clip[] = []
    for (const m of visual) {
      const b = fromMedia(m)
      if (board) shots.push(currentTake(b) || makeClip(b.title, m.id))
      else blocks.push(locate(b, position, undefined, [...existing.blocks, ...blocks]))
    }
    edit(p => ({
      ...addMedia(p),
      music: score ? { asset: score.id, volume: 0.72 } : p.music,
      blocks: [...p.blocks, ...blocks],
      board: [...p.board, ...shots],
    }))
    if (blocks.length === 1) reveal(blocks[0])
    if (blocks.length > 1) {
      select(blocks.map(b => b.id))
      setView('canvas')
      requestAnimationFrame(() => graph.current?.frame([...existing.blocks, ...blocks]))
    }
    if (board || music) showBoard(shots[0]?.id)
    if (score) notify('Soundtrack added to the storyboard')
  }
  async function files(input: File[], options: Picker = {}) {
    const list: Media[] = []
    for (const f of input) {
      try {
        list.push(await importMedia(f, f.name))
      } catch (err) {
        notify((err as Error).message)
      }
    }
    if (current.current.id === p.id) placeMedia(list, options)
  }
  function remove(ids: string[]) {
    edit(p => removeBlocks(p, ids))
    select([])
    notify(ids.length === 1 ? 'Node deleted' : 'Nodes deleted')
  }
  function duplicate(ids: string[]) {
    const map = new Map(ids.map(id => [id, makeId()]))
    const copies = p.blocks
      .filter(b => ids.includes(b.id))
      .map(b => ({ ...b, id: map.get(b.id)!, title: b.title + ' copy', x: b.x + 42, y: b.y + 60 }))
    const links = p.links
      .filter(l => map.has(l.target))
      .map(l => ({ source: map.get(l.source) || l.source, target: map.get(l.target)! }))
    edit(p => ({ ...p, blocks: [...p.blocks, ...copies], links: [...p.links, ...links] }))
    select(copies.map(b => b.id))
    if (copies.length === 1) reveal(copies[0])
  }
  function putOnBoard(b: Block) {
    const existing = p.board.find(c => c.source === b.id)
    if (existing) {
      showBoard(existing.id)
      return
    }
    const take = currentTake(b)
    if (!b.asset && !take) return
    const shot: Clip = { ...(take ?? makeClip(b.title, b.asset!)), id: makeId(), source: b.id }
    edit(p => ({ ...p, board: [...p.board, shot] }))
    notify('Added to storyboard')
  }
  function action(op: BlockAction, id: string) {
    const b = findBlock(p, id)
    if (!b) return
    const m = findMedia(p, poster(b)),
      take = currentTake(b)
    switch (op) {
      case 'delete':
        remove(active.includes(id) ? active : [id])
        break
      case 'duplicate':
        duplicate(active.includes(id) ? active : [id])
        break
      case 'replace':
        openAssets({ replace: id })
        break
      case 'rename':
        setDialog({ type: 'rename', id, text: b.title })
        break
      case 'board':
        putOnBoard(b)
        break
      case 'expand':
        if (take) setDialog({ type: 'watch', clips: [take], title: b.title, music: false })
        else if (m) setDialog({ type: 'still', media: m })
        break
      case 'copy':
        if (!navigator.clipboard) {
          notify('Clipboard unavailable. Select the prompt to copy it.')
          break
        }
        void navigator.clipboard
          .writeText(b.text || '')
          .then(() => notify('Prompt copied'))
          .catch(() => notify('Clipboard access unavailable'))
        break
      case 'edit':
        setDialog({ type: 'edit', id, text: b.text ?? '' })
        break
      case 'download':
        if (take) setDialog({ type: 'export', clips: [take], name: b.title, single: true })
        else if (m)
          void (async () => {
            const file = m.file || (await (await fetch(urlFor(m)!)).blob())
            download(file, plainName(b.title) + '.' + file.type.split('/')[1])
          })().catch(() => notify('Image download failed'))
        break
      case 'extract':
        if (!take) break
        void saveFrame(p, take)
          .then(frame => {
            if (current.current.id === p.id)
              placeMedia([frame], { position: { x: b.x + blockWidth(b) + 96, y: b.y } })
          })
          .catch(err => notify(err.message))
        break
      case 'animate':
        add('video', undefined, id)
        break
      case 'reference':
        add('image', undefined, id)
        break
      case 'generate':
        reveal(b)
        requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.direction')?.focus())
        break
    }
  }
  function submit() {
    if (job) return
    if (isCloud(r.engine)) {
      const provider = providerOf(r.engine)
      if (provider === 'local') return
      if (!configured(cloud, r.engine)) {
        setDialog({ type: 'settings', provider })
        return
      }
      if (!r.prompt.trim()) {
        notify('Describe what to generate.')
        document.querySelector<HTMLTextAreaElement>('.direction')?.focus()
        return
      }
      if (r.engine === 'runway' && r.prompt.length > 1000) {
        notify('Shorten this Runway prompt to 1,000 characters.')
        return
      }
      setDialog({ type: 'confirm-cloud', run: generate, provider, recipe: r })
    } else if (!r.frames[0]) {
      openAssets({ slot: 0 })
    } else void generate()
  }
  async function generate() {
    const controller = new AbortController()
    const cancel = () => controller.abort()
    setDialog(null)
    const progress = (label: string) => setJob({ label, cancel })
    progress('Preparing')
    try {
      const result = await run(p, r, progress, controller.signal)
      if (controller.signal.aborted) return
      const latest = current.current
      const selected = findBlock(latest, block?.id)
      const image = isImage(r.engine)
      const update =
        selected &&
        ((image && selected.kind === 'image' && !selected.asset) || (!image && selected.kind === 'video'))
      const b = update
        ? selected
        : locate(
            { kind: image ? 'image' : 'video', title: image ? 'Keyframe' : 'Video', x: 0, y: 0, id: makeId() },
            undefined,
            selected,
            latest.blocks,
          )
      const generated = result.take
        ? appendTake(b, result.take)
        : { ...b, asset: result.asset, aspect: result.media?.aspect, draft: undefined }
      edit(previous => {
        if (previous.id !== p.id) return previous
        const media = previous.media.map(m => (result.maps[m.id] ? { ...m, depth: result.maps[m.id] } : m))
        if (result.media) media.push(result.media)
        const board =
          previous.board.length === 0 && result.take
            ? [{ ...result.take, id: makeId(), source: b.id }]
            : previous.board
        let next: Project = {
          ...previous,
          media,
          board,
          ratio: previous.board.length ? previous.ratio : r.ratio,
          blocks: update
            ? previous.blocks.map(old => (old.id === b.id ? generated : old))
            : [...previous.blocks, generated],
        }
        if (selected && !update && selected.kind !== 'video') {
          const origin =
            selected.kind === 'text' || selected.asset === r.frames[0]
              ? selected
              : previous.blocks.find(b => b.kind === 'image' && b.asset && b.asset === r.frames[0])
          if (origin) next = connect(next, origin.id, generated.id)
        }
        return syncBoard(next, generated)
      })
      reveal(generated)
      setAutoPlay(result.take?.id)
      notify(image ? 'Image ready' : update ? 'New take ready' : 'Video ready')
    } catch (err) {
      notify(controller.signal.aborted ? 'Generation cancelled' : (err as Error).message)
    } finally {
      setJob(null)
    }
  }
  function composeBoard() {
    if (p.board.length) return p.board
    const selected = view === 'canvas' ? currentTake(block) : undefined
    return selected ? [selected] : []
  }
  function preview() {
    const clips = composeBoard()
    if (!clips.length) {
      notify('Add a shot to the storyboard to preview the film.')
      return
    }
    setDialog({ type: 'watch', clips, title: p.name, music: true })
  }
  function exportVideo() {
    const clips = composeBoard()
    if (!clips.length) {
      setDialog({ type: 'empty-export' })
      return
    }
    setDialog({ type: 'export', clips, name: p.name, single: false })
  }
  function layout() {
    const next = arrange(p)
    edit(() => next)
    requestAnimationFrame(() => graph.current?.frame(next.blocks))
  }
  function archive() {
    void saveArchive(p).catch(err => notify(err.message))
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (editable(e.target) || dialog || menu) return
      const cmd = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (cmd && k === 's') {
        e.preventDefault()
        archive()
        return
      }
      if (cmd && k === 'z') {
        e.preventDefault()
        e.shiftKey ? redo() : undo()
        return
      }
      if (cmd && k === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (k === '?') {
        e.preventDefault()
        setDialog({ type: 'help' })
        return
      }
      if (view !== 'canvas') return
      if (cmd && k === 'a') {
        e.preventDefault()
        select(p.blocks.map(b => b.id))
        return
      }
      if (cmd && k === 'd' && active.length) {
        e.preventDefault()
        duplicate(active)
        return
      }
      if (cmd) return
      if ((k === 'delete' || k === 'backspace') && active.length) {
        e.preventDefault()
        remove(active)
        return
      }
      if (k === 'escape') {
        select([])
        setHand(false)
      }
      if (k === 'v' || k === 'h') setHand(k === 'h')
      if (k === 't' || k === 'i' || k === 'm') add(k === 't' ? 'text' : k === 'i' ? 'image' : 'video')
      if (k === 's') setDialog({ type: 'sequence' })
      if (k === 'u') upload()
      if (k === 'l') openAssets()
      if (k === 'f') graph.current?.frame()
      if (k === '0') graph.current?.zoom(1)
    }
    function paste(e: ClipboardEvent) {
      if (dialog || editable(e.target)) return
      const media = Array.from(e.clipboardData?.files || [])
      if (media.length) {
        e.preventDefault()
        void files(media, { board: view === 'board' })
      }
    }
    document.addEventListener('keydown', key)
    document.addEventListener('paste', paste)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('paste', paste)
    }
  })
  const help = () => setDialog({ type: 'help' })
  const settings = () => setDialog({ type: 'settings' })
  const saveStatus =
    status === 'error'
      ? 'Storage unavailable. Save a project file.'
      : status === 'saving'
        ? 'Saving…'
        : 'Saved on this device'
  return (
    <main className="studio">
      <header className="topbar">
        <div className="project-title">
          <button className="brand" aria-label="Projects" onClick={() => setDialog({ type: 'projects' })}>
            <Brand />
            <span>FrameWork</span>
          </button>
          <i className="slash" />
          <button
            className="project-button"
            aria-label="Project menu"
            onClick={e => {
              const a = e.currentTarget.getBoundingClientRect()
              setMenu({ type: 'project', anchor: { x: a.x, y: a.y, bottom: a.bottom } })
            }}
          >
            <span>{p.name}</span>
            <ChevronDown size={15} />
          </button>
          <button
            className={'save-state ' + status}
            aria-label={saveStatus}
            title={saveStatus}
            onClick={() => notify(saveStatus)}
          >
            {status === 'error' ? (
              <CircleAlert />
            ) : status === 'saving' ? (
              <Loader2 className="spin" />
            ) : (
              <CheckCheck />
            )}
          </button>
        </div>
        <nav className="mode-tabs" aria-label="Workspace">
          <button
            aria-label="Canvas"
            aria-pressed={view === 'canvas'}
            className={view === 'canvas' ? 'current' : ''}
            onClick={() => setView('canvas')}
          >
            <Workflow />
            <span>Canvas</span>
          </button>
          <button
            aria-label="Storyboard"
            aria-pressed={view === 'board'}
            className={view === 'board' ? 'current' : ''}
            onClick={() => showBoard()}
          >
            <PanelsTopLeft />
            <span>Storyboard</span>
          </button>
        </nav>
        <div className="top-actions">
          <div className="history">
            <IconButton label="Undo" hint="Undo   ⌘ Z" side="bottom" onClick={undo} disabled={!canUndo}>
              <Undo2 />
            </IconButton>
            <IconButton label="Redo" hint="Redo   ⇧ ⌘ Z" side="bottom" onClick={redo} disabled={!canRedo}>
              <Redo2 />
            </IconButton>
          </div>
          <span className="vline" />
          <button className="secondary preview-button" aria-label="Preview" onClick={preview}>
            <Play />
            <span>Preview</span>
          </button>
          <button className="primary export-button" aria-label="Export" onClick={exportVideo}>
            <Download />
            <span>Export</span>
          </button>
          <button
            className="avatar"
            aria-label="Workspace settings"
            onClick={e => {
              const a = e.currentTarget.getBoundingClientRect()
              setMenu({ type: 'settings', anchor: { x: a.x, y: a.y, bottom: a.bottom, right: a.right } })
            }}
          >
            {name[0].toUpperCase()}
          </button>
        </div>
      </header>
      {view === 'canvas' ? (
        <div className="canvas-layout">
          <Graph
            key={p.id}
            {...{ p, edit, active, select, notify, action, hand, setHand, add, help, autoPlay }}
            paused={!!dialog}
            api={graph}
            menu={setMenu}
            openAssets={() => openAssets()}
            upload={() => upload()}
            sequence={() => setDialog({ type: 'sequence' })}
            arrange={layout}
            files={(filesToAdd, position) => void files(filesToAdd, { position })}
          />
          <Composer
            {...{ p, patch, job, submit, cloud, settings }}
            recipe={r}
            web={() => setDialog({ type: 'web-plan' })}
            pick={slot => openAssets({ slot })}
            upload={slot => upload({ slot })}
          />
        </div>
      ) : (
        <Board
          {...{ p, edit, notify, shotId, reveal }}
          add={() => openAssets({ board: true })}
          sound={() => openAssets({ music: true })}
          upload={() => upload({ board: true })}
          back={() => setView('canvas')}
        />
      )}
      {menu && (
        <Menus
          {...{
            p,
            edit,
            menu,
            action,
            add,
            profile: name,
            help,
            settings,
            archive,
            undo,
            redo,
            canUndo,
            canRedo,
          }}
          close={() => setMenu(null)}
          graph={graph.current}
          dialog={setDialog}
          upload={() => upload()}
          assets={() => openAssets()}
          load={() => archiveInput.current?.click()}
          duplicate={() => openProject(copyProject(p, p.name + ' copy'))}
          arrange={layout}
        />
      )}
      {dialog?.type === 'settings' ? (
        <Connections
          cloud={cloud}
          update={setCloud}
          page={dialog.page}
          provider={dialog.provider}
          close={() => setDialog(null)}
          openWeb={() => setDialog({ type: 'web-plan' })}
          openPlanner={() => setDialog({ type: 'sequence', plan: true, initial: r.prompt })}
        />
      ) : dialog?.type === 'web-plan' ? (
        <WebPlan p={p} recipe={r} close={() => setDialog(null)} upload={() => upload()} />
      ) : dialog?.type === 'sequence' ? (
        job ? (
          <Modal title="Generation in progress" close={() => setDialog(null)}>
            <p>Finish or cancel the current generation to build a shot list.</p>
          </Modal>
        ) : (
          <ShotList
            project={p}
            initial={dialog.initial}
            account={currentAccount(cloud)}
            proxy={cloud.proxy.enabled}
            startPlan={dialog.plan}
            close={() => setDialog(null)}
            commit={({ project, shots }) => {
              edit(() => project)
              select([shots[0].source!])
              showBoard(shots[0].id)
              notify(
                shots.length === 1 ? 'Shot added to storyboard' : shots.length + ' shots added to storyboard',
              )
            }}
          />
        )
      ) : dialog?.type === 'watch' ? (
        <Dialogs.Watch dialog={dialog} close={() => setDialog(null)}>
          <Player
            project={p}
            clips={dialog.clips}
            ratio={dialog.music ? p.ratio : dialog.clips[0].recipe?.ratio}
            music={dialog.music}
            autoplay
          />
        </Dialogs.Watch>
      ) : (
        dialog && (
          <Dialogs
            {...{ p, edit, dialog, openProject, notify, cloud, profile, name, archive, job: !!job }}
            setDialog={setDialog}
            selectAsset={m => placeMedia([m], pick.current)}
            upload={() => upload(pick.current)}
            openBoard={() => showBoard()}
          />
        )
      )}
      <input
        type="file"
        ref={fileInput}
        hidden
        onChange={e => {
          if (e.target.files?.length) void files([...e.target.files], pick.current)
        }}
      />
      <input
        type="file"
        ref={archiveInput}
        hidden
        accept=".framework,.zip"
        onChange={async e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          try {
            const { loadArchive } = await import('./archive')
            openProject(await loadArchive(file))
          } catch (err) {
            notify((err as Error).message)
          }
        }}
      />
      {notice && (
        <div className="toast" role="status">
          {notice}
          <IconButton label="Dismiss" onClick={() => setNotice('')}>
            <X />
          </IconButton>
        </div>
      )}
    </main>
  )
}
