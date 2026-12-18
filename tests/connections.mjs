import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { browserSession, studio, file } from './helpers.mjs'
import { studioService } from '../scripts/cloud/service.mjs'
import { appProtocol } from '../desktop/protocol.mjs'
import { generateMedia } from '../scripts/cloud/generation.mjs'

// Simulate provider responses, leaving the real settings UI, desktop protocol,
// routing, credentials, streamed planner and import code under test.
const { privateKey, publicKey } = await generateKeyPair('RS256')
const jwk = { ...(await exportJWK(publicKey)), kid: 'studio' }
const fixtureKey = 'fixture-' + crypto.randomUUID()
const marker = crypto.randomUUID()
const planText =
  '4s Pan left across the inlet\n5s Push in on the fishing boat\n6s Pull back to reveal the mountains'
const movie = await readFile(file('The-Last-Signal.mp4'))
let stored = {},
  app
const requests = []
function restart() {
  const service = studioService({
    initial: structuredClone(stored),
    persist: async state => {
      stored = structuredClone(state)
    },
    login: async () => ({
      clientId: 'studio',
      code: 'login',
      nonce: 'nonce',
      verifier: 'verifier',
      redirect: 'http://127.0.0.1:2333/auth/callback',
    }),
    generator: (input, keys, send, signal) => generateMedia(input, keys, send, signal, async () => {}),
    network: route => async (url, opts) => {
      assert(route.includes(marker))
      requests.push({ url, method: opts.method, body: opts.body })
      if (opts.method === 'HEAD') return new Response(null, { status: 401 })
      if (url.endsWith('/organization')) return Response.json({})
      if (url.endsWith('/image_to_video')) {
        assert.equal(opts.headers.Authorization, 'Bearer ' + fixtureKey)
        return Response.json({ id: 'fixture' })
      }
      if (url.endsWith('/v1/tasks/fixture'))
        return Response.json({ status: 'SUCCEEDED', output: ['https://assets.runwayml.com/video.mp4'] })
      if (url === 'https://assets.runwayml.com/video.mp4')
        return new Response(movie, { headers: { 'Content-Type': 'video/mp4' } })
      if (url.endsWith('/oauth/token')) {
        const id_token = await new SignJWT({ nonce: 'nonce', email: 'sample@example.invalid' })
          .setProtectedHeader({ alg: 'RS256', kid: 'studio' })
          .setIssuedAt()
          .setExpirationTime('1h')
          .setSubject('user')
          .setAudience('studio')
          .setIssuer('https://auth.openai.com')
          .sign(privateKey)
        return Response.json({
          access_token: fixtureKey,
          scope: 'chatgpt.tokens.use.direct',
          token_type: 'Bearer',
          expires_in: 3600,
          id_token,
        })
      }
      if (url.endsWith('jwks.json')) return Response.json({ keys: [jwk] })
      if (url.endsWith('/v1/models'))
        return Response.json({ models: [{ slug: 'plan', visibility: 'list', display_name: 'Test planner' }] })
      if (url.endsWith('/v1/responses')) {
        const delta = JSON.stringify({ type: 'response.output_text.delta', delta: planText })
        return new Response('data: ' + delta + '\n\ndata: {"type":"response.completed"}\n\n')
      }
      throw Error('Unexpected network call')
    },
  })
  app = appProtocol('dist', service)
}
restart()
const browser = await browserSession()
try {
  const { page, click, menu, dialog, popup, shot, saved, done } = await studio(browser, {
    online: true,
    url: 'http://localhost:5808/',
    setup: async tab => {
      await tab.route('**/*', async route => {
        const request = route.request()
        const url = new URL(request.url())
        if (url.host !== 'localhost:5808') return route.abort()
        const res = await app(
          new Request('framework://studio' + url.pathname, {
            headers: { ...request.headers(), origin: 'framework://studio' },
            method: request.method(),
            body: request.postData(),
          }),
        )
        const body = Buffer.from(await res.arrayBuffer())
        if (url.pathname.startsWith('/api/') && url.pathname !== '/api/generate') {
          assert(!body.includes(marker))
          assert(!body.includes(fixtureKey))
        }
        await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body })
      })
    },
  })
  const settings = async () => {
    await click('Workspace settings')
    await menu('Model settings')
  }
  await settings()
  await click('Proxy')
  await page.getByLabel('Proxy URL').fill('socks5://abc:' + marker + '@127.0.0.1:1080')
  await click('Test proxy')
  await page.locator('.probe-results .reached').last().waitFor()
  assert.equal(await page.locator('.probe-results .reached').count(), 5)
  await click('Save and enable')
  await page.locator('.proxy-switch[aria-checked=true]').waitFor()
  await shot('connections-network')
  await click('Models')
  await click('Runway')
  await page.getByLabel('Runway API key').fill(fixtureKey)
  await click('Test key')
  await page.getByText(/Runway accepted/).waitFor()
  await click('Save key')
  await page.getByText(/Key saved/).waitFor()
  assert.equal(await page.getByLabel('Runway API key').inputValue(), '')
  await shot('connections-provider')
  await click('Done')
  restart()
  await page.reload()
  await page.locator('.react-flow').waitFor()
  await click('Model')
  await popup.getByRole('button', { name: /Gen-4.5.*Configured/ }).click()
  assert.equal(await page.locator('.frame-slot').count(), 1)
  await click('Generate')
  assert.match(await dialog.innerText(), /Runway API credits/)
  assert.match(await dialog.innerText(), /Proxy enabled/)
  await click('Cancel')
  assert(!requests.some(r => r.url.endsWith('image_to_video')))
  await click('Generate')
  await click('Generate', dialog)
  await page.locator('.toast').filter({ hasText: 'New take ready' }).waitFor()
  const project = await saved()
  assert.equal(project.blocks.find(b => b.id === 'reveal').takes.at(-1).recipe.engine, 'runway')
  assert(!JSON.stringify(project).includes(fixtureKey) && !JSON.stringify(project).includes(marker))
  assert.equal(requests.filter(r => r.url.endsWith('image_to_video')).length, 1)
  await settings()
  await click('Subscriptions')
  await shot('connections-plans')
  await click('Continue with ChatGPT')
  await click('Got it')
  await click('Build a shot list', dialog)
  await page.getByLabel('Film idea').fill('Quiet moments at sea')
  await page.getByText('Test planner', { exact: true }).waitFor({ state: 'attached' })
  await shot('connections-planner')
  assert(!requests.some(r => r.url.endsWith('responses')))
  await click('Draft shots')
  await page.locator('.sequence-shot').nth(2).waitFor()
  assert.equal(await page.getByLabel('Shot directions').inputValue(), planText)
  assert.deepEqual(JSON.parse(requests.find(r => r.url.endsWith('responses')).body).input, [
    { role: 'user', content: 'Quiet moments at sea' },
  ])
  await click('Create 3 shots')
  await page.locator('.sequence-modal').waitFor({ state: 'detached' })
  assert.equal((await saved()).board.length, 5)
  await click('Canvas')
  await click('Model')
  await menu('Use a web subscription')
  assert.equal(await page.getByLabel('Provider website').inputValue(), 'flow')
  await page.getByLabel('Provider website').selectOption('runwayWeb')
  assert.equal(
    await dialog.getByRole('link', { name: 'Open Runway' }).getAttribute('href'),
    'https://app.runwayml.com/',
  )
  await shot('connections-handoff')
  await click('Close', dialog)
  await settings()
  for (const width of [1280, 960, 780, 390, 320]) {
    await page.setViewportSize({ width, height: width < 400 ? 700 : 610 })
    for (const label of ['Models', 'Subscriptions', 'Proxy']) {
      await click(label, dialog)
      if (label === 'Models') await click('OpenAI', dialog)
      const overflow = await dialog.evaluate(el =>
        [
          el,
          ...el.querySelectorAll('button,.connection-actions,.connection-body,.connection-tabs,.proxy-summary'),
        ]
          .filter(n => n.scrollWidth > n.clientWidth + 3 && n.clientWidth)
          .map(n => [n.className, n.scrollWidth - n.clientWidth]),
      )
      assert.deepEqual(overflow, [], label + ' width ' + width + ' ' + JSON.stringify(overflow))
    }
  }
  await done()
  console.log(
    'Desktop connection, proxy, account, model, planning and import workflows passed with simulated providers.',
  )
} finally {
  await browser.close()
}
