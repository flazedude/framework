// Exercise the signed, installed copy with isolated data and dummy credentials.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

const executable = process.argv[2]
assert(executable)
const data = await mkdtemp(join(tmpdir(), 'framework-mac-test-'))
const key = 'frame-test-' + crypto.randomUUID(),
  secret = crypto.randomUUID()
const address = 'socks5://user:' + secret + '@127.0.0.1:1080'
const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
const info = page => page.evaluate(async () => await (await fetch('/api/models')).json())
async function launch(check) {
  const sockets = createServer()
  sockets.listen(0, '127.0.0.1')
  await once(sockets, 'listening')
  const port = sockets.address().port
  await new Promise(resolve => sockets.close(resolve))
  const cdp = 'http://127.0.0.1:' + port
  const proc = spawn(
    executable,
    ['--user-data-dir=' + data, '--remote-debugging-port=' + port, '--remote-debugging-address=127.0.0.1'],
    { stdio: ['ignore', 'inherit', 'inherit'] },
  )
  let browser, page
  try {
    for (let n = 0; n < 160; n++) {
      if (proc.exitCode !== null || proc.signalCode) throw Error('FrameWork stopped at launch.')
      const ready = await fetch(cdp + '/json/version').catch(() => null)
      if (ready?.ok) break
      await delay(250)
    }
    browser = await chromium.connectOverCDP(cdp, { timeout: 20000 })
    const context = browser.contexts()[0]
    page = context.pages()[0] || (await context.waitForEvent('page', { timeout: 40000 }))
    page.setDefaultTimeout(20000)
    page.on('pageerror', e => console.error('Renderer error', e.message.slice(0, 240)))
    page.on('console', e => {
      if (e.type() === 'error') console.error('Renderer error', e.text().slice(0, 240))
    })
    await page.locator('.react-flow').waitFor()
    assert.equal(page.url(), 'framework://studio/')
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
    assert.equal(await page.evaluate(() => window.isSecureContext), true)
    const state = await info(page)
    assert.equal(state.mode, 'desktop')
    assert.equal(state.locked, false, 'Keychain-backed settings could not be opened.')
    await check(page, state)
  } catch (err) {
    if (page)
      console.error(
        'Window status',
        page.url().slice(0, 100),
        (
          await page
            .locator('body')
            .innerText({ timeout: 2000 })
            .catch(() => '')
        ).slice(-650),
      )
    throw err
  } finally {
    await browser?.close().catch(() => {})
    if (proc.exitCode === null && !proc.signalCode) {
      const end = once(proc, 'exit')
      proc.kill('SIGTERM')
      const timer = setTimeout(() => proc.kill('SIGKILL'), 6000)
      try {
        await end
      } finally {
        clearTimeout(timer)
      }
    }
  }
}
async function settings(page) {
  await button(page, 'Workspace settings').click()
  await page.locator('.popup button').filter({ hasText: 'Model settings' }).first().click()
  await page.locator('.connections').waitFor()
}
try {
  console.log('Launching installed app on', process.arch)
  let project
  await launch(async (page, state) => {
    assert(!state.openai && !state.proxy.enabled)
    await page.locator('.save-state.saved').waitFor({ state: 'attached' })
    project = await page.evaluate(() => localStorage.getItem('framework-last'))
    assert(project)
    assert.equal(await page.locator('.react-flow__node').count(), 4)
    assert.equal(
      await page.evaluate(async () => {
        const file = await fetch('/ai/depth.onnx')
        return file.ok && (await file.arrayBuffer()).byteLength > 10000000
      }),
      true,
    )
    await settings(page)
    await button(page, 'Subscriptions').click()
    await button(page, 'Continue with ChatGPT').waitFor()
    await button(page, 'Models').click()
    await button(page, 'OpenAI').click()
    await page.getByLabel('OpenAI API key').fill(key)
    await button(page, 'Save key').click()
    await page.locator('.connection-message').waitFor()
    await button(page, 'Proxy').click()
    await page.getByLabel('Proxy URL').fill(address)
    await button(page, 'Save and enable').click()
    await page.getByText('socks5h://127.0.0.1:1080', { exact: true }).waitFor()
    await button(page, 'Done').click()
    const now = await info(page)
    assert(now.proxy.enabled && now.openai)
    for (const marker of [key, secret]) {
      assert(!JSON.stringify(now).includes(marker))
      assert(!(await page.evaluate(() => JSON.stringify(localStorage))).includes(marker))
    }
    const stored = await readFile(join(data, 'connections.enc'))
    assert(!stored.includes(key) && !stored.includes(secret))
    await page.locator('.direction').fill('Slowly pan right at dawn')
    await page.locator('.save-state.saved').waitFor({ state: 'attached' })
    await delay(500)
    console.log('Editor, local model, encrypted settings and provider controls OK.')
  })
  await launch(async (page, state) => {
    assert.equal(await page.evaluate(() => localStorage.getItem('framework-last')), project)
    assert.equal(await page.locator('.direction').inputValue(), 'Slowly pan right at dawn')
    assert(state.openai && state.proxy.enabled)
    await settings(page)
    await button(page, 'OpenAI').click()
    await button(page, 'Remove key').click()
    await page.getByText('Key removed.').waitFor()
    await button(page, 'Proxy').click()
    await button(page, 'Remove proxy').click()
    await page.locator('.connection-message').waitFor()
    await button(page, 'Done').click()
    const cleared = await info(page)
    assert(!cleared.openai && !cleared.proxy.enabled && !cleared.proxy.address)
    console.log('Saved project, proxy and encrypted key restored after restart. Removal passed.')
    await button(page, 'Preview').click()
    await page.locator('.view-player').waitFor()
    await button(page, 'Close').click()
    await button(page, 'Export').click()
    // Capture rendered bytes before the native save dialog opens on CI.
    await page.evaluate(() => {
      const click = HTMLAnchorElement.prototype.click
      HTMLAnchorElement.prototype.click = function () {
        if (!this.download) return click.call(this)
        void fetch(this.href)
          .then(r => r.blob())
          .then(blob => (window.exported = { bytes: blob.size, type: blob.type }))
      }
    })
    await button(page, 'Export MP4').click()
    await page.waitForFunction(
      () => window.exported || document.querySelector('.export-modal [role="alert"]'),
      null,
      { timeout: 160000 },
    )
    const media = await page.evaluate(() => window.exported)
    assert(media?.bytes > 10000 && media.type === 'video/mp4', 'Expected an MP4 export')
    console.log('Rendered a sample movie on macOS.', media)
  })
} finally {
  await rm(data, { recursive: true, force: true })
}
