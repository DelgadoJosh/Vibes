// The list of reader drivers. A driver turns one reader into read/scan/status events; see CONTRACT.md.
import { createSimulator } from './simulator.js'
import { createPush } from './push.js'
import { createReplay } from './replay.js'

const factories = new Map([
  ['simulator', createSimulator],
  ['push', createPush],
  ['replay', createReplay],
])

export function driverNames() {
  return [...factories.keys()]
}

/** `factory(reader, { antennas, now })` returns a driver. Registering a name again replaces it. */
export function registerDriver(name, factory) {
  if (typeof name !== 'string' || !name) throw new Error('A driver needs a name')
  if (typeof factory !== 'function') throw new Error(`Driver "${name}" needs a factory function`)
  factories.set(name, factory)
}

export function createDriver(reader, { antennas = [], now = Date.now } = {}) {
  const factory = factories.get(reader.driver)
  if (!factory) throw new Error(`Unknown driver "${reader.driver}" (known: ${driverNames().join(', ')})`)
  return factory(reader, { antennas, now })
}
