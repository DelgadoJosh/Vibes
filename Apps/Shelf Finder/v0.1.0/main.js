// data-mode="demo": everything runs in this page. server.js serves it as "server", and the page talks to that instead.
import { mountApp } from './src/ui/app.js'

const root = document.getElementById('app')
try {
  let client
  if (document.documentElement.dataset.mode === 'server') client = (await import('./src/client/http.js')).createHttpClient()
  else {
    const [{ createService }, { createWebStore }, { createLocalClient }] = await Promise.all([import('./src/service.js'), import('./src/stores/web.js'), import('./src/client/local.js')])
    const service = createService({ store: createWebStore({ storage: localStorage, prefix: 'shelf-finder-' }), demo: true })
    await service.start(); client = createLocalClient(service)
  }
  mountApp(root, client)
} catch (e) { console.error(e); root.textContent = `Shelf Finder could not start: ${e.message}` }
