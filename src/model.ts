import catalog from './catalog.json'
import type { Cloud } from './connections'
export type Kind = 'text' | 'image' | 'video'
export type Ratio = '16:9' | '9:16' | '1:1'
export type Move = 'push' | 'pull' | 'left' | 'right' | 'rise' | 'orbit' | 'still'
export type Look = 'natural' | 'amber' | 'arctic' | 'noir' | 'vivid' | 'film'
export type Engine = keyof typeof catalog
export type Position = { x: number; y: number }
export type Media = {
  id: string
  name: string
  kind: 'image' | 'video' | 'audio'
  file?: Blob
  thumbnail?: string
  depth?: string
  seconds?: number
  aspect?: number
}
export type Recipe = {
  engine: Engine
  prompt: string
  frames: string[]
  ratio: Ratio
  seconds: number
  size: '720p' | '1080p'
  move: Move | 'auto'
  look: Look
  strength: number
}
export type Clip = {
  id: string
  name: string
  source?: string
  asset: string
  end?: string
  seconds: number
  trim: number
  move: Move
  look: Look
  strength: number
  transition: 'cut' | 'fade' | 'dissolve'
  caption: string
  /** Percentage of the excess image width or height cropped from the left or top. */
  framing?: number
  volume: number
  recipe?: Recipe
}
export type Block = Position & {
  id: string
  kind: Kind
  title: string
  text?: string
  asset?: string
  takes?: Clip[]
  active?: number
  draft?: Partial<Recipe>
  aspect?: number
}
export type Link = { source: string; target: string }
export type Project = {
  version: 1
  id: string
  name: string
  updated: number
  blocks: Block[]
  links: Link[]
  media: Media[]
  board: Clip[]
  ratio: Ratio
  draft?: Partial<Recipe>
  music?: { asset: string; volume: number }
}
export type ProjectEdit = (project: Project) => Project
export type Edit = (change: ProjectEdit, group?: string) => void
export type Notify = (message: string) => void

export const moves: Record<Move, string> = {
  push: 'Push in',
  pull: 'Pull back',
  left: 'Pan left',
  right: 'Pan right',
  rise: 'Crane up',
  orbit: 'Orbit',
  still: 'Locked off',
}
export const looks: Record<Look, string> = {
  natural: 'Natural',
  amber: 'Golden hour',
  arctic: 'Arctic',
  noir: 'Monochrome',
  vivid: 'Vivid',
  film: 'Vintage film',
}
export const engines = Object.fromEntries(
  Object.entries(catalog).map(([key, model]) => [key, model.name]),
) as Record<Engine, string>
export function formatFor(recipe: Recipe): Recipe {
  const { engine } = recipe
  const limited = engine === 'wan' || engine === 'runway'
  return {
    ...recipe,
    frames: recipe.frames.slice(0, catalog[engine].frames),
    size: limited ? '720p' : recipe.size,
    seconds: limited ? Math.min(10, recipe.seconds) : recipe.seconds,
    ratio: (engine === 'omni' || engine === 'runway') && recipe.ratio === '1:1' ? '16:9' : recipe.ratio,
  }
}
export function preferred(image: boolean, online: boolean | Cloud): Engine {
  if (online === true || (typeof online === 'object' && online.gemini)) return image ? 'banana' : 'omni'
  if (typeof online === 'object') {
    if (image && online.openai) return 'flare'
    if (!image && online.runway) return 'runway'
    if (!image && online.huggingface) return 'wan'
  }
  return image ? 'grade' : 'depth'
}
export const ratios: Ratio[] = ['16:9', '9:16', '1:1']
export const makeId = () => globalThis.crypto.randomUUID()
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export function timecode(seconds: number, precise = false) {
  const ticks = Math.round(Math.max(0, seconds) * 100)
  const pad = (n: number) => n.toString().padStart(2, '0')
  const fraction = precise
    ? '.' + pad(ticks % 100)
    : ticks % 100
      ? '.' + pad(ticks % 100).replace(/0$/, '')
      : ''
  return pad(Math.floor(ticks / 6000)) + ':' + pad(Math.floor(ticks / 100) % 60) + fraction
}
export const duration = (clips: Clip[]) => clips.reduce((sum, clip) => sum + clip.seconds, 0)
export function frameSize(ratio: Ratio, size: number) {
  const wide = Math.round((size * 8) / 9) * 2
  return { width: ratio === '16:9' ? wide : size, height: ratio === '9:16' ? wide : size }
}
export function atTime(clips: Clip[], seconds: number) {
  let start = 0
  for (const [index, clip] of clips.entries()) {
    if (seconds < start + clip.seconds || index === clips.length - 1)
      return { index, start, clip, t: clamp((seconds - start) / clip.seconds, 0, 1) }
    start += clip.seconds
  }
  return undefined
}
export function makeClip(name: string, asset: string, values: Partial<Clip> = {}): Clip {
  return {
    id: makeId(),
    name,
    asset,
    seconds: 4,
    move: 'push',
    strength: 55,
    look: 'natural',
    caption: '',
    transition: 'cut',
    trim: 0,
    volume: 1,
    ...values,
  }
}
export const currentTake = (b?: Block) => b?.takes?.[b.active ?? 0]
export function appendTake(b: Block, take: Clip): Block {
  const takes = [...(b.takes ?? []), take]
  // A manual input remains the starting point for the next variation. A new
  // graph connection clears that override, so wired inputs can still update.
  const fixed: Partial<Recipe> = {}
  if (take.recipe && b.draft?.prompt !== undefined) fixed.prompt = take.recipe.prompt
  if (take.recipe && b.draft?.frames !== undefined) fixed.frames = take.recipe.frames
  return { ...b, takes, active: takes.length - 1, draft: Object.keys(fixed).length ? fixed : undefined }
}
export const poster = (b?: Block) => currentTake(b)?.end ?? currentTake(b)?.asset ?? b?.asset
export const findMedia = (p: Project, id?: string) => p.media.find(m => m.id === id)
export type LibraryItem = Media & { take?: Clip }
export function libraryItems(p: Project): LibraryItem[] {
  const videos = new Map<string, LibraryItem>()
  for (const b of p.blocks) {
    for (const take of b.takes ?? []) {
      if (!take.recipe || findMedia(p, take.asset)?.kind !== 'image') continue
      videos.set(take.id, { id: take.id, kind: 'video', name: take.name, seconds: take.seconds, take })
    }
  }
  return [...videos.values()].reverse().concat(
    p.media.filter(m => m.file).reverse(),
    p.media.filter(m => !m.file && m.kind !== 'audio'),
    p.media.filter(m => !m.file && m.kind === 'audio'),
  )
}
export const findBlock = (p: Project, id?: string) => p.blocks.find(b => b.id === id)
export const incoming = (p: Project, id?: string) =>
  p.links
    .filter(l => l.target === id)
    .map(l => findBlock(p, l.source))
    .filter((b): b is Block => !!b)
export function blockWidth(b: Block) {
  if (b.kind === 'text') return 284
  const ratio = blockAspect(b)
  if (ratio < 0.85) return 210
  if (ratio < 1.25) return 288
  if (b.kind === 'image' && b.id === 'location') return 284
  return b.kind === 'video' ? 396 : 366
}
export function blockAspect(b: Block) {
  const ratio = currentTake(b)?.recipe?.ratio
  return ratio === '9:16'
    ? 9 / 16
    : ratio === '1:1'
      ? 1
      : ratio === '16:9'
        ? 16 / 9
        : clamp(b.aspect || 16 / 9, 0.55, 2.4)
}
export function blockHeight(b: Block) {
  return b.kind === 'text' ? 171 : 44 + (blockWidth(b) - 2) / blockAspect(b)
}
export function canConnect(p: Project, source: string, target: string) {
  const from = findBlock(p, source),
    to = findBlock(p, target)
  if (!from || !to || from === to || to.kind === 'text' || from.kind === 'video') return false
  if (p.links.some(edge => edge.source === source && edge.target === target)) return false
  if (from.kind === 'image' && incoming(p, target).filter(b => b.kind === 'image').length >= 2) return false
  // A generation may depend on earlier frames only.
  const visited = new Set([source])
  const queue = [source]
  for (const id of queue) {
    for (const upstream of incoming(p, id)) {
      if (upstream.id === target) return false
      if (!visited.has(upstream.id)) {
        queue.push(upstream.id)
        visited.add(upstream.id)
      }
    }
  }
  return true
}
export function connect(p: Project, source: string, target: string): Project {
  if (!canConnect(p, source, target)) return p
  return resetInput({ ...p, links: [...p.links, { source, target }] }, target, findBlock(p, source)?.kind)
}
function resetInput(p: Project, target: string, kind?: Kind) {
  const targetBlock = findBlock(p, target)
  if (!targetBlock?.draft) return p
  const draft = { ...targetBlock.draft }
  if (kind === 'text') delete draft.prompt
  if (kind === 'image') delete draft.frames
  return patchBlock(p, target, { draft })
}
export function disconnect(p: Project, source: string, target: string): Project {
  const next = { ...p, links: p.links.filter(l => l.source !== source || l.target !== target) }
  const kind = findBlock(p, source)?.kind
  const b = findBlock(p, target)
  // The completed clip keeps its original media. Only the next take loses the detached input.
  if (kind === 'image' && b) {
    const frames = resolveRecipe(p, b, false).frames.filter(id => id !== findBlock(p, source)?.asset)
    return patchDraft(next, target, { frames })
  }
  if (kind === 'text') {
    const prompt = incoming(next, target)
      .filter(n => n.kind === 'text')
      .map(n => n.text)
      .join('\n')
    return patchDraft(next, target, { prompt })
  }
  return next
}
export function removeBlocks(p: Project, ids: string[]): Project {
  for (const { source, target } of p.links) {
    if (ids.includes(source) && !ids.includes(target)) p = disconnect(p, source, target)
  }
  return {
    ...p,
    blocks: p.blocks.filter(b => !ids.includes(b.id)),
    links: p.links.filter(l => !ids.includes(l.source) && !ids.includes(l.target)),
    board: p.board.map(shot => (ids.includes(shot.source || '') ? { ...shot, source: undefined } : shot)),
  }
}
export function patchBlock(p: Project, id: string, change: Partial<Block>) {
  return { ...p, blocks: p.blocks.map(b => (b.id === id ? { ...b, ...change } : b)) }
}
export function patchDraft(p: Project, id: string | undefined, changes: Partial<Recipe>): Project {
  const b = findBlock(p, id)
  if (!b) return { ...p, draft: { ...p.draft, ...changes } }
  const draft = { ...b.draft, ...changes }
  if (b.kind === 'text' && changes.prompt !== undefined) {
    delete draft.prompt
    return patchBlock(p, b.id, { draft, text: changes.prompt })
  }
  return patchBlock(p, b.id, { draft })
}
export function syncBoard(p: Project, b: Block): Project {
  const take = currentTake(b)
  return {
    ...p,
    board: p.board.map(c => {
      if (c.source !== b.id) return c
      if (take)
        return {
          ...take,
          id: c.id,
          source: b.id,
          name: c.name,
          caption: c.caption,
          framing: c.framing,
          transition: c.transition,
          volume: c.volume,
        }
      return b.asset ? { ...c, asset: b.asset } : c
    }),
  }
}
export function freePosition(blocks: Block[], near: Position, block: Block): Position {
  let { x, y } = near
  for (let i = 0; i <= blocks.length; i++) {
    const collision = blocks.find(
      b =>
        x < b.x + blockWidth(b) + 36 &&
        x + blockWidth(block) + 36 > b.x &&
        y < b.y + blockHeight(b) + 48 &&
        y + blockHeight(block) + 48 > b.y,
    )
    if (!collision) break
    y = collision.y + blockHeight(collision) + 66
  }
  return { x, y }
}
export function arrange(p: Project): Project {
  const depth = new Map<string, number>()
  function column(b: Block): number {
    if (!depth.has(b.id)) {
      depth.set(b.id, 0)
      depth.set(b.id, Math.max(0, ...incoming(p, b.id).map(input => column(input) + 1)))
    }
    return depth.get(b.id)!
  }
  const columns: Block[][] = []
  for (const b of p.blocks) (columns[column(b)] ??= []).push(b)
  const blocks: Block[] = []
  let x = 0
  for (const col of columns) {
    const width = Math.max(...col.map(blockWidth))
    let y = -(col.reduce((h, b) => h + blockHeight(b) + 68, 0) - 68) / 2
    for (const b of col) {
      blocks.push({ ...b, x: x + (width - blockWidth(b)) / 2, y })
      y += blockHeight(b) + 68
    }
    x += width + 118
  }
  return { ...p, blocks }
}
export function inferMove(text: string): Move {
  if (/\b(static|still camera|locked.off|fixed camera|no movement|motionless)\b/i.test(text)) return 'still'
  if (/\b(orbit|arc|revolve|circle around)\b/i.test(text)) return 'orbit'
  if (/\bleft\b/i.test(text)) return 'left'
  if (/\bright\b/i.test(text)) return 'right'
  if (/\b(rise|rises|rising|crane|ascend|upward|tilt up|lift)\w*\b/i.test(text)) return 'rise'
  if (
    /\b(zoom|pull|dolly|track|pan|move)\w* (?:slowly )?(out|away|back)\b|\b(widen|retreat|recede|pullback)\w*\b/i.test(
      text,
    )
  )
    return 'pull'
  return 'push'
}
export const isImage = (engine: Engine) => catalog[engine].type === 'image'
export const isCloud = (engine: Engine) => catalog[engine].provider !== 'local'
export function defaultRecipe(p: Project, b?: Block, online: boolean | Cloud = false): Recipe {
  const previous = currentTake(b)?.recipe
  const inputs = incoming(p, b?.id)
  const images = inputs.filter(i => i.kind === 'image' && i.asset).map(i => i.asset!)
  const text = inputs
    .filter(i => i.kind === 'text')
    .map(i => i.text)
    .join('\n')
    .slice(0, 3000)
  const frames = b?.kind === 'image' && b.asset ? [b.asset] : images
  const image = (b?.kind === 'image' && !b.asset) || b?.kind === 'text'
  const engine = preferred(image, online)
  if (previous) {
    // Reuse the manually chosen finishing frame when a wired starting frame changes.
    return {
      ...previous,
      frames: images.length
        ? [...images, ...previous.frames.slice(images.length)].slice(0, 2)
        : previous.frames,
      prompt: text || previous.prompt,
    }
  }
  return {
    engine,
    frames,
    prompt: b?.kind === 'text' ? (b.text ?? '') : image || b?.kind === 'video' ? text : '',
    seconds: 5,
    move: 'auto',
    strength: 65,
    size: '720p',
    ratio: (engine === 'omni' || engine === 'runway') && p.ratio === '1:1' ? '16:9' : p.ratio,
    look: 'natural',
  }
}
export function resolveRecipe(p: Project, b?: Block, online: boolean | Cloud = false): Recipe {
  const current = defaultRecipe(p, b, online)
  return formatFor({ ...current, ...(b ? b.draft : p.draft) })
}
export const stock: Media[] = [
  { id: 'score', kind: 'audio', name: 'Signal · Ambient score', seconds: 16 },
  { id: 'highlands', kind: 'image', name: 'Icelandic highlands' },
  { id: 'ridge', kind: 'image', name: 'On the ridge' },
  { id: 'eclipse', kind: 'image', name: 'Solar eclipse' },
]
export function newProject(name = 'Untitled project'): Project {
  return {
    version: 1,
    id: makeId(),
    name,
    updated: Date.now(),
    blocks: [],
    links: [],
    board: [],
    media: [...stock],
    ratio: '16:9',
  }
}
export function sampleProject(): Project {
  const recipe: Recipe = {
    engine: 'depth',
    prompt: 'Slow pull back as a glowing eclipse emerges above the misty valley.',
    frames: ['ridge', 'eclipse'],
    seconds: 5,
    move: 'auto',
    strength: 72,
    size: '1080p',
    ratio: '16:9',
    look: 'natural',
  }
  const take = makeClip('The eclipse', 'ridge', {
    end: 'eclipse',
    seconds: 5,
    move: 'pull',
    strength: 72,
    recipe,
  })
  return {
    ...newProject('The Last Signal'),
    music: { asset: 'score', volume: 0.72 },
    blocks: [
      {
        id: 'idea',
        kind: 'text',
        title: 'Text prompt',
        x: 0,
        y: 0,
        text: 'A lone explorer in a red jacket stands on a rocky ridge, overlooking a vast, misty mountain valley at dawn. Cinematic, wide shot.',
      },
      { id: 'location', kind: 'image', title: 'Reference image', x: 0, y: 225, asset: 'highlands' },
      { id: 'hero', kind: 'image', title: 'Keyframe', x: 398, y: 89, asset: 'ridge' },
      { id: 'reveal', kind: 'video', title: 'Video', x: 875, y: 81, takes: [take] },
    ],
    links: [
      { source: 'idea', target: 'hero' },
      { source: 'location', target: 'hero' },
      { source: 'hero', target: 'reveal' },
    ],
    board: [
      makeClip('The highlands', 'highlands', { source: 'location', seconds: 3, move: 'right', strength: 50 }),
      { ...take, id: makeId(), source: 'reveal', transition: 'dissolve' },
    ],
  }
}
