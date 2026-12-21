// Live links over WebRTC (PeerJS). One presenter device holds the room's PeerJS id ("hosting"); the audience
// and any other presenter devices connect straight to it. Every presenter device keeps the whole inbox, so if
// the hosting one goes away, another takes the id over and they swap what they have when it returns.
//
//   audience -> host: hi {ids}   ask {m}   ping
//   host -> audience: st {id, done}   busy {id}   full {id}   pong
//   presenter -> host: pres {n}   proof {mac}   up {m}   ping
//   host -> presenter: chal {n}   ok {mac}   no   up {m, live}   n {n}   pong
import { cleanAsk, cleanStored, limiter, merge, peerId, randomId, LIMITS } from './model.js'

const PING_MS = 10_000, DEAD_MS = 30_000, QUIET_MS = 180_000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.debug('[psst]', ...a)
const send = (conn, msg) => { try { if (conn?.open) conn.send(msg) } catch { /* it's closing */ } }
// ?relay forces traffic through the TURN server, to test what strict networks get.
const options = () => (new URLSearchParams(location.search).has('relay')
  ? { config: { ...window.peerjs.util.defaultConfig, iceTransportPolicy: 'relay' } } : {})
const newPeer = (id) => (id ? new Peer(id, options()) : new Peer(options()))

// Pings while connected and calls onDead when the other end stops answering. A hidden tab's timers slow to
// one a minute, so what's timed is an unanswered ping, not silence.
function keepAlive(conn, onDead) {
  let waiting = 0
  const tick = () => {
    if (waiting && Date.now() - waiting > DEAD_MS) return onDead()
    if (!waiting) { waiting = Date.now(); send(conn, { t: 'ping' }) }
  }
  const timer = setInterval(tick, PING_MS)
  return { heard() { waiting = 0 }, stop() { clearInterval(timer) } }
}

// Connects to the room. Resolves once the link is over: 'absent' (nobody hosting), 'lost' or 'offline'.
function connect(code, { onPeer, onOpen, onData }) {
  return new Promise((resolve) => {
    const peer = newPeer()
    let conn = null, alive = null, over = false
    const end = (why) => {
      if (over) return
      over = true
      clearTimeout(timer)
      alive?.stop()
      peer.destroy()
      log('link over:', why)
      resolve(why)
    }
    // An offer to a room that's just opening or closing can go nowhere, so don't wait long on one.
    let timer = setTimeout(() => end('offline'), 15_000)
    onPeer(end)
    peer.on('open', () => {
      if (conn) return
      clearTimeout(timer)
      timer = setTimeout(() => end('lost'), 7000)
      conn = peer.connect(peerId(code), { reliable: true })
      conn.on('open', () => {
        clearTimeout(timer)
        alive = keepAlive(conn, () => end('lost'))
        onOpen(conn)
      })
      conn.on('data', (msg) => {
        if (over) return
        alive?.heard()
        if (msg && typeof msg === 'object') onData(conn, msg, end)
      })
      conn.on('close', () => end('lost'))
      conn.on('error', () => end('lost'))
    })
    peer.on('error', (e) => {
      log('peer error:', e.type)
      if (e.type === 'peer-unavailable') end('absent')
      else if (!conn?.open) end('offline') // once connected, losing the matchmaking server doesn't matter
    })
  })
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
    let wait = 1500, stuck = 0 // tries in a row where the presenter was found but couldn't be reached
    while (!stopped) {
      handlers.onStatus('connecting')
      let reached = false
      const why = await connect(code, {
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
      const peer = newPeer(peerId(code))
      const conns = new Map() // conn -> { ids, seen, presenter, allow, nonces }
      let opened = false, over = false, retry = null
      const end = (why) => {
        if (over) return
        over = true
        clearTimeout(timer); clearTimeout(retry); clearInterval(sweep)
        share = () => {}
        peer.destroy()
        handlers.onCount(0)
        resolve(why)
      }
      finish = end
      const timer = setTimeout(() => end('offline'), 20_000)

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

      peer.on('open', () => {
        clearTimeout(timer)
        opened = true
        share = (m) => spread(m, false, null)
        handlers.onStatus('live')
      })
      peer.on('connection', (conn) => {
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
      })
      // Losing the matchmaking server leaves everyone already here connected, so win it back quietly.
      const again = () => {
        clearTimeout(retry)
        retry = setTimeout(() => {
          if (over || !peer.disconnected) return
          try { peer.reconnect() } catch { return end('offline') }
          retry = setTimeout(again, 8000)
        }, 2000)
      }
      peer.on('disconnected', () => { if (!over && opened) { handlers.onStatus('offline'); again() } })
      peer.on('error', (e) => {
        log('host error:', e.type)
        if (e.type === 'unavailable-id') end('taken')
        else if (!opened) end('offline')
      })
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
          trusted = true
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

  ;(async () => {
    while (!stopped) {
      handlers.onStatus('connecting')
      early.length = 0
      let why = await host()
      if (stopped) return
      if (why === 'taken') why = await follow()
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
