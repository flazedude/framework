import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import {
  canConnect,
  defaultRecipe,
  engines,
  looks,
  makeId,
  moves,
  ratios,
  stock,
  type Clip,
  type Media,
  type Project,
  type Recipe,
} from './model'
import { download, plainName } from './media/files'

type PackedMedia = Omit<Media, 'file'> & { mime?: string }
const maxBytes = 512 * 1024 ** 2
const maxMedia = 150 * 1024 ** 2
type Files = Record<string, Uint8Array>
export async function pack(p: Project) {
  const data: Files = {}
  const media: PackedMedia[] = []
  let bytes = 0
  for (const { file, ...rest } of p.media) {
    if (file) {
      bytes += file.size
      if (bytes > maxBytes) throw new Error('This project exceeds the 512 MB archive limit.')
      data['media/' + rest.id] = new Uint8Array(await file.arrayBuffer())
    }
    media.push({ ...rest, mime: file?.type })
  }
  data['project.json'] = strToU8(JSON.stringify({ ...p, media }))
  if (bytes + data['project.json'].length > maxBytes)
    throw new Error('This project exceeds the 512 MB archive limit.')
  return zipSync(data, { level: 0 })
}
export async function saveArchive(p: Project) {
  const data = await pack(p)
  download(new Blob([new Uint8Array(data)], { type: 'application/zip' }), plainName(p.name) + '.framework')
}

function assert(value: unknown): asserts value {
  if (!value) throw new Error('Invalid FrameWork project file.')
}
const str = (v: unknown, max = 3000) => typeof v === 'string' && v.length <= max
const validId = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(v)
const num = (n: unknown, max: number, min = 0) =>
  typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max
const uuidList = (list: { id: string }[]) =>
  Array.isArray(list) &&
  list.length <= 3000 &&
  list.every(b => validId(b?.id)) &&
  new Set(list.map(b => b.id)).size === list.length
const raster = (v: unknown) =>
  !v || (str(v, 5000000) && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v as string))

function validate(p: Project) {
  assert(p?.version === 1 && str(p.name, 260) && ratios.includes(p.ratio))
  assert(uuidList(p.media) && uuidList(p.blocks) && uuidList(p.board))
  const media = new Map(p.media.map(m => [m.id, m]))
  const blocks = new Set(p.blocks.map(b => b.id))
  function recipe(r: Recipe) {
    assert(ratios.includes(r.ratio) && ['720p', '1080p'].includes(r.size) && Object.hasOwn(engines, r.engine))
    assert((r.move === 'auto' || Object.hasOwn(moves, r.move)) && Object.hasOwn(looks, r.look) && str(r.prompt))
    assert(
      num(r.seconds, 15, 3) &&
        num(r.strength, 100) &&
        Array.isArray(r.frames) &&
        r.frames.length <= 2 &&
        r.frames.every(id => media.get(id)?.kind === 'image'),
    )
  }
  function draft(value: Partial<Recipe>) {
    assert(value && typeof value === 'object' && !Array.isArray(value))
    const defaults = defaultRecipe({ ...p, links: [] })
    assert(Object.keys(value).every(k => Object.hasOwn(defaults, k)))
    recipe({ ...defaults, ...value })
  }
  if (p.draft !== undefined) draft(p.draft)
  function clip(c: Clip) {
    const m = media.get(c.asset)
    assert(str(c.name, 300) && m && m.kind !== 'audio' && (!c.end || media.get(c.end)?.kind === 'image'))
    assert(
      num(c.seconds, 86400, 0.001) &&
        num(c.trim, 86400) &&
        num(c.volume, 1) &&
        num(c.strength, 100) &&
        str(c.caption, 500),
    )
    assert(
      ['cut', 'dissolve', 'fade'].includes(c.transition) &&
        Object.hasOwn(moves, c.move) &&
        Object.hasOwn(looks, c.look),
    )
    if (c.source) assert(blocks.has(c.source))
    if (c.framing !== undefined) assert(num(c.framing, 100))
    if (c.recipe) recipe(c.recipe)
  }
  for (const b of p.blocks) {
    assert(
      ['image', 'video', 'text'].includes(b.kind) &&
        str(b.title, 300) &&
        num(b.x, 1e7, -1e7) &&
        num(b.y, 1e7, -1e7),
    )
    if (b.kind === 'text') assert(str(b.text))
    if (b.aspect !== undefined) assert(num(b.aspect, 10000, 0.0001))
    if (b.draft !== undefined) draft(b.draft)
    if (b.asset) assert(media.get(b.asset)?.kind === 'image')
    if (b.takes) {
      assert(uuidList(b.takes) && num(b.active || 0, b.takes.length - 1) && Number.isInteger(b.active || 0))
      b.takes.forEach(clip)
    }
  }
  assert(Array.isArray(p.links) && p.links.length <= 8000)
  const graph = { ...p, links: [] as Project['links'] }
  for (const { source, target } of p.links) {
    assert(canConnect(graph, source, target))
    graph.links.push({ source, target })
  }
  p.board.forEach(clip)
  if (p.music) assert(media.get(p.music.asset)?.kind === 'audio' && num(p.music.volume, 1))
}
export async function loadArchive(file: Blob): Promise<Project> {
  if (file.size > maxBytes + 1024 ** 2) throw new Error('Please open a FrameWork file smaller than 512 MB.')
  try {
    let sum = 0,
      count = 0
    const data = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: f => {
        assert(++count <= 3001 && f.compression === 0 && f.originalSize === f.size)
        assert(f.name === 'project.json' || /^media\/[a-zA-Z0-9-]+$/.test(f.name))
        sum += f.originalSize
        assert(sum <= maxBytes)
        return true
      },
    })
    const p = JSON.parse(strFromU8(data['project.json'])) as Project
    assert(uuidList(p.media))
    p.media = p.media.map(({ mime, ...m }: PackedMedia) => {
      assert(!('file' in m) && str(m.name, 300) && ['image', 'video', 'audio'].includes(m.kind))
      assert(raster(m.thumbnail) && raster(m.depth))
      if (m.seconds !== undefined) assert(num(m.seconds, 86400, 0.001))
      if (m.aspect !== undefined) assert(num(m.aspect, 10000, 0.0001))
      const builtIn = stock.find(s => s.id === m.id)
      if (!mime) {
        assert(builtIn && m.kind === builtIn.kind)
        return { ...builtIn }
      }
      assert(
        !builtIn &&
          /^(image\/(png|jpeg|webp)|audio\/[a-zA-Z0-9.+-]+|video\/[a-zA-Z0-9.+-]+)$/.test(mime) &&
          mime.startsWith(m.kind + '/'),
      )
      const bytes = data['media/' + m.id]
      assert(bytes?.length && bytes.length <= maxMedia)
      return { ...m, file: new Blob([new Uint8Array(bytes)], { type: mime }) }
    })
    validate(p)
    return { ...p, id: makeId(), updated: Date.now() }
  } catch {
    throw new Error('Cannot open this project. Choose a .framework file saved by this editor.')
  }
}
