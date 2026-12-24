// The simulation panel. Built once, then kept in step, so an open menu survives live updates.
import { h, field, say, setOptions, uid } from './dom.js'
import { demoPending, pendingSentence, tagLabel } from './model.js'
import { confirmDialog, placeOptions } from './dialogs.js'

export function demoPanel(ctx) {
  const { client } = ctx
  const what = h('select', {}), to = h('select', {})
  const waiting = h('ul', { class: 'waiting', 'aria-live': 'polite' })

  function radios(legend, key, options) {
    const group = uid(key)
    const inputs = options.map(([value]) => h('input', {
      type: 'radio', name: group, value,
      onchange: async () => { await ctx.run(client.simSetOptions({ [key]: value })); update(ctx.state()) },
    }))
    const el = h('fieldset', { class: 'seg' }, h('legend', {}, legend),
      h('div', {}, options.map(([, text], i) => h('label', {}, inputs[i], h('span', {}, text)))))
    return { el, set: v => inputs.forEach(i => { i.checked = i.value === v }) }
  }
  const tech = radios('Kind of tag', 'tech', [['hf', 'HF (short range)'], ['uhf', 'UHF (long range)']])
  const material = radios('Shelves made of', 'material', [['wood', 'Wood'], ['metal', 'Metal']])
  const offline = h('input', { type: 'checkbox', onchange: async () => {
    await ctx.run(client.simSetOffline(offline.checked)); update(ctx.state())
  } })

  // Choosing a thing shows where it is now, so "Move" always means a change.
  const syncTo = () => { to.value = ctx.state()?.sim?.placements[what.value] ?? '' }
  what.addEventListener('change', syncTo)

  const el = h('section', { class: 'demo', 'aria-labelledby': 'demo-title' },
    h('h2', { id: 'demo-title' }, 'Demo controls'),
    h('p', {}, h('strong', {}, 'This is a simulation.'), ' No reader is connected, and the signal numbers are made up. Real tags and shelves will behave differently.'),
    h('form', { class: 'mover', onsubmit: event => {
      event.preventDefault()
      if (what.value) ctx.run(client.simPlace(what.value, to.value || null))
    } },
      field('Pretend to move', what), field('To', to), h('button', { type: 'submit', class: 'btn primary' }, 'Move')),
    h('p', { class: 'hint drag-hint' }, 'You can also drag things between shelves in the cabinet.'),
    waiting,
    h('div', { class: 'demo-options' }, tech.el, material.el,
      h('label', { class: 'check' }, offline, h('span', {}, 'Reader offline'))),
    h('button', { type: 'button', class: 'btn', fk: 'reset-demo', onclick: async () => {
      if (await confirmDialog(ctx, {
        title: 'Reset the demo?', yes: 'Reset demo',
        body: 'Items, shelves, settings and movements go back to the starting example. Anything you added is lost.',
      }) && await ctx.run(client.resetDemo())) { ctx.onReplaced(); ctx.toast('Demo reset.') }
    } }, 'Reset demo…'))

  let shown = ''
  function update(state) {
    el.hidden = !state?.sim
    if (!state?.sim) return
    const names = new Map(state.items.map(i => [i.tagId, i.name]))
    const tags = Object.keys(state.sim.placements)
      .map(t => [t, names.get(t) ?? tagLabel(t)])
      .sort((a, b) => names.has(b[0]) - names.has(a[0]) || a[1].localeCompare(b[1]))
    const before = what.value
    setOptions(what, tags)
    setOptions(to, placeOptions(state))
    if (what.value !== before) syncTo()
    tech.set(state.sim.options?.tech)
    material.set(state.sim.options?.material)
    offline.checked = Boolean(state.sim.offline)
    const lines = demoPending(state).map(p => pendingSentence(p, state))
    if (JSON.stringify(lines) !== shown) {
      shown = JSON.stringify(lines)
      waiting.replaceChildren(...lines.map(l => h('li', {}, say(l))))
    }
  }
  return { el, update }
}
