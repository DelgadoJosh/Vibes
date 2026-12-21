// Pure data rules shared by both sides (no DOM, no network), so test/ can run them in Node.

export const CATEGORIES = [
  { id: 'typo', name: 'Typo', ask: "What's misspelled, and where?" },
  { id: 'clarification', name: 'Clarification', ask: 'What was unclear?' },
  { id: 'correction', name: 'Correction', ask: 'What should it say instead?' },
  { id: 'tangent', name: 'Tangent', ask: 'What does it make you think of?' },
  { id: 'other', name: 'Other', ask: 'Your message' },
]
export const categoryName = (id) => CATEGORIES.find((c) => c.id === id)?.name ?? ''

export const LIMITS = { text: 1000, name: 60, slide: 12, photo: 1_500_000, messages: 1000 }
const DAY = 86_400_000

// No 0/O, 1/I/L: codes get read off a projector. 31 symbols; bytes >= 248 are redrawn to avoid bias.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function randomCode(length = 5) {
  let out = ''
  while (out.length < length) {
    const [b] = crypto.getRandomValues(new Uint8Array(1))
    if (b < 248) out += ALPHABET[b % 31]
  }
  return out
}

export const normalizeCode = (s) => String(s ?? '').normalize('NFKD').toUpperCase()
  .replace(/[\u0300-\u036f']/g, '').replace(/[^A-Z0-9]+/g, '-').slice(0, 20).replace(/^-+|-+$/g, '')
export const validCode = (code) => code.length >= 3
export const peerId = (code) => 'psst-v1-' + code.toLowerCase()

export const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
const validId = (id) => typeof id === 'string' && /^[0-9a-f]{24}$/.test(id)

// PeerJS delivers typed arrays as ArrayBuffers.
export function toBytes(x) {
  if (x instanceof Uint8Array) return x
  if (x instanceof ArrayBuffer) return new Uint8Array(x)
  if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength)
  return null
}
const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
function cleanPhoto(x) {
  const b = toBytes(x)
  return b && b.length <= LIMITS.photo && isJpeg(b) ? b : null
}
// Control characters go (newlines stay), so nothing odd reaches a notification or the text export.
const cleanText = (x, max) => (typeof x === 'string' ? x : '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max)
const oneLine = (x, max) => cleanText(x, max).replace(/\s+/g, ' ')

function content(raw) {
  return {
    cat: CATEGORIES.some((c) => c.id === raw.cat) ? raw.cat : '',
    text: cleanText(raw.text, LIMITS.text),
    slide: oneLine(raw.slide, LIMITS.slide),
    name: oneLine(raw.name, LIMITS.name),
    urgent: raw.urgent === true,
    photo: cleanPhoto(raw.photo),
  }
}

// What an audience member sent -> an inbox message, or null. `age` is how long it waited on their device.
export function cleanAsk(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || !validId(raw.id)) return null
  const age = Number.isFinite(raw.age) ? Math.min(Math.max(raw.age, 0), DAY) : 0
  return { id: raw.id, ...content(raw), at: now - age, done: false, del: false, upd: now }
}

// A message from another presenter device or from disk -> the same shape, or null.
export function cleanStored(raw) {
  if (!raw || typeof raw !== 'object' || !validId(raw.id) || !Number.isFinite(raw.at) || !Number.isFinite(raw.upd)) return null
  const base = raw.del === true ? content({}) : content(raw)
  return { id: raw.id, ...base, at: raw.at, done: raw.done === true, del: raw.del === true, upd: raw.upd }
}

// Last change wins, so two presenter devices that were apart can swap everything and agree.
export function merge(inbox, m) {
  const old = inbox.get(m.id)
  if (old && old.upd >= m.upd) return false
  inbox.set(m.id, m)
  return true
}
export function change(m, patch, now = Date.now()) {
  return cleanStored({ ...m, ...patch, upd: Math.max(now, m.upd + 1) })
}

const slideNumber = (m) => { const n = parseFloat(m.slide); return Number.isFinite(n) ? n : Infinity }
export function listMessages(inbox, { done = false, cat = '', sort = 'new' } = {}) {
  const list = [...inbox.values()].filter((m) => !m.del && m.done === done && (!cat || m.cat === cat))
  const newest = (a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)
  if (sort === 'slide') {
    return list.sort((a, b) => {
      const x = slideNumber(a), y = slideNumber(b)
      return (x === y ? 0 : x - y) || newest(a, b)
    })
  }
  return list.sort((a, b) => b.urgent - a.urgent || newest(a, b))
}

export const headline = (m) => {
  const what = categoryName(m.cat) || (m.text || m.photo ? 'Message' : 'Ping')
  return m.slide ? `${what}, slide ${m.slide}` : what
}

export function toText(code, inbox) {
  const lines = [`Psst notes, room ${code}`]
  for (const done of [false, true]) {
    const list = listMessages(inbox, { done, sort: 'slide' })
    if (!list.length) continue
    lines.push('', done ? 'Done' : 'Open')
    for (const m of list) {
      const extra = [m.urgent && 'urgent', m.name && `from ${m.name}`, m.photo && 'has a photo'].filter(Boolean).join(', ')
      lines.push(`- ${headline(m)}${extra ? ` (${extra})` : ''}${m.text ? `: ${m.text.replace(/\s+/g, ' ')}` : ''}`)
    }
  }
  return lines.join('\n')
}

// A burst of 5, then one every 6 seconds, per connection.
export function limiter(burst = 5, everyMs = 6000) {
  let tokens = burst, last = null
  return (now = Date.now()) => {
    if (last !== null) tokens = Math.min(burst, tokens + (now - last) / everyMs)
    last = now
    if (tokens < 1) return false
    tokens -= 1
    return true
  }
}

// On Vibes the short /psst/ address forwards to the newest version; anywhere else, share this page.
export function shareBase(loc) {
  const at = loc.pathname.indexOf('/Vibes/')
  if (at >= 0) return `${loc.origin}${loc.pathname.slice(0, at)}/Vibes/psst`
  return loc.origin + loc.pathname
}
export const shareLink = (loc, code) => `${shareBase(loc).replace(/\/psst$/, '/psst/')}#${code}`
