import { request, Agent } from 'node:https'
import { request as httpRequest } from 'node:http'
import { connect as tls } from 'node:tls'
import { Readable } from 'node:stream'
import { SocksClient } from 'socks'
import { InputError, PublicError } from './errors.mjs'

const MB = 1024 * 1024
const invalid = () =>
  new InputError(
    'Enter a SOCKS5, SOCKS5H, HTTP or HTTPS proxy URL with a host and optional port. Encode special characters in credentials.',
  )
export function parseProxy(raw) {
  if (typeof raw !== 'string' || raw.length > 2048 || !/^(socks5h?|https?):\/\/[^/?#\\\s]+\/?$/i.test(raw))
    throw invalid()
  try {
    const url = new URL(raw)
    if (!url.hostname || url.port === '0' || (url.password && !url.username)) throw invalid()
    for (const part of [url.username, url.password]) {
      const value = decodeURIComponent(part)
      if (/[\x00-\x1f\x7f]/.test(value) || Buffer.byteLength(value) > 255) throw invalid()
    }
    // Both SOCKS spellings keep provider DNS inside the tunnel.
    if (url.protocol === 'socks5:') url.protocol = 'socks5h:'
    return url
  } catch {
    throw invalid()
  }
}
export function proxySummary(raw) {
  if (!raw) return ''
  const url = parseProxy(raw)
  return url.protocol + '//' + url.host
}
async function proxyAgent(url, target, signal) {
  const socks = url.protocol === 'socks5h:'
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const port = Number(url.port) || (socks ? 1080 : url.protocol === 'https:' ? 443 : 80)
  const destination = { host: target.hostname, port: Number(target.port) || 443 }
  const userId = decodeURIComponent(url.username)
  const password = decodeURIComponent(url.password)
  const socket = socks
    ? (
        await SocksClient.createConnection({
          command: 'connect',
          proxy: { host, port, type: 5, userId, password },
          destination,
          timeout: 15000,
          socket_options: { signal },
        })
      ).socket
    : await new Promise((resolve, reject) => {
        const address = destination.host + ':' + destination.port
        const connect = url.protocol === 'https:' ? request : httpRequest
        const tunnel = connect({
          hostname: host,
          port,
          method: 'CONNECT',
          path: address,
          agent: false,
          rejectUnauthorized: true,
          signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
          headers: {
            Host: address,
            ...(userId
              ? { 'Proxy-Authorization': 'Basic ' + Buffer.from(userId + ':' + password).toString('base64') }
              : {}),
          },
        })
        tunnel.once('connect', (res, socket, head) => {
          if (res.statusCode !== 200 || head.length) {
            socket.destroy()
            reject(
              new PublicError(
                res.statusCode === 407
                  ? 'The proxy refused authentication. Check the username and password.'
                  : 'The proxy refused the secure connection.',
              ),
            )
          } else resolve(socket)
        })
        tunnel.once('error', reject)
        tunnel.end()
      })
  if (signal.aborted) {
    socket.destroy()
    signal.throwIfAborted()
  }
  // Start TLS to the provider inside the established tunnel. The proxy only
  // receives its own credentials. A new agent prevents reuse across settings.
  const agent = new Agent({ keepAlive: false })
  agent.createConnection = () =>
    tls({ socket, servername: destination.host, rejectUnauthorized: true, ALPNProtocols: ['http/1.1'] })
  return agent
}

// Every cloud request (including polling, authentication and signed asset downloads)
// uses this transport. No inherited HTTP_PROXY, redirects, retries or direct fallback.
export function transport(raw = '') {
  const proxy = raw ? parseProxy(raw) : null
  const failure = () =>
    new PublicError(
      proxy
        ? 'Proxy connection failed. Check the address, credentials and TLS settings. Direct connection stayed off.'
        : 'Could not reach the provider. Check your connection or set a proxy in Model settings.',
    )
  return async function send(url, options = {}) {
    const {
      method = 'GET',
      headers = {},
      body,
      signal = AbortSignal.timeout(300000),
      maxBytes = 128 * MB,
    } = options
    signal?.throwIfAborted()
    const target = new URL(url)
    if (target.protocol !== 'https:' || target.username || target.password)
      throw new InputError('Invalid provider URL.')
    try {
      const agent = proxy ? await proxyAgent(proxy, target, signal) : false
      const data = body == null ? null : Buffer.from(body)
      return await new Promise((resolve, reject) => {
        const req = request(
          target,
          {
            method,
            signal,
            agent,
            rejectUnauthorized: true,
            headers: {
              'User-Agent': 'FrameWork/0.2',
              'Accept-Encoding': 'identity',
              ...headers,
              ...(data ? { 'Content-Length': data.length } : {}),
            },
          },
          res => {
            const status = res.statusCode
            const reply = { status, headers: res.headers }
            if (status === 407) {
              res.destroy()
              reject(new PublicError('The proxy refused authentication. Check the username and password.'))
              return
            }
            if (method === 'HEAD' || [204, 205, 304].includes(status) || status >= 300) {
              res.destroy()
              resolve(new Response(null, reply))
              return
            }
            if (Number(res.headers['content-length']) > maxBytes) {
              res.destroy()
              reject(new PublicError('The response exceeds the download limit.'))
              return
            }
            let length = 0
            const limited = Readable.toWeb(res).pipeThrough(
              new TransformStream({
                transform(chunk, controller) {
                  length += chunk.byteLength
                  if (length > maxBytes) throw new PublicError('The response exceeds the download limit.')
                  controller.enqueue(chunk)
                },
              }),
            )
            resolve(new Response(limited, reply))
          },
        )
        req.once('error', reject)
        req.end(data)
      })
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof PublicError) throw error
      throw failure()
    }
  }
}

const destinations = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models',
  runway: 'https://api.dev.runwayml.com/v1/organization',
  openai: 'https://api.openai.com/v1/models',
  huggingface: 'https://router.huggingface.co/',
  chatgpt: 'https://auth.openai.com/.well-known/openid-configuration',
}
export async function probe(proxy, signal, send = transport(proxy)) {
  const results = await Promise.all(
    Object.entries(destinations).map(async ([name, url]) => {
      try {
        const response = await send(url, {
          method: 'HEAD',
          signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        })
        // The expected authentication challenge also proves the TLS tunnel works.
        return [name, response.status >= 200 && response.status < 500 && response.status !== 407]
      } catch {
        return [name, false]
      }
    }),
  )
  signal.throwIfAborted()
  return Object.fromEntries(results)
}
