// Keeps everything in the browser's localStorage (or anything shaped like it), one JSON value per kind of data.
import {
  byTag, check, checkImport, checkList, cleanLimit, copy, isConfig, isItem, isLocation, isMovement, mergeMovements,
} from './memory.js'

const MAX_MOVEMENTS = 1000
const KINDS = ['config', 'items', 'locations', 'movements']

export function createWebStore({ storage = globalThis.localStorage, prefix = 'shelf-finder-' } = {}) {
  const read = kind => {
    const key = prefix + kind
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return null
    try {
      return JSON.parse(raw)
    } catch {
      // Damaged: carry on as if empty, but set the text aside so it isn't lost to the next save.
      try {
        storage.setItem(`${key}.damaged`, raw)
        storage.removeItem(key)
      } catch { /* no room for the spare copy */ }
      return null
    }
  }
  const readList = (kind, ok) => {
    const list = read(kind)
    return Array.isArray(list) ? list.filter(ok) : []
  }
  const write = (kind, value) => {
    try {
      storage.setItem(prefix + kind, JSON.stringify(value))
    } catch (cause) {
      const full = /quota/i.test(cause?.name) || cause?.code === 22
      throw new Error(full
        ? `Browser storage is full, so the ${kind} could not be saved. Export your data, then free some space.`
        : `The browser would not save the ${kind}: ${cause?.message ?? cause}`, { cause })
    }
  }

  const getConfig = () => {
    const config = read('config')
    return isConfig(config) ? config : null
  }
  const getItems = () => readList('items', isItem).sort(byTag)
  const getLocations = () => readList('locations', isLocation).sort(byTag)
  const getMovements = () => readList('movements', isMovement)

  // Puts entries into a list keyed by tagId and saves it.
  const upsert = (kind, list, entries) => {
    const map = new Map(list.map(e => [e.tagId, e]))
    for (const e of entries) map.set(e.tagId, e)
    write(kind, [...map.values()])
  }
  const remove = (kind, list, tagId) => {
    if (list.some(e => e.tagId === tagId)) write(kind, list.filter(e => e.tagId !== tagId))
  }

  return {
    async getConfig() { return getConfig() },
    async putConfig(c) { write('config', check(isConfig, c, 'configuration')) },
    async listItems() { return getItems() },
    async putItem(item) { upsert('items', getItems(), [check(isItem, item, 'item')]) },
    async removeItem(tagId) { remove('items', getItems(), tagId) },
    async getLocations() { return getLocations() },
    async putLocations(list) {
      if (checkList(isLocation, list, 'location').length) upsert('locations', getLocations(), list)
    },
    async removeLocation(tagId) { remove('locations', getLocations(), tagId) },
    async addMovements(changes) {
      if (checkList(isMovement, changes, 'movement').length) {
        write('movements', mergeMovements(getMovements(), changes).slice(0, MAX_MOVEMENTS))
      }
    },
    async listMovements({ tagId, limit } = {}) {
      return getMovements().filter(m => tagId === undefined || m.tagId === tagId).slice(0, cleanLimit(limit))
    },
    async exportAll() {
      return copy({ version: 1, config: getConfig(), items: getItems(), locations: getLocations(), movements: getMovements() })
    },
    async importAll(data) {
      const next = checkImport(data)
      next.movements = mergeMovements([], next.movements.reverse()).slice(0, MAX_MOVEMENTS)
      const before = KINDS.map(kind => storage.getItem(prefix + kind))
      const clear = () => KINDS.forEach(kind => storage.removeItem(prefix + kind))
      try {
        clear() // first, so the old data doesn't take up room the new data needs
        for (const kind of KINDS) if (next[kind] !== null) write(kind, next[kind])
      } catch (error) {
        clear()
        KINDS.forEach((kind, i) => { if (typeof before[i] === 'string') storage.setItem(prefix + kind, before[i]) })
        throw error
      }
    },
    async close() {},
  }
}
