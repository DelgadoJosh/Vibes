// Links through the relay (relay/worker.js), for networks that block direct ones. They look like PeerJS
// connections to net.js: open, send, close, on('data' | 'close').
import { peerId, toBytes } from './model.js'

const LIVE = 'wss://psst-relay.joshdelgado.fyi'
const TAKEN = 4409, ABSENT = 4404

// Local copies never touch the real relay; tests name their own with ?relay=ws://127.0.0.1:8798.
export function relayUrl(loc = location) {
  if (!['localhost', '127.0.0.1'].includes(loc.hostname)) return LIVE
  const test = new URLSearchParams(loc.search).get('relay')
  return test && /^ws:\/\/127\.0\.0\.1:\d+$/.test(test) ? test : ''
}

// A frame is a 4-byte header length, the message as JSON, then the photo's bytes if there is one.
export function pack(msg, guest = null) {
  const photo = msg.m?.photo ? toBytes(msg.m.photo) : null
  const head = new TextEncoder().encode(JSON.stringify(photo ? { ...msg, m: { ...msg.m, photo: null }, hasPhoto: true } : msg))
  const at = guest === null ? 0 : 4
  const out = new Uint8Array(at + 4 + head.length + (photo?.length ?? 0)), view = new DataView(out.buffer)
  if (guest !== null) view.setUint32(0, guest)
  view.setUint32(at, head.length)
  out.set(head, at + 4)
  if (photo) out.set(photo, at + 4 + head.length)
  return out
}
export function unpack(bytes) {
  try {
    const n = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0)
    if (n > bytes.length - 4) return null
    const { hasPhoto, ...msg } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n)))
    if (hasPhoto && msg.m) msg.m.photo = bytes.slice(4 + n)
    return msg
  } catch { return null }
}

class Link {
  constructor(sendFrame, shut) { Object.assign(this, { open: true, relayed: true, sendFrame, shut, on_: { data: [], close: [] } }) }
  on(event, fn) { this.on_[event]?.push(fn) }
  emit(event, x) { for (const fn of this.on_[event]) fn(x) }
  send(msg) { this.sendFrame(msg) }
  ended() { if (this.open) { this.open = false; this.emit('close') } }
  close() { if (this.open) { this.shut(); this.ended() } }
}

function dial(code, role) {
  const url = relayUrl()
  if (!url) return null
  try {
    const ws = new WebSocket(`${url}/${peerId(code).replace('psst-v1-', '')}?role=${role}`)
    ws.binaryType = 'arraybuffer'
    return ws
  } catch { return null }
}

// onOpen(link), or onFail('absent' | 'offline'). Returns a function that gives up.
export function joinRelay(code, { onOpen, onFail }) {
  const ws = dial(code, 'guest')
  if (!ws) { onFail('offline'); return () => {} }
  let link = null, over = false
  const fail = (why) => { if (!over) { over = true; clearTimeout(timer); ws.close(); onFail(why) } }
  const timer = setTimeout(() => fail('offline'), 8000)
  // An empty room is refused just after opening, so wait for the presenter's first words before calling it open.
  ws.onopen = () => ws.send(pack({ t: 'ping' }))
  ws.onmessage = ({ data }) => {
    if (typeof data === 'string' || over && !link) return
    if (!link) {
      over = true
      clearTimeout(timer)
      link = new Link((msg) => ws.send(pack(msg)), () => ws.close())
      onOpen(link)
    }
    const msg = unpack(new Uint8Array(data))
    if (msg) link.emit('data', msg)
  }
  ws.onclose = (e) => { if (link) link.ended(); else fail(e.code === ABSENT ? 'absent' : 'offline') }
  return () => { over = true; clearTimeout(timer); link?.close(); ws.close() }
}

// Holds the room's seat at the relay and keeps it, reconnecting as needed. onUp(), onDown(), onTaken(), onLink(link).
export function hostRelay(code, { onUp, onDown, onTaken, onLink }) {
  let ws = null, stopped = false, retry = 0, beat = 0, wait = 2000
  const open = () => {
    const guests = new Map()
    let up = false, heard = Date.now()
    ws = dial(code, 'host')
    if (!ws) return onDown()
    const mine = ws
    const slow = setTimeout(() => { if (!up) mine.close() }, 8000)
    const down = (code_) => {
      if (ws !== mine) return
      ws = null
      clearTimeout(slow)
      clearInterval(beat)
      for (const g of guests.values()) g.ended()
      if (stopped) return
      if (code_ === TAKEN) { stopped = true; return onTaken() }
      onDown()
      retry = setTimeout(open, wait)
      wait = Math.min(wait * 2, 30_000)
    }
    // A refused claim still opens for a moment, so it counts once the relay answers a ping.
    mine.onopen = () => mine.send('ping')
    mine.onmessage = ({ data }) => {
      heard = Date.now()
      if (data === 'pong') {
        if (!up) {
          up = true
          wait = 2000
          clearTimeout(slow)
          let asked = 0
          beat = setInterval(() => {
            if (asked && heard < asked) { mine.close(); return down() } // close() alone can wait on a dead network
            asked = Date.now()
            mine.send('ping')
          }, 20_000)
          onUp()
        }
        return
      }
      if (data === 'probe') return mine.send('here')
      if (typeof data === 'string') {
        const msg = JSON.parse(data)
        if ('open' in msg) {
          const n = msg.open
          const link = new Link((m) => { if (mine.readyState === 1) mine.send(pack(m, n)) }, () => { guests.delete(n); if (mine.readyState === 1) mine.send(JSON.stringify({ close: n })) })
          link.trust = () => mine.send(JSON.stringify({ trust: n }))
          guests.set(n, link)
          onLink(link)
        } else if ('close' in msg) { guests.get(msg.close)?.ended(); guests.delete(msg.close) }
        return
      }
      const link = guests.get(new DataView(data).getUint32(0))
      const msg = link && unpack(new Uint8Array(data, 4))
      if (msg) link.emit('data', msg)
    }
    mine.onclose = (e) => down(e.code)
  }
  open()
  return () => { stopped = true; clearTimeout(retry); clearInterval(beat); ws?.close() }
}
