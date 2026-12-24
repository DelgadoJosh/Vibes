// Plays recorded events back with their original gaps, divided by `speed`.
// Events are re-stamped with the current time and this reader's id: with their old times, the locator would see
// every read as long past.

const MAX_TIMER_MS = 2 ** 31 - 1 // setTimeout fires at once above this

export function createReplay(reader, { now = Date.now } = {}) {
  const { events = [], speed = 1 } = reader.options ?? {}
  if (!Array.isArray(events) || !events.every((e) => Number.isFinite(e?.at))) {
    throw new Error('Replay: events must be a list of events that each have a time ("at")')
  }
  if (!Number.isFinite(speed) || speed <= 0) throw new Error('Replay: speed must be a number above 0')

  const recorded = events.toSorted((a, b) => a.at - b.at)
  const listeners = new Set()
  let position = 0
  let running = false
  let timer = null

  const emit = (event) => { for (const fn of [...listeners]) fn(event) }
  const status = (state, message) => emit({ type: 'status', readerId: reader.id, state, message, at: now() })

  function schedule(delay) {
    clearTimeout(timer)
    timer = setTimeout(step, Math.min(delay, MAX_TIMER_MS))
  }

  /** Emits the next events that share one recorded time (one pass). Returns false when there are none left. */
  function step() {
    const moment = recorded[position]?.at
    const at = now()
    const start = position
    while (position < recorded.length && recorded[position].at === moment) {
      emit({ ...recorded[position++], readerId: reader.id, at })
    }
    if (running && position < recorded.length) {
      schedule((recorded[position].at - moment) / speed)
    } else if (running) {
      running = false
      clearTimeout(timer)
      timer = null
      status('offline', 'Replay finished')
    }
    return position > start
  }

  return {
    /** Carries on after stop(); starts over once the recording has finished. */
    start() {
      if (running) return
      running = true
      if (position >= recorded.length) position = 0
      status('starting', 'Starting the replay')
      status('online', 'Replaying recorded events')
      schedule(0)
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
    step,
  }
}
