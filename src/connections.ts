import catalog from './catalog.json'
import type { Engine } from './model'

export const providers = {
  gemini: 'Google AI',
  runway: 'Runway',
  huggingface: 'Hugging Face',
  openai: 'OpenAI',
}
export type Provider = keyof typeof providers
export type Page = 'models' | 'plans' | 'network'
export type Account = { id: string; label: string; signedIn: boolean; sharing: boolean }
export type Cloud = Record<Provider, boolean> & {
  mode: 'offline' | 'desktop' | 'server'
  locked: boolean
  proxy: { enabled: boolean; address: string }
  profiles: Account[]
  active: string
}
export const offline: Cloud = {
  mode: 'offline',
  gemini: false,
  openai: false,
  runway: false,
  huggingface: false,
  locked: false,
  proxy: { enabled: false, address: '' },
  profiles: [],
  active: '',
}
export const currentAccount = (cloud: Cloud) => cloud.profiles.find(account => account.id === cloud.active)
export function providerOf(engine: Engine) {
  return catalog[engine].provider as Provider | 'local'
}
export function configured(cloud: Cloud, engine: Engine) {
  const key = providerOf(engine)
  return key === 'local' || (!cloud.locked && cloud[key])
}
export async function readConnections(): Promise<Cloud> {
  if (!['http:', 'https:', 'framework:'].includes(location.protocol)) return offline
  const res = await fetch('/api/models', { cache: 'no-store' })
  if (!res.ok) throw new Error('Could not load model settings.')
  return { ...offline, mode: 'server', ...(await res.json()) }
}
export type ChatModel = { slug: string; name: string }
export type SettingsReply = {
  message?: string
  settings?: Cloud
  models?: ChatModel[]
  results?: Record<Provider | 'chatgpt', boolean>
}
export async function studioPost(
  operation: 'connection' | 'generate' | 'plan',
  input: object,
  signal: AbortSignal,
) {
  const id = crypto.randomUUID()
  const headers = { 'Content-Type': 'application/json', 'X-FrameWork': 'studio', 'X-Request-Id': id }
  const cancel = () => {
    if (location.protocol === 'framework:')
      void fetch('/api/cancel', { method: 'POST', headers, body: '{}' }).catch(() => {})
  }
  signal.throwIfAborted()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const res = await fetch('/api/' + operation, {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
      signal,
    })
    if (!res.ok) {
      const reason = await res.json().catch(() => ({}))
      throw new Error(reason.error || 'Could not complete the request.')
    }
    return res
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
export async function connection(input: object, signal: AbortSignal): Promise<SettingsReply> {
  return (await studioPost('connection', input, signal)).json()
}
