import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { stat } from 'node:fs/promises'
import ffprobe from '@ffprobe-installer/ffprobe'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { browserSession, studio, file } from './helpers.mjs'

function checkVideo(path, codec, width, height, seconds, audio) {
  const info = JSON.parse(
    execFileSync(ffprobe.path, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path]),
  )
  const vid = info.streams.find(s => s.codec_type === 'video')
  assert.equal(vid.codec_name, codec)
  assert.equal(vid.width, width)
  assert.equal(vid.height, height)
  assert(Math.abs(Number(info.format.duration) - seconds) < 0.08)
  if (audio) assert.equal(info.streams.find(s => s.codec_type === 'audio')?.codec_name, audio)
  else assert(!info.streams.some(s => s.codec_type === 'audio'))
  const raw = execFileSync(ffmpeg.path, [
    '-loglevel',
    'error',
    '-i',
    path,
    '-filter:v',
    'fps=3,scale=64:36,format=gray',
    '-f',
    'rawvideo',
    '-',
  ])
  const n = 64 * 36
  let diff = 0,
    min = 255,
    max = 0
  for (let i = 0; i < raw.length; i += n) {
    const mean = raw.subarray(i, i + n).reduce((sum, v) => sum + v, 0) / n
    min = Math.min(mean, min)
    max = Math.max(mean, max)
    if (i > 0) for (let j = i; j < i + n; j++) diff += Math.abs(raw[j] - raw[j - n])
  }
  assert(min > 6 && max < 250, 'Empty frames detected')
  assert(diff / raw.length > 0.2, 'Output has no motion')
  console.log(
    'Decoded',
    codec,
    width + 'x' + height,
    seconds + 's',
    audio || 'silent',
    Math.round((diff / raw.length) * 100) / 100,
    'mean change',
  )
}
const browser = await browserSession()
try {
  const { page, click, btn, saved, shot, dialog, wait, menu, done } = await studio(browser, { offline: true })
  const report = async selector => {
    console.log('state', await page.locator(selector).innerText())
  }
  const fillNumber = async (label, value) => {
    const field = page.getByRole('spinbutton', { name: new RegExp(label) })
    await field.fill(String(value))
    await field.press('Enter')
  }
  const output = async (title, path) => {
    const download = page.waitForEvent('download', { timeout: 210000 })
    await click(title, dialog)
    const result = await Promise.race([
      download,
      dialog
        .locator('[role=alert]')
        .waitFor({ timeout: 210000 })
        .then(async () => {
          throw Error(await dialog.locator('[role=alert]').innerText())
        }),
    ])
    await result.saveAs(path)
    await click('Close', dialog)
  }
  const upload = async path => {
    const choose = page.waitForEvent('filechooser')
    await click('Upload media')
    await (await choose).setFiles(path)
  }
  try {
    const source = file('The-Last-Signal.mp4')
    await shot('canvas')
    await click('Storyboard')
    await wait(500)
    await shot('board')
    await click('Preview')
    await dialog.locator('.view-player .play-disc').waitFor({ state: 'attached' })
    await wait(470)
    await shot('watch')
    await click('Close', dialog)
    await click('Export')
    await shot('export')
    if (process.env.SKIP_MP4) {
      await stat(source)
      await click('Close', dialog)
    } else await output('Export MP4', source)
    checkVideo(source, 'h264', 1920, 1080, 8, 'aac')
    await click('Project menu')
    await menu('New project')
    await dialog.locator('input').fill('Vertical cut')
    await click('Create project', dialog)
    await upload(source)
    await page.waitForSelector('.block-video')
    await wait(600)
    const data = await saved()
    assert(data.media.some(m => m.kind === 'video' && m.seconds > 7.99))
    if (await btn('Add to storyboard').count()) await click('Add to storyboard')
    await click('Storyboard')
    await page.getByLabel('Shot name').fill('Opening')
    await fillNumber('Trim start', 1.5)
    await fillNumber('Duration', 2.5)
    await click('9:16')
    await page.getByLabel('Caption').fill('A different horizon')
    await wait(300)
    await shot('board-mobile-cut')
    let state = await saved()
    assert.equal(state.ratio, '9:16')
    assert.equal(state.board[0].trim, 1.5)
    assert.equal(state.board[0].seconds, 2.5)
    assert.equal(state.board[0].caption, 'A different horizon')
    await click('Duplicate shot')
    await page.getByLabel('Shot name').fill('First')
    await click('Move earlier')
    state = await saved()
    assert.equal(state.board.length, 2)
    assert.equal(state.board[0].name, 'First')
    await click('Remove shot')
    assert.equal((await saved()).board.length, 1)
    console.log('Trim, reframe, caption, reorder, duplicate and delete verified')
    await click('Export')
    await dialog.getByLabel('File format').selectOption('webm')
    await dialog.getByLabel('Resolution').selectOption('540')
    await dialog.getByLabel('Frame rate').selectOption('30')
    const vertical = file('portrait.webm')
    await output('Export WEBM', vertical)
    checkVideo(vertical, 'vp9', 540, 960, 2.5, 'opus')
    await click('Canvas')
    await click('Use last frame')
    await page.waitForSelector('.block-image')
    console.log('Captured last frame')
    await page.locator('.direction').fill('A slow pan left in cool light')
    await click('Generate')
    await page
      .getByText(/^(Video ready|New take ready)$/)
      .first()
      .waitFor({ timeout: 45000 })
    state = await saved()
    const still = state.media.find(m => m.kind === 'image' && m.file)
    assert(still.depth > 3000, 'Stored local depth map')
    assert.equal(state.blocks.at(-1).takes[0].move, 'left')
    assert.equal(state.blocks.at(-1).takes[0].look, 'arctic')
    await shot('depth-animation')
    console.log('Generated with local AI and stored ' + still.depth + ' bytes of depth data while offline')
    await click('Project menu')
    const download = page.waitForEvent('download')
    await menu('Save project file')
    const archive = file('portrait.framework')
    await (await download).saveAs(archive)
    await click('Project menu')
    const chooser = page.waitForEvent('filechooser')
    await menu('Import project file')
    await (await chooser).setFiles(archive)
    await wait(750)
    const restored = await saved()
    assert.notEqual(restored.id, state.id)
    assert.deepEqual(restored.media, state.media)
    assert.deepEqual(restored.board, state.board)
    console.log('Round-trip import with real uploaded media OK')
    await done()
  } catch (e) {
    await report('body').catch(() => {})
    await shot('render-failed')
    throw e
  }
} finally {
  await browser.close()
}
