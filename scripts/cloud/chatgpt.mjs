// Sign in with ChatGPT for locally installed apps. Only the main process ever
// handles an OAuth token. The browser receives the login URL, never an API key.
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { createLocalJWKSet, jwtVerify } from 'jose'
import { InputError, PublicError, providerError } from './errors.mjs'

const issuer = 'https://auth.openai.com'
const oauth = issuer + '/api/accounts/oauth/'
const resource = 'https://api.openai.com/v1'
const registration = 'dynamic_agent_client'
const usageScope = 'chatgpt.tokens.use.direct'
const form = { 'Content-Type': 'application/x-www-form-urlencoded' }
const random = () => randomBytes(32).toString('base64url')
const bound = (signal, ms = 25000) => AbortSignal.any([signal, AbortSignal.timeout(ms)])
const bearer = access => ({ Authorization: 'Bearer ' + access })
const canUse = credentials => credentials?.scopes?.includes(usageScope) === true

export function accountSummary(state) {
  const profiles = (state.profiles || []).map(({ id, email, credentials }, index) => ({
    id,
    label: (email || 'ChatGPT account') + ' · ' + (index + 1),
    signedIn: !!credentials,
    sharing: canUse(credentials),
  }))
  return { profiles, active: profiles.find(p => p.id === state.active)?.id || '' }
}
export async function browserLogin({ profile, hostId, open, signal }) {
  const state = random(),
    nonce = random(),
    verifier = random()
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const server = createServer({ maxHeaderSize: 16384, requestTimeout: 12000 })
  const timeout = bound(signal, 300000)
  timeout.throwIfAborted()
  server.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening', { signal: timeout })
    const host = '127.0.0.1:' + server.address().port
    const redirect = 'http://' + host + '/auth/callback'
    const params = new URLSearchParams({
      client_id: profile?.clientId || registration,
      ext_agent_host_id: hostId,
      ...(!profile ? { agent_name_hint: 'FrameWork' } : {}),
      ...(profile?.credentials?.idToken ? { id_token_hint: profile.credentials.idToken } : {}),
      ...(profile?.email ? { login_hint: profile.email } : {}),
      response_type: 'code',
      redirect_uri: redirect,
      resource,
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      scope: 'openid profile email offline_access resource.invoke ' + usageScope,
    })
    return await new Promise((resolve, reject) => {
      const aborted = () =>
        reject(
          new PublicError(
            signal.aborted ? 'Sign-in cancelled.' : 'Sign-in timed out. Start again when you are ready.',
          ),
        )
      timeout.addEventListener('abort', aborted, { once: true })
      server.on('close', () => timeout.removeEventListener('abort', aborted))
      server.on('request', (req, res) => {
        const finish = (status, text) => {
          res.writeHead(status, {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
            'Referrer-Policy': 'no-referrer',
            Connection: 'close',
          })
          res.end(text)
        }
        if (req.method !== 'GET' || req.headers.host !== host || !req.url?.startsWith('/auth/callback?'))
          return finish(404, 'Unknown callback.')
        const query = new URLSearchParams(req.url.slice(req.url.indexOf('?') + 1))
        if (query.get('state') !== state || query.getAll('state').length !== 1)
          return finish(400, 'Invalid sign-in state.')
        const clientId = query.get('client_id') || profile?.clientId
        const code = query.get('code')
        if (
          query.has('error') ||
          !code ||
          query.getAll('code').length !== 1 ||
          !clientId ||
          clientId === registration ||
          (profile && clientId !== profile.clientId) ||
          !/^[\w.-]{1,250}$/.test(clientId)
        ) {
          finish(400, 'Sign-in did not complete. Return to FrameWork.')
          reject(new PublicError('Sign-in did not complete. Choose the original account or add a new one.'))
          return
        }
        finish(200, 'Return to FrameWork to finish connecting. You can close this tab.')
        resolve({ clientId, code, nonce, verifier, redirect })
      })
      Promise.resolve()
        .then(() => open(issuer + '/api/accounts/authorize?' + params))
        .catch(() => reject(new PublicError('Could not open the sign-in page in your browser.')))
    })
  } finally {
    server.close()
    server.closeIdleConnections()
  }
}
async function tokens(send, data, signal, old) {
  const response = await send(oauth + 'token', {
    method: 'POST',
    signal: bound(signal),
    headers: form,
    body: new URLSearchParams({ ...data, resource }).toString(),
    maxBytes: 128000,
  })
  if (!response.ok)
    throw new PublicError('ChatGPT could not renew this connection. Sign in again in Model settings.')
  const body = await response.json()
  if (
    typeof body?.access_token !== 'string' ||
    !body.access_token ||
    body.token_type?.toLowerCase() !== 'bearer' ||
    !Number.isFinite(body.expires_in) ||
    body.expires_in <= 0
  )
    throw new PublicError('ChatGPT returned incomplete credentials. Please reconnect.')
  return {
    access: body.access_token,
    refresh: body.refresh_token || old?.refresh,
    idToken: body.id_token || old?.idToken,
    expires: Date.now() + body.expires_in * 1000,
    scopes: typeof body.scope === 'string' ? body.scope.split(/\s+/) : old?.scopes || [],
  }
}
async function verify(send, credentials, clientId, nonce, subject, signal) {
  try {
    const resp = await send(issuer + '/.well-known/jwks.json', { signal: bound(signal), maxBytes: 512000 })
    if (!resp.ok) throw Error()
    const { payload } = await jwtVerify(credentials.idToken, createLocalJWKSet(await resp.json()), {
      issuer,
      audience: clientId,
      algorithms: ['RS256', 'ES256'],
      requiredClaims: ['exp', 'sub', ...(nonce ? ['nonce'] : [])],
    })
    if (
      (nonce && payload.nonce !== nonce) ||
      !payload.sub ||
      (subject && subject !== payload.sub) ||
      (payload.azp && payload.azp !== clientId)
    )
      throw Error()
    return { subject: payload.sub, email: typeof payload.email === 'string' ? payload.email.slice(0, 254) : '' }
  } catch (err) {
    signal.throwIfAborted()
    if (err instanceof PublicError) throw err
    throw new PublicError('The ChatGPT account could not be verified. No new credentials were saved.')
  }
}

const completedPrompt =
  'Return only a shot list with 3 to 6 lines in the language of the brief. Format each line as a whole duration from 3s to 15s followed by a concrete shot description including a camera move, subject and setting. No heading, bullets or markup. Favor push in, pull back, pan left, pan right, rise, orbit or locked off. Keep each direction under 300 characters.'
export async function readPlan(response) {
  if (!response.ok) throw providerError('ChatGPT', response.status)
  let pending = '',
    output = '',
    complete = false
  function event(source) {
    const data = source
      .split(/\r?\n/)
      .filter(s => s.startsWith('data:'))
      .map(s => s.slice(5).trimStart())
      .join('\n')
    if (!data || data === '[DONE]') return
    let item
    try {
      item = JSON.parse(data)
    } catch {
      throw new PublicError('ChatGPT returned an unreadable event.')
    }
    if (item.type === 'response.output_text.delta' && typeof item.delta === 'string') output += item.delta
    if (item.type === 'response.completed') {
      complete = true
      if (!output)
        output = (item.response?.output || [])
          .flatMap(i => i.content || [])
          .filter(part => part.type === 'output_text')
          .map(part => part.text)
          .join('')
    }
    if (['error', 'response.failed', 'response.incomplete', 'response.cancelled'].includes(item.type)) {
      const code = item.code || item.response?.error?.code
      if (typeof code === 'string' && /limit|quota|credit/.test(code)) throw providerError('ChatGPT', 429)
      throw new PublicError('ChatGPT could not finish the shot list. Try a shorter brief.')
    }
    if (output.length > 12000) throw new PublicError('The shot list was too long. Try a shorter brief.')
  }
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk
    const events = pending.split(/\r?\n\r?\n/)
    pending = events.pop()
    for (const source of events) event(source)
    if (complete) break
  }
  if (!complete && pending) event(pending)
  if (!complete || !output.trim()) throw new PublicError('ChatGPT returned an incomplete shot list. Try again.')
  return output.trim()
}

export function chatGPT({ getState, save, open, login = browserLogin }) {
  let catalog = []
  let catalogOwner = ''
  function select(id) {
    const profile = getState().profiles?.find(p => p.id === id)
    if (!profile) throw new InputError('Select a saved ChatGPT account.')
    return profile
  }
  async function update(profile, active = false) {
    const profiles = [...(getState().profiles || [])]
    const index = profiles.findIndex(p => p.id === profile.id)
    if (index === -1) profiles.push(profile)
    else profiles[index] = profile
    await save({ profiles, ...(active ? { active: profile.id } : {}) })
    catalog = []
  }
  async function signIn(id, send, signal) {
    const profile = id ? select(id) : null
    if (!getState().hostId) await save({ hostId: 'urn:uuid:' + randomUUID() })
    const { clientId, code, nonce, verifier, redirect } = await login({
      profile,
      hostId: getState().hostId,
      open,
      signal,
    })
    if (
      !clientId ||
      clientId === registration ||
      (profile && profile.clientId !== clientId) ||
      (!profile && getState().profiles?.some(p => p.clientId === clientId))
    )
      throw new PublicError('Unexpected ChatGPT registration. Choose an existing account.')
    const record = profile || { id: randomUUID(), clientId }
    if (!profile) await update(record)
    const credentials = await tokens(
      send,
      {
        grant_type: 'authorization_code',
        client_id: clientId,
        code,
        code_verifier: verifier,
        redirect_uri: redirect,
      },
      signal,
    )
    const identity = await verify(send, credentials, clientId, nonce, profile?.subject, signal)
    signal.throwIfAborted()
    await update({ ...record, ...identity, credentials }, true)
  }
  async function signOut(id, send, signal) {
    const profile = select(id)
    const { credentials, ...retained } = profile
    let revoked = !credentials?.refresh
    try {
      if (!revoked) {
        const info = await send(issuer + '/.well-known/openid-configuration', {
          signal: bound(signal, 8000),
          maxBytes: 128000,
        })
        const endpoint = (await info.json()).revocation_endpoint
        if (new URL(endpoint).origin !== issuer) throw Error()
        for (let attempt = 0; attempt < 2; attempt++) {
          if (attempt) await delay(650, undefined, { signal })
          try {
            const res = await send(endpoint, {
              method: 'POST',
              headers: form,
              signal: bound(signal, 8000),
              body: new URLSearchParams({
                client_id: profile.clientId,
                token: credentials.refresh,
                token_type_hint: 'refresh_token',
              }).toString(),
            })
            revoked = res.status === 200
            await res.body?.cancel()
            if (res.status < 500) break
          } catch {
            signal.throwIfAborted()
          }
        }
      }
    } catch {
      revoked = false
    }
    await update(retained)
    return revoked
  }
  // The studio service serializes account operations, including rotating refreshes.
  async function access(send, signal) {
    const profile = select(getState().active)
    let credentials = profile.credentials
    if (!canUse(credentials)) throw new PublicError('Sign in and allow ChatGPT plan usage in Model settings.')
    if (credentials.expires < Date.now() + 90000) {
      if (!credentials.refresh) throw new PublicError('Your ChatGPT session expired. Sign in again.')
      const next = await tokens(
        send,
        { grant_type: 'refresh_token', client_id: profile.clientId, refresh_token: credentials.refresh },
        signal,
        credentials,
      )
      if (next.idToken !== credentials.idToken)
        await verify(send, next, profile.clientId, null, profile.subject, signal)
      await update({ ...profile, credentials: next })
      credentials = next
      if (!canUse(credentials))
        throw new PublicError('ChatGPT plan usage needs your permission. Sign in again.')
    }
    return credentials.access
  }
  async function models(send, signal) {
    const headers = bearer(await access(send, signal))
    const res = await send(resource + '/models', { headers, signal: bound(signal), maxBytes: 4000000 })
    if (!res.ok) throw providerError('ChatGPT', res.status)
    const choices = (await res.json()).models
    catalog = (Array.isArray(choices) ? choices : [])
      .filter(
        m =>
          m.visibility === 'list' && typeof m.slug === 'string' && m.slug && typeof m.display_name === 'string',
      )
      .map(m => ({ slug: m.slug, name: m.display_name }))
    catalogOwner = getState().active
    if (!catalog.length) throw new PublicError('This ChatGPT account has no eligible models.')
    return catalog
  }
  async function plan({ brief, model, account }, send, signal) {
    if (typeof brief !== 'string' || !brief.trim() || brief.length > 3000)
      throw new InputError('Enter a short film idea, up to 3,000 characters.')
    if (account !== getState().active || account !== catalogOwner || !catalog.some(m => m.slug === model))
      throw new InputError('Select a current ChatGPT model first.')
    const headers = {
      ...bearer(await access(send, signal)),
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    }
    const response = await send(resource + '/responses', {
      method: 'POST',
      headers,
      signal: bound(signal, 150000),
      maxBytes: 6000000,
      body: JSON.stringify({
        model,
        store: false,
        stream: true,
        instructions: completedPrompt,
        input: [{ role: 'user', content: brief.trim() }],
      }),
    })
    return readPlan(response)
  }
  return {
    signIn,
    signOut,
    models,
    plan,
    async switchTo(id) {
      select(id)
      catalog = []
      await save({ active: id })
    },
  }
}
