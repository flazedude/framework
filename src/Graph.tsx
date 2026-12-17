import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react'
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
  Position as Port,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Edge,
  type Node,
  type NodeProps,
  type EdgeProps,
  type Viewport,
  ConnectionLineType,
  SelectionMode,
  type NodeChange,
} from '@xyflow/react'
import {
  ArrowUpFromLine,
  BoxSelect,
  CircleHelp,
  Clapperboard,
  Copy,
  Download,
  Ellipsis,
  Expand,
  Hand,
  Image as ImageIcon,
  Images,
  LayoutGrid,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Scan,
  Trash2,
  Type,
  Video,
  X,
  ImagePlus,
} from 'lucide-react'
import {
  blockHeight,
  blockWidth,
  canConnect,
  clamp,
  connect,
  currentTake,
  disconnect,
  findMedia,
  incoming,
  patchBlock,
  poster,
  type Block,
  type Clip,
  type Edit,
  type Notify,
  type Position,
  type Project,
  type Kind,
} from './model'
import type { AddBlock, BlockAction, BoardAPI, Menu } from './actions'
import { IconButton, anchorOf } from './ui'
import { thumb } from './media/assets'
import { InlinePlayer } from './Player'

const icons = { text: Type, image: ImageIcon, video: Video }
type GraphNode = Node<{ block: Block }, 'block'>
interface GraphProps {
  p: Project
  edit: Edit
  active: string[]
  select: (ids: string[]) => void
  notify: Notify
  api: MutableRefObject<BoardAPI | null>
  action: (action: BlockAction, id: string) => void
  menu: (m: Menu) => void
  add: AddBlock
  openAssets: () => void
  upload: () => void
  arrange: () => void
  sequence: () => void
  help: () => void
  files: (files: File[], position?: Position) => void
  setHand: (on: boolean) => void
  hand: boolean
  autoPlay?: string
  paused: boolean
}
type Ctx = GraphProps & { detach: (source: string, target: string) => void; vertical: boolean }
const GraphContext = createContext<Ctx>(null!)
function GraphPort({ kind, connected, add }: { kind: 'source' | 'target'; connected: boolean; add?: boolean }) {
  const { menu, vertical } = useContext(GraphContext)
  const id = useContext(BlockContext)
  return (
    <Handle
      id={kind}
      type={kind}
      position={
        vertical ? (kind === 'target' ? Port.Top : Port.Bottom) : kind === 'target' ? Port.Left : Port.Right
      }
      className={'graph-port ' + (connected ? 'connected ' : '') + (add ? 'add-port' : '')}
      isConnectableStart={kind === 'source'}
      isConnectableEnd={kind === 'target'}
      title={kind === 'source' ? 'Drag to connect' : 'Connect an input here'}
      onClick={e => {
        e.stopPropagation()
        if (add) menu({ type: 'add', source: id, anchor: anchorOf(e), right: true })
      }}
    >
      {add && <Plus size={13} />}
    </Handle>
  )
}
const BlockContext = createContext('')
function NodeTools({ b, take }: { b: Block; take?: Clip }) {
  const { action, p } = useContext(GraphContext)
  const board = p.board.some(s => s.source === b.id)
  const media = !!b.asset || !!take
  function button(op: BlockAction, label: string, icon: ReactNode) {
    return (
      <IconButton label={label} onClick={() => action(op, b.id)}>
        {icon}
      </IconButton>
    )
  }
  return (
    <div className="node-tools nodrag nopan" onDoubleClick={e => e.stopPropagation()}>
      {media && button('expand', 'Preview media', <Expand />)}
      {media && button('board', board ? 'View in storyboard' : 'Add to storyboard', <Clapperboard />)}
      {media && button('download', b.kind === 'video' ? 'Download clip' : 'Download image', <Download />)}
      {media && <span className="vline" />}
      {button('duplicate', 'Duplicate node', <Copy />)}
      {button('delete', 'Delete node', <Trash2 />)}
    </div>
  )
}
const BlockView = memo(function BlockView({ data, selected }: NodeProps<GraphNode>) {
  const { p, action, active, menu, select, edit, autoPlay, paused } = useContext(GraphContext)
  const b = data.block
  const Icon = icons[b.kind]
  const take = currentTake(b)
  const asset = findMedia(p, poster(b))
  const connectedIn = p.links.some(link => link.target === b.id)
  const connectedOut = p.links.some(link => link.source === b.id)
  const [editing, setEditing] = useState(false)
  const isSelected = selected && active.length === 1
  const editText = () => {
    select([b.id])
    setEditing(true)
  }
  useEffect(() => {
    if (!selected) setEditing(false)
  }, [selected])
  return (
    <BlockContext.Provider value={b.id}>
      <article
        className={'block block-' + b.kind + (isSelected ? ' chosen' : '')}
        aria-label={b.title}
        onDoubleClick={e => {
          e.stopPropagation()
          if (b.kind === 'text') editText()
          else action(asset ? 'expand' : 'replace', b.id)
        }}
      >
        {isSelected && <NodeTools b={b} take={take} />}
        <div className="block-head">
          <Icon className="type-icon" size={17} />
          <span
            className="block-title"
            onDoubleClick={e => {
              e.stopPropagation()
              action('rename', b.id)
            }}
          >
            {b.title}
          </span>
          {(b.takes?.length ?? 0) > 1 && (
            <button
              className="nodrag version"
              onClick={e => {
                e.stopPropagation()
                menu({ type: 'block', id: b.id, anchor: anchorOf(e) })
              }}
            >
              V{(b.active ?? 0) + 1}
            </button>
          )}
          <IconButton
            className="nodrag more"
            label={'Options for ' + b.title}
            onClick={e => {
              e.stopPropagation()
              select([b.id])
              menu({ type: 'block', id: b.id, anchor: anchorOf(e) })
            }}
          >
            <Ellipsis />
          </IconButton>
        </div>
        {b.kind === 'text' ? (
          <div className="block-text">
            {editing ? (
              <textarea
                autoFocus
                className="nodrag nopan nowheel"
                aria-label="Text prompt"
                value={b.text}
                maxLength={3000}
                onChange={e => edit(p => patchBlock(p, b.id, { text: e.target.value }), 'text-' + b.id)}
                onKeyDown={e => {
                  if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey)))
                    e.currentTarget.blur()
                }}
                onBlur={() => setEditing(false)}
              />
            ) : (
              <div className={'copy nowheel' + (b.text ? '' : ' muted')} onClick={editText}>
                {b.text || 'Click to write a scene…'}
              </div>
            )}
          </div>
        ) : (
          <div className="block-media">
            {asset && take ? (
              <InlinePlayer
                autoplay={autoPlay === take.id}
                paused={paused || !selected}
                key={take.id}
                clip={take}
                project={p}
                expand={() => action('expand', b.id)}
                select={() => select([b.id])}
              />
            ) : asset ? (
              <>
                <img draggable="false" alt={asset.name} src={thumb(asset)} />
                <button
                  aria-label="View image"
                  className="nodrag enlarge"
                  onClick={() => action('expand', b.id)}
                >
                  <Maximize size={15} />
                </button>
              </>
            ) : (
              <div className="placeholder">
                <button className="nodrag" onClick={() => action('replace', b.id)}>
                  <ImagePlus size={23} />
                  Choose media
                </button>
                <span>or connect an input and generate</span>
              </div>
            )}
          </div>
        )}
        {b.kind !== 'text' && <GraphPort kind="target" connected={connectedIn} />}
        {b.kind !== 'video' && <GraphPort kind="source" connected={connectedOut} add={!connectedOut} />}
        {b.kind === 'video' && take && (
          <button
            className="extend-port nodrag"
            aria-label="Use last frame"
            title="Use last frame"
            onClick={e => {
              e.stopPropagation()
              action('extract', b.id)
            }}
          >
            <Plus size={14} />
          </button>
        )}
      </article>
    </BlockContext.Provider>
  )
})

function Wire(props: EdgeProps) {
  const { active, detach, hand } = useContext(GraphContext)
  const on = active.includes(props.source) || active.includes(props.target)
  const [d, x, y] = getBezierPath({ ...props, curvature: 0.52 })
  const [over, setOver] = useState(false)
  return (
    <g
      onMouseEnter={() => setOver(true)}
      onMouseLeave={() => setOver(false)}
      className={on ? 'wire linked' : 'wire'}
    >
      <BaseEdge
        path={d}
        interactionWidth={25}
        style={{ strokeWidth: over ? 2.75 : 2, stroke: over ? '#d5c5ff' : on ? '#aa8bfa' : '#81739e' }}
      />
      {!hand && over && (
        <EdgeLabelRenderer>
          <button
            className="remove-wire nodrag nopan"
            aria-label="Disconnect nodes"
            title="Disconnect"
            style={{ transform: 'translate(-50%, -50%) translate(' + x + 'px,' + y + 'px)' }}
            onClick={() => detach(props.source, props.target)}
          >
            <X size={12} />
          </button>
        </EdgeLabelRenderer>
      )}
    </g>
  )
}
const nodeTypes = { block: BlockView }
const edgeTypes = { wire: Wire }

// Rotate the layout on tall screens, keeping each card upright and the stored coordinates stable.
function verticalLayout(width: number, height: number) {
  return width < 1060 && height > width * 1.02
}
function projectPoint(p: Position, vertical: boolean, reverse = false): Position {
  if (!vertical) return p
  return reverse ? { x: p.y / 0.77, y: p.x / 1.34 } : { x: p.y * 1.34, y: p.x * 0.77 }
}
function present(b: Block, vertical: boolean, reverse = false): Position {
  const dx = blockWidth(b) / 2,
    dy = blockHeight(b) / 2
  const pos = projectPoint({ x: b.x + dx, y: b.y + dy }, vertical, reverse)
  return { x: pos.x - dx, y: pos.y - dy }
}
export function fitted(source: Block[], width: number, height: number): Viewport {
  const vertical = verticalLayout(width, height)
  const blocks = source.map(b => ({ ...b, ...present(b, vertical) }))
  if (!blocks.length) return { x: width / 2, y: height / 2, zoom: 1 }
  const left = Math.min(...blocks.map(b => b.x)),
    top = Math.min(...blocks.map(b => b.y))
  const w = Math.max(...blocks.map(b => b.x + blockWidth(b))) - left
  const h = Math.max(...blocks.map(b => b.y + blockHeight(b))) - top
  const mobile = width < 720
  const insetX = mobile ? (height < 440 ? 70 : 16) : width <= 1120 ? 88 : 108
  const right =
    vertical && source.length === 1 ? 72 : mobile ? (height < 440 ? 70 : 16) : width <= 1120 ? 30 : 55
  const floor = height < 430 ? 89 : mobile ? 178 : height < 650 ? 137 : 164
  const available = Math.max(100, height - floor)
  const scale = clamp(Math.min((width - insetX - right) / w, (available - (mobile ? 32 : 54)) / h), 0.12, 1.1)
  return {
    zoom: scale,
    x: (width + insetX - right - w * scale) / 2 - left * scale,
    y: (available - h * scale) / 2 - top * scale,
  }
}
function DotGrid() {
  const { zoom } = useViewport()
  const factor = clamp(zoom, 0.85, 1.4) / zoom
  return <Background variant={BackgroundVariant.Dots} gap={23 * factor} size={1.35 * factor} color="#343439" />
}
function ToolBar() {
  const { hand, setHand, openAssets, upload, menu, add, active, p, api, arrange, help } =
    useContext(GraphContext)
  const { zoom } = useViewport()
  const tool = (label: string, icon: ReactNode, action: () => void, cls = '', key?: string) => (
    <IconButton
      side="right"
      className={cls}
      label={label}
      hint={label + (key ? '   ' + key : '')}
      onClick={action}
    >
      {icon}
    </IconButton>
  )
  function insert(kind: Kind) {
    add(kind)
  }
  const frame = () =>
    api.current?.frame(active.length > 1 ? p.blocks.filter(b => active.includes(b.id)) : p.blocks)
  return (
    <>
      <div className="canvas-tools glass" role="toolbar" aria-label="Canvas tools">
        <IconButton
          side="right"
          label="Add node"
          className="tool-pin"
          onClick={e => menu({ type: 'add', anchor: anchorOf(e), right: true })}
        >
          <Plus />
        </IconButton>
        <i />
        {tool(
          'Select',
          <MousePointer2 fill="currentColor" />,
          () => setHand(false),
          !hand ? 'tool-active' : '',
          'V',
        )}
        {tool('Pan', <Hand />, () => setHand(true), hand ? 'tool-active' : '', 'H')}
        <i />
        {tool('Text prompt', <Type />, () => insert('text'), '', 'T')}
        {tool('Image node', <ImageIcon />, () => insert('image'), '', 'I')}
        {tool('Video node', <Video />, () => insert('video'), '', 'M')}
        {tool('Upload media', <ArrowUpFromLine />, upload, '', 'U')}
        <i />
        {tool('Asset library', <Images />, openAssets, '', 'L')}
      </div>
      <div className="zoom-tools glass">
        <IconButton label="Zoom out" onClick={() => api.current?.zoom(zoom / 1.2)}>
          <Minus />
        </IconButton>
        <button
          className="zoom-value"
          aria-label="Zoom options"
          onClick={e => menu({ type: 'zoom', anchor: anchorOf(e) })}
        >
          {Math.round(zoom * 100)}%
        </button>
        <IconButton label="Zoom in" onClick={() => api.current?.zoom(zoom * 1.2)}>
          <Plus />
        </IconButton>
        <span className="vline" />
        <IconButton label="Fit to view" hint="Fit to view   F" onClick={frame}>
          <Scan />
        </IconButton>
      </div>
      <div className="corner-tools">
        <IconButton className="glass" label="Arrange canvas" onClick={arrange}>
          <LayoutGrid />
        </IconButton>
        <IconButton className="glass" label="Help and shortcuts" onClick={help}>
          <CircleHelp />
        </IconButton>
      </div>
    </>
  )
}

function GraphInner(props: GraphProps) {
  const { p, active, select, edit, api, menu, notify, hand } = props
  const root = useRef<HTMLDivElement>(null)
  const flow = useReactFlow<GraphNode>()
  const [vertical, setVertical] = useState(() => verticalLayout(innerWidth, innerHeight - 56))
  const [positions, setPositions] = useState<Record<string, Position>>({})
  const nodes = useMemo(
    () =>
      p.blocks.map((b): GraphNode => ({
        id: b.id,
        type: 'block',
        position: positions[b.id] || present(b, vertical),
        data: { block: b },
        selected: active.includes(b.id),
        width: blockWidth(b),
        height: blockHeight(b),
        ariaLabel: b.title,
      })),
    [p.blocks, active, positions, vertical],
  )
  const edges = useMemo<Edge[]>(
    () => p.links.map(l => ({ ...l, id: l.source + '-' + l.target, type: 'wire', selectable: false })),
    [p.links],
  )
  const change = useCallback(
    (changes: NodeChange<GraphNode>[]) => {
      let ids = active
      const moved: Record<string, Position> = {}
      for (const change of changes) {
        if (change.type === 'select') {
          if (!change.selected) ids = ids.filter(id => id !== change.id)
          else if (!ids.includes(change.id)) ids = [...ids, change.id]
        }
        if (change.type === 'position' && change.position) moved[change.id] = change.position
      }
      if (ids !== active) select(ids)
      if (Object.keys(moved).length) setPositions(last => ({ ...last, ...moved }))
    },
    [active, select],
  )
  useLayoutEffect(() => {
    const rect = () => root.current!.getBoundingClientRect()
    const frame = (blocks = p.blocks, duration = 280) => {
      const { width, height } = rect()
      flow.setViewport(fitted(blocks, width, height), { duration })
    }
    api.current = {
      frame,
      center: () => {
        const { left, top, width, height } = rect()
        return projectPoint(
          flow.screenToFlowPosition({ x: left + width / 2, y: top + Math.max(40, (height - 160) / 2) }),
          vertical,
          true,
        )
      },
      reveal: b => {
        const part = rect()
        const pos = present(b, vertical)
        const tl = flow.flowToScreenPosition(pos)
        const br = flow.flowToScreenPosition({ x: pos.x + blockWidth(b), y: pos.y + blockHeight(b) })
        if (
          tl.x < 90 ||
          tl.y < part.top + 58 ||
          br.x > part.right - 26 ||
          br.y > part.bottom - 152 ||
          flow.getZoom() < 0.55
        ) {
          const nearby = [...incoming(p, b.id), b]
          frame(fitted(nearby, part.width, part.height).zoom >= 0.58 ? nearby : [b])
        }
      },
      zoom: value => flow.zoomTo(clamp(value, 0.12, 2.5), { duration: 180 }),
    }
    return () => {
      api.current = null
    }
  }, [flow, p, api, vertical])
  const first = useRef({
    project: p,
    selected: active.length === 1 ? p.blocks.find(b => b.id === active[0]) : undefined,
  })
  useLayoutEffect(() => {
    const el = root.current!
    const { project, selected } = first.current
    const { clientWidth: width, clientHeight: height } = el
    const whole = fitted(project.blocks, width, height)
    // Keep a selected shot legible when returning from a long storyboard.
    const focus =
      selected && project.blocks.length > 4 && whole.zoom < 0.48
        ? fitted([...incoming(project, selected.id), selected], width, height)
        : whole
    flow.setViewport(focus)
    let w = el.clientWidth,
      h = el.clientHeight
    const observer = new ResizeObserver(() => {
      if (w === el.clientWidth && h === el.clientHeight) return
      if (document.activeElement?.tagName === 'TEXTAREA' && innerWidth < 720) return
      w = el.clientWidth
      h = el.clientHeight
      setVertical(verticalLayout(w, h))
      api.current?.frame()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [flow, api])
  function detach(source: string, target: string) {
    edit(p => disconnect(p, source, target))
    notify('Connection removed')
  }
  function attach(source: string, target: string) {
    if (!canConnect(p, source, target)) return
    edit(p => connect(p, source, target))
    select([target])
  }
  const fromScreen = (p: Position) => projectPoint(flow.screenToFlowPosition(p), vertical, true)
  function context(m: React.MouseEvent | MouseEvent) {
    m.preventDefault()
    const near = fromScreen({ x: m.clientX, y: m.clientY })
    menu({ type: 'add', anchor: { x: m.clientX, y: m.clientY }, near })
  }
  const [over, setOver] = useState(false)
  return (
    <GraphContext.Provider value={{ ...props, detach, vertical }}>
      <div
        ref={root}
        className={'graph' + (vertical ? ' vertical' : '') + (hand ? ' pan' : '') + (over ? ' dropping' : '')}
        onDragOver={e => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={e => {
          if (!root.current?.contains(e.relatedTarget as Element)) setOver(false)
        }}
        onDrop={e => {
          e.preventDefault()
          setOver(false)
          props.files(Array.from(e.dataTransfer.files), fromScreen({ x: e.clientX, y: e.clientY }))
        }}
      >
        <ReactFlow<GraphNode>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={change}
          minZoom={0.12}
          maxZoom={2.5}
          deleteKeyCode={null}
          selectNodesOnDrag
          nodesDraggable={!hand}
          nodesConnectable={!hand}
          elementsSelectable={!hand}
          panOnDrag={true}
          panActivationKeyCode="Space"
          selectionKeyCode="Shift"
          selectionMode={SelectionMode.Partial}
          multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
          onlyRenderVisibleElements={false}
          onNodeDragStop={(_, __, moved) => {
            const map = new Map(
              moved.map(b => [b.id, present({ ...b.data.block, ...b.position }, vertical, true)]),
            )
            edit(p => ({ ...p, blocks: p.blocks.map(b => (map.has(b.id) ? { ...b, ...map.get(b.id) } : b)) }))
            setPositions({})
          }}
          onConnect={c => attach(c.source, c.target)}
          onConnectEnd={(e, state) => {
            if (state.isValid || !state.fromNode || state.fromHandle?.type !== 'source') return
            const pt = 'changedTouches' in e ? e.changedTouches[0] : e
            const xy = { x: pt.clientX, y: pt.clientY }
            // A quick release can land beyond the last pointer-move event. Let the
            // whole destination card accept the drop, including touch input.
            const drop = document.elementFromPoint(xy.x, xy.y)
            const target = drop?.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? state.toNode?.id
            if (target) {
              attach(state.fromNode.id, target)
              return
            }
            if (!drop?.closest('.react-flow__pane')) return
            menu({ type: 'add', source: state.fromNode.id, near: fromScreen(xy), anchor: xy })
          }}
          isValidConnection={c => canConnect(p, c.source, c.target)}
          onNodeContextMenu={(e, n) => {
            e.preventDefault()
            select([n.id])
            menu({ type: 'block', anchor: { x: e.clientX, y: e.clientY }, id: n.id })
          }}
          onPaneContextMenu={context}
          onEdgeClick={(_, edge) => detach(edge.source, edge.target)}
          onPaneClick={() => select([])}
          zoomOnDoubleClick={false}
          onDoubleClick={e => {
            if ((e.target as Element).classList.contains('react-flow__pane')) context(e)
          }}
          proOptions={{ hideAttribution: true }}
          colorMode="dark"
          connectionLineType={ConnectionLineType.Bezier}
          connectionLineStyle={{ stroke: '#b69cfa', strokeWidth: 2 }}
          preventScrolling
          nodeDragThreshold={3}
          connectionRadius={32}
          defaultEdgeOptions={{ type: 'wire' }}
        >
          <DotGrid />
        </ReactFlow>
        {!p.blocks.length && (
          <div className="empty-graph">
            <div className="empty-symbol">
              <BoxSelect size={36} />
              <Plus size={17} />
            </div>
            <h2>Start a scene</h2>
            <p>Bring in a frame or write your first prompt.</p>
            <div className="empty-actions">
              <button className="secondary" onClick={() => props.add('text')}>
                <Type />
                Add prompt
              </button>
              <button className="primary" onClick={props.upload}>
                <ArrowUpFromLine />
                Upload media
              </button>
            </div>
            <button className="plain empty-sequence" onClick={props.sequence}>
              <Clapperboard />
              Build a shot list
            </button>
          </div>
        )}
        <ToolBar />
        {over && (
          <div className="drop-message">
            <ArrowUpFromLine /> Drop to add media
          </div>
        )}
      </div>
    </GraphContext.Provider>
  )
}
export default function Graph(props: GraphProps) {
  return (
    <ReactFlowProvider>
      <GraphInner {...props} />
    </ReactFlowProvider>
  )
}
