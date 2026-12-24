// Decides which shelf each tag is on from a stream of reads and scans. Pure: no timers and no clock of its own.
// Everything is judged in tick(now); ingest() only records.
import { DEFAULT_RULES } from '../defaults.js'

const MAX_READS = 1000 // kept per tag and antenna, so a long gap between ticks can't grow memory without limit

export function createLocator(config, { locations = [] } = {}) {
  let rules, shelves, antennas // shelves: Set of ids; antennas: Map id -> { shelfId, readerId, offsetDb }
  let lastTick = null
  const tags = new Map()  // tagId -> { loc: Location|null, reads: Map antennaId -> [{ at, rssi }], candidate: { shelfId, since }|null }
  const scans = new Map() // antennaId -> { start, last }: the current unbroken run of scans

  applyConfig(config)
  for (const l of locations) {
    if (!l || typeof l.tagId !== 'string' || !l.tagId) continue
    const loc = {
      tagId: l.tagId, shelfId: l.shelfId ?? null, status: l.status, since: num(l.since, 0),
      lastSeen: num(l.lastSeen, null), confidence: num(l.confidence, 0),
    }
    tags.set(l.tagId, { loc, reads: new Map(), candidate: null })
  }
  dropUnknownShelves()

  function applyConfig(c) {
    rules = { ...DEFAULT_RULES, ...c?.rules }
    shelves = new Set((c?.shelves ?? []).map(s => s.id))
    antennas = new Map((c?.antennas ?? []).map(a => [a.id, {
      shelfId: shelves.has(a.shelfId) ? a.shelfId : null, readerId: a.readerId, offsetDb: num(a.offsetDb, 0),
    }]))
  }

  // An item whose shelf no longer exists goes back to "unknown" and is placed afresh when it's next read.
  function dropUnknownShelves() {
    for (const { loc } of tags.values()) {
      if (!loc || (loc.status === 'unknown' && loc.shelfId === null)) continue
      if (shelves.has(loc.shelfId) && (loc.status === 'present' || loc.status === 'missing')) continue
      Object.assign(loc, { shelfId: null, status: 'unknown', since: lastTick ?? loc.since, confidence: 0 })
    }
  }

  function setConfig(next) {
    const before = antennas
    applyConfig(next)
    for (const id of scans.keys()) {
      const a = antennas.get(id), b = before.get(id)
      // A moved antenna hasn't been watching its new shelf, so its run of scans starts again.
      if (!a || a.shelfId !== b?.shelfId || a.readerId !== b?.readerId) scans.delete(id)
    }
    for (const tag of tags.values()) {
      for (const id of tag.reads.keys()) if (!antennas.has(id)) tag.reads.delete(id)
      if (tag.candidate && !shelves.has(tag.candidate.shelfId)) tag.candidate = null
    }
    dropUnknownShelves()
  }

  function ingest(event) {
    if (!event || !Number.isFinite(event.at)) return
    if (event.type === 'read') ingestRead(event)
    else if (event.type === 'scan') ingestScan(event)
    else if (event.type === 'status' && (event.state === 'offline' || event.state === 'error')) {
      for (const [id, run] of scans) {
        if (antennas.get(id)?.readerId !== event.readerId || event.at < run.start) continue
        if (event.at >= run.last) scans.delete(id)
        else run.start = run.last // the notice arrived late; scanning has already resumed
      }
    }
  }

  function ingestRead({ antennaId, tagId, rssi, at }) {
    if (typeof tagId !== 'string' || !tagId || !antennas.has(antennaId)) return
    const strength = Number.isFinite(rssi) ? rssi : null
    if (strength !== null && strength < rules.minRssi) return
    let tag = tags.get(tagId)
    if (!tag) tags.set(tagId, tag = { loc: null, reads: new Map(), candidate: null })
    let list = tag.reads.get(antennaId)
    if (!list) tag.reads.set(antennaId, list = [])
    list.push({ at, rssi: strength })
    if (list.length > MAX_READS) list.shift()
  }

  // A gap longer than half of missingAfterMs breaks the run: the antenna wasn't really watching.
  function ingestScan({ antennaId, at }) {
    if (!antennas.has(antennaId)) return
    const run = scans.get(antennaId)
    if (!run || at - run.last > rules.missingAfterMs / 2) scans.set(antennaId, { start: at, last: at })
    else if (at > run.last) run.last = at
  }

  function tick(now) {
    if (!Number.isFinite(now)) return []
    const changes = []
    // After a pause (or a clock change), "it's been better for 2 seconds" no longer means anything.
    const paused = lastTick !== null && (now < lastTick || now - lastTick > rules.windowMs)
    lastTick = now
    for (const [id, run] of scans) {
      if (run.last > now + rules.missingAfterMs) scans.delete(id) // a wildly wrong clock
    }
    for (const [tagId, tag] of tags) {
      if (paused) tag.candidate = null
      const change = judge(tagId, tag, now)
      if (change) changes.push(change)
      if (!tag.loc && tag.reads.size === 0) tags.delete(tagId) // a stray read that never amounted to anything
    }
    return changes
  }

  function judge(tagId, tag, now) {
    const { scores, seenOnShelf, seenOffShelf, offShelfReads } = scoreShelves(tag, now)
    const loc = tag.loc
    if (loc) {
      if (loc.lastSeen > now) loc.lastSeen = now // saved while the clock was ahead
      // Only shelf antennas count as "seen" for a placed item: a bottle on the desk is still gone from its shelf.
      const seen = loc.shelfId === null ? Math.max(seenOnShelf, seenOffShelf) : seenOnShelf
      if (seen > (loc.lastSeen ?? -Infinity)) loc.lastSeen = seen
    }

    if (loc?.status !== 'present') {
      const best = pickBest(scores)
      if (best) {
        tag.loc = { tagId, shelfId: best, status: 'present', since: now, lastSeen: seenOnShelf, confidence: confidence(scores, best) }
        tag.candidate = null
        return { tagId, from: null, to: best, status: 'present', at: now }
      }
      // Read only by an antenna with no shelf (say, one on a desk): known about, but not placed.
      if (!loc && offShelfReads >= rules.minReads) {
        tag.loc = { tagId, shelfId: null, status: 'unknown', since: now, lastSeen: seenOffShelf, confidence: 0 }
      }
      return null
    }

    const from = loc.shelfId
    if (scores.get(from)?.db != null) tag.homeDb = scores.get(from).db
    const rival = pickRival(tag, scores, from)
    if (!rival) tag.candidate = null
    else if (tag.candidate?.shelfId !== rival) tag.candidate = { shelfId: rival, since: now }
    if (rival && now - tag.candidate.since >= rules.switchAfterMs) {
      tag.candidate = null
      tag.homeDb = scores.get(rival).db
      Object.assign(loc, { shelfId: rival, since: now, confidence: confidence(scores, rival) })
      return { tagId, from, to: rival, status: 'present', at: now }
    }

    if (isMissing(loc, now)) {
      Object.assign(loc, { status: 'missing', since: now, confidence: 0 })
      tag.candidate = null
      tag.reads.clear() // old reads must not bring it straight back
      return { tagId, from, to: null, status: 'missing', at: now }
    }
    loc.confidence = confidence(scores, from)
    return null
  }

  // Drops reads that have left the window and sums up the rest: scores is Map shelfId -> { reads, count, db }.
  // `reads` is the shelf's total; `count` and `db` (null without rssi) belong to its best antenna.
  function scoreShelves(tag, now) {
    const scores = new Map()
    let seenOnShelf = -Infinity, seenOffShelf = -Infinity, offShelfReads = 0
    for (const [id, all] of tag.reads) {
      const { shelfId, offsetDb } = antennas.get(id)
      const kept = []
      let count = 0, sum = 0, withRssi = 0, seen = -Infinity
      for (const r of all) {
        if (r.at <= now && r.at > seen) seen = r.at
        if (r.at <= now - rules.windowMs || r.at > now + rules.windowMs) continue
        kept.push(r)
        if (r.at > now) continue // slightly early: counts once its time comes
        count++
        if (r.rssi !== null) { sum += r.rssi; withRssi++ }
      }
      if (kept.length) tag.reads.set(id, kept)
      else tag.reads.delete(id)
      if (shelfId === null) {
        seenOffShelf = Math.max(seenOffShelf, seen)
        offShelfReads += count
        continue
      }
      seenOnShelf = Math.max(seenOnShelf, seen)
      if (!count) continue
      const own = { reads: count, count, db: withRssi ? sum / withRssi + offsetDb : null }
      const shelf = scores.get(shelfId)
      if (!shelf) { scores.set(shelfId, own); continue }
      const reads = shelf.reads + count
      // One lucky strong read must not outrank an antenna that sees the tag steadily.
      const steady = Number(count >= rules.minReads) - Number(shelf.count >= rules.minReads)
      if (steady > 0 || (steady === 0 && lead(own, shelf) > 0)) scores.set(shelfId, { ...own, reads })
      else shelf.reads = reads
    }
    return { scores, seenOnShelf, seenOffShelf, offShelfReads }
  }

  // How far a is ahead of b, in dB. Without rssi on both sides, the ratio of read counts is turned into dB
  // (3 dB is about 1.4 times the reads), so switchMarginDb works for every reader.
  function lead(a, b) {
    return a.db !== null && b.db !== null ? a.db - b.db : 20 * Math.log10(a.count / b.count)
  }

  function pickBest(scores, except) {
    let best = null
    for (const [id, s] of scores) {
      if (id === except || s.reads < rules.minReads) continue
      if (best === null || lead(s, scores.get(best)) > 0) best = id
    }
    return best
  }

  // The shelf that should replace the current one, if any. A rival already being timed is kept unless another one is
  // clearly better, so an item halfway between two new shelves still settles.
  function pickRival(tag, scores, from) {
    const current = scores.get(from)
    const beats = id => {
      const s = scores.get(id)
      if (!s || s.reads < rules.minReads) return false
      if (!current) return !isSilent(from) || s.db === null || (tag.homeDb != null && s.db >= tag.homeDb - rules.switchMarginDb)
      const ahead = lead(s, current)
      return ahead > 0 && ahead >= rules.switchMarginDb
    }
    const best = pickBest(scores, from)
    if (best === null || !beats(best)) return null
    const timed = tag.candidate?.shelfId
    if (timed && timed !== best && beats(timed) && lead(scores.get(best), scores.get(timed)) < rules.switchMarginDb) return timed
    return best
  }

  // A shelf whose reader has stopped can't say an item left. Until it's back, a neighbor hearing the item more weakly than its
  // own shelf did (homeDb) is taken for bleed, not a move. Readers without rssi can't tell, but they hardly bleed.
  function isSilent(shelfId) {
    for (const [id, a] of antennas) if (a.shelfId === shelfId && !(scans.get(id)?.last > lastTick - rules.windowMs)) return true
    return false
  }

  // Missing needs proof: every antenna of the shelf has scanned without a break for missingAfterMs since the item was
  // last seen. Measured up to the last scan, not to now, so silence from a reader proves nothing.
  function isMissing(loc, now) {
    let watched = false
    for (const [id, a] of antennas) {
      if (a.shelfId !== loc.shelfId) continue
      const run = scans.get(id)
      if (!run) return false
      const unseenFrom = Math.max(run.start, loc.lastSeen ?? -Infinity)
      if (Math.min(run.last, now) - unseenFrom < rules.missingAfterMs) return false
      watched = true
    }
    return watched
  }

  // Confidence of a present item (missing and unknown are always 0):
  //   1     no other shelf hears it, or it leads the next shelf by at least twice switchMarginDb
  //   0.5   level with the next shelf; in between it's a straight line, reaching 0 at twice the margin behind
  //   max 0.5 with fewer than minReads reads, and 0.25 with none in the window (last known place)
  function confidence(scores, shelfId) {
    const own = scores.get(shelfId)
    if (!own) return 0.25
    let nearest = Infinity
    for (const [id, s] of scores) if (id !== shelfId && s.reads >= rules.minReads) nearest = Math.min(nearest, lead(own, s))
    const c = 0.5 + nearest / (4 * Math.max(rules.switchMarginDb, 1))
    const max = own.reads < rules.minReads ? 0.5 : 1
    return Math.round(100 * Math.min(max, Math.max(0, c))) / 100
  }

  return {
    ingest,
    tick,
    setConfig,
    snapshot: () => [...tags.values()].filter(t => t.loc).map(t => ({ ...t.loc })),
    forget: tagId => { tags.delete(tagId) },
  }
}

function num(value, fallback) {
  return Number.isFinite(value) ? value : fallback
}
