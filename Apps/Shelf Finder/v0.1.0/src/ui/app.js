import { h, name, say, focusKey } from './dom.js'
import {
  answerSearch, changeSentence, demoPending, groupItems, plain, readerStatus, relativeTime, shelfName, tagLabel, whereSentence,
} from './model.js'
import { itemDialog } from './dialogs.js'
import { demoPanel } from './demo.js'
import { settingsView } from './settings.js'

const GLASS = 6, SHAPES = 3
const hash = text => [...text].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7)

export function mountApp(root, client) {
  let state = null, query = '', view = 'cabinet', dragging = null, held = false, queued = false, showAll = false
  const now = () => Date.now()

  // ---------- shared with the dialogs, demo and settings ----------
  const toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' })
  let toastTimer
  const ctx = {
    root, client, now, live: new Set(),
    state: () => state,
    focus: fk => { if (!focusKey(root, fk)) (view === 'cabinet' ? search : settings.el.querySelector('h1')).focus({ preventScroll: true }) },
    toast(text, bad = false) {
      clearTimeout(toastTimer)
      toastEl.textContent = text
      toastEl.className = bad ? 'toast show bad' : 'toast show'
      toastTimer = setTimeout(() => { toastEl.className = 'toast'; toastEl.textContent = '' }, bad ? 8000 : 3500)
    },
    async run(promise) {
      try { await promise; return true } catch (err) { ctx.toast(err?.message || 'That didn’t work.', true); return false }
    },
    onReplaced: () => settings.replaced(),
  }

  // ---------- fixed parts of the page ----------
  const tab = (id, text) => h('button', { type: 'button', class: 'tab', fk: 'tab-' + id, onclick: () => show(id) }, text)
  const tabs = { cabinet: tab('cabinet', 'Cabinet'), settings: tab('settings', 'Settings') }
  const pill = h('p', { class: 'pill' })
  const banner = h('div', { class: 'banner', hidden: true })
  const alarm = h('p', { class: 'visually-hidden', role: 'alert' })
  const search = h('input', {
    type: 'search', id: 'search', autocomplete: 'off', enterkeyhint: 'search', placeholder: 'Try a name or category', fk: 'search',
    oninput: () => { query = search.value; render(); announceSoon() },
    onkeydown: e => { if (e.key === 'Escape' && query) { e.preventDefault(); query = search.value = ''; render(); announceSoon() } },
  })
  const answer = h('div', { class: 'answer' })
  const spoken = h('p', { class: 'visually-hidden', role: 'status', 'aria-live': 'polite' })
  const glance = h('div', { class: 'glance' })
  const cabinet = h('div', { class: 'cabinet' })
  const side = h('div', { class: 'side' })
  const demo = demoPanel(ctx)
  const settings = settingsView(ctx)
  const main = h('div', { class: 'view', hidden: true },
    h('section', { class: 'finder' },
      h('form', { role: 'search', onsubmit: e => e.preventDefault() },
        h('label', { for: 'search' }, 'Where is…?'), search),
      answer, spoken),
    h('div', { class: 'columns' },
      h('div', { class: 'left' },
        h('div', { class: 'row spread' }, glance,
          h('button', { type: 'button', class: 'btn primary', fk: 'add', onclick: () => itemDialog(ctx) }, 'Add an item')),
        cabinet),
      side, demo.el))
  const loading = h('p', { class: 'loading', role: 'status' }, 'Opening the cabinet…')
  settings.el.hidden = true
  root.replaceChildren(
    h('header', { class: 'top' }, h('p', { class: 'brand' }, 'Shelf Finder'),
      h('nav', { 'aria-label': 'Pages' }, tabs.cabinet, tabs.settings), pill),
    banner, alarm, loading, main, settings.el, toastEl)
  root.classList.add('shelf-finder')

  function show(id) {
    view = id
    scrollTo(0, 0)
    render()
    if (id === 'settings') settings.el.querySelector('h1').focus()
  }

  // The visible answer changes at once; the spoken one waits for a pause in typing.
  let speakTimer = null, spokenAbout = ''
  function announceSoon() {
    clearTimeout(speakTimer)
    speakTimer = setTimeout(announce, 500)
  }
  const answerKey = a => {
    const { shelves, missing } = groupItems(state)
    return JSON.stringify([query, a.matches.map(i => [i.tagId, shelves.find(s => s.entries.some(e => e.item === i))?.shelf.name, missing.some(e => e.item === i)]),
      shelves.map(s => s.coverage)])
  }
  function announce() {
    speakTimer = null
    if (!state) return
    const a = answerSearch(query, state, now())
    spokenAbout = answerKey(a)
    const text = a.kind === 'many'
      ? `${plain(a.parts)} ${a.matches.slice(0, 5).map(i => plain(whereSentence(i, state, now()))).join(' ')}`
      : plain(a.parts)
    if (spoken.textContent !== text) spoken.textContent = text
  }

  // ---------- drawing ----------
  // Each region is redrawn only when what it shows has changed, and focus goes back where it was.
  const drawn = new Map()
  function region(el, data, build) {
    const sig = JSON.stringify(data)
    if (drawn.get(el) === sig) return
    drawn.set(el, sig)
    el.replaceChildren(...[build()].flat(Infinity).filter(Boolean))
  }

  const canDrag = (el, tagId) => {
    if (!state.sim || !(tagId in state.sim.placements)) return el
    el.draggable = true
    el.addEventListener('dragstart', e => {
      dragging = tagId
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', tagId)
      root.classList.add('dragging')
    })
    el.addEventListener('dragend', () => { dragging = null; held = false; root.classList.remove('dragging'); flush() })
    return el
  }
  const canDrop = (el, shelfId) => {
    if (!state.sim) return el
    el.addEventListener('dragover', e => { if (dragging) { e.preventDefault(); el.classList.add('over') } })
    el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('over') })
    el.addEventListener('drop', e => {
      e.preventDefault()
      el.classList.remove('over')
      if (dragging) ctx.run(client.simPlace(dragging, shelfId))
    })
    return el
  }

  function bottle(item, { found, dim, note, ghost }) {
    const look = `glass-${hash(item.category || item.name) % GLASS} shape-${hash(item.tagId) % SHAPES}`
    return canDrag(h('button', {
      type: 'button', title: item.name, fk: (ghost ? 'ghost-' : 'item-') + item.tagId,
      class: ['bottle', look, found && 'found', dim && 'dim', ghost && 'ghost', note && 'noted'].filter(Boolean).join(' '),
      onclick: () => itemDialog(ctx, { item }),
    },
      h('span', { class: 'cap', 'aria-hidden': 'true' }),
      h('span', { class: 'body' }, h('span', { class: 'label' }, name(item.name))),
      note && h('span', { class: 'note' }, note)), item.tagId)
  }

  function drawCabinet(groups, found) {
    const pending = new Map(demoPending(state).map(p => [p.tagId, p]))
    const items = new Map(state.items.map(i => [i.tagId, i]))
    const searching = query.trim() !== ''
    const flags = item => ({ found: found.has(item.tagId), dim: searching && !found.has(item.tagId) })
    const material = state.sim?.options?.material === 'metal' ? 'metal' : 'wood'
    const rows = groups.shelves.map(g => ({
      shelf: g.shelf, coverage: g.coverage,
      entries: g.entries.map(e => ({ item: e.item, ...flags(e.item), note: pending.has(e.item.tagId) ? 'Moved, not noticed yet' : null })),
      ghosts: [...pending.values()].filter(p => p.to === g.shelf.id && items.has(p.tagId))
        .map(p => ({ item: items.get(p.tagId), ...flags(items.get(p.tagId)), ghost: true, note: p.why === 'no-antenna' ? 'Can’t be noticed here' : 'Waiting to be noticed' })),
    }))
    region(cabinet, [rows, material, Boolean(state.sim)], () => {
      cabinet.dataset.material = material
      if (!rows.length) return h('p', { class: 'empty' }, 'No shelves yet. Add one in Settings.')
      return [
        rows.map(r => {
          const all = [...r.entries, ...r.ghosts]
          const hit = r.entries.some(e => e.found)
          const n = r.entries.length
          const warn = { none: 'No antenna here', stale: 'May be out of date' }[r.coverage]
          return canDrop(h('section', { class: ['shelf', hit && 'hit', r.coverage].filter(Boolean).join(' ') },
            h('header', { class: 'edge' }, h('h2', {}, name(r.shelf.name)),
              h('p', {}, warn && h('strong', {}, warn), h('span', {}, hit ? 'Here' : n === 1 ? '1 thing' : `${n} things`))),
            all.length ? h('ul', { class: 'bottles' }, all.map(e => h('li', {}, bottle(e.item, e)))) : h('p', { class: 'empty' }, 'Nothing here')), r.shelf.id)
        }),
        state.sim && canDrop(h('p', { class: 'away', 'aria-hidden': 'true' }, 'Drag something here to take it away'), null),
      ]
    })
  }

  function drawSide(groups, found) {
    const line = (entry, text) => ({ item: entry.item, text, found: found.has(entry.item.tagId) })
    const last = e => [e.location.shelfId == null ? 'Last shelf not known' : ['Last on ', { b: shelfName(state.config, e.location.shelfId) }], `, ${relativeTime(e.location.lastSeen, now())}`].flat()
    const missing = groups.missing.map(e => line(e, last(e)))
    const adrift = groups.adrift.map(e => line(e, [`Last seen ${relativeTime(e.location.lastSeen, now())}`]))
    const unseen = groups.unseen.map(e => line(e, ['Stick its tag on and put it on a shelf']))
    const loose = state.unassigned.map(l => ({
      tagId: l.tagId,
      text: l.shelfId == null ? ['Not on a shelf'] : [l.status === 'present' ? 'On ' : 'Last on ', { b: shelfName(state.config, l.shelfId) }],
    }))
    const moves = state.movements.slice(0, showAll ? 100 : 6).map(c => ({ parts: changeSentence(c, state), when: relativeTime(c.at, now()) }))
    const more = state.movements.length > 6

    region(side, [missing, adrift, unseen, loose, moves, more, showAll, Boolean(state.sim)], () => {
      const list = rows => h('ul', { class: 'things' }, rows.map(r => h('li', { class: r.found && 'found' },
        canDrag(h('button', { type: 'button', class: 'thing', fk: 'item-' + r.item.tagId, onclick: () => itemDialog(ctx, { item: r.item }) },
          name(r.item.name), h('small', {}, say(r.text))), r.item.tagId))))
      const card = (id, title, ...body) => h('section', { class: 'card ' + id, 'aria-labelledby': 'h-' + id }, h('h2', { id: 'h-' + id, tabindex: '-1' }, title), body)
      return [
        card('missing', missing.length ? `Missing (${missing.length})` : 'Missing', missing.length ? list(missing) : h('p', { class: 'hint' }, 'Nothing is missing.')),
        loose.length > 0 && card('loose', `Unnamed tags (${loose.length})`,
          h('p', { class: 'hint' }, 'The reader can see these, but you haven’t said what they are.'),
          h('ul', { class: 'things' }, loose.map(l => h('li', { class: 'loose-row' },
            h('div', {}, h('span', { title: l.tagId }, tagLabel(l.tagId)), h('small', {}, say(l.text))),
            h('button', { type: 'button', class: 'btn', fk: 'name-' + l.tagId, 'aria-label': `Name this: ${tagLabel(l.tagId)}`, onclick: () => itemDialog(ctx, { tagId: l.tagId }) }, 'Name this'))))),
        adrift.length > 0 && card('adrift', `Shelf not known (${adrift.length})`,
          h('p', { class: 'hint' }, 'Seen before, but not on a shelf in your settings.'), list(adrift)),
        unseen.length > 0 && card('unseen', `Never seen (${unseen.length})`, list(unseen)),
        card('moves', 'Recent movements', moves.length
          ? h('ol', { class: 'moves' }, moves.map(m => h('li', {}, h('span', {}, say(m.parts)), h('small', {}, m.when))))
          : h('p', { class: 'hint' }, 'Nothing has moved yet.'),
        more && h('button', { type: 'button', class: 'btn', fk: 'more', 'aria-expanded': String(showAll), onclick: () => { showAll = !showAll; render() } }, showAll ? 'Show fewer' : 'Show more')),
      ]
    })
  }

  function drawAnswer(a) {
    const lines = a.kind === 'many' ? a.matches.slice(0, 6).map(i => ({ item: i, parts: whereSentence(i, state, now()) })) : []
    region(answer, [a.kind, a.parts, lines, query.trim(), state.items.length === 0], () => {
      if (a.kind === 'idle') return h('p', { class: 'hint' }, state.items.length ? 'Type to find it. The shelf lights up below.' : 'Nothing on your list yet. Add your first item to start.')
      return [
        h('p', { class: 'big' }, say(a.parts)),
        lines.length > 0 && h('ul', {}, lines.map(l => h('li', {}, say(l.parts)))),
        a.matches.length > lines.length && lines.length > 0 && h('p', { class: 'hint' }, `And ${a.matches.length - lines.length} more, lit up below.`),
      ]
    })
  }

  function drawGlance(groups) {
    const on = groups.shelves.reduce((n, g) => n + g.entries.length, 0)
    const jump = (id, text) => h('button', { type: 'button', class: 'link', fk: 'jump-' + id, onclick: () => {
      const el = side.querySelector('#h-' + id)
      el?.scrollIntoView({ block: 'center' }); el?.focus({ preventScroll: true })
    } }, text)
    const n = [on, groups.missing.length, state.unassigned.length]
    region(glance, n, () => [
      h('span', {}, `${n[0]} on the shelves`),
      n[1] > 0 && jump('missing', `${n[1]} missing`),
      n[2] > 0 && jump('loose', `${n[2]} unnamed`),
    ])
  }

  function render() {
    if (!state?.config) return
    if (dragging || held) { queued = true; return }
    const fk = root.contains(document.activeElement) ? document.activeElement.dataset.fk : null
    const before = document.activeElement
    loading.hidden = true
    main.hidden = view !== 'cabinet'
    settings.el.hidden = view !== 'settings'
    for (const [id, el] of Object.entries(tabs)) id === view ? el.setAttribute('aria-current', 'page') : el.removeAttribute('aria-current')

    const status = readerStatus(state.readers, now())
    region(pill, status, () => { pill.dataset.level = status.level; return [h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', {}, h('strong', {}, status.title), status.level === 'ok' && h('small', {}, status.detail))] })
    region(banner, status, () => {
      banner.hidden = status.level === 'ok'
      banner.dataset.level = status.level
      return status.level !== 'ok' && [h('strong', {}, status.title), h('span', {}, status.detail), (status.messages ?? []).map(m => h('span', { class: 'said' }, 'It said: ', name(m)))]
    })

    const alarmText = status.level === 'down' ? `${status.title}. Locations may be out of date.` : ''
    if (alarm.textContent !== alarmText) alarm.textContent = alarmText

    const a = answerSearch(query, state, now())
    const found = new Set(a.matches.map(i => i.tagId))
    const groups = groupItems(state)
    drawAnswer(a)
    drawGlance(groups)
    drawCabinet(groups, found)
    drawSide(groups, found)
    demo.update(state)
    settings.update(state)
    for (const fn of ctx.live) fn(state)
    if (fk && !before.isConnected) focusKey(root, fk)
  }

  // Never swap an element out from under a press or a drag.
  function flush() { if (queued && !dragging && !held) { queued = false; render() } }
  // The timeout covers presses whose release never arrives (a native select menu can swallow it).
  let holdTimer
  const press = () => { held = true; clearTimeout(holdTimer); holdTimer = setTimeout(() => { held = false; flush() }, 1500) }
  const release = () => { setTimeout(() => { held = false; flush() }, 0) }
  addEventListener('pointerdown', press, true)
  addEventListener('pointerup', release, true)
  addEventListener('pointercancel', release, true)

  const unsubscribe = client.subscribe(next => {
    state = next
    render()
    // Speak again only if the answer itself changed, not because a minute went by.
    if (query.trim() && speakTimer === null && answerKey(answerSearch(query, state, now())) !== spokenAbout) announce()
  })
  const timer = setInterval(render, 10000)
  render()

  return function unmount() {
    unsubscribe()
    clearInterval(timer); clearTimeout(holdTimer); clearTimeout(speakTimer); clearTimeout(toastTimer)
    removeEventListener('pointerdown', press, true)
    removeEventListener('pointerup', release, true)
    removeEventListener('pointercancel', release, true)
    root.replaceChildren()
  }
}
