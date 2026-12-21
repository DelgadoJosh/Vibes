import * as M from './model.js'
import { joinAsAudience, openAsPresenter } from './net.js'
import { drawQr } from './qr.js'
import { openKeys, stretch } from './secret.js'
import * as store from './store.js'
import { VERSIONS } from './versions.js'

const $ = (id) => document.getElementById(id)
// Everything other people wrote goes through textContent here. Never innerHTML: Vibes apps share an origin.
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids.filter((k) => k !== null && k !== undefined && k !== '' && k !== false))
  return e
}
const readPref = (key, fallback) => { try { return localStorage.getItem(`psst-${key}`) ?? fallback } catch { return fallback } }
const savePref = (key, v) => { try { localStorage.setItem(`psst-${key}`, v) } catch { /* private window */ } }

// ---- pages ----
let leave = () => {}
function show(id) {
  for (const p of ['home', 'login', 'audience', 'presenter']) $(p).hidden = p !== id
  window.scrollTo(0, 0)
}
async function route() {
  leave()
  leave = () => {}
  document.title = 'Psst'
  const hash = decodeURIComponent(location.hash.slice(1))
  if (hash === 'present') return openLogin()
  const code = M.normalizeCode(hash)
  if (hash && M.validCode(code)) return openAudience(code)
  show('home')
  $('join-code').value = readPref('joined', '')
}
window.addEventListener('hashchange', route)
window.addEventListener('pagehide', () => leave())
window.addEventListener('pageshow', (e) => { if (e.persisted) route() })

$('join-form').addEventListener('submit', (e) => {
  e.preventDefault()
  const code = M.normalizeCode($('join-code').value)
  $('join-error').textContent = M.validCode(code) ? '' : 'Room codes have at least 3 letters or numbers.'
  if (M.validCode(code)) location.hash = code
})

for (const { v, date, notes } of VERSIONS) {
  $('versions-list').append(el('h3', { textContent: `${v}, ${date}` }), el('ul', {}, ...notes.map((n) => el('li', { textContent: n }))))
}
$('show-versions').onclick = () => $('versions').showModal()
$('versions-close').onclick = () => $('versions').close()

let toastTimer = 0
function toast(text, undo) {
  $('toast-text').textContent = text
  $('toast-undo').hidden = !undo
  $('toast-undo').onclick = () => { $('toast').hidden = true; undo() }
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('toast').hidden = true }, undo ? 7000 : 3500)
}
function confirmThen(text, yes, action) {
  $('confirm-text').textContent = text
  $('confirm-yes').textContent = yes
  $('confirm-yes').onclick = () => { $('confirm').close(); action() }
  $('confirm-no').onclick = () => $('confirm').close()
  $('confirm').showModal()
}
async function copy(text, said) {
  try { await navigator.clipboard.writeText(text); toast(said) } catch { toast("This browser wouldn't allow copying.") }
}
const photoUrl = (bytes) => URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))

// ---- audience ----
let cat = '', photo = null
const chips = M.CATEGORIES.map((c) => {
  const b = el('button', { type: 'button', textContent: c.name, onclick: () => { cat = cat === c.id ? '' : c.id; drawForm() } })
  b.dataset.cat = c.id
  return b
})
$('cats').append(...chips)
function drawForm() {
  for (const b of chips) b.setAttribute('aria-pressed', b.dataset.cat === cat)
  $('ask-text').placeholder = M.CATEGORIES.find((c) => c.id === cat)?.ask ?? 'Or just send a ping'
  $('photo-pick').hidden = !!photo
  $('photo-have').hidden = !photo
  $('ask-send').textContent = $('ask-text').value.trim() || photo ? 'Send message' : 'Send ping'
}
$('ask-text').oninput = drawForm

// Redrawing the photo shrinks it and drops its location and other metadata.
async function shrink(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    for (const [side, quality] of [[1600, 0.8], [1200, 0.7], [800, 0.6]]) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight))
      const c = el('canvas', { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) })
      const g = c.getContext('2d')
      g.fillStyle = '#fff'
      g.fillRect(0, 0, c.width, c.height)
      g.drawImage(img, 0, 0, c.width, c.height)
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality))
      if (blob && blob.size <= 600_000) return new Uint8Array(await blob.arrayBuffer())
    }
    throw new Error('too big')
  } finally { URL.revokeObjectURL(url) }
}
function setPhoto(bytes) {
  if ($('photo-preview').src) URL.revokeObjectURL($('photo-preview').src)
  photo = bytes
  if (bytes) $('photo-preview').src = photoUrl(bytes)
  else $('photo-preview').removeAttribute('src')
  drawForm()
}
$('ask-photo').onchange = async () => {
  const file = $('ask-photo').files[0]
  $('ask-photo').value = ''
  if (!file) return
  $('photo-error').textContent = ''
  $('ask-send').disabled = true
  try { setPhoto(await shrink(file)) } catch { $('photo-error').textContent = "That file couldn't be read as a photo. Try a JPEG or PNG." }
  $('ask-send').disabled = false
}
$('photo-drop').onclick = () => setPhoto(null)

const AUDIENCE_STATUS = {
  connecting: 'Connecting to the presenter',
  live: 'Connected to the presenter',
  absent: 'No presenter in this room yet. Check the code; notes you send now wait here with this page open.',
  blocked: "This network seems to be blocking the connection to the presenter. Try switching between Wi-Fi and mobile data. Your notes wait here with this page open.",
  offline: "Can't connect right now. Notes you send wait here and go out when it's back.",
}
const SENT_STATE = { waiting: 'Waiting to send', sent: 'Delivered', done: 'Marked done', full: 'Not taken: inbox full' }

async function openAudience(code) {
  let open = true, link = null
  leave = () => { open = false; link?.close() }
  show('audience')
  savePref('joined', code)
  $('aud-code').textContent = code
  $('ask-name').value = readPref('name', '')
  drawForm()

  let shown = ''
  const setStatus = (s) => {
    if (!open) return
    if (s === 'connecting' && shown) return // stay on the last real answer between retries
    shown = s === 'connecting' ? '' : s
    $('aud-status').dataset.s = s
    $('aud-status').textContent = AUDIENCE_STATUS[s]
  }
  const drawSent = () => {
    if (!open) return
    const items = [...link.items.values()].sort((a, b) => b.at - a.at)
    $('sent-area').hidden = !items.length
    $('sent-list').replaceChildren(...items.map((it) => el('li', {},
      el('p', { textContent: `${it.urgent ? 'Urgent. ' : ''}${M.headline(it)}${it.text ? `: ${it.text}` : ''}` }),
      el('span', { className: `state ${it.state === 'sent' || it.state === 'done' ? 'ok' : ''}`, textContent: SENT_STATE[it.state] }))))
  }
  const saved = await store.loadSent(code)
  if (!open) return
  link = joinAsAudience(code, {
    onStatus: setStatus,
    onResult(id, state) {
      const it = link.items.get(id)
      if (!it || it.state === state) return
      it.state = state
      it.photo = null // delivered, so no need to keep it here
      store.saveSent(code, it)
      drawSent()
    },
  })
  for (const { code: _, ...it } of saved) link.add(it)
  drawSent()

  $('ask-form').onsubmit = (e) => {
    e.preventDefault()
    const name = $('ask-name').value.trim()
    savePref('name', name)
    const it = {
      id: M.randomId(), cat, text: $('ask-text').value.trim(), slide: $('ask-slide').value.trim(), name,
      urgent: document.querySelector('[name=when]:checked').value === 'now', photo, at: Date.now(), state: 'waiting',
    }
    store.saveSent(code, it)
    link.add(it)
    link.retryNow()
    cat = ''
    $('ask-text').value = $('ask-slide').value = ''
    document.querySelector('[name=when][value=later]').checked = true
    setPhoto(null)
    drawSent()
    toast(shown === 'live' ? 'Sent' : "Saved. It'll send once you're connected.")
  }
  retry = () => link.retryNow()
}
let retry = () => {}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { retry(); keepAwake() } })
window.addEventListener('online', () => retry())

// ---- presenter sign-in ----
const session = {
  get() { try { return JSON.parse(sessionStorage.getItem('psst-session')) } catch { return null } },
  set(v) { try { v ? sessionStorage.setItem('psst-session', JSON.stringify(v)) : sessionStorage.removeItem('psst-session') } catch { /* fine */ } },
}
async function openLogin(error = '') {
  let open = true
  leave = () => { open = false }
  const s = session.get() // this tab was signed in; it holds the stretched keys, never the password
  if (s && !error) {
    const keys = await openKeys(s.keys).catch(() => null)
    if (!open) return
    if (keys) return openPresenter(s.code, keys, true)
  }
  show('login')
  $('login-error').textContent = error
  $('login-code').value ||= readPref('room', '') || M.randomCode()
  $('login-pass').value = ''
}
$('new-code').onclick = () => { $('login-code').value = M.randomCode() }
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault()
  unlockSound()
  const code = M.normalizeCode($('login-code').value)
  const say = (t) => { $('login-error').textContent = t }
  if (!M.validCode(code)) return say('Room codes have at least 3 letters or numbers.')
  say('')
  $('login-go').disabled = true
  $('login-go').textContent = 'Opening'
  try {
    const stretched = await stretch(code, $('login-pass').value)
    const keys = await openKeys(stretched)
    const room = await store.getRoom(code)
    if (room && !(await store.roomOpens(room, keys))) return say(`That's not the password for ${code} on this device.`)
    savePref('room', code)
    $('login-code').value = ''
    session.set({ code, keys: stretched })
    leave()
    await openPresenter(code, keys, !!room)
  } catch (err) {
    console.error(err)
    say('Something went wrong opening the room. Reload the page and try again.')
  } finally {
    $('login-go').disabled = false
    $('login-go').textContent = 'Open presenter view'
  }
})

// ---- alerts ----
const prefs = {
  alerts: readPref('alerts', '1') === '1', desktop: readPref('desktop', '') === '1', text: readPref('text', '') === '1',
  sound: readPref('sound', '') === '1', awake: readPref('awake', '1') === '1',
}
const setPref = (k, v) => { prefs[k] = v; savePref(k, v ? '1' : ''); drawPrefs() }
const canNotify = 'Notification' in window
function drawPrefs() {
  $('alerts').setAttribute('aria-checked', prefs.alerts)
  $('alerts').textContent = `Urgent alerts ${prefs.alerts ? 'on' : 'off'}`
  $('set-desktop').checked = prefs.desktop && canNotify && Notification.permission === 'granted'
  $('set-desktop').disabled = !canNotify
  if (!canNotify) $('desktop-note').textContent = "This browser can't show them. Alerts still appear on this page."
  $('set-text').checked = prefs.text
  $('set-sound').checked = prefs.sound
  $('set-awake').checked = prefs.awake
}
$('alerts').onclick = () => { setPref('alerts', !prefs.alerts); if (!prefs.alerts) $('banner').hidden = true }
$('set-text').onchange = (e) => setPref('text', e.target.checked)
$('set-sound').onchange = (e) => { setPref('sound', e.target.checked); if (prefs.sound) { unlockSound(); chime() } }
$('set-awake').onchange = (e) => { setPref('awake', e.target.checked); keepAwake() }
$('set-desktop').onchange = async (e) => {
  if (e.target.checked && Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') {
    toast("Notifications are blocked. Allow them for this site in your browser's settings.")
    return setPref('desktop', false)
  }
  setPref('desktop', e.target.checked)
}

let audio = null
function unlockSound() {
  try { audio ??= new AudioContext(); if (audio.state !== 'running') audio.resume() } catch { /* no audio here */ }
}
document.addEventListener('pointerdown', () => { if (prefs.sound && !$('presenter').hidden) unlockSound() })
function chime() {
  if (audio?.state === 'closed' || !audio) return
  for (const [when, hz] of [[0, 740], [0.16, 988]]) {
    const t = audio.currentTime + when, osc = audio.createOscillator(), gain = audio.createGain()
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
    osc.connect(gain).connect(audio.destination)
    osc.start(t)
    osc.stop(t + 0.4)
  }
}
let wakeLock = null
async function keepAwake() {
  const want = prefs.awake && !$('presenter').hidden && !document.hidden
  try {
    if (want && (!wakeLock || wakeLock.released)) wakeLock = await navigator.wakeLock?.request('screen')
    else if (!want && wakeLock) { const w = wakeLock; wakeLock = null; await w.release() }
  } catch { /* low battery mode refuses it */ }
}
function alertFor(m, go) {
  if (!prefs.alerts) return
  $('banner-go').textContent = `Urgent: ${M.headline(m)}${m.name ? `, from ${m.name}` : ''}`
  $('banner-go').onclick = () => { $('banner').hidden = true; go() }
  $('banner').hidden = true
  void $('banner').offsetWidth // replay the entrance for back-to-back alerts
  $('banner').hidden = false
  if (prefs.sound) chime()
  navigator.vibrate?.([200, 100, 200])
  if (prefs.desktop && canNotify && Notification.permission === 'granted') {
    try {
      const n = new Notification(`Urgent: ${M.headline(m)}`, { body: prefs.text ? m.text.slice(0, 200) : 'Open Psst to read it.', tag: m.id, icon: 'icon.svg' })
      n.onclick = () => { window.focus(); n.close(); go() }
    } catch { /* Android Chrome only allows these from a service worker; the page banner still shows */ }
  }
}
$('banner-x').onclick = () => { $('banner').hidden = true }

// ---- presenter ----
const ago = (at) => {
  const min = Math.floor((Date.now() - at) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  return new Date(at).toLocaleString([], { hour: 'numeric', minute: '2-digit', ...(min > 720 && { month: 'short', day: 'numeric' }) })
}
const PRESENTER_STATUS = {
  connecting: 'Connecting', offline: "Can't reach the connection service. Trying again.",
  denied: 'Someone else has this room code open with a different password. Trying again.',
}

async function openPresenter(code, keys, known) {
  let open = true, link = null, status = 'connecting', audience = 0, view = { done: false, cat: '', sort: 'new' }
  const cards = new Map() // id -> { upd, node, url }
  const inbox = new Map()
  const freeze = (c) => { if (c.url) URL.revokeObjectURL(c.url) }
  leave = () => {
    open = false
    link?.close()
    clearInterval(clock)
    for (const c of cards.values()) freeze(c)
    $('list').replaceChildren()
    $('banner').hidden = true
    for (const d of document.querySelectorAll('dialog[open]')) d.close()
    retry = () => {}
    $('presenter').hidden = true
    keepAwake()
  }
  const clock = setInterval(() => { for (const t of $('list').querySelectorAll('[data-at]')) t.textContent = ago(+t.dataset.at) }, 20_000)

  const set = (id, patch) => { const m = inbox.get(id); if (m && !m.del) link.update(M.change(m, patch)) }
  function build(m) {
    const url = m.photo ? photoUrl(m.photo) : ''
    const when = el('span', { textContent: ago(m.at) })
    when.dataset.at = m.at
    const node = el('li', { className: `note${m.urgent && !m.done ? ' urgent' : ''}` },
      el('div', {},
        el('h3', { textContent: `${m.urgent ? 'Urgent: ' : ''}${M.headline(m)}` }),
        el('p', { className: 'meta' }, when, m.name && `, from ${m.name}`),
        m.text && el('p', { className: 'text', textContent: m.text }),
        url && el('button', { className: 'thumb', type: 'button', onclick: () => { $('photo-full').src = url; $('photo-view').showModal() } },
          el('img', { src: url, alt: 'Attached photo. Select to enlarge.' }))),
      el('div', { className: 'acts' },
        el('button', { type: 'button', textContent: m.done ? 'Reopen' : 'Done', onclick: () => {
          set(m.id, { done: !m.done })
          if (!m.done) toast('Marked done', () => set(m.id, { done: false }))
        } }),
        m.done && el('button', { type: 'button', textContent: 'Delete', onclick: () => set(m.id, { del: true }) })))
    node.id = `m-${m.id}`
    return { upd: m.upd, node, url }
  }
  let queued = false
  const draw = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; if (open) drawNow() }) } }
  function drawNow() {
    const list = M.listMessages(inbox, view), box = $('list')
    const keep = new Set(list.map((m) => m.id))
    for (const [id, c] of cards) if (!keep.has(id) || c.upd !== inbox.get(id).upd) { c.node.remove(); freeze(c); cards.delete(id) }
    list.forEach((m, i) => {
      if (!cards.has(m.id)) cards.set(m.id, build(m))
      const { node } = cards.get(m.id)
      if (box.children[i] !== node) box.insertBefore(node, box.children[i] ?? null)
    })
    const openCount = M.listMessages(inbox).length, doneCount = M.listMessages(inbox, { done: true }).length
    $('tab-open').textContent = `Open (${openCount})`
    $('tab-done').textContent = `Done (${doneCount})`
    $('tab-open').setAttribute('aria-pressed', !view.done)
    $('tab-done').setAttribute('aria-pressed', view.done)
    document.title = `${openCount ? `(${openCount}) ` : ''}Psst ${code}`
    $('empty').hidden = list.length > 0
    $('empty').textContent = view.cat ? `No ${view.done ? 'done' : 'open'} messages about this topic.`
      : view.done ? 'Messages you mark done move here.'
      : doneCount ? 'All caught up.' : 'No messages yet. Show the join screen so your audience can scan in.'
  }
  const drawStatus = () => {
    if (!open) return
    $('pre-status').dataset.s = status
    $('pre-status').textContent = status === 'live' ? `Live, ${audience} in the audience` : PRESENTER_STATUS[status]
  }
  const goTo = (id) => {
    view = { done: false, cat: '', sort: 'new' }
    $('filter-cat').value = ''
    $('sort').value = 'new'
    if ($('join-screen').open) $('join-screen').close()
    drawNow()
    $(`m-${id}`)?.scrollIntoView({ block: 'center' })
  }

  $('tab-open').onclick = () => { view.done = false; draw() }
  $('tab-done').onclick = () => { view.done = true; draw() }
  $('filter-cat').replaceChildren(el('option', { value: '', textContent: 'All topics' }), ...M.CATEGORIES.map((c) => el('option', { value: c.id, textContent: c.name })))
  $('filter-cat').onchange = (e) => { view.cat = e.target.value; draw() }
  $('sort').value = 'new'
  $('sort').onchange = (e) => { view.sort = e.target.value; draw() }
  $('test-alert').onclick = () => {
    unlockSound()
    if (!prefs.alerts) return toast('Urgent alerts are off. Turn them on to test.')
    alertFor({ ...M.cleanAsk({ id: M.randomId(), cat: 'correction', slide: '12', text: 'This is a test alert.' }) }, () => {})
  }
  $('copy-text').onclick = () => copy(M.toText(code, inbox), 'Copied')
  const removeAll = (doneOnly) => { for (const m of [...inbox.values()]) if (!m.del && (!doneOnly || m.done)) set(m.id, { del: true }) }
  $('clear-done').onclick = () => {
    const n = M.listMessages(inbox, { done: true }).length
    if (!n) return toast('Nothing is marked done.')
    confirmThen(`Delete ${n} done message${n === 1 ? '' : 's'} from every presenter device? This can't be undone.`, 'Delete', () => removeAll(true))
  }
  $('clear-all').onclick = () => {
    const n = [...inbox.values()].filter((m) => !m.del).length
    if (!n) return toast('There are no messages.')
    confirmThen(`Delete all ${n} message${n === 1 ? '' : 's'} from every presenter device? This can't be undone.`, 'Delete everything', () => removeAll(false))
  }
  $('lock').onclick = () => { session.set(null); leave(); openLogin() }

  const url = M.shareLink(location, code)
  $('poster-url').textContent = M.shareBase(location).replace(/^https?:\/\//, '')
  $('poster-code').textContent = code
  $('poster-code').style.setProperty('--n', Math.max(5, code.length))
  $('show-join').onclick = () => { drawQr($('poster-qr'), url); $('join-screen').showModal() }
  $('poster-close').onclick = () => $('join-screen').close()
  $('poster-copy').onclick = () => copy(url, 'Link copied')
  $('poster-save').onclick = () => el('a', { href: $('poster-qr').toDataURL('image/png'), download: `psst-${code}.png` }).click()
  $('photo-close').onclick = () => $('photo-view').close()

  show('presenter')
  $('pre-code').textContent = code
  $('settings').open = $('more').open = matchMedia('(min-width: 60rem)').matches
  drawPrefs()
  drawStatus()
  for (const [id, m] of await store.loadInbox(code, keys)) inbox.set(id, m)
  if (!open) return
  draw()
  keepAwake()

  let ours = known // a room is only saved here once we know its code isn't someone else's
  link = openAsPresenter(code, keys, inbox, {
    onStatus(s) {
      if (!open) return
      if (s === 'denied' && !ours) {
        session.set(null)
        leave()
        $('login-code').value = code
        return openLogin(`${code} is already open somewhere with a different password. Check the password, or pick another code.`)
      }
      if (s === 'connecting' && status !== 'live') return
      status = s
      drawStatus()
      if (s === 'live' && !ours) { ours = true; store.saveRoom(code, keys) }
    },
    onCount(n) { audience = n; drawStatus() },
    onChange(m, live) {
      const saved = store.saveMessage(code, keys, m)
      draw()
      if (live && open) {
        drawNow()
        cards.get(m.id)?.node.classList.add('fresh')
        if (m.urgent) alertFor(m, () => goTo(m.id))
      }
      return saved
    },
  })
  retry = () => link.retryNow()
}

route()
