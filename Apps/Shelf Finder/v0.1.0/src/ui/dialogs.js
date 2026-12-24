import { h, field, name, say, uid, setOptions } from './dom.js'
import { normaliseTag, whereSentence, tagLabel, shelfName, shelvesInOrder } from './model.js'

const problemsOf = err => (err?.problems?.length ? err.problems : [err?.message || 'Something went wrong.'])

export function showProblems(box, list) {
  box.replaceChildren(...(list.length ? [h('ul', {}, list.map(p => h('li', {}, p)))] : []))
  box.hidden = !list.length
}
export const problemBox = () => h('div', { class: 'problems', role: 'alert', hidden: true })
export { problemsOf }

function open(ctx, content, { label, onclose }) {
  const back = document.activeElement?.dataset?.fk
  const dialog = h('dialog', { 'aria-labelledby': label }, content)
  dialog.addEventListener('close', () => {
    dialog.remove()
    onclose?.()
    if (!ctx.root.contains(document.activeElement) || document.activeElement === document.body) ctx.focus(back)
  })
  ctx.root.append(dialog)
  dialog.showModal()
  return dialog
}

export function confirmDialog(ctx, { title, body, yes, danger = true }) {
  return new Promise(resolve => {
    const id = uid('d')
    let answer = false
    const finish = v => { answer = v; dialog.close() }
    const dialog = open(ctx, [
      h('h2', { id }, title), h('p', {}, body),
      h('div', { class: 'row end' },
        h('button', { type: 'button', class: 'btn', autofocus: true, onclick: () => finish(false) }, 'Cancel'),
        h('button', { type: 'button', class: danger ? 'btn danger' : 'btn primary', onclick: () => finish(true) }, yes)),
    ], { label: id, onclose: () => resolve(answer) })
    dialog.classList.add('small')
  })
}

// Add, name or edit an item. The form is built once; live updates only touch the "where is it" line.
export function itemDialog(ctx, { item = null, tagId = '' } = {}) {
  const { client } = ctx
  const id = uid('d')
  const state = ctx.state()
  const categories = [...new Set(state.items.map(i => i.category).filter(Boolean))].sort()
  const list = h('datalist', { id: uid('cats') }, categories.map(c => h('option', { value: c })))
  const nameIn = h('input', { type: 'text', required: true, autocomplete: 'off', value: item?.name ?? '', autofocus: true })
  const catIn = h('input', { type: 'text', list: list.id, autocomplete: 'off', value: item?.category ?? '' })
  const notesIn = h('textarea', { rows: 2, value: item?.notes ?? '' })
  const tagIn = h('input', { type: 'text', required: true, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', class: 'mono', value: tagId })
  const problems = problemBox()
  const where = h('p', { class: 'where' })
  const save = h('button', { type: 'submit', class: 'btn primary' }, item ? 'Save changes' : 'Add item')

  const loose = state.unassigned.filter(l => l.tagId !== tagId)
  const picks = !item && !tagId && loose.length > 0 && h('div', { class: 'picks' },
    h('span', {}, 'Tags seen but not named yet:'),
    loose.slice(0, 6).map(l => h('button', {
      type: 'button', class: 'btn', onclick: () => { tagIn.value = l.tagId; nameIn.focus() },
    }, tagLabel(l.tagId), l.shelfId != null && [' on ', name(shelfName(state.config, l.shelfId))])))

  let saving = false
  async function submit(event) {
    event.preventDefault()
    if (saving) return
    const tag = item?.tagId ?? normaliseTag(tagIn.value)
    const taken = !item && ctx.state().items.find(i => i.tagId === tag)
    const bad = []
    if (!nameIn.value.trim()) bad.push('Give it a name.')
    if (!tag) bad.push('Fill in the tag number.')
    if (taken) bad.push(`That tag is already on “${taken.name}”.`)
    showProblems(problems, bad)
    if (bad.length) return
    saving = true
    try {
      await client.saveItem({ ...item, tagId: tag, name: nameIn.value.trim(), category: catIn.value.trim(), notes: notesIn.value.trim() })
      dialog.close()
      ctx.toast(item ? 'Saved.' : 'Added.')
    } catch (err) {
      showProblems(problems, problemsOf(err))
      saving = false
    }
  }

  async function remove() {
    const ok = await confirmDialog(ctx, {
      title: 'Remove this item?', yes: 'Remove item',
      body: [name(item.name), ' will be taken off your list. If its tag is still on a shelf, it will show up as an unnamed tag.'],
    })
    if (!ok) return
    try {
      await client.removeItem(item.tagId)
      dialog.close()
      ctx.toast('Removed.')
    } catch (err) { showProblems(problems, problemsOf(err)) }
  }

  let mover = null
  if (item && state.sim) {
    const select = h('select', {})
    setOptions(select, placeOptions(state), state.sim.placements[item.tagId] ?? '')
    mover = h('div', { class: 'demo-move' },
      field('Demo: pretend to move it', select),
      h('button', { type: 'button', class: 'btn', onclick: async () => {
        if (await ctx.run(client.simPlace(item.tagId, select.value || null))) dialog.close()
      } }, 'Move'))
  }

  const dialog = open(ctx, [
    h('h2', { id }, item ? name(item.name) : tagId ? 'Name this tag' : 'Add an item'),
    item && where,
    mover,
    h('form', { novalidate: true, onsubmit: submit },
      field('Name', nameIn, item ? null : 'What you’d call it when looking for it.'),
      field('Category (optional)', catIn), list,
      field('Notes (optional)', notesIn),
      item
        ? h('p', { class: 'hint' }, 'Tag ', h('span', { class: 'mono' }, item.tagId))
        : [field('Tag number', tagIn, 'Printed on the label, or pick one the reader has just seen.'), picks],
      problems,
      h('div', { class: 'row end' },
        item && h('button', { type: 'button', class: 'btn danger-text push', onclick: remove }, 'Remove…'),
        h('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, 'Cancel'),
        save)),
  ], { label: id, onclose: () => ctx.live.delete(update) })

  let shown = ''
  function update(s) {
    if (!item) return
    const parts = whereSentence(item, s, ctx.now())
    if (JSON.stringify(parts) === shown) return
    shown = JSON.stringify(parts)
    where.replaceChildren(...say(parts))
  }
  ctx.live.add(update)
  update(state)
}

export const placeOptions = state => [
  ...shelvesInOrder(state.config).map(s => [s.id, s.name]), ['', 'Taken away (on no shelf)'],
]
