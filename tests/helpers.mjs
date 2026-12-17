import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
export const tmp = resolve('tmp/qa')
await mkdir(tmp, { recursive: true })
export const file = name => tmp + '/' + name
export async function browserSession(extra = []) {
  const executablePath =
    process.env.CHROMIUM_PATH ||
    ['/usr/bin/chromium', '/usr/bin/google-chrome', chromium.executablePath()].find(existsSync)
  if (!executablePath) throw Error('Install Chrome or set CHROMIUM_PATH to test the interface.')
  return chromium.launch({
    executablePath,
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', ...extra],
  })
}
export async function studio(browser, options = {}) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    ...options.view,
  })
  const errors = []
  page.on('pageerror', e => {
    console.error('Page error', e)
    errors.push(e.message)
  })
  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.log('Error', msg.text().slice(0, 220))
      errors.push(msg.text().slice(0, 220))
    }
  })
  page.on('crash', () => {
    errors.push('Browser crashed')
  })
  page.setDefaultTimeout(8500)
  if (!options.online) await page.context().setOffline(true)
  if (options.setup) await options.setup(page)
  const target =
    options.url || pathToFileURL(resolve(options.offline ? 'exports/FrameWork.html' : 'dist/index.html')).href
  await page.goto(target)
  await page.waitForSelector('.react-flow')
  await page.evaluate(() => document.fonts.ready)
  const wait = ms => page.waitForTimeout(ms)
  const btn = (name, scope = page) => scope.getByRole('button', { name, exact: true }).first()
  const click = (name, scope = page) => btn(name, scope).click()
  const text = (name, scope = page) => scope.getByText(name, { exact: true }).first()
  const dialog = page.getByRole('dialog')
  const popup = page.locator('.popup').first()
  const menu = async name => {
    const el = popup
      .locator('button')
      .filter({ has: page.getByText(name, { exact: true }) })
      .first()
    await el.click()
  }
  const shot = async id => {
    await wait(350)
    await page.screenshot({ path: file(id + '.png') })
  }
  const node = id => page.locator('.react-flow__node[data-id="' + id + '"]')
  const db = async () =>
    page.evaluate(
      async () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('framework-studio')
          req.onerror = () => reject(req.error)
          req.onsuccess = () => {
            const q = req.result
              .transaction('projects')
              .objectStore('projects')
              .get(localStorage.getItem('framework-last'))
            q.onerror = () => reject(q.error)
            q.onsuccess = () => {
              const p = q.result
              resolve({
                ...p,
                media: p.media.map(m => ({
                  ...m,
                  file: m.file?.size,
                  depth: m.depth?.length,
                  thumbnail: m.thumbnail?.length,
                })),
              })
              req.result.close()
            }
          }
        }),
    )
  const saved = async () => {
    await page.waitForSelector('.save-state.saved', { state: 'attached' })
    await wait(80)
    return db()
  }
  const done = async () => {
    await page.close()
    assert.deepEqual(errors, [])
  }
  return { page, wait, btn, click, text, dialog, popup, menu, shot, node, db, saved, done, errors }
}
export async function drag(page, selector, dx, dy) {
  const b = await selector.boundingBox()
  assert(b)
  const x = b.x + b.width * 0.55,
    y = b.y + b.height * 0.5
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 10 })
  await page.mouse.up()
}
