import { test } from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { pack, loadArchive } from '../src/archive.ts'
import { sampleProject, type Project } from '../src/model.ts'

const blob = (v: Uint8Array) => new Blob([new Uint8Array(v)])
test('a project archive preserves the film and embedded media, opening as a separate editable copy', async () => {
  const p = sampleProject()
  const media = new Blob([new Uint8Array([255, 215, 255])], { type: 'image/jpeg' })
  p.media.push({ id: 'my-frame', name: 'Reference', file: media, kind: 'image' })
  p.blocks[3].draft = { frames: ['my-frame'], strength: 28 }
  const bytes = await pack(p)
  const contents = unzipSync(bytes)
  assert.deepEqual(Object.keys(contents).sort(), ['media/my-frame', 'project.json'])
  const copy = await loadArchive(blob(bytes))
  assert.notEqual(copy.id, p.id)
  assert.equal(copy.name, p.name)
  assert.deepEqual(copy.blocks, p.blocks)
  assert.deepEqual(copy.board, p.board)
  assert.deepEqual(copy.links, p.links)
  assert.equal(copy.media.at(-1)?.file?.type, media.type)
  assert.deepEqual(await copy.media.at(-1)?.file?.arrayBuffer(), await media.arrayBuffer())
})
test('broken project metadata, invalid inputs, bad links and out-of-range edits fail on import', async () => {
  const changes: Array<(p: Project) => unknown> = [
    p => p.blocks.push(p.blocks[0]),
    p => p.links.push({ source: 'hero', target: 'location' }),
    p => p.links.push({ source: 'absent', target: 'reveal' }),
    p => (p.board[0].seconds = -1),
    p => (p.board[0].framing = 200),
    p => (p.blocks[2].asset = 'missing'),
    p => (p.blocks[3].draft = { frames: ['score'] }),
    p => (p.board[0].asset = 'score'),
    p => (p.media[0].thumbnail = 'https://example.org/foreign.png'),
    p => (p.draft = { prompt: 'n'.repeat(3001) }),
    p => (p.board[1].source = 'missing'),
  ]
  for (const change of changes) {
    const p = sampleProject()
    change(p)
    await assert.rejects(loadArchive(blob(await pack(p))), /Cannot open/)
  }
})
test('reject missing, compressed, malformed or unexpected project entries', async () => {
  const manifest = strToU8(JSON.stringify(sampleProject()))
  for (const v of [
    zipSync({ 'project.json': manifest, 'stray.txt': manifest }, { level: 0 }),
    zipSync({ 'project.json': manifest }, { level: 7 }),
    zipSync({ 'project.json': strToU8('broken') }, { level: 0 }),
    zipSync({}),
    new Uint8Array([1, 2, 3]),
  ])
    await assert.rejects(loadArchive(blob(v)), /Cannot open/)
})
