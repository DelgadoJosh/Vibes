// Talks to server.js: a live stream of states in, one POST per action out.
const ACTIONS = ['saveItem', 'removeItem', 'saveConfig', 'exportAll', 'importAll', 'simPlace', 'simSetOptions', 'simSetOffline', 'resetDemo']

export function createHttpClient({ base = '', fetch = globalThis.fetch.bind(globalThis), EventSource = globalThis.EventSource } = {}) {
  let last = null, source = null
  const listeners = new Set(), tell = () => { for (const fn of listeners) fn(last) }
  const call = async (action, args) => {
    let res
    try { res = await fetch(`${base}/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) }) }
    catch { throw new Error("Can't reach the Shelf Finder server. Is it still running?") }
    const body = await res.json().catch(() => ({ error: `The server answered with an error (${res.status}).` }))
    if (!res.ok) throw Object.assign(new Error(body.error), body.problems ? { problems: body.problems } : {})
    return body.result
  }
  const open = () => {
    source = new EventSource(`${base}/api/stream`)
    source.onmessage = e => { last = JSON.parse(e.data); tell() }
    source.onerror = () => { // EventSource reconnects by itself; until then nothing on the page is live
      if (last) { last = { ...last, readers: last.readers.map(r => ({ ...r, state: 'offline', message: 'Lost contact with the Shelf Finder server.' })) }; tell() }
    }
  }
  return {
    kind: 'http',
    subscribe(fn) {
      listeners.add(fn); if (!source) open(); else if (last) fn(last)
      return () => { listeners.delete(fn); if (!listeners.size) { source?.close(); source = null } }
    },
    ...Object.fromEntries(ACTIONS.map(a => [a, (...args) => call(a, args)])),
  }
}
