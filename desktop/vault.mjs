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

  async function persist(value) {
    const tmp = path + '.' + randomUUID() + '.tmp'
    try {
      if (!(await storage.isAsyncEncryptionAvailable())) throw problem()
      await mkdir(dir, { recursive: true, mode: 0o700 })
      const encrypted = await storage.encryptStringAsync(JSON.stringify(value))
      await writeFile(tmp, encrypted, { mode: 0o600, flag: 'wx', flush: true })
      await rename(tmp, path)
    } catch {
      throw problem()
    } finally {
      await rm(tmp, { force: true }).catch(() => {})
    }
  }

  if (!(await storage.isAsyncEncryptionAvailable())) throw problem()
  let encrypted
  try {
    encrypted = await readFile(path)
  } catch (error) {
    if (error.code === 'ENOENT') return { initial: {}, persist }
    throw problem()
  }
  try {
    const { result, shouldReEncrypt } = await storage.decryptStringAsync(encrypted)
    const initial = JSON.parse(result)
    if (!initial || typeof initial !== 'object' || Array.isArray(initial)) throw problem()
    if (shouldReEncrypt) await persist(initial)
    return { initial, persist }
  } catch {
    throw problem()
  }
}
