// A pretend reader: bottles with tags underneath, antennas facing up at each shelf, shelves about 1 ft apart.

// INVENTED NUMBERS, for testing the software. They are not measurements and not evidence about how real HF or
// UHF hardware behaves; don't use them to choose what to buy.
//
// `hit` is the chance that an antenna reads a tag in one pass, by where the tag is:
//   own      = on the antenna's shelf, nearest to this antenna
//   sibling  = on the antenna's shelf, but nearer to another antenna there
//   next     = one shelf away
//   far      = two shelves away (further than that is never read)
// `rssi` is the average strength in dBm for the same places (null = the reader doesn't report it), and
// `noise` is the most a single read can differ from it, in dB.
const MODEL = {
  hf: { // short range, stays on its shelf, now and then misses a read
    wood: { hit: { own: 0.95, sibling: 0.1, next: 0.01, far: 0 }, rssi: null, noise: 0 },
    metal: { hit: { own: 0.8, sibling: 0.05, next: 0, far: 0 }, rssi: null, noise: 0 },
  },
  uhf: { // long range: reaches neighboring shelves, and the liquid costs reads; metal blocks some of both
    wood: { hit: { own: 0.75, sibling: 0.55, next: 0.4, far: 0.08 }, rssi: { own: -55, sibling: -61, next: -68, far: -77 }, noise: 7 },
    metal: { hit: { own: 0.6, sibling: 0.4, next: 0.1, far: 0.01 }, rssi: { own: -58, sibling: -65, next: -75, far: -84 }, noise: 8 },
  },
}

const DEFAULTS = { tech: 'hf', material: 'wood', intervalMs: 500, seed: 1 }

// mulberry32: a small seeded random number generator, 0 <= n < 1
function seededRandom(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function mergeOptions(current, partial) {
  const next = { ...current }
  for (const key of Object.keys(DEFAULTS)) if (partial?.[key] !== undefined) next[key] = partial[key]
  if (!Object.hasOwn(MODEL, next.tech)) throw new Error(`Simulator: unknown tech "${next.tech}" (use hf or uhf)`)
  if (!Object.hasOwn(MODEL[next.tech], next.material)) throw new Error(`Simulator: unknown material "${next.material}" (use wood or metal)`)
  if (!Number.isFinite(next.intervalMs) || next.intervalMs <= 0) throw new Error('Simulator: intervalMs must be a number above 0')
  if (!Number.isFinite(next.seed)) throw new Error('Simulator: seed must be a number')
  return next
}

export function createSimulator(reader, { antennas = [], now = Date.now } = {}) {
  const mine = antennas.filter((a) => a.readerId === reader.id)
  // Shelves top to bottom, as far as the simulator knows: the order their antennas are listed in.
  const shelves = [...new Set(mine.map((a) => a.shelfId).filter((id) => id != null))]
  const listeners = new Set()
  const tags = new Map() // tagId -> { shelfId, along }; along = 0..1, where on the shelf the bottle stands

  let options = mergeOptions(DEFAULTS, reader.options)
  let random = seededRandom(options.seed)
  let timer = null
  let offline = false

  const emit = (event) => { for (const fn of [...listeners]) fn(event) }
  const status = (state, message) => emit({ type: 'status', readerId: reader.id, state, message, at: now() })

  function placeSeenFrom(antenna, tag) {
    if (antenna.shelfId == null || !shelves.includes(tag.shelfId)) return null
    const distance = Math.abs(shelves.indexOf(antenna.shelfId) - shelves.indexOf(tag.shelfId))
    if (distance > 0) return ['next', 'far'][distance - 1] ?? null
    const onShelf = mine.filter((a) => a.shelfId === tag.shelfId)
    return onShelf[Math.floor(tag.along * onShelf.length)] === antenna ? 'own' : 'sibling'
  }

  function step() {
    if (offline) return
    const model = MODEL[options.tech][options.material]
    const at = now()
    for (const antenna of mine) {
      for (const [tagId, tag] of tags) {
        const where = placeSeenFrom(antenna, tag)
        if (!where || random() >= model.hit[where]) continue
        // Two random numbers added together: small differences are common, big ones rare.
        const rssi = model.rssi && Math.round((model.rssi[where] + (random() + random() - 1) * model.noise) * 10) / 10
        emit({ type: 'read', readerId: reader.id, antennaId: antenna.id, tagId, rssi, at })
      }
      emit({ type: 'scan', readerId: reader.id, antennaId: antenna.id, at })
    }
  }

  return {
    start() {
      if (timer !== null) return
      timer = setInterval(step, options.intervalMs)
      if (offline) return status('offline', 'Simulated reader is unplugged')
      status('starting', 'Starting the simulator')
      status('online', 'Simulated reader')
    },
    stop() {
      if (timer === null) return
      clearInterval(timer)
      timer = null
      status('offline', 'Stopped')
    },
    on(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    /** Put a tag on a shelf; null takes it off the shelves. */
    place(tagId, shelfId = null) {
      const id = String(tagId ?? '').trim().toUpperCase()
      if (!id) throw new Error('Simulator: a tag needs an id')
      if (tags.has(id) && tags.get(id).shelfId === shelfId) return
      tags.set(id, { shelfId, along: random() })
    },
    placements: () => Object.fromEntries([...tags].map(([id, tag]) => [id, tag.shelfId])),
    /** Changing the seed restarts the random numbers; other options leave them running. */
    setOptions(partial) {
      const before = options
      options = mergeOptions(options, partial)
      if (options.seed !== before.seed) random = seededRandom(options.seed)
      if (timer !== null && options.intervalMs !== before.intervalMs) {
        clearInterval(timer)
        timer = setInterval(step, options.intervalMs)
      }
    },
    /** true = the reader is unplugged: no reads and no scans until it is set to false. */
    setOffline(value) {
      if (offline === Boolean(value)) return
      offline = Boolean(value)
      if (offline) status('offline', 'Simulated reader is unplugged')
      else status('online', 'Simulated reader')
    },
    step,
  }
}
