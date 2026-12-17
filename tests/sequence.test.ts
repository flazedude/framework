import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSequence, example, readDirections } from '../src/sequence.ts'
import {
  blockHeight,
  blockWidth,
  duration,
  findBlock,
  findMedia,
  incoming,
  newProject,
  patchBlock,
  resolveRecipe,
  sampleProject,
  type Media,
} from '../src/model.ts'

test('shot lists accept numbered lines, seconds and an implicit five-second duration', () => {
  assert.deepEqual(readDirections('1. 3s Pan left\r\n\n2) [6s] Locked off\n• Push in'), [
    { prompt: 'Pan left', seconds: 3 },
    { prompt: 'Locked off', seconds: 6 },
    { prompt: 'Push in', seconds: 5 },
  ])
  assert.deepEqual(readDirections('4 sec — Pull back'), [{ prompt: 'Pull back', seconds: 4 }])
  assert.deepEqual(readDirections(''), [])
  for (const bad of ['4s', '2s Tilt', '3.5s Dolly', '16s Orbit', 'Too many\n'.repeat(13), 'a'.repeat(3001)]) {
    assert.throws(() => readDirections(bad))
  }
})
test('shot list adds an ordered edit with no changes to prior shots or canvas nodes', () => {
  const p = sampleProject()
  const plans = readDirections(example).map((row, i) => ({ ...row, image: p.media[i + 1] }))
  const { project: q, shots, blocks } = createSequence(p, plans, [], {})
  assert.equal(duration(shots), 12)
  assert.equal(duration(q.board), 20)
  assert.deepEqual(
    shots.map(c => c.move),
    ['right', 'push', 'pull'],
  )
  assert.deepEqual(q.blocks.slice(0, p.blocks.length), p.blocks)
  assert.deepEqual(q.links.slice(0, p.links.length), p.links)
  assert.deepEqual(q.board.slice(0, 2), p.board)
  assert.equal(blocks.length, 9)
  for (const s of shots) {
    const video = findBlock(q, s.source)!
    const [text, frame] = incoming(q, s.source)
    assert.equal(text.kind, 'text')
    assert.equal(frame.asset, s.asset)
    assert.equal(resolveRecipe(q, video).prompt, text.text)
    assert.equal(resolveRecipe(patchBlock(q, text.id, { text: 'Tilt up' }), video).prompt, 'Tilt up')
  }
  for (const a of blocks)
    for (const b of q.blocks) {
      if (a === b) continue
      assert(
        a.x + blockWidth(a) <= b.x ||
          b.x + blockWidth(b) <= a.x ||
          a.y + blockHeight(a) <= b.y ||
          b.y + blockHeight(b) <= a.y,
      )
    }
})
test('new media and depth maps are stored once per source when a shot list reuses a still', () => {
  const p = newProject()
  const image: Media = { id: 'new-image', name: 'New image', kind: 'image', aspect: 9 / 16 }
  const plans = readDirections(example).map(row => ({ ...row, image }))
  const { project: q } = createSequence(p, plans, [image], { 'new-image': 'inferred' })
  assert.equal(q.media.length, p.media.length + 1)
  assert.equal(findMedia(q, image.id)?.depth, 'inferred')
  assert.equal(image.depth, undefined)
  assert.equal(q.board.length, 3)
})
