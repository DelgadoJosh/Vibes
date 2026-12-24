// Pure helpers for the page: no DOM, no clock, no client. Tested by test/ui-model.test.js.
//
// Sentences are arrays of "parts": a string, or { b: 'a name someone typed' }. The page sets each part with
// textContent and isolates the names, so a hostile or right-to-left name can't spill into the words around it.

export const plain = parts => parts.map(p => (typeof p === 'string' ? p : p.b)).join('')
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

// ---------- time ----------
export function relativeTime(at, now) {
  if (at == null || !Number.isFinite(at)) return 'never'
  const s = Math.floor((now - at) / 1000)
  if (s < 45) return 'just now'
  const min = Math.max(1, Math.round(s / 60))
  if (min < 60) return `${count(min, 'minute')} ago`
  const hours = Math.round(s / 3600)
  if (hours < 24) return `${count(hours, 'hour')} ago`
  const days = Math.round(s / 86400)
  if (days < 7) return `${count(days, 'day')} ago`
  const d = new Date(at)
  const opts = { day: 'numeric', month: 'short' }
  if (d.getFullYear() !== new Date(now).getFullYear()) opts.year = 'numeric'
  return `on ${d.toLocaleDateString(undefined, opts)}`
}

// ---------- tags and shelves ----------
export const normaliseTag = raw => String(raw ?? '').trim().toUpperCase()
export const tagLabel = tagId => `Unnamed tag ${tagId.length > 8 ? '…' + tagId.slice(-6) : tagId}`

export const shelvesInOrder = config => [...(config?.shelves ?? [])].sort((a, b) => a.order - b.order)
export const shelfName = (config, id) => config?.shelves?.find(s => s.id === id)?.name ?? 'a shelf you removed'

// 'none' = no antenna, 'stale' = an antenna's reader isn't online, so what we show may be old.
export function shelfCoverage(config, readers = []) {
  const online = new Set(readers.filter(r => r.state === 'online').map(r => r.id))
  return new Map((config?.shelves ?? []).map(shelf => {
    const mine = (config.antennas ?? []).filter(a => a.shelfId === shelf.id)
    if (!mine.length) return [shelf.id, 'none']
    return [shelf.id, mine.every(a => online.has(a.readerId)) ? 'ok' : 'stale']
  }))
}

// ---------- readers ----------
export function readerStatus(readers = [], now) {
  if (!readers.length) return { level: 'down', title: 'No reader is set up', detail: 'Locations can’t update.' }
  const bad = readers.filter(r => r.state === 'offline' || r.state === 'error')
  const scans = readers.map(r => r.lastScan).filter(t => t != null)
  const last = scans.length ? Math.max(...scans) : null
  if (bad.length) {
    const title = readers.length === 1
      ? (bad[0].state === 'error' ? 'The reader has a problem' : 'The reader is offline')
      : `${bad.length} of ${readers.length} readers ${bad.length === 1 ? 'is' : 'are'} not working`
    const lastBad = bad.map(r => r.lastScan).filter(t => t != null)
    const when = lastBad.length ? ` Last scan ${relativeTime(Math.min(...lastBad), now)}.` : ''
    const messages = [...new Set(bad.map(r => r.message).filter(Boolean))]
    return { level: 'down', title, detail: `Locations may be out of date.${when}`, messages }
  }
  if (readers.some(r => r.state !== 'online')) {
    return { level: 'starting', title: 'Reader starting', detail: 'Locations may be out of date until the first scan.' }
  }
  return {
    level: 'ok', title: readers.length === 1 ? 'Reader online' : `${readers.length} readers online`,
    detail: last == null ? 'No scan yet' : `Scanned ${relativeTime(last, now)}`,
  }
}

// ---------- grouping ----------
const byName = (a, b) => a.item.name.localeCompare(b.item.name, undefined, { numeric: true, sensitivity: 'base' })

export function groupItems(state) {
  const where = new Map((state.locations ?? []).map(l => [l.tagId, l]))
  const coverage = shelfCoverage(state.config, state.readers)
  const shelves = shelvesInOrder(state.config).map(shelf => ({ shelf, coverage: coverage.get(shelf.id), entries: [] }))
  const byId = new Map(shelves.map(s => [s.shelf.id, s]))
  const adrift = [], missing = [], unseen = []
  for (const item of state.items ?? []) {
    const location = where.get(item.tagId) ?? null
    const entry = { item, location }
    if (location?.status === 'missing') missing.push(entry)
    else if (location?.status !== 'present') (location?.lastSeen == null ? unseen : adrift).push(entry) // its shelf was removed, or an antenna with no shelf saw it
    else (byId.get(location.shelfId)?.entries ?? adrift).push(entry)
  }
  for (const list of [...shelves.map(s => s.entries), adrift, unseen]) list.sort(byName)
  missing.sort((a, b) => (b.location.lastSeen ?? 0) - (a.location.lastSeen ?? 0) || byName(a, b))
  return { shelves, adrift, missing, unseen }
}

// ---------- search ----------
const fold = s => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

function rank(item, words, phrase) {
  const name = fold(item.name)
  const rest = [item.category, item.notes, item.tagId].map(fold).join('\n')
  if (!words.every(w => name.includes(w) || rest.includes(w))) return -1
  if (name === phrase) return 0
  if (name.startsWith(phrase)) return 1
  if (words.every(w => name.split(/[^\p{L}\p{N}]+/u).some(n => n.startsWith(w)))) return 2
  if (words.every(w => name.includes(w))) return 3
  return 4
}

// Every word must appear somewhere in the item. Best match first.
export function searchItems(items, query) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const phrase = words.join(' ')
  return items.map(item => ({ item, r: rank(item, words, phrase) })).filter(m => m.r >= 0)
    .sort((a, b) => a.r - b.r || byName(a, b)).map(m => m.item)
}

// "where is it" for one item, as a full sentence.
export function whereSentence(item, state, now) {
  const loc = (state.locations ?? []).find(l => l.tagId === item.tagId)
  const name = { b: item.name }
  if (loc?.status === 'unknown' && loc.lastSeen != null) return [name, ` isn’t on a shelf I know. It was last seen ${relativeTime(loc.lastSeen, now)}.`]
  if (!loc || loc.status === 'unknown' || (loc.status === 'missing' && loc.shelfId == null)) {
    return [name, loc?.status === 'missing' ? ' is missing.' : ' hasn’t been seen on any shelf yet.']
  }
  const shelf = { b: shelfName(state.config, loc.shelfId) }
  if (loc.status === 'missing') return [name, ' is missing. It was last on ', shelf, `, ${relativeTime(loc.lastSeen, now)}.`]
  const coverage = shelfCoverage(state.config, state.readers).get(loc.shelfId)
  if (coverage !== 'ok') return [name, ' was on ', shelf, ` when last seen, ${relativeTime(loc.lastSeen, now)}. That may be out of date.`]
  return [name, ' is on ', shelf, '.']
}

export function answerSearch(query, state, now) {
  const text = String(query ?? '').trim()
  if (!text) return { kind: 'idle', matches: [], parts: [] }
  const matches = searchItems(state.items ?? [], text)
  if (!matches.length) return { kind: 'none', matches, parts: ['Nothing here matches “', { b: text }, '”.'] }
  if (matches.length === 1) return { kind: 'one', matches, parts: whereSentence(matches[0], state, now) }
  return { kind: 'many', matches, parts: [`${matches.length} things match.`] }
}

// ---------- movements ----------
export function changeSentence(change, state) {
  const item = (state.items ?? []).find(i => i.tagId === change.tagId)
  const name = item ? { b: item.name } : tagLabel(change.tagId)
  const shelf = id => ({ b: shelfName(state.config, id) })
  if (change.status === 'missing' || change.to == null) {
    return change.from == null ? [name, ' went missing.'] : [name, ' went missing from ', shelf(change.from), '.']
  }
  if (change.from == null) return [name, ' turned up on ', shelf(change.to), '.']
  if (change.from === change.to) return [name, ' is back on ', shelf(change.to), '.']
  return [name, ' moved from ', shelf(change.from), ' to ', shelf(change.to), '.']
}

// ---------- demo ----------
// Things the pretend hand has moved that the pretend reader hasn't noticed yet.
export function demoPending(state) {
  if (!state.sim) return []
  const where = new Map([...(state.locations ?? []), ...(state.unassigned ?? [])].map(l => [l.tagId, l]))
  const coverage = shelfCoverage(state.config, state.readers)
  const names = new Map((state.items ?? []).map(i => [i.tagId, i.name]))
  const out = []
  for (const [tagId, to] of Object.entries(state.sim.placements ?? {})) {
    const loc = where.get(tagId)
    const seenOn = loc?.status === 'present' ? loc.shelfId : null
    if (seenOn === to) continue
    const why = state.sim.offline ? 'offline' : to != null && coverage.get(to) === 'none' ? 'no-antenna' : 'waiting'
    out.push({ tagId, name: names.get(tagId) ?? null, from: seenOn, to, why })
  }
  return out
}

export function pendingSentence(p, state) {
  const name = p.name == null ? tagLabel(p.tagId) : { b: p.name }
  const did = p.to == null ? [name, ' was taken away. '] : [name, ' was put on ', { b: shelfName(state.config, p.to) }, '. ']
  const why = {
    offline: 'The reader is offline, so it can’t notice.',
    'no-antenna': 'No antenna covers that shelf, so it won’t be noticed there.',
    waiting: 'Waiting for the reader to notice…',
  }[p.why]
  return [...did, why]
}

// ---------- settings ----------
export const RULE_FIELDS = [
  { key: 'windowMs', label: 'How far back to look', unit: 'seconds', scale: 1000, help: 'Only tag reads from this recent stretch count. Longer is steadier but slower to react.' },
  { key: 'minReads', label: 'Reads needed to believe it', unit: 'reads', scale: 1, help: 'A shelf has to pick up a tag at least this many times before it is considered.' },
  { key: 'minRssi', label: 'Weakest signal to count', unit: 'dBm', scale: 1, help: 'A negative number; closer to 0 is stronger. Raise it if tags are picked up from other shelves. Ignored for readers that don’t report strength.' },
  { key: 'switchMarginDb', label: 'How much stronger a new shelf must be', unit: 'dB', scale: 1, help: 'Stops an item flickering between two shelves that both hear it.' },
  { key: 'switchAfterMs', label: 'How long it must stay stronger', unit: 'seconds', scale: 1000, help: 'An item moves only after the new shelf has been ahead for this long.' },
  { key: 'missingAfterMs', label: 'Call it missing after', unit: 'seconds', scale: 1000, help: 'Unseen for this long while its shelf is still being scanned. A reader that is offline never makes things missing.' },
]

// Validation speaks in config keys and milliseconds; the form speaks in labels and seconds.
export function friendlyProblem(problem) {
  let text = String(problem)
  const rule = RULE_FIELDS.find(f => text.startsWith(`Rule ${f.key} `))
  if (rule && rule.scale !== 1) text = text.replace(/\b\d+(?:\.\d+)?\b/g, n => String(n / rule.scale)).replace(/\.$/, ` ${rule.unit}.`)
  for (const f of RULE_FIELDS) text = text.replace(`Rule ${f.key} `, `“${f.label}” `).replace(new RegExp(`\\b${f.key}\\b`), `“${f.label}”`)
  return text.replace('offsetDb', 'the signal adjustment').replace(/”\s+seconds\.$/, '”.')
}

export const rulesToText = rules =>
  Object.fromEntries(RULE_FIELDS.map(f => [f.key, rules?.[f.key] == null ? '' : String(rules[f.key] / f.scale)]))

// The draft holds exactly what is typed, as text, so a live update never has to touch a half-typed number.
export function draftFromConfig(config) {
  return {
    shelves: shelvesInOrder(config).map(s => ({ ...s })),
    antennas: (config.antennas ?? []).map(a => ({ ...a, offsetDb: String(a.offsetDb ?? 0) })),
    removedAntennas: [],
    rules: rulesToText(config.rules),
  }
}

const toNumber = text => (String(text).trim() === '' ? NaN : Number(String(text).trim().replace(',', '.')))

// Lays the draft over the newest config, so changes made elsewhere (readers, new antennas) survive a save.
export function configFromDraft(draft, latest) {
  const problems = []
  const shelves = draft.shelves.map((s, i) => ({ ...s, name: s.name.trim(), order: i + 1 }))
  shelves.forEach((s, i) => { if (!s.name) problems.push(`Shelf ${i + 1} needs a name.`) })
  const ids = new Set(shelves.map(s => s.id))
  const known = new Set([...draft.antennas.map(a => a.id), ...draft.removedAntennas])
  const antennas = [
    ...draft.antennas.map(a => {
      const offsetDb = toNumber(a.offsetDb)
      if (!Number.isFinite(offsetDb)) problems.push(`Antenna ${a.port}: the signal adjustment needs a number.`)
      return { ...a, offsetDb }
    }),
    ...(latest.antennas ?? []).filter(a => !known.has(a.id)),
  ].map(a => ({ ...a, shelfId: ids.has(a.shelfId) ? a.shelfId : null }))
  const rules = { ...latest.rules }
  for (const f of RULE_FIELDS) {
    const n = toNumber(draft.rules[f.key])
    if (!Number.isFinite(n)) problems.push(`“${f.label}” needs a number.`)
    else rules[f.key] = f.scale === 1 ? n : Math.round(n * f.scale)
  }
  return { config: { ...latest, shelves, antennas, rules }, problems }
}

export function moveInList(list, index, by) {
  const to = index + by
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  next.splice(to, 0, ...next.splice(index, 1))
  return next
}

// Never reuses an old id: movements and last-known places still point at removed shelves.
export function newShelfId(used, random = Math.random) {
  let id
  do id = 's-' + random().toString(36).slice(2, 8).padEnd(6, '0'); while (used.includes(id))
  return id
}

export function newAntenna(readerId, antennas) {
  const mine = antennas.filter(a => a.readerId === readerId)
  let port = Math.max(0, ...mine.map(a => Number(a.port) || 0)) + 1
  while (antennas.some(a => a.id === `${readerId}:${port}`)) port++
  return { id: `${readerId}:${port}`, readerId, port, shelfId: null, offsetDb: '0' }
}
