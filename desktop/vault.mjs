import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { PublicError } from '../scripts/cloud/errors.mjs'

// The file contains one Keychain-backed Electron safeStorage ciphertext. Write
// atomically, prevent a second instance, and never silently reset a failed read.
export async function vault(dir, storage) {
  const path = join(dir, 'connections.enc')
  const problem = () =>
    new PublicError('Cannot save account settings. Unlock the Mac keychain and check disk space.')
  if (!storage.isEncryptionAvailable()) throw problem()
  let initial = {}
  try {
    initial = JSON.parse(storage.decryptString(await readFile(path)))
    if (!initial || typeof initial !== 'object' || Array.isArray(initial)) throw problem()
  } catch (error) {
    if (error.code !== 'ENOENT') throw problem()
  }
  return {
    initial,
    async persist(value) {
      const tmp = path + '.' + randomUUID() + '.tmp'
      try {
        if (!storage.isEncryptionAvailable()) throw problem()
        await mkdir(dir, { recursive: true, mode: 0o700 })
        const encrypted = storage.encryptString(JSON.stringify(value))
        await writeFile(tmp, encrypted, { mode: 0o600, flag: 'wx', flush: true })
        await rename(tmp, path)
      } catch {
        throw problem()
      } finally {
        await rm(tmp, { force: true }).catch(() => {})
      }
    },
  }
}
