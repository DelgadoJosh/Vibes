// Live links: direct ones over WebRTC (PeerJS), or through our relay (relay.js) when a network blocks those. One presenter device holds the room's PeerJS id and its
// seat at the relay ("hosting"); the audience
// and any other presenter devices connect straight to it. Every presenter device keeps the whole inbox, so if
// the hosting one goes away, another takes the id over and they swap what they have when it returns.
//
//   audience -> host: hi {ids}   ask {m}   ping
//   host -> audience: st {id, done}   busy {id}   full {id}   pong
//   presenter -> host: pres {n}   proof {mac}   up {m}   ping
//   host -> presenter: chal {n}   ok {mac}   no   up {m, live}   n {n}   pong
import { cleanAsk, cleanStored, limiter, merge, peerId, randomId, LIMITS } from './model.js'
import { hostRelay, joinRelay } from './relay.js'

const PING_MS = 10_000, DEAD_MS = 30_000, QUIET_MS = 180_000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.debug('[psst]', ...a)
const send = (conn, msg) => { try { if (conn?.open) conn.send(msg) } catch { /* it's closing */ } }
// PeerJS's default list also names its TURN servers, which no longer exist. ?blocked allows only relayed WebRTC,
// so with no TURN server direct links can't form: that's how tests imitate a strict network.
const options = () => ({ config: {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }],
  ...(new URLSearchParams(location.search).has('blocked') && { iceTransportPolicy: 'relay' }),
} })
const newPeer = (id) => (id ? new Peer(id, options()) : new Peer(options()))

// Pings while connected and calls onDead when the other end stops answering. A hidden tab's timers slow to
// one a minute, so what's timed is an unanswered ping, not silence.
function keepAlive(conn, onDead) {
  let waiting = 0
  const tick = () => {
    if (waiting && Date.now() - waiting > DEAD_MS) return onDead()
    if (!waiting) { waiting = Date.now(); send(conn, { t: 'ping' }) }
  }
  const timer = setInterval(tick, conn.relayed ? 30_000 : PING_MS) // relayed messages count towards a daily limit
  return { heard() { waiting = 0 }, stop() { clearInterval(timer) } }
}

// Tries a direct link. onOpen(conn), or onFail('absent' | 'lost' | 'offline'). Returns a function that gives up.
function joinDirect(code, { onOpen, onFail }) {
  const peer = newPeer()
  let conn = null, over = false
  const fail = (why) => {
    if (over) return
    over = true
    clearTimeout(timer)
    peer.destroy()
    log('direct:', why)
    onFail(why)
  }
  let timer = setTimeout(() => fail('offline'), 15_000)
  peer.on('open', () => {
    if (conn) return
    clearTimeout(timer)
    // An offer to a room that's just opening or closing can go nowhere, so don't wait long on one.
    timer = setTimeout(() => fail('lost'), 7000)
    conn = peer.connect(peerId(code), { reliable: true })
    conn.on('open', () => { if (!over) { over = true; clearTimeout(timer); onOpen(conn) } })
    conn.on('close', () => fail('lost'))
    conn.on('error', () => fail('lost'))
  })
  // Once connected, losing the matchmaking server doesn't matter, so `over` makes this a no-op.
  peer.on('error', (e) => fail(e.type === 'peer-unavailable' ? 'absent' : conn ? 'lost' : 'offline'))
  return () => { over = true; clearTimeout(timer); peer.destroy() }
}

// Connects to the room, directly if possible. The relay gets its try when that fails or takes over 2.5 seconds; the
// first to open wins. Resolves once the link is over: 'absent' (nobody hosting), 'lost' or 'offline'.
// `askRelay: false` skips the relay when the direct try says nobody's there.
function connect(code, { askRelay = true, onPeer, onOpen, onData }) {
  return new Promise((resolve) => {
    let conn = null, alive = null, over = false, stopRelay = null, stopDirect = () => {}
    const failed = {}
    const end = (why) => {
      if (over) return
      over = true
      clearTimeout(later)
      alive?.stop()
      stopDirect()
      stopRelay?.()
      log('link over:', why)
      resolve(why)
    }
    const won = (c, stopOther) => {
      if (over || conn) return
      conn = c
      clearTimeout(later)
      stopOther()
      log('connected', c.relayed ? 'through the relay' : 'directly')
      alive = keepAlive(conn, () => end('lost'))
      conn.on('data', (msg) => {
        if (over) return
        alive.heard()
        if (msg && typeof msg === 'object') onData(conn, msg, end)
      })
      conn.on('close', () => end('lost'))
      conn.on('error', () => end('lost'))
      onOpen(conn)
    }
    const lost = (which, why) => {
      if (over || conn) return
      failed[which] = why
      if (which === 'direct' && !(why === 'absent' && !askRelay)) tryRelay()
      else if (which === 'direct' && !stopRelay) failed.relay = 'offline'
      if (!failed.direct || !failed.relay) return
      const both = [failed.direct, failed.relay]
      end(both.includes('lost') ? 'lost' : both.includes('absent') ? 'absent' : 'offline')
    }
    const tryRelay = () => {
      if (stopRelay || over || conn) return
      stopRelay = () => {}
      const stop = joinRelay(code, { onOpen: (c) => won(c, stopDirect), onFail: (why) => lost('relay', why) })
      if (over || (conn && !conn.relayed)) stop()
      else stopRelay = stop
    }
    const later = setTimeout(tryRelay, 2500)
    onPeer(end)
    stopDirect = joinDirect(code, { onOpen: (c) => won(c, () => stopRelay?.()), onFail: (why) => lost('direct', why) })
  })
}

// Holds the room's PeerJS id and keeps it. onUp(), onDown(), onTaken(), onLink(conn). Returns a function that lets go.
function hostDirect(code, { onUp, onDown, onTaken, onLink }) {
  let peer = null, stopped = false, retry = 0
  const start = () => {
    const mine = peer = newPeer(peerId(code))
    let opened = false
    const restart = () => { // before it ever opened, there's nothing to keep
      if (stopped || peer !== mine || opened) return
      peer = null
      mine.destroy()
      onDown()
      retry = setTimeout(start, 5000)
    }
    const slow = setTimeout(restart, 15_000)
    // Losing the matchmaking server leaves everyone already here connected, so win it back quietly.
    const again = () => {
      clearTimeout(retry)
      retry = setTimeout(() => {
        if (stopped || !mine.disconnected || mine.destroyed) return
        try { mine.reconnect() } catch { /* the next try will */ }
        retry = setTimeout(again, 8000)
      }, 2000)
    }
    mine.on('open', () => { opened = true; clearTimeout(slow); clearTimeout(retry); if (!stopped) onUp() })
    mine.on('connection', (conn) => { if (!stopped) onLink(conn) })
    mine.on('disconnected', () => { if (!stopped && opened) { onDown(); again() } })
    mine.on('error', (e) => {
      log('host error:', e.type)
      if (stopped) return
      if (e.type === 'unavailable-id') { stopped = true; clearTimeout(slow); mine.destroy(); onTaken() } else restart()
    })
  }
  start()
  return () => { stopped = true; clearTimeout(retry); peer?.destroy() }
}

// handlers: onStatus('connecting' | 'live' | 'absent' | 'blocked' | 'offline'), onResult(id, 'sent' | 'done' | 'full')
export function joinAsAudience(code, handlers) {
  const items = new Map() // everything sent from this device; { ...message, at, state, tried }
  let conn = null, stopped = false, end = null, wake = null

  const push = () => {
    if (!conn) return
    for (const it of items.values()) {
      if (it.state !== 'waiting' || Date.now() - it.tried < 30_000) continue
      it.tried = Date.now()
      const { id, cat, text, slide, name, urgent, photo } = it
      send(conn, { t: 'ask', m: { id, cat, text, slide, name, urgent, photo: photo ?? null, age: Date.now() - it.at } })
    }
  }
  const timer = setInterval(push, 5000)

  ;(async () => {
    let wait = 1500, stuck = 0, tries = 0 // stuck: tries in a row where the presenter was found but couldn't be reached
    while (!stopped) {
      handlers.onStatus('connecting')
      let reached = false
      const why = await connect(code, {
        askRelay: tries++ % 3 === 0, // a waiting crowd shouldn't use up the relay's daily limit
        onPeer: (e) => { end = e },
        onOpen: (c) => {
          conn = c
          reached = true
          wait = 1500
          for (const it of items.values()) it.tried = 0
          send(c, { t: 'hi', ids: [...items.keys()] })
          handlers.onStatus('live')
          push()
        },
        onData: (_, msg) => {
          const it = items.get(msg.id)
          if (!it) return
          if (msg.t === 'st') handlers.onResult(it.id, msg.done === true ? 'done' : 'sent')
          if (msg.t === 'full') handlers.onResult(it.id, 'full')
          if (msg.t === 'busy') it.tried = Date.now() - 24_000
        },
      })
      conn = null
      if (stopped) return
      stuck = why === 'lost' && !reached ? stuck + 1 : 0
      handlers.onStatus(why === 'absent' ? 'absent' : stuck > 1 ? 'blocked' : 'offline')
      await Promise.race([sleep(wait + Math.random() * 1000), new Promise((r) => { wake = r })])
      wait = Math.min(wait * 1.5, 6000)
    }
  })()

  return {
    items,
    add(it) { items.set(it.id, { tried: 0, ...it }); push() },
    remove(id) { items.delete(id) },
    retryNow() { wake?.() },
    close() { stopped = true; clearInterval(timer); end?.('lost'); wake?.() },
  }
}

// handlers: onStatus('connecting' | 'live' | 'offline' | 'denied'), onChange(message, live) -> promise once saved,
// onCount(audience)
export function openAsPresenter(code, keys, inbox, handlers) {
  let stopped = false, finish = null, wake = null
  let share = () => {} // passes a change made here to whoever is connected

  function host() {
    return new Promise((resolve) => {
      const conns = new Map() // conn -> { ids, seen, presenter, allow, nonces }
      const up = new Set() // 'relay' and 'direct', whichever are working
      let over = false, stopDirect = null, stopRelay = () => {}
      const end = (why) => {
        if (over) return
        over = true
        clearTimeout(timer); clearInterval(sweep)
        share = () => {}
        stopRelay()
        stopDirect?.()
        for (const c of conns.keys()) c.close()
        handlers.onCount(0)
        log('hosting over:', why)
        resolve(why)
      }
      finish = end
      const timer = setTimeout(() => { if (!up.size) end('offline') }, 25_000)

      const count = () => {
        const n = [...conns.values()].filter((c) => c.ids).length
        handlers.onCount(n)
        for (const [c, info] of conns) if (info.presenter) send(c, { t: 'n', n })
      }
      const spread = (m, live, from) => {
        for (const [c, info] of conns) {
          if (info.presenter && c !== from) send(c, { t: 'up', m, live })
          if (info.ids?.has(m.id) && !m.del) send(c, { t: 'st', id: m.id, done: m.done })
        }
      }
      const drop = (conn) => { if (conns.delete(conn)) count() }
      const sweep = setInterval(() => {
        for (const [c, info] of conns) if (Date.now() - info.seen > QUIET_MS) { drop(c); c.close() }
      }, 30_000)

      async function ask(conn, info, raw) {
        const m = cleanAsk(raw)
        if (!m) return
        const known = inbox.get(m.id)
        if (!known) {
          if (!info.allow()) return send(conn, { t: 'busy', id: m.id })
          if ([...inbox.values()].filter((x) => !x.del).length >= LIMITS.messages) return send(conn, { t: 'full', id: m.id })
          merge(inbox, m)
          await handlers.onChange(m, true)
          spread(m, true, conn)
        }
        info.ids ??= new Set()
        info.ids.add(m.id)
        send(conn, { t: 'st', id: m.id, done: inbox.get(m.id)?.done === true }) // only once it's saved
      }

      async function presenter(conn, info, msg) {
        if (msg.t === 'pres' && !info.nonces && typeof msg.n === 'string' && msg.n.length < 100) {
          info.nonces = [msg.n, randomId()]
          return send(conn, { t: 'chal', n: info.nonces[1] })
        }
        if (msg.t === 'proof' && info.nonces && !info.tried) {
          info.tried = true // one guess per connection
          const both = info.nonces.join('|')
          if (await keys.check(`joining|${both}`, msg.mac)) {
            info.presenter = true
            conn.trust?.()
            send(conn, { t: 'ok', mac: await keys.prove(`hosting|${both}`) })
            for (const m of inbox.values()) send(conn, { t: 'up', m })
            count()
          } else {
            await sleep(1000)
            send(conn, { t: 'no' })
            setTimeout(() => conn.close(), 500)
          }
          return
        }
        if (msg.t === 'up' && info.presenter) {
          const m = cleanStored(msg.m)
          if (m && merge(inbox, m)) { handlers.onChange(m, false); spread(m, false, conn) }
        }
      }

      const onLink = (conn) => {
        if (over) return conn.close()
        const info = { ids: null, seen: Date.now(), presenter: false, allow: limiter() }
        conns.set(conn, info)
        conn.on('data', (msg) => {
          if (over || !msg || typeof msg !== 'object') return
          info.seen = Date.now()
          if (msg.t === 'ping') send(conn, { t: 'pong' })
          else if (msg.t === 'hi') {
            info.ids = new Set((Array.isArray(msg.ids) ? msg.ids : []).slice(0, 300).filter((x) => typeof x === 'string'))
            for (const id of info.ids) { const m = inbox.get(id); if (m && !m.del) send(conn, { t: 'st', id, done: m.done }) }
            count()
          } else if (msg.t === 'ask') ask(conn, info, msg.m)
          else presenter(conn, info, msg)
        })
        conn.on('close', () => drop(conn))
        conn.on('error', () => drop(conn))
      }

      const way = (name) => ({
        onUp() {
          if (over) return
          up.add(name)
          share = (m) => spread(m, false, null)
          handlers.onStatus('live')
          if (name === 'relay') direct()
        },
        onDown() {
          if (over) return
          up.delete(name)
          if (!up.size && stopDirect) handlers.onStatus('offline')
          if (name === 'relay') direct()
        },
        // A device that vanished can keep the PeerJS id for a minute. The relay's seat is enough meanwhile.
        onTaken() {
          if (name === 'relay' || !ghost || !up.has('relay')) return end('taken')
          stopDirect = () => clearTimeout(again)
          const again = setTimeout(() => { stopDirect = null; direct() }, 15_000)
        },
        onLink,
      })
      // The relay's seat first, then the PeerJS id: in a fixed order, two devices can't each grab one.
      const direct = () => { stopDirect ??= hostDirect(code, way('direct')) }
      stopRelay = hostRelay(code, way('relay'))
    })
  }

  // Someone already holds the id: another of our devices, a stale session, or a stranger with the same code.
  async function follow() {
    const mine = randomId()
    let theirs = '', trusted = false, denied = false, giveUp = null
    const why = await connect(code, {
      onPeer: (e) => { finish = giveUp = e },
      onOpen: (conn) => {
        send(conn, { t: 'pres', n: mine })
        setTimeout(() => { if (!trusted) giveUp('lost') }, 10_000)
      },
      onData: async (conn, msg, end) => {
        if (msg.t === 'chal' && !theirs && typeof msg.n === 'string' && msg.n.length < 100) {
          theirs = msg.n
          send(conn, { t: 'proof', mac: await keys.prove(`joining|${mine}|${theirs}`) })
        } else if (msg.t === 'no') {
          denied = true
          end('denied')
        } else if (msg.t === 'ok' && theirs && !trusted) {
          if (!(await keys.check(`hosting|${mine}|${theirs}`, msg.mac))) { denied = true; return end('denied') }
          trusted = reached = true
          share = (m) => send(conn, { t: 'up', m })
          for (const m of inbox.values()) share(m)
          handlers.onStatus('live')
        } else if (msg.t === 'up') {
          const m = cleanStored(msg.m)
          // `ok` is checked asynchronously, so the first few can arrive before we trust them; they come again below.
          if (!trusted) return m && early.push([m, msg.live === true])
          if (m && merge(inbox, m)) handlers.onChange(m, msg.live === true)
        } else if (msg.t === 'n' && trusted) handlers.onCount(Number(msg.n) || 0)
        if (trusted) for (const [m, live] of early.splice(0)) if (merge(inbox, m)) handlers.onChange(m, live)
      },
    })
    share = () => {}
    handlers.onCount(0)
    return denied ? 'denied' : why
  }
  const early = []
  let reached = false, ghost = false // the last holder of the id didn't answer

  ;(async () => {
    while (!stopped) {
      handlers.onStatus('connecting')
      early.length = 0
      let why = await host()
      if (stopped) return
      if (why === 'taken') {
        reached = false
        why = await follow()
        ghost = !reached && why !== 'denied'
      }
      if (stopped) return
      if (why === 'denied' || why === 'offline') handlers.onStatus(why)
      const ms = { denied: 8000, offline: 3000 }[why] ?? 500
      await Promise.race([sleep(ms + Math.random() * 500), new Promise((r) => { wake = r })])
    }
  })()

  return {
    update(m) { if (merge(inbox, m)) { handlers.onChange(m, false); share(m) } },
    retryNow() { wake?.() },
    close() { stopped = true; finish?.('lost'); wake?.() },
  }
}
