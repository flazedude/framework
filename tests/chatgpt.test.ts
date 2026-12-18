import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { SignJWT, generateKeyPair, exportJWK } from 'jose'
import { browserLogin, readPlan } from '../scripts/cloud/chatgpt.mjs'
import { studioService } from '../scripts/cloud/service.mjs'

const signal = new AbortController().signal
const issuer = 'https://auth.openai.com'
const tokenUrl = issuer + '/api/accounts/oauth/token'
const profile = 'oaiapp_integration'
const usage = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
const response = (events: object[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        const bytes = new TextEncoder().encode(
          events.map(e => 'event: ' + e.type + '\r\ndata: ' + JSON.stringify(e) + '\r\n\r\n').join(''),
        )
        for (let i = 0; i < bytes.length; i += 3) controller.enqueue(bytes.slice(i, i + 3))
        controller.close()
      },
    }),
  )

test('loopback login validates state, nonce, PKCE and the issued client registration', async () => {
  const hostId = 'urn:uuid:' + crypto.randomUUID()
  let request
  const result = await browserLogin({
    hostId,
    signal: AbortSignal.timeout(5000),
    open: async address => {
      const url = new URL(address)
      assert.equal(url.origin + url.pathname, issuer + '/api/accounts/authorize')
      request = url.searchParams
      const redirect = request.get('redirect_uri')
      assert.match(redirect, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/)
      assert.equal(request.get('scope'), usage)
      assert.equal(request.get('ext_agent_host_id'), hostId)
      assert.equal(request.get('client_id'), 'dynamic_agent_client')
      assert.equal(request.get('agent_name_hint'), 'FrameWork')
      assert.equal((await fetch(redirect + '?state=incorrect&code=unused')).status, 400)
      await fetch(redirect + '?state=' + request.get('state') + '&client_id=' + profile + '&code=sample')
    },
  })
  assert.equal(result.clientId, profile)
  assert.equal(result.nonce, request.get('nonce'))
  assert.equal(createHash('sha256').update(result.verifier).digest('base64url'), request.get('code_challenge'))
  assert.equal(request.get('redirect_uri'), result.redirect)
  assert.equal(result.code, 'sample')
})
test('returning authorization rejects mismatched accounts and declined access', async () => {
  for (const value of ['&client_id=other&code=sample', '&error=access_denied']) {
    await assert.rejects(
      browserLogin({
        profile: { clientId: profile },
        hostId: 'urn:uuid:' + crypto.randomUUID(),
        signal: AbortSignal.timeout(5000),
        open: async address => {
          const p = new URL(address).searchParams
          assert.equal(p.get('client_id'), profile)
          assert(!p.has('agent_name_hint'))
          await fetch(p.get('redirect_uri') + '?state=' + p.get('state') + value)
        },
      }),
      /did not complete/,
    )
  }
})
test('streaming requires a completion event, handles split UTF-8, and catches plan limits', async () => {
  const line = '3s Pan over a café at dawn'
  const delta = { type: 'response.output_text.delta', delta: line }
  assert.equal(await readPlan(response([delta, { type: 'response.completed' }])), line)
  await assert.rejects(readPlan(response([delta])), /incomplete/)
  await assert.rejects(
    readPlan(
      response([delta, { type: 'response.failed', response: { error: { code: 'rate_limit_exceeded' } } }]),
    ),
    /usage/,
  )
})
test('verified sign-in, refresh rotation, model discovery, planning and logout all use the saved proxy', async () => {
  const keys = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: 'fixture' }
  let saved = {},
    access = 'first',
    nonce = 'test-nonce',
    scope = usage
  const routes = []
  const requests = []
  const login = async ({ hostId, profile: active }) => {
    assert.match(hostId, /^urn:uuid:/)
    assert.equal(active?.clientId || profile, profile)
    return {
      code: 'once',
      nonce: 'test-nonce',
      verifier: 'verifier',
      clientId: profile,
      redirect: 'http://127.0.0.1:12345/auth/callback',
    }
  }
  const network = route => async (url, opts) => {
    routes.push(route)
    requests.push(url)
    if (url === tokenUrl) {
      const form = new URLSearchParams(opts.body)
      assert.equal(form.get('client_id'), profile)
      assert.equal(form.get('resource'), 'https://api.openai.com/v1')
      if (form.get('grant_type') === 'refresh_token') {
        assert.equal(form.get('refresh_token'), 'rotate-this')
        assert(!form.has('scope'))
        access = 'second'
        return Response.json({
          access_token: access,
          refresh_token: 'rotated',
          token_type: 'Bearer',
          expires_in: 3600,
        })
      }
      assert.equal(form.get('code_verifier'), 'verifier')
      const idToken = await new SignJWT({ nonce, email: 'local@example.invalid' })
        .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
        .setIssuedAt()
        .setIssuer(issuer)
        .setAudience(profile)
        .setSubject('account-one')
        .setExpirationTime('1h')
        .sign(keys.privateKey)
      return Response.json({
        access_token: access,
        token_type: 'Bearer',
        expires_in: 15,
        refresh_token: 'rotate-this',
        scope,
        id_token: idToken,
      })
    }
    if (url === issuer + '/.well-known/jwks.json') return Response.json({ keys: [jwk] })
    if (url === issuer + '/.well-known/openid-configuration')
      return Response.json({ revocation_endpoint: issuer + '/api/accounts/oauth/revoke' })
    if (url === issuer + '/api/accounts/oauth/revoke') {
      assert.equal(new URLSearchParams(opts.body).get('token'), 'rotated')
      return new Response(null, { status: 200 })
    }
    assert.equal(opts.headers.Authorization, 'Bearer second')
    if (url === 'https://api.openai.com/v1/models')
      return Response.json({
        models: [
          { visibility: 'list', display_name: 'Model 1', slug: 'model-1' },
          { visibility: 'hidden', display_name: 'Model 2', slug: 'model-2' },
        ],
      })
    assert.equal(url, 'https://api.openai.com/v1/responses')
    const data = JSON.parse(opts.body)
    assert.equal(data.store, false)
    assert.equal(data.stream, true)
    assert.equal(data.model, 'model-1')
    assert.deepEqual(data.input, [{ role: 'user', content: 'A single boat at sea' }])
    assert.deepEqual(Object.keys(data).sort(), ['input', 'instructions', 'model', 'store', 'stream'])
    return response([
      { type: 'response.output_text.delta', delta: '5s Pull back from the bow' },
      { type: 'response.completed' },
    ])
  }
  const create = () =>
    studioService({
      initial: structuredClone(saved),
      persist: async state => (saved = structuredClone(state)),
      network,
      login,
    })
  const first = create()
  await first.run('connection', { action: 'saveProxy', enabled: true, value: 'http://127.0.0.1:8080' }, signal)
  const { settings } = await first.run('connection', { action: 'login' }, signal)
  assert(settings.profiles[0].sharing)
  assert(!JSON.stringify(settings).includes('rotate-this'))
  assert(!JSON.stringify(settings).includes(profile))
  const id = settings.active
  const service = create()
  assert.equal(service.info().active, id)
  const { models } = await service.run('connection', { action: 'models' }, signal)
  assert.deepEqual(models, [{ name: 'Model 1', slug: 'model-1' }])
  assert.equal(saved.profiles[0].credentials.refresh, 'rotated')
  const input = { model: 'model-1', account: id, brief: 'A single boat at sea' }
  await assert.rejects(service.run('plan', { ...input, model: 'model-2' }, signal), /Select/)
  await assert.rejects(service.run('plan', { ...input, account: 'different' }, signal), /Select/)
  const plan = await service.run('plan', input, signal)
  assert.equal(plan.script, '5s Pull back from the bow')
  nonce = 'wrong-nonce'
  await assert.rejects(service.run('connection', { action: 'login', profile: id }, signal), /verified/)
  assert.equal(saved.profiles[0].credentials.refresh, 'rotated')
  await service.run('connection', { action: 'logout', profile: id }, signal)
  assert.equal(saved.profiles[0].clientId, profile)
  assert(!saved.profiles[0].credentials)
  assert(!service.info().profiles[0].sharing)
  assert(routes.length >= 8 && routes.every(route => route === 'http://127.0.0.1:8080/'))
  assert.equal(requests.filter(url => url.endsWith('/responses')).length, 1)
  nonce = 'test-nonce'
  scope = 'openid profile email'
  await service.run('connection', { action: 'login', profile: id }, signal)
  assert.equal(service.info().profiles[0].sharing, false)
  await assert.rejects(service.run('connection', { action: 'models' }, signal), /allow ChatGPT plan usage/)
})
