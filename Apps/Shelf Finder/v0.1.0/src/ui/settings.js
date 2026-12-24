// Settings: everything edits a draft; nothing is sent until "Save settings".
import { h, field, name, setOptions, focusKey } from './dom.js'
import { RULE_FIELDS, rulesToText, draftFromConfig, configFromDraft, friendlyProblem, moveInList, newShelfId, newAntenna } from './model.js'
import { confirmDialog, problemBox, problemsOf, showProblems } from './dialogs.js'
import { DEFAULT_RULES } from '../defaults.js'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function settingsView(ctx) {
  const { client } = ctx
  let base = null, draft = null, latest = null, saving = false
  const form = h('div', {})
  const problems = problemBox()
  const note = h('p', { class: 'hint', role: 'status' })
  const save = h('button', { type: 'submit', class: 'btn primary', fk: 'save-settings' }, 'Save settings')
  const discard = h('button', { type: 'button', class: 'btn', onclick: () => { load(latest); note.textContent = 'Changes discarded.' } }, 'Discard changes')
  const bar = h('div', { class: 'savebar' }, problems, h('div', { class: 'row' }, save, discard, note))

  function load(config) {
    base = draftFromConfig(config)
    draft = structuredClone(base)
    showProblems(problems, [])
    draw()
  }
  const dirty = () => !same(base, draft)
  function sync() {
    const d = dirty()
    discard.hidden = !d
    bar.classList.toggle('dirty', d)
    if (d) note.textContent = same(base, draftFromConfig(latest)) ? 'Not saved yet.' : 'Not saved yet. Settings also changed somewhere else; saving will replace those.'
  }
  function draw(focus) {
    const fk = focus ?? document.activeElement?.dataset?.fk
    const inside = form.contains(document.activeElement)
    form.replaceChildren(shelves(), antennas(), rules())
    if (focus || inside) focusKey(form, fk)
    sync()
  }
  const edit = (fn, focus) => { fn(); draw(focus) }

  const shelves = () => h('section', { class: 'card' },
    h('h2', {}, 'Shelves'),
    h('p', { class: 'hint' }, 'Top to bottom, the way they sit in the cabinet.'),
    h('ol', { class: 'shelf-list' }, draft.shelves.map((shelf, i) => {
      const covered = draft.antennas.some(a => a.shelfId === shelf.id)
      const label = shelf.name || `shelf ${i + 1}`
      return h('li', {},
        h('input', { type: 'text', 'aria-label': `Name of shelf ${i + 1}`, fk: 'shelf-' + shelf.id, value: shelf.name,
          oninput: e => { shelf.name = e.target.value; sync() }, onchange: () => refreshNames() }),
        h('div', { class: 'row tight' },
          h('button', { type: 'button', class: 'btn icon', fk: 'up-' + shelf.id, 'aria-label': `Move ${label} up`, disabled: i === 0,
            onclick: () => edit(() => { draft.shelves = moveInList(draft.shelves, i, -1) }, (i === 1 ? 'down-' : 'up-') + shelf.id) }, '↑'),
          h('button', { type: 'button', class: 'btn icon', fk: 'down-' + shelf.id, 'aria-label': `Move ${label} down`, disabled: i === draft.shelves.length - 1,
            onclick: () => edit(() => { draft.shelves = moveInList(draft.shelves, i, 1) }, (i === draft.shelves.length - 2 ? 'up-' : 'down-') + shelf.id) }, '↓'),
          h('button', { type: 'button', class: 'btn danger-text', 'aria-label': `Remove ${label}`,
            onclick: () => edit(() => {
              draft.shelves.splice(i, 1)
              for (const a of draft.antennas) if (a.shelfId === shelf.id) a.shelfId = null
            }, 'add-shelf') }, 'Remove')),
        !covered && h('p', { class: 'warn' }, 'No antenna covers this shelf, so nothing can be found on it. Choose one below.'))
    })),
    h('button', { type: 'button', class: 'btn', fk: 'add-shelf', onclick: () => {
      const id = newShelfId(draft.shelves.map(s => s.id))
      edit(() => draft.shelves.push({ id, name: '', order: draft.shelves.length + 1 }), 'shelf-' + id)
    } }, 'Add a shelf'))

  const shelfOptions = () => [['', 'No shelf'], ...draft.shelves.map((s, i) => [s.id, s.name || `Shelf ${i + 1} (no name yet)`])]
  function refreshNames() {
    for (const s of form.querySelectorAll('select[data-shelves]')) setOptions(s, shelfOptions(), s.value)
  }

  function antennas() {
    const readers = latest.readers ?? []
    const which = readers.length > 1 && setOptions(h('select', { fk: 'antenna-reader' }), readers.map(r => [r.id, r.id]))
    return h('section', { class: 'card' },
      h('h2', {}, 'Antennas'),
      h('p', { class: 'hint' }, 'Which shelf each antenna covers. A shelf can have more than one.'),
      h('ul', { class: 'antenna-list' }, draft.antennas.map((a, i) => h('li', {},
        h('div', { class: 'antenna-name' }, `Antenna ${a.port}`, h('small', {}, 'Reader ', name(a.readerId))),
        field('Covers', setOptions(h('select', { fk: 'ant-' + a.id, 'data-shelves': true,
          onchange: e => edit(() => { a.shelfId = e.target.value || null }) }), shelfOptions(), a.shelfId ?? '')),
        field('Signal adjustment (dB)', h('input', { type: 'text', inputmode: 'text', fk: 'off-' + a.id, value: a.offsetDb,
          oninput: e => { a.offsetDb = e.target.value; sync() } })),
        h('button', { type: 'button', class: 'btn danger-text', 'aria-label': `Remove antenna ${a.port}`,
          onclick: () => edit(() => { draft.antennas.splice(i, 1); draft.removedAntennas.push(a.id) }, 'add-antenna') }, 'Remove')))),
      h('p', { class: 'hint' }, 'Leave the adjustment at 0 unless one antenna always sounds louder or quieter than the rest.'),
      readers.length > 0 && h('div', { class: 'row' }, which && field('Reader', which),
        h('button', { type: 'button', class: 'btn', fk: 'add-antenna', onclick: () => {
          const a = newAntenna(which ? which.value : readers[0].id, [...draft.antennas, ...(latest.antennas ?? [])])
          edit(() => draft.antennas.push(a), 'ant-' + a.id)
        } }, 'Add an antenna')))
  }

  const rules = () => h('section', { class: 'card' },
    h('h2', {}, 'How it decides'),
    h('p', { class: 'hint' }, 'When to believe that something is on a shelf, has moved, or is missing.'),
    h('div', { class: 'rules' }, RULE_FIELDS.map(f => field(`${f.label} (${f.unit})`,
      h('input', { type: 'text', inputmode: f.key === 'minRssi' ? 'text' : 'decimal', fk: 'rule-' + f.key, value: draft.rules[f.key],
        oninput: e => { draft.rules[f.key] = e.target.value; sync() } }), f.help))),
    h('button', { type: 'button', class: 'btn', fk: 'default-rules', onclick: () => edit(() => { draft.rules = rulesToText(DEFAULT_RULES) }) }, 'Use the starting values'))

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    if (!dirty()) { note.textContent = 'Nothing has changed.'; return }
    const { config, problems: bad } = configFromDraft(draft, latest)
    showProblems(problems, bad)
    if (bad.length) return
    const sent = structuredClone(draft)
    saving = true; sync()
    try {
      await client.saveConfig(config)
      base = draftFromConfig(config)
      const untouched = same(sent, draft)
      saving = false
      if (untouched) { draft = structuredClone(base); draw(); note.textContent = 'Saved.' } else sync()
    } catch (err) {
      saving = false; sync()
      showProblems(problems, problemsOf(err).map(friendlyProblem))
    }
  }

  // ---------- backup ----------
  const fileProblems = problemBox()
  const file = h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true', onchange: importFile })
  async function exportFile() {
    try {
      const data = await client.exportAll()
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const d = new Date(ctx.now())
      const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-')
      h('a', { href: url, download: `shelf-finder-${day}.json` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      showProblems(fileProblems, [])
    } catch (err) { showProblems(fileProblems, problemsOf(err)) }
  }
  async function importFile() {
    const chosen = file.files[0]
    file.value = ''
    if (!chosen) return
    showProblems(fileProblems, [])
    let data
    try { data = JSON.parse(await chosen.text()) } catch { data = null }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return showProblems(fileProblems, ['That file isn’t a Shelf Finder backup.'])
    const has = Array.isArray(data.items) ? `${data.items.length} item${data.items.length === 1 ? '' : 's'}` : 'an unknown number of items'
    const now = ctx.state().items.length
    const ok = await confirmDialog(ctx, {
      title: 'Replace everything with this file?', yes: 'Replace my data',
      body: [name(chosen.name), ` has ${has}. Importing it deletes your current ${now} item${now === 1 ? '' : 's'}, shelves, settings and movements. Export first if you want to keep them.`],
    })
    if (!ok) return
    try {
      await client.importAll(data)
      ctx.onReplaced()
      ctx.toast('Imported.')
    } catch (err) { showProblems(fileProblems, problemsOf(err)) }
  }
  const backup = h('section', { class: 'card' },
    h('h2', {}, 'Backup'),
    h('p', { class: 'hint' }, 'One file with your items, shelves, settings and movements.'),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: exportFile }, 'Export to a file'),
      h('button', { type: 'button', class: 'btn', fk: 'import', onclick: () => file.click() }, 'Import from a file…'), file),
    fileProblems)

  const el = h('section', { class: 'settings', 'aria-labelledby': 'settings-title' },
    h('h1', { id: 'settings-title', tabindex: '-1' }, 'Settings'),
    h('form', { novalidate: true, onsubmit: submit }, form, bar), backup)

  let reload = false
  return {
    el,
    replaced() { reload = true; if (latest) load(latest) },
    update(state) {
      const changed = !latest || !same(draftFromConfig(latest), draftFromConfig(state.config)) || !same(latest.readers?.map(r => r.id), state.config.readers?.map(r => r.id))
      latest = state.config
      if (!draft || (changed && (reload || !dirty()))) { reload = false; load(latest) } else if (changed) sync()
    },
  }
}
