import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { transport } from '../scripts/cloud/transport.mjs'

const credentials = { cert: await readFile(process.argv[2]), key: await readFile(process.argv[3]) }
const origin = https.createServer(credentials, async (req, res) => {
  assert.equal(req.headers.authorization, 'Bearer model-only')
  assert(!req.headers['proxy-authorization'])
  assert.equal(req.socket.servername, 'api.framework.invalid')
  const parts = []
  for await (const chunk of req) parts.push(chunk)
  assert.equal(Buffer.concat(parts).toString(), 'sample')
  res.writeHead(200, { 'Content-Type': 'text/plain' })
  res.end('received')
})
const listen = async server => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}
const originPort = await listen(origin)
const tunnel = socket => {
  const destination = net.connect(originPort, '127.0.0.1')
  socket.pipe(destination).pipe(socket)
  socket.on('close', () => destination.destroy())
  destination.on('error', () => socket.destroy())
  socket.on('error', () => destination.destroy())
}
async function read(socket, n) {
  if (!n) return Buffer.alloc(0)
  let bytes
  while (!(bytes = socket.read(n))) await once(socket, 'readable')
  return bytes
}
async function socks(socket) {
  const header = await read(socket, 2)
  assert.equal(header[0], 5)
  assert((await read(socket, header[1])).includes(2))
  socket.write(Buffer.from([5, 2]))
  const auth = await read(socket, 2)
  assert.equal(auth[0], 1)
  assert.equal((await read(socket, auth[1])).toString(), 'user')
  assert.equal((await read(socket, (await read(socket, 1))[0])).toString(), 'proxy@only')
  socket.write(Buffer.from([1, 0]))
  const request = await read(socket, 5)
  assert.deepEqual([...request.subarray(0, 4)], [5, 1, 0, 3])
  assert.equal((await read(socket, request[4])).toString(), 'api.framework.invalid')
  assert.equal((await read(socket, 2)).readUInt16BE(), 443)
  socket.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 80]))
  tunnel(socket)
}
let count = 0
try {
  for (const scheme of ['http', 'https', 'socks5', 'socks5h']) {
    const proxy = scheme.startsWith('socks')
      ? net.createServer(socks)
      : scheme === 'http'
        ? http.createServer()
        : https.createServer(credentials)
    proxy.on('connect', (req, socket) => {
      assert.equal(req.url, 'api.framework.invalid:443')
      assert.equal(
        req.headers['proxy-authorization'],
        'Basic ' + Buffer.from('user:proxy@only').toString('base64'),
      )
      assert(!req.headers.authorization)
      socket.write('HTTP/1.1 200 Connection established\r\n\r\n')
      tunnel(socket)
    })
    const port = await listen(proxy)
    try {
      const send = transport(scheme + '://user:proxy%40only@127.0.0.1:' + port)
      const res = await send('https://api.framework.invalid/fixture', {
        method: 'POST',
        body: 'sample',
        headers: { Authorization: 'Bearer model-only' },
        signal: AbortSignal.timeout(4000),
      })
      assert.equal(await res.text(), 'received')
      count++
    } finally {
      proxy.close()
    }
  }
} finally {
  origin.close()
}
console.log(count, 'secure tunnels')
