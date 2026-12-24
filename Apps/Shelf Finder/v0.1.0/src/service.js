// Joins drivers, locator and store, and builds the state the page shows. Runs in Node (server.js) and in the browser (demo).
import { createDriver as defaultCreateDriver, driverNames } from './drivers/index.js'
import { createLocator } from './core/locator.js'
import { validateConfig, cleanItem } from './core/validate.js'
import { defaultConfig } from './defaults.js'
import { demoItems, demoPlacements } from './demo.js'

const SAVE_EVERY_MS = 15000 // lastSeen moves constantly; between real changes it's only saved this often
const SCAN_EMIT_MS = 1000   // how often plain scans refresh the page

const problemsError = problems => Object.assign(new Error(problems.join('\n')), { problems })
const copy = x => structuredClone(x)

export function createService({ store, now = () => Date.now(), tickMs = 500, demo = false, createDriver = defaultCreateDriver, onError = e => console.error(e) }) {
  let config, locator, timer = null, running = false, dirty = false, lastEmit = 0, lastSave = 0, state = null
  let items = new Map(), movements = [], drivers = new Map(), readers = new Map()
  let simOffline = false, queue = Promise.resolve()
  const listeners = new Set()

  // One change at a time, so a save, an import and a tick can't interleave.
  const inOrder = fn => { const p = queue.then(fn); queue = p.catch(() => {}); return p }

  const simReader = () => config.readers.find(r => r.driver === 'simulator')
  const sim = () => { const r = simReader(); return r && drivers.get(r.id)?.driver }
  const needSim = () => { const s = sim(); if (!s) throw new Error('There is no simulated reader in this setup.'); return s }

  function buildState() {
    const all = locator.snapshot(), byTag = new Map(all.map(l => [l.tagId, l])), s = sim()
    return copy({
      config, items: [...items.values()].sort((a, b) => a.name.localeCompare(b.name)),
      locations: [...items.keys()].map(tagId => byTag.get(tagId) ?? { tagId, shelfId: null, status: 'unknown', since: items.get(tagId).createdAt, lastSeen: null, confidence: 0 }),
      unassigned: all.filter(l => !items.has(l.tagId) && l.status === 'present'),
      readers: config.readers.map(r => readers.get(r.id)), movements,
      sim: s ? { readerId: simReader().id, options: simReader().options, placements: s.placements(), offline: simOffline } : null,
    })
  }
  function emit() {
    dirty = false; lastEmit = now(); state = buildState()
    for (const fn of listeners) try { fn(state) } catch (e) { onError(e) }
  }

  function onEvent(id, event) {
    const info = readers.get(id)
    if (!info || event.readerId !== id) return
    if (event.type === 'status') { info.state = event.state; info.message = event.message ?? ''; dirty = true }
    if (event.type === 'scan') info.lastScan = event.at
    locator.ingest(event)
  }

  async function startDrivers(placements = {}) {
    drivers = new Map(); readers = new Map(); simOffline = false
    for (const reader of config.readers) {
      readers.set(reader.id, { id: reader.id, driver: reader.driver, state: 'starting', message: '', lastScan: null })
      try {
        const driver = createDriver(reader, { antennas: config.antennas.filter(a => a.readerId === reader.id), now })
        const off = driver.on(e => onEvent(reader.id, e))
        drivers.set(reader.id, { driver, off })
        if (reader.driver === 'simulator') for (const [tag, shelf] of Object.entries(placements)) driver.place(tag, config.shelves.some(s => s.id === shelf) ? shelf : null)
        await driver.start()
      } catch (e) { Object.assign(readers.get(reader.id), { state: 'error', message: e.message }) } // one bad reader mustn't stop the rest
    }
  }
  async function stopDrivers() {
    for (const { driver, off } of drivers.values()) { off(); try { await driver.stop() } catch (e) { onError(e) } }
    drivers = new Map()
  }

  async function load() {
    config = await store.getConfig()
    if (!config) { config = defaultConfig(); await store.putConfig(config) }
    items = new Map((await store.listItems()).map(i => [i.tagId, i]))
    movements = await store.listMovements({ limit: 100 })
    const saved = await store.getLocations()
    locator = createLocator(config, { locations: saved })
    return Object.fromEntries(saved.filter(l => l.status === 'present').map(l => [l.tagId, l.shelfId]))
  }
  async function saveLocations() {
    const known = locator.snapshot()
    if (known.length) await store.putLocations(known)
    lastSave = now()
  }

  async function tick() {
    const t = now(), changes = locator.tick(t)
    if (changes.length) {
      for (const c of changes) if (c.status === 'missing' && !items.has(c.tagId)) { locator.forget(c.tagId); await store.removeLocation(c.tagId) }
      const known = changes.filter(c => items.has(c.tagId)) // tags nobody named don't fill the history
      if (known.length) { await store.addMovements(known); movements = await store.listMovements({ limit: 100 }) }
      await saveLocations(); dirty = true
    } else if (t - lastSave > SAVE_EVERY_MS) await saveLocations()
    if (dirty || t - lastEmit >= SCAN_EMIT_MS) emit()
  }
  const safeTick = () => inOrder(async () => { if (running) await tick() }).catch(onError)

  async function reset() {
    const t = now()
    await store.importAll({ ...await store.exportAll(), config: defaultConfig(), items: demoItems(t), locations: [], movements: [] })
    await load(); return demoPlacements()
  }
  function checkConfig(next) {
    const problems = validateConfig(next)
    if (!problems.length) for (const r of next.readers) if (!driverNames().includes(r.driver)) problems.push(`Reader "${r.id}" uses an unknown driver, "${r.driver}".`)
    if (problems.length) throw problemsError(problems)
  }
  // Swap the whole running setup; whatever happens, end up with readers running.
  async function restartWith(change) {
    const placements = sim()?.placements() ?? {}
    await stopDrivers()
    let next = placements
    try { next = await change(placements) ?? placements } finally { await startDrivers(next); emit() }
  }

  return {
    start: () => inOrder(async () => {
      if (running) return
      const fresh = demo && !await store.getConfig()
      await startDrivers(fresh ? await reset() : await load())
      running = true; lastSave = now(); emit()
      if (tickMs) timer = setInterval(safeTick, tickMs)
    }),
    stop: () => inOrder(async () => {
      if (!running) return
      running = false; clearInterval(timer); await stopDrivers(); await saveLocations()
    }),
    tick: () => inOrder(tick),
    getState: () => state,
    subscribe(fn) { listeners.add(fn); if (state) fn(state); return () => listeners.delete(fn) },

    saveItem: raw => inOrder(async () => {
      const old = items.get(String(raw?.tagId ?? '').trim().toUpperCase())
      const item = { ...cleanItem({ ...raw, createdAt: old?.createdAt ?? now() }, now()) }
      await store.putItem(item); items.set(item.tagId, item); emit()
      return copy(item)
    }),
    removeItem: tagId => inOrder(async () => {
      await store.removeItem(tagId); await store.removeLocation(tagId)
      items.delete(tagId); locator.forget(tagId); emit()
    }),
    saveConfig: next => inOrder(async () => {
      checkConfig(next); next = copy(next)
      const rewire = JSON.stringify([next.readers, next.antennas, next.shelves.map(s => s.id)]) !== JSON.stringify([config.readers, config.antennas, config.shelves.map(s => s.id)])
      const apply = async () => { await store.putConfig(next); config = next; locator.setConfig(next); await saveLocations() }
      if (rewire) await restartWith(async p => { await apply(); return p }); else { await apply(); emit() }
    }),
    exportAll: () => inOrder(async () => { await saveLocations(); return store.exportAll() }),
    importAll: data => inOrder(async () => {
      if (!data || typeof data !== 'object' || !Array.isArray(data.items)) throw new Error('That file is not a Shelf Finder export.')
      if (data.config) checkConfig(data.config)
      for (const i of data.items) cleanItem(i, now())
      await restartWith(async () => { await store.importAll(data); return load() })
    }),
    receive(readerId, events) {
      const driver = drivers.get(readerId)?.driver
      if (typeof driver?.receive !== 'function') throw Object.assign(new Error(`No reader called "${readerId}" accepts pushed events.`), { status: 404 })
      return driver.receive(events)
    },
    simPlace: (tagId, shelfId) => inOrder(() => {
      if (shelfId !== null && !config.shelves.some(s => s.id === shelfId)) throw new Error('That shelf does not exist.')
      needSim().place(tagId, shelfId); emit()
    }),
    simSetOptions: partial => inOrder(async () => {
      const s = needSim(), next = copy(config), r = next.readers.find(x => x.driver === 'simulator')
      r.options = { ...r.options, ...partial }; checkConfig(next)
      s.setOptions(partial); config = next; await store.putConfig(next); emit()
    }),
    simSetOffline: off => inOrder(() => { needSim().setOffline(!!off); simOffline = !!off; emit() }),
    resetDemo: () => inOrder(async () => { needSim(); await restartWith(reset) }),
  }
}
