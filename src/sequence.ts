import {
  blockHeight,
  blockWidth,
  inferMove,
  makeClip,
  makeId,
  type Block,
  type Clip,
  type Media,
  type Project,
  type Recipe,
} from './model'
import { inferLook } from './media/camera'

export const example = `3s Pan right over the highlands at dawn
4s Slowly push in on the explorer
5s Pull back from the eclipse`
export type Direction = { prompt: string; seconds: number }
export type ShotPlan = Direction & { image: Media }

export function readDirections(script: string): Direction[] {
  const lines = script
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean)
  if (lines.length > 12)
    throw new Error('Build up to 12 shots at once. You can add another group after this one.')
  return lines.map((line, index) => {
    const value = line.replace(/^\d+[.)]\s+|^[-•]\s+/, '')
    const lead = value.match(/^\[?(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s)\]?(?=\s|$|:|—|–|-)[\s:—–-]*/i)
    const seconds = lead ? Number(lead[1]) : 5
    const prompt = value.slice(lead?.[0].length || 0).trim()
    const label = 'Shot ' + (index + 1)
    if (!Number.isInteger(seconds) || seconds < 3 || seconds > 15)
      throw new Error(label + ' needs a whole duration between 3 and 15 seconds.')
    if (!prompt) throw new Error(label + ' needs a camera direction.')
    if (prompt.length > 3000) throw new Error(label + ' is longer than 3,000 characters.')
    return { prompt, seconds }
  })
}

export function localTake(recipe: Recipe) {
  const { prompt, frames, seconds, strength } = recipe
  const move = recipe.move === 'auto' ? inferMove(prompt) : recipe.move
  const look = recipe.look === 'natural' ? inferLook(prompt) : recipe.look
  return makeClip(prompt.trim().slice(0, 44) || 'New shot', frames[0], {
    recipe,
    end: frames[1],
    seconds,
    move,
    strength,
    look,
  })
}

// Each line becomes an editable prompt and a reference feeding a video node.
// Keep existing nodes and edits in place. Add the whole group as one undo step.
export function createSequence(p: Project, plans: ShotPlan[], added: Media[], maps: Record<string, string>) {
  const media = [...p.media, ...added].map(m => (maps[m.id] ? { ...m, depth: maps[m.id] } : m))
  const blocks: Block[] = [],
    shots: Clip[] = [],
    links: Project['links'] = []
  const start = p.blocks.length ? Math.max(...p.blocks.map(b => b.x + blockWidth(b))) + 220 : 0
  let y = Math.min(0, ...p.blocks.map(b => b.y))
  for (const { prompt, seconds, image } of plans) {
    const n = String(p.board.length + shots.length + 1).padStart(2, '0')
    const recipe: Recipe = {
      engine: 'depth',
      prompt,
      seconds,
      frames: [image.id],
      ratio: p.ratio,
      move: 'auto',
      look: 'natural',
      strength: 65,
      size: '1080p',
    }
    const take = localTake(recipe)
    const text: Block = { id: makeId(), title: 'Direction ' + n, kind: 'text', text: prompt, x: start, y }
    const still: Block = {
      id: makeId(),
      title: image.name,
      kind: 'image',
      asset: image.id,
      aspect: image.aspect,
      x: start,
      y: y + blockHeight(text) + 60,
    }
    const width = Math.max(blockWidth(text), blockWidth(still))
    text.x += (width - blockWidth(text)) / 2
    still.x += (width - blockWidth(still)) / 2
    const video: Block = {
      id: makeId(),
      kind: 'video',
      title: 'Shot ' + n,
      x: start + width + 116,
      y,
      takes: [take],
    }
    const height = still.y + blockHeight(still) - y
    video.y += (height - blockHeight(video)) / 2
    blocks.push(text, still, video)
    links.push({ source: text.id, target: video.id }, { source: still.id, target: video.id })
    shots.push({ ...take, id: makeId(), source: video.id })
    y += height + 115
  }
  return {
    project: {
      ...p,
      media,
      blocks: [...p.blocks, ...blocks],
      links: [...p.links, ...links],
      board: [...p.board, ...shots],
    },
    shots,
    blocks,
  }
}
