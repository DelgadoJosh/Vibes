// Sharing a scenario: a link, or a small file. Both hold the whole setup, and nothing is uploaded. What a file or link may contain is decided in scene.js.
import { pack, toFile, readShared, NAME_MAX, NOTE_MAX } from './scene.js';

const TOO_BIG = 200000; // characters; a full globe is under 10,000
const SAY = { newer: 'That was made with a newer Slipgrid. Open the newest version to use it.', bad: 'That isn’t a Slipgrid scenario, so nothing was changed' };

export function startShare(app) {
  const $ = (id) => document.getElementById(id), name = $('sc-name'), note = $('sc-note'), pickFile = $('sc-file'), { V } = app;
  const view = () => ({ phi: V.target, R: V.R, now: V.now }), empty = () => !app.scene.items.length && (app.toast('Put something on the globe first'), true);
  name.maxLength = NAME_MAX; note.maxLength = NOTE_MAX;

  const card = () => { const c = app.scene.card; $('card').hidden = !c.name && !c.note; $('card-name').textContent = c.name; $('card-note').textContent = c.note; };
  const sync = app.hooks.scene = () => { const c = app.scene.card; if (name.value !== c.name) name.value = c.name; if (note.value !== c.note) note.value = c.note; card(); };
  name.oninput = () => { app.scene.card.name = name.value; card(); app.saveScene(); };
  note.oninput = () => { app.scene.card.note = note.value; card(); app.saveScene(); };

  $('b-share').onclick = async () => {
    if (empty()) return; const url = `${location.href.split('#')[0]}#s=${pack(app.scene.items, view(), app.scene.card)}`;
    try { await navigator.clipboard.writeText(url); app.toast('Link copied. It opens this exact setup.'); } catch { history.replaceState(null, '', url); app.toast('Copy the address bar: it now holds this setup.'); }
  };
  $('b-export').onclick = () => {
    if (empty()) return; const slug = app.scene.card.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'scenario';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toFile(app.scene.items, view(), app.scene.card)], { type: 'application/json' })); a.download = `${slug}.slipgrid.json`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); app.toast(`Saved as ${a.download}`);
  };

  function take(got) {
    if (got.error) return app.toast(SAY[got.error]);
    app.closeTrack(); if (app.lesson) app.lessons.close(false);
    app.load({ items: got.items, R: got.view.R, card: got.card }, got.view); app.go('build'); $('left').scrollTop = 0;
    const lost = got.dropped; app.toast(`${got.card.name ? `“${got.card.name}”` : 'Scenario'} loaded${lost ? `, but ${lost} ${lost === 1 ? 'thing was' : 'things were'} damaged and left out` : ''}. Undo brings yours back.`); return true;
  }
  const openFile = async (f) => { if (!f) return; if (f.size > TOO_BIG) return app.toast(SAY.bad); let t; try { t = await f.text(); } catch { return app.toast('That file couldn’t be read'); } take(readShared(t)); };
  $('b-import').onclick = () => pickFile.click();
  pickFile.onchange = () => { const f = pickFile.files[0]; pickFile.value = ''; openFile(f); }; // cleared, so the same file can be opened twice

  // Drop a file anywhere, or paste a link or a file's text.
  const hasFile = (ev) => [...(ev.dataTransfer?.types || [])].includes('Files'), lit = (on) => document.body.classList.toggle('dropping', on);
  addEventListener('dragover', (ev) => { if (!hasFile(ev)) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; lit(true); });
  addEventListener('dragleave', (ev) => { if (!ev.relatedTarget) lit(false); });
  addEventListener('drop', (ev) => { if (!hasFile(ev)) return; ev.preventDefault(); lit(false); openFile(ev.dataTransfer.files[0]); });
  addEventListener('paste', (ev) => {
    if (ev.target.matches?.('input[type=text], textarea') || document.querySelector('dialog[open]')) return;
    const t = ev.clipboardData?.getData('text/plain') || ''; if (t.length > TOO_BIG || !/#s=|"slipgrid"/.test(t)) return; ev.preventDefault(); take(readShared(t)); // any other text is left alone
  });

  const arrive = () => { if (!location.hash.startsWith('#s=')) return; const got = readShared(location.hash); history.replaceState(null, '', location.pathname + location.search); if (got.error) return app.toast('That link is damaged, so nothing was loaded'); app.arrived = take(got); };
  addEventListener('hashchange', arrive); sync(); arrive();
}
