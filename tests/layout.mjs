import assert from 'node:assert/strict'
import { browserSession, studio } from './helpers.mjs'
const b = await browserSession()
const sizes = [
  [1440, 900],
  [1280, 800],
  [1366, 768],
  [1920, 1080],
  [1180, 774],
  [1100, 700],
  [1024, 768],
  [936, 680],
  [900, 600],
  [820, 1180],
  [800, 700],
  [768, 1024],
  [720, 620],
  [699, 681],
  [600, 890],
  [480, 800],
  [430, 932],
  [390, 844],
  [375, 667],
  [360, 780],
  [320, 568],
  [844, 390],
  [667, 375],
]
try {
  const { page, wait, shot, done } = await studio(b)
  const issues = []
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await wait(500)
    const report = await page.evaluate(() => {
      const errors = []
      const rect = selector => document.querySelector(selector).getBoundingClientRect()
      const intersects = (a, b) =>
        a.top < b.bottom - 1 && a.left < b.right - 1 && a.right > b.left + 1 && a.bottom > b.top + 1
      const boxes = [
        '.project-title',
        '.mode-tabs',
        '.top-actions',
        '.canvas-tools',
        '.zoom-tools',
        '.corner-tools',
        '.composer',
        '.node-tools',
        '.block-video',
        '.block-image',
        '.block-text',
      ]
      for (const [i, s] of boxes.entries()) {
        const box = rect(s)
        if (!box.width) continue
        if (box.left < -0.5 || box.top < 0 || box.right > innerWidth + 0.5 || box.bottom > innerHeight + 0.5)
          errors.push(s + ' clips')
        for (const other of boxes.slice(i + 1))
          if (rect(other).width && intersects(box, rect(other))) errors.push(s + ' overlaps ' + other)
      }
      for (const el of document.querySelectorAll(
        '.direction,.copy,.block-title,.composer-controls,.top-actions,.project-title,.mode-tabs',
      )) {
        if (el.clientWidth && el.scrollWidth > el.clientWidth + 2)
          errors.push(el.className + ' overflow X ' + (el.scrollWidth - el.clientWidth))
        if (
          el.matches('.direction,.copy,.block-title') &&
          el.clientHeight &&
          el.scrollHeight > el.clientHeight + 2
        )
          errors.push(el.className + ' overflow Y ' + (el.scrollHeight - el.clientHeight))
      }
      return errors
    })
    if (report.length) issues.push({ width, height, report })
    if (report.length || [1440, 1280, 390, 375, 844, 768].includes(width))
      await shot('screen-' + width + '-' + height)
  }
  console.log('Checked', sizes.length, 'sizes.', issues)
  await done()
  assert.deepEqual(issues, [])
} finally {
  await b.close()
}
