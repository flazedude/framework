import { useCallback, useEffect, useRef, useState } from 'react'
import { makeId, sampleProject, type Project, type ProjectEdit } from './model'

let opening: Promise<IDBDatabase> | undefined
function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('framework-studio', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('projects', { keyPath: 'id' })
      request.result.createObjectStore('catalog', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }))
}
export type ProjectInfo = Pick<Project, 'name' | 'id' | 'updated'> & { count: number }
export async function listProjects(): Promise<ProjectInfo[]> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = db.transaction('catalog').objectStore('catalog').getAll()
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.updated - a.updated))
    request.onerror = () => reject(request.error)
  })
}
export async function loadProject(id: string): Promise<Project | undefined> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = db.transaction('projects').objectStore('projects').get(id)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function storeProject(id: string, p?: Project) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(['projects', 'catalog'], 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    if (p) {
      transaction.objectStore('projects').put(p)
      transaction.objectStore('catalog').put({ id, name: p.name, updated: p.updated, count: p.blocks.length })
    } else {
      transaction.objectStore('projects').delete(id)
      transaction.objectStore('catalog').delete(id)
    }
  })
}
export async function initialProject() {
  try {
    const id = localStorage.getItem('framework-last')
    if (id) {
      const restored = await loadProject(id)
      if (restored?.version === 1) return restored
    }
    const recent = (await listProjects())[0]
    if (recent) return (await loadProject(recent.id)) || sampleProject()
  } catch {
    /* The save indicator shows when storage is blocked. */
  }
  return sampleProject()
}
export const deleteProject = (id: string) => storeProject(id)
export const copyProject = (p: Project, name: string): Project => ({
  ...p,
  name,
  id: makeId(),
  updated: Date.now(),
})

export type History = {
  past: Project[]
  active: Project
  future: Project[]
  group?: string
  timestamp?: number
}
export function modify(history: History, change: ProjectEdit, group?: string, now = Date.now()): History {
  const next = change(history.active)
  if (next === history.active) return history
  const merge = !!group && group === history.group && now - (history.timestamp ?? 0) < 800
  return {
    past: merge ? history.past : [...history.past.slice(-69), history.active],
    active: { ...next, updated: now },
    future: [],
    group,
    timestamp: now,
  }
}
export function step(history: History, redo = false): History {
  const { past, future, active } = history
  if (redo && future.length)
    return { past: [...past, active], active: { ...future[0], updated: Date.now() }, future: future.slice(1) }
  if (!redo && past.length)
    return {
      past: past.slice(0, -1),
      active: { ...past.at(-1)!, updated: Date.now() },
      future: [active, ...future],
    }
  return history
}
export function useProject(initial: Project) {
  const [history, set] = useState<History>({ past: [], active: initial, future: [] })
  // Tie the indicator to the exact revision that finished writing. A new take
  // must never inherit the previous project's "saved" state before the effect runs.
  const [lastSave, setLastSave] = useState<{ project: Project; status: 'saved' | 'error' }>()
  const status = lastSave?.project === history.active ? lastSave.status : 'saving'
  const version = useRef(0)
  const edit = useCallback((change: ProjectEdit, group?: string) => set(h => modify(h, change, group)), [])
  const undo = useCallback(() => set(h => step(h)), [])
  const redo = useCallback(() => set(h => step(h, true)), [])
  const open = useCallback((active: Project) => set({ active, past: [], future: [] }), [])
  useEffect(() => {
    const n = ++version.current
    const p = history.active
    storeProject(p.id, p)
      .then(() => {
        if (n === version.current) {
          try {
            localStorage.setItem('framework-last', p.id)
          } catch {
            /* IndexedDB is enough. */
          }
          setLastSave({ project: p, status: 'saved' })
        }
      })
      .catch(() => {
        if (n === version.current) setLastSave({ project: p, status: 'error' })
      })
  }, [history.active])
  return {
    project: history.active,
    edit,
    undo,
    redo,
    open,
    canUndo: !!history.past.length,
    canRedo: !!history.future.length,
    status,
  }
}
