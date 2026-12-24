// No hardware of its own: a bridge script next to a real reader sends events in, and receive() checks them.
// Everything passed to receive() is untrusted.

const TAG_ID = /^[A-Z0-9:-]{1,64}$/
const STATES = ['starting', 'online', 'offline', 'error']
const MAX_AHEAD_MS = 60_000 // allows for a bridge computer whose clock is a little fast
const MAX_MESSAGE = 200
const MAX_TIMER_MS = 2 ** 31 - 1 // setTimeout fires at once above this

export function createPush(reader, { antennas = [], now = Date.now } = {}) {
  const offlineAfterMs = reader.options?.offlineAfterMs ?? 15_000
  if (!Number.isFinite(offlineAfterMs) || offlineAfterMs <= 0 || offlineAfterMs > MAX_TIMER_MS) {
    throw new Error(`Push: offlineAfterMs must be a number from 1 to ${MAX_TIMER_MS}`)
  }
  const antennaIds = new Set(antennas.filter((a) => a.readerId === reader.id).map((a) => a.id))
  const listeners = new Set()
  let running = false
  let timer = null
  let state = null

  const emit = (event) => { for (const fn of [...listeners]) fn(event) }
  function status(next, message, at = now()) {
    state = next
    emit({ type: 'status', readerId: reader.id, state, message, at })
  }

  function waitForNext() {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      if (state !== 'offline') status('offline', `Nothing received for ${offlineAfterMs / 1000} s`)
    }, offlineAfterMs)
  }

  /** Returns { event } with only the known fields, or { reason }. */
  function check(raw, receivedAt) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { reason: 'not an event object' }
    const { type, readerId, antennaId, tagId, message } = raw
    const at = raw.at ?? receivedAt
    const rssi = raw.rssi ?? null

    if (!['read', 'scan', 'status'].includes(type)) return { reason: 'unknown event type' }
    if (readerId != null && readerId !== reader.id) return { reason: 'event is for another reader' }
    if (!Number.isFinite(at) || at < 0) return { reason: 'bad time: "at" must be epoch milliseconds' }
    if (at > receivedAt + MAX_AHEAD_MS) return { reason: 'time is more than a minute in the future' }

    if (type === 'status') {
      if (!STATES.includes(raw.state)) return { reason: 'unknown status state' }
      const text = typeof message === 'string' ? message.slice(0, MAX_MESSAGE) : ''
      return { event: { type, readerId: reader.id, state: raw.state, message: text, at } }
    }

    if (!antennaIds.has(antennaId)) return { reason: 'unknown antenna' }
    if (type === 'scan') return { event: { type, readerId: reader.id, antennaId, at } }

    const id = typeof tagId === 'string' ? tagId.trim().toUpperCase() : ''
    if (!TAG_ID.test(id)) return { reason: 'bad tagId: use 1-64 letters, digits, ":" or "-"' }
    if (rssi !== null && !Number.isFinite(rssi)) return { reason: 'bad rssi: must be a number or null' }
    return { event: { type, readerId: reader.id, antennaId, tagId: id, rssi, at } }
  }

  return {
    start() {
      if (running) return
      running = true
      status('starting', 'Waiting for the first event')
      waitForNext()
    },
    stop() {
      if (!running) return
      running = false
      clearTimeout(timer)
      timer = null
      status('offline', 'Stopped')
    },
    on(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    receive(input) {
      const receivedAt = now()
      const rejected = []
      let accepted = 0
      for (const [index, raw] of (Array.isArray(input) ? input : [input]).entries()) {
        const { event, reason } = check(raw, receivedAt)
        if (reason) {
          rejected.push({ index, reason })
          continue
        }
        accepted++
        if (event.type === 'status') {
          status(event.state, event.message, event.at)
        } else {
          if (state !== 'online') status('online', 'Receiving events', receivedAt)
          emit(event)
        }
      }
      if (accepted && running) waitForNext()
      return { accepted, rejected }
    },
  }
}
