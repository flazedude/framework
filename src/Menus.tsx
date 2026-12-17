import {
  ArrowUpFromLine,
  Clapperboard,
  Copy,
  Download,
  Expand,
  FilePlus2,
  FolderOpen,
  FolderUp,
  Frame,
  Image as ImageIcon,
  Images,
  Keyboard,
  LayoutGrid,
  Maximize,
  PenLine,
  Plus,
  Redo2,
  Replace,
  Save,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  UserRound,
  Video,
} from 'lucide-react'
import { Divider, MenuItem, Popup } from './ui'
import { currentTake, findBlock, patchBlock, poster, syncBoard, type Edit, type Project } from './model'
import type { AddBlock, BlockAction, BoardAPI, Menu } from './actions'
import type { Dialog } from './Dialogs'

type Props = {
  p: Project
  edit: Edit
  menu: Menu
  close: () => void
  action: (op: BlockAction, id: string) => void
  dialog: (d: Dialog) => void
  add: AddBlock
  profile: string
  help: () => void
  settings: () => void
  archive: () => void
  graph: BoardAPI | null
  upload: () => void
  assets: () => void
  load: () => void
  duplicate: () => void
  arrange: () => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

export function Menus({
  p,
  edit,
  menu,
  close,
  action,
  dialog,
  add,
  profile,
  help,
  settings,
  archive,
  graph,
  upload,
  assets,
  load,
  duplicate,
  arrange,
  undo,
  redo,
  canUndo,
  canRedo,
}: Props) {
  const b = menu.type === 'block' ? findBlock(p, menu.id) : undefined
  const done = (fn: () => void) => () => {
    close()
    fn()
  }
  const op = (key: BlockAction) => done(() => action(key, b!.id))
  const type = menu.type
  const inBoard = p.board.some(c => c.source === b?.id)
  return (
    <Popup
      anchor={menu.anchor}
      dismiss={close}
      placement={
        type === 'zoom'
          ? 'above'
          : type === 'settings' || type === 'block'
            ? 'end'
            : type === 'add' && menu.right
              ? 'right'
              : 'below'
      }
    >
      {type === 'project' && (
        <>
          <div className="compact-history">
            <MenuItem icon={<Undo2 />} disabled={!canUndo} onClick={done(undo)}>
              Undo
            </MenuItem>
            <MenuItem icon={<Redo2 />} disabled={!canRedo} onClick={done(redo)}>
              Redo
            </MenuItem>
            <Divider />
          </div>
          <MenuItem icon={<FilePlus2 />} onClick={done(() => dialog({ type: 'new' }))}>
            New project
          </MenuItem>
          <MenuItem icon={<FolderOpen />} onClick={done(() => dialog({ type: 'projects' }))}>
            Open project
          </MenuItem>
          <Divider />
          <MenuItem icon={<PenLine />} onClick={done(() => dialog({ type: 'rename', text: p.name }))}>
            Rename project
          </MenuItem>
          <MenuItem icon={<Copy />} onClick={done(duplicate)}>
            Duplicate project
          </MenuItem>
          <Divider />
          <MenuItem icon={<Save />} shortcut="Ctrl S" onClick={done(archive)}>
            Save project file
          </MenuItem>
          <MenuItem icon={<FolderUp />} onClick={done(load)}>
            Import project file
          </MenuItem>
          <Divider />
          <MenuItem icon={<Settings2 />} onClick={done(settings)}>
            Model settings
          </MenuItem>
        </>
      )}
      {type === 'settings' && (
        <>
          <div className="menu-caption">{profile} · Local workspace</div>
          <MenuItem icon={<UserRound />} onClick={done(() => dialog({ type: 'profile', text: profile }))}>
            Edit display name
          </MenuItem>
          <MenuItem icon={<SlidersHorizontal />} onClick={done(settings)}>
            Model settings
          </MenuItem>
          <MenuItem icon={<Keyboard />} shortcut="?" onClick={done(help)}>
            Help and shortcuts
          </MenuItem>
          <Divider />
          <MenuItem icon={<FolderOpen />} onClick={done(() => dialog({ type: 'projects' }))}>
            Projects
          </MenuItem>
        </>
      )}
      {type === 'zoom' && (
        <>
          <MenuItem icon={<Maximize />} shortcut="F" onClick={done(() => graph?.frame())}>
            Fit to view
          </MenuItem>
          {[0.5, 0.75, 1, 1.25, 1.5, 2].map(n => (
            <MenuItem key={n} onClick={done(() => graph?.zoom(n))}>
              {100 * n}%
            </MenuItem>
          ))}
          <Divider />
          <MenuItem icon={<LayoutGrid />} onClick={done(arrange)}>
            Arrange canvas
          </MenuItem>
        </>
      )}
      {type === 'add' && (
        <>
          <div className="menu-caption">{menu.source ? 'Connect a new node' : 'Add to canvas'}</div>
          {!menu.source && (
            <MenuItem icon={<Type />} shortcut="T" onClick={done(() => add('text', menu.near))}>
              Text prompt
            </MenuItem>
          )}
          <MenuItem
            icon={<ImageIcon />}
            shortcut="I"
            onClick={done(() => add('image', menu.near, menu.source))}
          >
            Image
          </MenuItem>
          <MenuItem icon={<Video />} shortcut="M" onClick={done(() => add('video', menu.near, menu.source))}>
            Video
          </MenuItem>
          {!menu.source && (
            <>
              <MenuItem icon={<Clapperboard />} shortcut="S" onClick={done(() => dialog({ type: 'sequence' }))}>
                Build a shot list
              </MenuItem>
              <Divider />
              <MenuItem icon={<ArrowUpFromLine />} shortcut="U" onClick={done(upload)}>
                Upload media
              </MenuItem>
              <MenuItem icon={<Images />} shortcut="L" onClick={done(assets)}>
                Asset library
              </MenuItem>
              <Divider />
              <MenuItem icon={<LayoutGrid />} onClick={done(arrange)}>
                Arrange canvas
              </MenuItem>
              <MenuItem icon={<Maximize />} shortcut="F" onClick={done(() => graph?.frame())}>
                Fit to view
              </MenuItem>
            </>
          )}
        </>
      )}
      {b && (
        <>
          {!!b.takes && b.takes.length > 1 && (
            <>
              <div className="menu-caption">Takes</div>
              {b.takes.map((take, i) => (
                <MenuItem
                  key={take.id}
                  icon={<Video />}
                  active={currentTake(b)?.id === take.id}
                  onClick={done(() =>
                    edit(p =>
                      syncBoard(patchBlock(p, b.id, { active: i, draft: undefined }), { ...b, active: i }),
                    ),
                  )}
                >
                  Take {i + 1} · {Number(take.seconds.toFixed(1))}s
                </MenuItem>
              ))}
              <Divider />
            </>
          )}
          {b.kind === 'text' && (
            <>
              <MenuItem icon={<PenLine />} onClick={op('edit')}>
                Edit prompt
              </MenuItem>
              <MenuItem icon={<Copy />} onClick={op('copy')}>
                Copy text
              </MenuItem>
              <MenuItem
                icon={<Clapperboard />}
                onClick={done(() => dialog({ type: 'sequence', initial: b.text }))}
              >
                Build a shot list
              </MenuItem>
              <MenuItem icon={<ImageIcon />} onClick={op('reference')}>
                Connect image
              </MenuItem>
            </>
          )}
          {poster(b) && (
            <>
              <MenuItem icon={<Expand />} onClick={op('expand')}>
                Preview {b.kind}
              </MenuItem>
              <MenuItem icon={inBoard ? <Clapperboard /> : <Plus />} onClick={op('board')}>
                {inBoard ? 'View in storyboard' : 'Add to storyboard'}
              </MenuItem>
            </>
          )}
          {b.kind === 'video' && currentTake(b) && (
            <MenuItem icon={<Frame />} onClick={op('extract')}>
              Use last frame
            </MenuItem>
          )}
          {b.kind !== 'video' && (
            <MenuItem icon={<Video />} onClick={op('animate')}>
              {b.kind === 'image' ? 'Animate image' : 'Connect video'}
            </MenuItem>
          )}
          {b.kind === 'image' && b.asset && (
            <MenuItem icon={<ImageIcon />} onClick={op('reference')}>
              Use as reference
            </MenuItem>
          )}
          {b.kind !== 'text' && (
            <>
              <MenuItem icon={<Sparkles />} onClick={op('generate')}>
                Edit generation prompt
              </MenuItem>
              <MenuItem icon={<Replace />} onClick={op('replace')}>
                {poster(b) ? 'Replace media' : 'Choose media'}
              </MenuItem>
              {poster(b) && (
                <MenuItem icon={<Download />} onClick={op('download')}>
                  Download {b.kind}
                </MenuItem>
              )}
            </>
          )}
          <Divider />
          <MenuItem icon={<PenLine />} onClick={op('rename')}>
            Rename node
          </MenuItem>
          <MenuItem icon={<Copy />} shortcut="Ctrl D" onClick={op('duplicate')}>
            Duplicate
          </MenuItem>
          <MenuItem icon={<Trash2 />} shortcut="Del" danger onClick={op('delete')}>
            Delete node
          </MenuItem>
        </>
      )}
    </Popup>
  )
}
