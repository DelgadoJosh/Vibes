// The settings dialog, sound hookup and share links.
import { PALETTES } from './globe.js';
import { Sound } from './audio.js';
import { VERSIONS } from './versions.js';
import { pack, unpack } from './scene.js';

const $ = (id) => document.getElementById(id), pct = (v) => Math.round(v * 100) + '%';
const NAMES = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Equal: '+', Minus: '−', Space: 'Space', Backspace: 'Backspace' }, keyName = (c) => NAMES[c] || c.replace(/^(Key|Digit)/, '');
export function startSettings(app) {
  const sound = new Sound(app), box = $('settings'), { KEYS, ACT, FRESH } = app; let listening = null; const S = app.S;
  app.hooks.sound = (k, x) => sound.play(k, x); for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => sound.start(), true); document.addEventListener('visibilitychange', () => { sound.hush(document.hidden); if (document.hidden) app.V.playing = false; });
  const el = (tag, text) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; return n; }, save = () => { app.saveSettings(); sound.level(); };
  const line = (host, label, small, ...els) => { const d = el('div'), s = el('span', label); d.className = 'line'; if (small) s.append(el('small', small)); d.append(s, ...els); host.append(d); };
  const btn = (t, on, fn) => { const b = el('button', t); if (on !== null) b.setAttribute('aria-pressed', on); b.onclick = fn; return b; };
  const group = (label, names, on, pick) => { const d = el('div'); d.className = 'chips'; d.setAttribute('role', 'group'); d.setAttribute('aria-label', label); d.append(...names.map((n) => btn(n, n === on, () => { pick(n); save(); app.apply(); render(`[aria-label="${label}"] [aria-pressed=true]`); }))); return d; };
  function render(focus) {
    const snd = $('s-sound'), dis = $('s-display'), play = $('s-play'), keys = $('s-keys'); for (const e of [snd, dis, play, keys]) e.replaceChildren();
    for (const [k, l] of [['master', 'Everything'], ['crank', 'Crank clicks'], ['clocks', 'Clock ticks'], ['chimes', 'Lesson chimes']]) { const w = el('label'), o = el('output', pct(S.sound[k])), i = el('input'); w.className = 'slider'; Object.assign(i, { type: 'range', min: 0, max: 1, step: 0.05 }); i.value = S.sound[k]; i.oninput = () => { S.sound[k] = +i.value; o.textContent = pct(+i.value); save(); }; i.onchange = () => sound.play({ master: 'pick', crank: 'crank', clocks: 'clock', chimes: 'right' }[k]); w.append(el('span', l), o, i); snd.append(w); }
    line(snd, S.sound.mute ? 'Sound is off' : 'Sound is on', '', btn(S.sound.mute ? 'Unmute' : 'Mute', null, () => ACT.mute()));
    line(dis, 'Colors', 'Every item also has its own shape', group('Colors', Object.keys(PALETTES), S.colors, (n) => { S.colors = n; }));
    line(dis, 'Interface size', '', group('Interface size', ['80%', '100%', '120%', '140%'], pct(S.size), (n) => { S.size = parseInt(n, 10) / 100; }));
    line(dis, 'Motion', 'Reduced jumps straight to the new view', group('Motion', ['Auto', 'Full', 'Reduced'], S.motion, (n) => { S.motion = n; }));
    line(dis, 'Fullscreen', '', btn(document.fullscreenElement ? 'Leave' : 'Go fullscreen', null, ACT.full));
    line(play, 'Turning keys', '', group('Turning keys', ['Step each press', 'Turn while held'], S.glide ? 'Turn while held' : 'Step each press', (n) => { S.glide = n[0] === 'T'; }));
    for (const [k, [l]] of Object.entries(KEYS)) { const b = btn(listening === k ? 'Press a key' : keyName(S.keys[k]), listening === k, () => { listening = k; app.listening = true; render(`[data-key=${k}]`); }); b.classList.add('key'); b.dataset.key = k; b.setAttribute('aria-label', `${l}: ${keyName(S.keys[k])}. Change`); line(keys, l, '', b); }
    if (focus) box.querySelector(focus)?.focus({ preventScroll: true });
  }
  const stop = () => { listening = null; app.listening = false; };
  addEventListener('keydown', (ev) => { if (!listening) return; ev.preventDefault(); ev.stopImmediatePropagation(); const k = listening; if (ev.code && ev.code !== 'Escape' && ev.code !== 'Tab') { const other = Object.keys(S.keys).find((x) => S.keys[x] === ev.code); if (other && other !== k) S.keys[other] = S.keys[k]; S.keys[k] = ev.code; save(); } stop(); render(`[data-key=${k}]`); }, true);
  box.addEventListener('cancel', (ev) => { if (listening) { ev.preventDefault(); stop(); render(); } }); box.addEventListener('close', stop); document.addEventListener('fullscreenchange', () => { if (box.open) render(); });
  ACT.mute = () => { S.sound.mute = !S.sound.mute; save(); if (box.open) render(); app.toast(S.sound.mute ? 'Sound off' : 'Sound on'); };
  $('b-settings').onclick = () => { render(); box.showModal(); box.querySelector('.scroll').scrollTop = 0; }; $('settings-close').onclick = () => box.close(); box.onclick = (ev) => { if (ev.target === box) box.close(); };
  $('log').append(...VERSIONS.flatMap((v) => { const u = el('ul'); u.append(...v.notes.map((n) => el('li', n))); return [el('b', `${v.v}, ${v.date}`), u]; }));
  $('reset-all').onclick = () => { const f = FRESH(); if (app.lesson) { app.lesson.show = f.show; f.show = S.show; } Object.assign(S, f); stop(); save(); app.apply(); render(); app.toast('Settings are back to how they started'); };

  // ---- share links: the whole setup is in the address, nothing is uploaded
  $('b-share').onclick = async () => { const url = `${location.href.split('#')[0]}#s=${pack(app.scene.items, { phi: app.V.target, R: app.V.R, now: app.V.now })}`; try { await navigator.clipboard.writeText(url); app.toast('Link copied. It opens this exact setup.'); } catch { history.replaceState(null, '', url); app.toast('Copy the address bar: it now holds this setup.'); } };
  const arrive = () => { const m = location.hash.match(/^#s=([\w-]+)$/); if (!m) return; const got = unpack(m[1]); history.replaceState(null, '', location.pathname + location.search); if (!got) return app.toast('That link is damaged, so nothing was loaded'); app.closeTrack(); if (app.lesson) app.lessons.close(false); app.load({ items: got.items, R: got.view.R }, got.view); app.arrived = true; app.go('build'); app.toast('Shared setup loaded. Undo brings yours back.'); };
  addEventListener('hashchange', arrive); arrive();
}
