import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  appendTake,
  arrange,
  atTime,
  blockHeight,
  canConnect,
  connect,
  defaultRecipe,
  disconnect,
  duration,
  findBlock,
  frameSize,
  freePosition,
  inferMove,
  makeClip,
  newProject,
  patchBlock,
  patchDraft,
  removeBlocks,
  resolveRecipe,
  sampleProject,
  syncBoard,
  timecode,
  type Block,
} from '../src/model.ts'
import { modify, step, type History } from '../src/storage.ts'
import { inferenceSize, normalizeDepth, prepareInput } from '../src/media/depth.ts'
import { inferLook, motion } from '../src/media/camera.ts'

test('sample contains a two-input keyframe, a reveal and an 8-second cut', () => {
  const p = sampleProject()
  assert.equal(p.blocks.length, 4)
  assert.deepEqual(defaultRecipe(p, p.blocks[3]).frames, ['ridge', 'eclipse'])
  assert.equal(duration(p.board), 8)
  assert.equal(atTime(p.board, 2.999)?.index, 0)
  assert.equal(atTime(p.board, 3)?.index, 1)
  assert.equal(atTime(p.board, 8)?.t, 1)
  assert.equal(atTime(p.board, -1)?.t, 0)
  assert.equal(atTime([], 0), undefined)
})
test('time labels retain fractional cuts and carry rounding correctly', () => {
  assert.equal(timecode(8), '00:08')
  assert.equal(timecode(2.5), '00:02.5')
  assert.equal(timecode(8.011), '00:08.01')
  assert.equal(timecode(59.999), '01:00')
  assert.equal(timecode(123, true), '02:03.00')
})
test('the encoder always gets even landscape, vertical and square dimensions', () => {
  assert.deepEqual(frameSize('16:9', 1080), { width: 1920, height: 1080 })
  assert.deepEqual(frameSize('9:16', 720), { width: 720, height: 1280 })
  assert.deepEqual(frameSize('1:1', 540), { width: 540, height: 540 })
})
test('reject dangling links, self-links, reverse links and duplicate edges', () => {
  const p = sampleProject()
  for (const [a, b] of [
    ['hero', 'idea'],
    ['idea', 'hero'],
    ['hero', 'hero'],
    ['hero', 'unknown'],
    ['reveal', 'location'],
    ['hero', 'location'],
  ]) {
    assert.equal(canConnect(p, a, b), false)
    assert.equal(connect(p, a, b), p)
  }
})
test('an image has at most two reference frames and can still accept prompts', () => {
  const p = sampleProject()
  const extra: Block = { id: 'third', kind: 'image', asset: 'eclipse', title: 'Eclipse', x: 5, y: 0 }
  const q = connect({ ...p, blocks: [...p.blocks, extra] }, 'location', 'reveal')
  assert.equal(canConnect(q, 'third', 'reveal'), false)
  assert.equal(canConnect(q, 'idea', 'reveal'), true)
  assert.deepEqual(defaultRecipe(q, q.blocks[3]).frames, ['ridge', 'highlands'])
})
test('removing nodes does not erase finished board content', () => {
  const p = removeBlocks(sampleProject(), ['reveal', 'hero'])
  assert.equal(p.links.length, 0)
  assert.equal(p.blocks.length, 2)
  assert.equal(p.board[1].source, undefined)
  assert.equal(p.board[1].asset, 'ridge')
  assert.equal(duration(p.board), 8)
})
test('detach affects the next generation and leaves a completed take intact', () => {
  const p = disconnect(sampleProject(), 'hero', 'reveal')
  assert.deepEqual(resolveRecipe(p, p.blocks[3]).frames, ['eclipse'])
  assert.equal(p.blocks[3].takes?.[0].asset, 'ridge')
  const restored = connect(p, 'hero', 'reveal')
  assert.deepEqual(resolveRecipe(restored, restored.blocks[3]).frames, ['ridge', 'eclipse'])
})
test('a take keeps explicit frame and prompt overrides until rewired', () => {
  const p = patchDraft(sampleProject(), 'reveal', { frames: ['eclipse'], prompt: 'Static sky' })
  const recipe = resolveRecipe(p, p.blocks[3])
  const b = appendTake(p.blocks[3], makeClip('Alternate', 'eclipse', { recipe }))
  assert.deepEqual(resolveRecipe(p, b).frames, ['eclipse'])
  assert.equal(resolveRecipe(p, b).prompt, 'Static sky')
  const q = connect(patchBlock(p, b.id, b), 'location', 'reveal')
  assert.deepEqual(resolveRecipe(q, q.blocks[3]).frames, ['ridge', 'highlands'])
})
test('removing the source clears its next-take input but preserves the rendered shot', () => {
  const p = removeBlocks(sampleProject(), ['hero'])
  const b = findBlock(p, 'reveal')!
  assert.deepEqual(resolveRecipe(p, b).frames, ['eclipse'])
  assert.equal(b.takes![0].asset, 'ridge')
  assert.equal(p.board[1].asset, 'ridge')
})
test('a square project offers a supported format for new cloud videos', () => {
  const p = { ...newProject(), ratio: '1:1' as const }
  assert.equal(defaultRecipe(p, undefined, true).ratio, '16:9')
  assert.equal(defaultRecipe(p).ratio, '1:1')
})
test('draft settings are scoped to their node and an empty canvas has its own draft', () => {
  const p = patchDraft(sampleProject(), 'reveal', { prompt: 'Orbit the ridge', seconds: 10, look: 'amber' })
  const q = patchDraft(p, undefined, { prompt: 'Crane up' })
  assert.equal(resolveRecipe(q, q.blocks[3]).prompt, 'Orbit the ridge')
  assert.equal(resolveRecipe(q, q.blocks[3]).seconds, 10)
  assert.equal(resolveRecipe(q, q.blocks[2]).prompt, '')
  assert.equal(resolveRecipe(q).prompt, 'Crane up')
  assert.equal(p.draft, undefined)
})
test('canvas and composer edits to a text node have one source of truth', () => {
  const p = patchDraft(sampleProject(), 'idea', { prompt: 'First line' })
  assert.equal(p.blocks[0].text, 'First line')
  const q = patchBlock(p, 'idea', { text: 'Second line' })
  assert.equal(resolveRecipe(q, q.blocks[0]).prompt, 'Second line')
})
test('replacing a linked shot retains the editorial settings', () => {
  const p = sampleProject(),
    old = p.board[1]
  old.caption = 'Follow the sun'
  old.framing = 33
  const take = makeClip('Take 2', 'highlands', { seconds: 12 })
  const q = syncBoard(p, { ...p.blocks[3], takes: [take] })
  assert.equal(q.board[1].asset, 'highlands')
  assert.equal(q.board[1].seconds, 12)
  assert.equal(q.board[1].id, old.id)
  assert.equal(q.board[1].caption, old.caption)
  assert.equal(q.board[1].framing, 33)
  assert.equal(q.board[1].transition, 'dissolve')
})
test('arrange respects input columns and finds a clear slot when adding a node', () => {
  const p = arrange(sampleProject())
  const b = findBlock(p, 'hero')!
  assert(b.x > findBlock(p, 'idea')!.x)
  assert(b.x < findBlock(p, 'reveal')!.x)
  const placed = freePosition(p.blocks, b, b)
  assert(placed.y > b.y + blockHeight(b))
})
test('history coalesces typing, restores changes and discards stale redo branches', () => {
  const original = newProject()
  let h: History = { past: [], future: [], active: original }
  h = modify(h, p => ({ ...p, name: 'A' }), 'name', 200)
  h = modify(h, p => ({ ...p, name: 'AB' }), 'name', 400)
  h = modify(h, p => ({ ...p, name: 'ABC' }), 'name', 1300)
  assert.equal(h.past.length, 2)
  const undo = step(h)
  assert.equal(undo.active.name, 'AB')
  assert.equal(step(undo, true).active.name, 'ABC')
  assert.equal(step(undo).active.name, original.name)
  assert.equal(modify(undo, p => ({ ...p, name: 'C' })).future.length, 0)
})
test('prompted movement and color cues resolve to selectable presets', () => {
  for (const [s, v] of [
    ['slow pull back', 'pull'],
    ['dolly out', 'pull'],
    ['shot pans left', 'left'],
    ['drift right', 'right'],
    ['rise above', 'rise'],
    ['orbit', 'orbit'],
    ['no movement', 'still'],
    ['push in', 'push'],
  ])
    assert.equal(inferMove(s), v)
  assert.equal(inferLook('A warm afternoon'), 'amber')
  assert.equal(inferLook('black and white'), 'noir')
  assert.equal(inferLook('mountains'), 'natural')
})
test('dolly paths reverse exactly and a locked camera never changes', () => {
  const start = motion('push', 0, 60)
  assert.deepEqual(start, motion('pull', 1, 60))
  assert(motion('push', 0.7, 60).z > start.z)
  assert.deepEqual(motion('still', 1, 80), motion('still', 0, 80))
})
test('depth input keeps a patch-aligned grid and ignores alpha', () => {
  assert.deepEqual(inferenceSize(1920, 1080), { width: 518, height: 294 })
  assert.deepEqual(inferenceSize(300, 2400), { width: 140, height: 518 })
  const a = prepareInput(new Uint8Array([255, 0, 0, 0, 0, 0, 255, 255]))
  assert(a[0] > 2 && a[1] < -2 && a[5] > 2)
  assert.deepEqual([...normalizeDepth(new Float32Array([1, 1, 1]))], [0, 0, 0])
  assert.deepEqual([...normalizeDepth(new Float32Array([10, 20, 30]))], [0, 128, 255])
})
