// Small DOM helpers. Text only ever becomes a text node; nothing here parses HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
    else if (key === 'fk') el.dataset.fk = value // "focus key": lets a redraw give focus back
    else if (key === 'value' || key === 'checked' || key === 'selected' || key === 'disabled') el[key] = value
    else el.setAttribute(key, value === true ? '' : value)
  }
  el.append(...children.flat(Infinity).filter(c => c != null && c !== false))
  return el
}

export const name = text => h('bdi', { class: 'name' }, text)
export const say = parts => parts.map(p => (typeof p === 'string' ? p : h('strong', {}, name(p.b))))

let ids = 0
export const uid = prefix => `${prefix}-${++ids}`

export function field(label, control, help) {
  control.id ||= uid('f')
  const helpEl = help && h('small', { id: control.id + '-help' }, help)
  if (helpEl) control.setAttribute('aria-describedby', helpEl.id)
  return h('div', { class: 'field' }, h('label', { for: control.id }, label), control, helpEl)
}

// options: [value, text][]
export function setOptions(select, options, value) {
  const sig = JSON.stringify(options)
  if (select.dataset.sig !== sig) {
    const keep = select.value
    select.replaceChildren(...options.map(([v, t]) => h('option', { value: v }, t)))
    select.dataset.sig = sig
    if (options.some(([v]) => v === keep)) select.value = keep
  }
  if (value !== undefined) select.value = value
  return select
}

export function focusKey(root, fk) {
  const el = fk && [...root.querySelectorAll('[data-fk]')].find(e => e.dataset.fk === fk)
  el?.focus({ preventScroll: true })
  return Boolean(el)
}
