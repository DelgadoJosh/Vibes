// Checks on data people can edit or import.

const DAY = 24 * 60 * 60 * 1000
const RULES = {
  windowMs: { min: 1, max: DAY },
  minReads: { min: 1, max: 1000, whole: true },
  minRssi: { min: -200, max: 100 },
  switchMarginDb: { min: 0, max: 100 },
  switchAfterMs: { min: 0, max: DAY },
  missingAfterMs: { min: 1, max: DAY },
}

const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = v => typeof v === 'string' && v.trim() !== ''

/** Problems in plain English; an empty list means the configuration is fine. Never throws. */
export function validateConfig(config) {
  try {
    return findProblems(config)
  } catch {
    return ['The configuration could not be read.']
  }
}

function findProblems(config) {
  if (!isObject(config)) return ['The configuration must be an object.']
  const problems = []
  if (config.version !== undefined && config.version !== 1) problems.push('The configuration version must be 1.')

  // Checks one list and its ids, calls check(entry, label) on each usable entry, and returns the ids.
  const list = (key, word, check) => {
    const ids = new Set()
    if (!Array.isArray(config[key])) {
      problems.push(`"${key}" must be a list.`)
      return ids
    }
    Array.from(config[key]).forEach((entry, i) => {
      let label = `${word} ${i + 1}`
      if (!isObject(entry)) return problems.push(`${label} must be an object.`)
      if (!isText(entry.id)) problems.push(`${label} needs an id.`)
      else {
        label = `${word} "${entry.id}"`
        if (ids.has(entry.id)) problems.push(`${label} is listed more than once; ids must be unique.`)
        ids.add(entry.id)
      }
      check(entry, label)
    })
    return ids
  }

  const shelfIds = list('shelves', 'Shelf', (s, label) => {
    if (!isText(s.name)) problems.push(`${label} needs a name.`)
    if (s.order !== undefined && !Number.isFinite(s.order)) problems.push(`${label}: order must be a number.`)
  })

  const readerIds = list('readers', 'Reader', (r, label) => {
    if (!isText(r.driver)) problems.push(`${label} needs a driver.`)
    if (r.options !== undefined && !isObject(r.options)) problems.push(`${label}: options must be an object.`)
  })

  const ports = new Map()
  list('antennas', 'Antenna', (a, label) => {
    const knownReader = isText(a.readerId) && readerIds.has(a.readerId)
    if (!isText(a.readerId)) problems.push(`${label} needs a readerId.`)
    else if (!knownReader) problems.push(`${label} uses reader "${a.readerId}", which doesn't exist.`)

    if (!Number.isInteger(a.port) || a.port < 0) problems.push(`${label}: port must be a whole number, 0 or more.`)
    else if (knownReader) {
      const key = JSON.stringify([a.readerId, a.port])
      if (ports.has(key)) problems.push(`${label} uses port ${a.port} of reader "${a.readerId}", already used by ${ports.get(key)}.`)
      else ports.set(key, label.replace('Antenna', 'antenna'))
    }

    if (a.shelfId !== null) {
      if (!isText(a.shelfId)) problems.push(`${label}: shelfId must be a shelf's id, or null for no shelf.`)
      else if (!shelfIds.has(a.shelfId)) problems.push(`${label} is on shelf "${a.shelfId}", which doesn't exist.`)
    }
    if (a.offsetDb !== undefined && !(Number.isFinite(a.offsetDb) && Math.abs(a.offsetDb) <= 100)) {
      problems.push(`${label}: offsetDb must be a number between -100 and 100.`)
    }
  })

  const rules = config.rules
  if (!isObject(rules)) return [...problems, '"rules" must be an object.']
  const ok = {}
  for (const [key, { min, max, whole }] of Object.entries(RULES)) {
    const value = rules[key]
    ok[key] = Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value))
    if (!ok[key]) problems.push(`Rule ${key} must be a ${whole ? 'whole ' : ''}number between ${min} and ${max}.`)
  }
  if (ok.windowMs && ok.missingAfterMs && rules.missingAfterMs < rules.windowMs) {
    problems.push('Rule missingAfterMs must be at least as long as windowMs.')
  }
  return problems
}

/** A tidy Item from form input or an import. Throws an Error with a message fit for the person who typed it. */
export function cleanItem(raw, now) {
  if (!isObject(raw)) throw new Error('An item must be an object.')
  const tagId = typeof raw.tagId === 'string' ? raw.tagId.trim().toUpperCase() : ''
  if (!/^[A-Z0-9:-]{1,64}$/.test(tagId)) {
    throw new Error('The tag ID must be 1 to 64 characters: letters, digits, ":" or "-".')
  }
  const name = text(raw.name, 'name', 80)
  if (!name) throw new Error('The item needs a name.')
  const createdAt = Number.isFinite(raw.createdAt) && raw.createdAt > 0 && raw.createdAt <= now ? raw.createdAt : now
  return { tagId, name, category: text(raw.category, 'category', 40), notes: text(raw.notes, 'notes', 500), createdAt, updatedAt: now }
}

function text(value, field, max) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new Error(`The ${field} must be text.`)
  const trimmed = value.trim()
  if (trimmed.length > max) throw new Error(`The ${field} can be at most ${max} characters.`)
  return trimmed
}
