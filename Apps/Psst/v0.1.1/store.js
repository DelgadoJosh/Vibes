// IndexedDB, not localStorage: photos don't fit in localStorage, which every Vibes app shares.
// If it's unavailable (some private windows), everything still works but only lasts until the tab closes.
import { cleanStored } from './model.js'
import { openJson, sealJson } from './secret.js'

let opening = null
function db() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('psst', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('rooms', { keyPath: 'code' })
      req.result.createObjectStore('inbox', { keyPath: ['code', 'id'] })
      req.result.createObjectStore('sent', { keyPath: ['code', 'id'] })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return opening
}
async function run(store, mode, fn, fallback) {
  try {
    const d = await db()
    return await new Promise((resolve, reject) => {
      const tx = d.transaction(store, mode)
      const req = fn(tx.objectStore(store))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('Psst could not use storage:', e)
    return fallback
  }
}
const inRoom = (code) => IDBKeyRange.bound([code], [code, []])

export const getRoom = (code) => run('rooms', 'readonly', (s) => s.get(code), undefined)
export const saveRoom = async (code, keys) => {
  const check = await sealJson(keys, 'psst')
  await run('rooms', 'readwrite', (s) => s.put({ code, check }))
}
export async function roomOpens(room, keys) {
  try { return (await openJson(keys, room.check)) === 'psst' } catch { return false }
}

export async function saveMessage(code, keys, m) {
  const { photo, ...head } = m
  const row = { code, id: m.id, head: await sealJson(keys, head), photo: photo ? await keys.seal(photo) : null, upd: m.upd }
  // Encrypting takes a moment, so an older write could finish last; never let it replace a newer one.
  try {
    const d = await db()
    await new Promise((resolve, reject) => {
      const tx = d.transaction('inbox', 'readwrite'), s = tx.objectStore('inbox')
      const get = s.get([code, m.id])
      get.onsuccess = () => { if (!get.result || get.result.upd <= m.upd) s.put(row) }
      tx.oncomplete = resolve
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } catch (e) { console.warn('Psst could not save a message:', e) }
}
export async function loadInbox(code, keys) {
  const inbox = new Map()
  for (const row of await run('inbox', 'readonly', (s) => s.getAll(inRoom(code)), [])) {
    try {
      const m = cleanStored({ ...(await openJson(keys, row.head)), photo: row.photo ? await keys.open(row.photo) : null })
      if (m) inbox.set(m.id, m)
    } catch { /* saved under another password: leave it alone */ }
  }
  return inbox
}

export const saveSent = (code, item) => run('sent', 'readwrite', (s) => s.put({ code, ...item }))
export const dropSent = (code, id) => run('sent', 'readwrite', (s) => s.delete([code, id]))
export async function loadSent(code) {
  const rows = await run('sent', 'readonly', (s) => s.getAll(inRoom(code)), [])
  const fresh = []
  for (const r of rows) {
    if (Date.now() - r.at < 86_400_000) fresh.push(r)
    else dropSent(code, r.id) // yesterday's talk
  }
  return fresh.sort((a, b) => a.at - b.at)
}
