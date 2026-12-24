// Keeps everything in memory. Also home to the helpers the three stores share, so they behave the same.

/** Everything goes in and out through JSON, so callers never share an object with the store. */
export const copy = value => JSON.parse(JSON.stringify(value))

const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v)
const isId = v => typeof v === 'string' && v !== ''
const isIdOrNull = v => v === null || isId(v)
const STATUSES = ['present', 'missing', 'unknown']

export const isConfig = c => isObject(c) && ['shelves', 'readers', 'antennas'].every(k => Array.isArray(c[k])) && isObject(c.rules)
export const isItem = i => isObject(i) && isId(i.tagId) && isId(i.name)
export const isLocation = l => isObject(l) && isId(l.tagId) && isIdOrNull(l.shelfId) && STATUSES.includes(l.status)
  && Number.isFinite(l.since) && (l.lastSeen === null || Number.isFinite(l.lastSeen)) && Number.isFinite(l.confidence)
export const isMovement = m => isObject(m) && isId(m.tagId) && isIdOrNull(m.from) && isIdOrNull(m.to)
  && STATUSES.includes(m.status) && Number.isFinite(m.at)

export function check(ok, value, what) {
  if (!ok(value)) throw new Error(`That is not a valid ${what}.`)
  return value
}

export function checkList(ok, list, what) {
  if (!Array.isArray(list)) throw new Error(`The ${what}s must be a list.`)
  Array.from(list).forEach((entry, i) => {
    if (!ok(entry)) throw new Error(`Entry ${i + 1} of the ${what}s is not a valid ${what}.`)
  })
  return list
}

/** Checks data for importAll and returns a copy. Throws before anything is replaced. */
export function checkImport(data) {
  if (!isObject(data)) throw new Error('The file to import must hold an object made by an export.')
  if (data.config !== null) check(isConfig, data.config, 'configuration')
  for (const [list, ok, what] of [[data.items, isItem, 'item'], [data.locations, isLocation, 'location']]) {
    checkList(ok, list, what)
    if (new Set(list.map(e => e.tagId)).size !== list.length) throw new Error(`The ${what}s list the same tag more than once.`)
  }
  checkList(isMovement, data.movements, 'movement')
  return copy({ config: data.config, items: data.items, locations: data.locations, movements: data.movements })
}

export const byTag = (a, b) => (a.tagId < b.tagId ? -1 : a.tagId > b.tagId ? 1 : 0)

/** Adds changes to a newest-first list. At equal times, the one added last comes first. */
export const mergeMovements = (list, changes) => [...copy(changes).reverse(), ...list].sort((a, b) => b.at - a.at)

export const cleanLimit = limit => (limit === Infinity ? Infinity : Number.isFinite(limit) && limit >= 0 ? Math.floor(limit) : 100)

export function createMemoryStore() {
  let config = null
  let items = new Map()
  let locations = new Map()
  let movements = [] // newest first
  const values = map => copy([...map.values()].sort(byTag))
  const byId = list => new Map(list.map(e => [e.tagId, e]))

  return {
    async getConfig() { return copy(config) },
    async putConfig(c) { config = copy(check(isConfig, c, 'configuration')) },
    async listItems() { return values(items) },
    async putItem(item) { items.set(check(isItem, item, 'item').tagId, copy(item)) },
    async removeItem(tagId) { items.delete(tagId) },
    async getLocations() { return values(locations) },
    async putLocations(list) { for (const l of checkList(isLocation, list, 'location')) locations.set(l.tagId, copy(l)) },
    async removeLocation(tagId) { locations.delete(tagId) },
    async addMovements(changes) { movements = mergeMovements(movements, checkList(isMovement, changes, 'movement')) },
    async listMovements({ tagId, limit } = {}) {
      return copy(movements.filter(m => tagId === undefined || m.tagId === tagId).slice(0, cleanLimit(limit)))
    },
    async exportAll() { return copy({ version: 1, config, items: values(items), locations: values(locations), movements }) },
    async importAll(data) {
      const next = checkImport(data)
      config = next.config
      items = byId(next.items)
      locations = byId(next.locations)
      movements = mergeMovements([], next.movements.reverse())
    },
    async close() {},
  }
}
