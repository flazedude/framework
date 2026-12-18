import { accountSummary, chatGPT } from './chatgpt.mjs'
import { checkKey, generateMedia, names } from './generation.mjs'
import { InputError, PublicError } from './errors.mjs'
import { transport, probe, parseProxy, proxySummary } from './transport.mjs'

export function fromEnvironment(env) {
  const proxy = env.FRAMEWORK_PROXY?.trim() || ''
  if (proxy) parseProxy(proxy)
  return {
    keys: {
      gemini: env.GEMINI_API_KEY,
      openai: env.OPENAI_API_KEY,
      runway: env.RUNWAYML_API_SECRET,
      huggingface: env.HF_TOKEN,
    },
    proxy,
    enabled: !!proxy,
  }
}

function keyValue(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > 4096 || /[^\x21-\x7e]/.test(input.trim()))
    throw new InputError('Paste a valid API key without spaces.')
  return input.trim()
}

export function studioService({
  initial = {},
  persist,
  open,
  locked = false,
  network = transport,
  login,
  generator = generateMedia,
} = {}) {
  const desktop = !!persist
  let state = initial
  let current = null
  const save = async patch => {
    const next = { ...state, ...patch }
    await persist(next)
    state = next
  }
  const chat = chatGPT({ getState: () => state, save, open, login })
  const info = () => ({
    mode: desktop ? 'desktop' : 'server',
    locked,
    ...Object.fromEntries(Object.keys(names).map(key => [key, Boolean(state.keys?.[key])])),
    proxy: { enabled: !!state.enabled, address: proxySummary(state.proxy) },
    ...accountSummary(state),
  })
  const enabledProxy = () => {
    if (!state.enabled) return ''
    if (!state.proxy) throw new PublicError('The enabled proxy needs an address. Check Model settings.')
    return state.proxy
  }
  async function execute(operation, input, signal) {
    if (locked)
      throw new PublicError('Connection settings are locked. Unlock your Mac keychain and reopen FrameWork.')
    const send = network(enabledProxy())
    if (operation === 'generate') return generator(input, state.keys || {}, send, signal)
    if (operation === 'plan' && desktop) return { script: await chat.plan(input, send, signal) }
    if (operation !== 'connection' || !input || typeof input !== 'object')
      throw new InputError('Unknown operation.')
    const { action, provider } = input
    if (['saveKey', 'clearKey', 'testKey'].includes(action) && !Object.hasOwn(names, provider))
      throw new InputError('Unknown provider.')
    if (action === 'testKey') {
      const key = desktop && input.value ? keyValue(input.value) : state.keys?.[provider]
      await checkKey(provider, key, send, signal)
      return { message: names[provider] + ' accepted this key. Model access and credits may vary.' }
    }
    if (action === 'probe') {
      const url = desktop && input.value ? parseProxy(input.value.trim()).href : state.proxy
      if (!url) throw new InputError('Enter a proxy address first.')
      return { results: await probe(url, signal, network(url)) }
    }
    if (!desktop) throw new InputError('Manage cloud accounts and routing in the server’s private .env file.')
    let message = ''
    switch (action) {
      case 'saveKey':
      case 'clearKey': {
        const keys = { ...state.keys }
        if (action === 'clearKey') delete keys[provider]
        else keys[provider] = keyValue(input.value)
        await save({ keys })
        message = action === 'clearKey' ? 'Key removed.' : 'Key saved on this Mac.'
        break
      }
      case 'saveProxy': {
        const proxy = input.value ? parseProxy(input.value.trim()).href : state.proxy
        if (!proxy || typeof input.enabled !== 'boolean') throw new InputError('Enter a proxy address first.')
        await save({ proxy, enabled: input.enabled })
        message = input.enabled
          ? 'Proxy enabled for all cloud models.'
          : 'Proxy disabled. Cloud traffic now connects directly.'
        break
      }
      case 'clearProxy':
        await save({ proxy: '', enabled: false })
        message = 'Proxy removed. Cloud traffic now connects directly.'
        break
      case 'login':
        await chat.signIn(input.profile, send, signal)
        message = 'ChatGPT account connected.'
        break
      case 'select':
        await chat.switchTo(input.profile)
        break
      case 'logout': {
        const revoked = await chat.signOut(input.profile, send, signal)
        message = revoked
          ? 'Signed out.'
          : 'Signed out locally. Remote revocation was not confirmed. Disconnect FrameWork in ChatGPT settings.'
        break
      }
      case 'models':
        return { models: await chat.models(send, signal) }
      default:
        throw new InputError('Unknown settings action.')
    }
    return { settings: info(), message }
  }
  return {
    info,
    cancel(id) {
      if (current && id && current.id === id) current.controller.abort()
    },
    stop() {
      current?.controller.abort()
    },
    async run(operation, input, signal, id) {
      if (current) throw new PublicError('Another request is running. Finish or cancel it first.')
      const controller = new AbortController()
      current = { controller, id }
      try {
        const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
        combined.throwIfAborted()
        return await execute(operation, input, combined)
      } finally {
        current = null
      }
    },
  }
}
