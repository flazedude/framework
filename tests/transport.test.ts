import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { probe } from '../scripts/cloud/transport.mjs'

test('all service destinations fail closed when a configured proxy drops connections', async () => {
  let count = 0
  const server = createServer(socket => {
    count++
    socket.destroy()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    for (const scheme of ['http', 'https', 'socks5', 'socks5h']) {
      const result = await probe(scheme + '://127.0.0.1:' + server.address().port, AbortSignal.timeout(5000))
      assert.equal(Object.keys(result).length, 5)
      assert.equal(Object.values(result).some(Boolean), false)
    }
    assert.equal(count, 20)
  } finally {
    server.close()
  }
})

test('authenticated tunnels deliver HTTPS requests, preserve TLS and separate the two credentials', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'framework-tls-'))
  try {
    const conf = join(dir, 'test.cnf'),
      cert = join(dir, 'cert.pem'),
      key = join(dir, 'key.pem')
    await writeFile(
      conf,
      '[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=v3\n[dn]\nCN=api.framework.invalid\n[v3]\nsubjectAltName=DNS:api.framework.invalid,IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\n',
    )
    try {
      execFileSync(
        'openssl',
        [
          'req',
          '-new',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-sha256',
          '-nodes',
          '-days',
          '1',
          '-config',
          conf,
          '-out',
          cert,
          '-keyout',
          key,
        ],
        { stdio: 'pipe', timeout: 15000 },
      )
    } catch (err) {
      if (err.code === 'ENOENT') return t.skip('OpenSSL is unavailable on this machine.')
      throw err
    }
    const out = execFileSync(process.execPath, ['tests/tunnels.mjs', cert, key], {
      env: { ...process.env, NODE_EXTRA_CA_CERTS: cert },
      encoding: 'utf8',
      timeout: 30000,
    })
    assert.match(out, /4 secure tunnels/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
