// Input, readouts and the loop. The scene is scene.js, the maths physics.js, the drawing globe.js.
import * as P from './physics.js';
import { BUOYS } from './chart.js';
import { Scene, newPath, newRuler, fmt, clone, tidy, tidyView, speedWords, R_MIN, R_MAX } from './scene.js';
import { Globe, PALETTES, SNAPS } from './globe.js';
import { Chart, turnChart, slideChart } from './chart.js';
import { startLessons } from './lesson-ui.js';
import { startSettings } from './settings.js';
import { startShare } from './share.js';

const $ = (id) => document.getElementById(id), stage = $('stage'), canvas = $('globe');
const e = (x, t) => ({ x, t });
export const KEYS = {
  left: ['Turn left', 'ArrowLeft'], right: ['Turn right', 'ArrowRight'], later: ['Your now: later', 'ArrowUp'], sooner: ['Your now: sooner', 'ArrowDown'], rest: ['Back to rest', 'KeyR'], play: ['Play time', 'Space'], ride: ['Ride along', 'KeyG'],
  event: ['Add an event', 'KeyE'], path: ['Add a traveler', 'KeyT'], flash: ['Add a flash', 'KeyL'], ruler: ['Add a ruler', 'KeyU'],
  next: ['Pick the next thing', 'KeyN'], west: ['Move it left', 'KeyA'], east: ['Move it right', 'KeyD'], up: ['Move it later', 'KeyW'], down: ['Move it sooner', 'KeyS'], remove: ['Delete it', 'Backspace'], undo: ['Undo', 'KeyZ'], redo: ['Redo', 'KeyY'],
  hyper: ['Hyperbolas', 'KeyH'], closer: ['Zoom in', 'Equal'], wider: ['Zoom out', 'Minus'], mute: ['Mute', 'KeyM'], full: ['Fullscreen', 'KeyF'],
};
export const FRESH = () => ({ show: { grid: true, cone: true, hyper: false, home: true, strip: false }, snapGrid: true, snapSpeed: true, colors: 'Enamel', size: 1, motion: 'Auto', glide: false, sound: { master: 0.7, crank: 0.7, clocks: 0.6, chimes: 0.7, mute: false }, keys: Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, v[1]])) });
const PRESETS = {
  'First look': { R: 6, items: [{ type: 'path', name: 'Comet', c: 1, pts: [e(-2.4, -4), e(2.4, 4)] }, { type: 'path', name: 'Lighthouse', c: 0, pts: [e(0, -5), e(0, 5)] }, { type: 'event', name: 'A', c: 0, x: -3, t: 2 }, { type: 'event', name: 'B', c: 1, x: 3, t: 2 }] },
  'Crossing traffic': { R: 7, items: [0.8, 0.4, 0, -0.4, -0.8].map((v, i) => ({ type: 'path', name: ['Swift', 'Heron', 'Buoy', 'Otter', 'Kite'][i], c: i, pts: [e(-5 * v, -5), e(5 * v, 5)] })) },
  'Passing rulers': { R: 6, items: [{ type: 'ruler', name: 'Pier', c: 0, x: -2, t: 0, phi: 0, len: 4 }, { type: 'ruler', name: 'Ferry', c: 1, x: -2, t: 0, phi: Math.atanh(0.6), len: 4 }] },
  Echo: { R: 6, items: [{ type: 'path', name: 'Caller', c: 0, pts: [e(0, -4), e(0, 5)] }, { type: 'path', name: 'Cliff', c: 3, pts: [e(2, -4), e(2, 5)] }, { type: 'flash', name: 'Call', c: 0, x: 0, t: -2 }, { type: 'event', name: 'Bounce', c: 3, x: 2, t: 0 }, { type: 'event', name: 'Echo', c: 0, x: 0, t: 2 }] },
};

// ---- saved things
export const store = { get(k) { try { return JSON.parse(localStorage.getItem('slipgrid-' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('slipgrid-' + k, JSON.stringify(v)); } catch { /* private window */ } } };
export const app = { S: FRESH(), scene: new Scene(PRESETS['First look'].items), V: { phi: 0, target: 0, R: 6, now: 0, playing: false, base: 0, slide: 0, slideTarget: 0, chart: { x: 0, y: 0, a: 0 } }, track: null, spot: null, sel: null, other: null, tool: null, measuring: false, lesson: null, hooks: { change: [], sound: () => {} } };
const { V } = app, globe = new Globe(canvas), chart = new Chart(canvas); app.globe = globe; app.chart = chart; app.store = store; app.PRESETS = PRESETS;
{ const old = store.get('settings'), f = app.S; if (old && typeof old === 'object') for (const k in f) if (typeof old[k] === typeof f[k] && old[k]) { if (typeof f[k] !== 'object') f[k] = old[k]; else for (const j in f[k]) if (typeof old[k][j] === typeof f[k][j]) f[k][j] = old[k][j]; } else if (old[k] === false && f[k] === true) f[k] = false;
  f.size = [0.8, 1, 1.2, 1.4].includes(f.size) ? f.size : 1; for (const k in f.sound) if (typeof f.sound[k] === 'number') f.sound[k] = Math.max(0, Math.min(1, f.sound[k]));
  const s = store.get('scene'); if (s && Array.isArray(s.items)) { app.scene = new Scene(s.items, s.card); Object.assign(V, tidyView(s.view)); V.target = V.phi; } }
app.saveSettings = () => store.set('settings', { ...app.S, show: app.lesson?.show || app.S.show }); // a lesson's own view options aren't the player's
let saveT; app.saveScene = () => { clearTimeout(saveT); saveT = setTimeout(app.saveNow, 250); };
app.saveNow = () => { clearTimeout(saveT); if (!app.lesson) store.set('scene', { items: app.scene.items, card: app.scene.card, view: { phi: V.target, R: V.R, now: V.now } }); };
addEventListener('pagehide', app.saveNow);

// ---- turning
const reduced = () => app.S.motion === 'Reduced' || (app.S.motion === 'Auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
let toastT; const toast = app.toast = (m) => { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2400); };
app.turnTo = (phi) => { V.target = P.clampPhi(phi); if (reduced()) V.phi = V.target; wake(); };
const turnNow = (phi) => { V.phi = V.target = P.clampPhi(phi); wake(); };
const nearSnap = (phi) => { const s = SNAPS.reduce((a, b) => (Math.abs(b - phi) < Math.abs(a - phi) ? b : a)); return app.S.snapSpeed && Math.abs(Math.tanh(s) - Math.tanh(phi)) < 0.012 ? s : phi; };
const step = (d) => { const s = Math.round(V.target / 0.05) * 0.05 + 0.05 * d; app.turnTo(nearSnap(s)); };
const zoom = (f) => { V.R = Math.max(R_MIN, Math.min(R_MAX, V.R * f)); V.now = Math.max(-V.R, Math.min(V.R, V.now)); app.saveScene(); wake(); };
const setNow = (t) => { V.now = Math.max(V.base - V.R * 0.97, Math.min(V.base + V.R * 0.97, t)); app.saveScene(); wake(); };

// The follow-along track (app.track) shows only the parts it has introduced; without it, everything is there.
const has = (p) => !app.track || app.track.parts.has(p), onChart = () => app.track?.stage === 'chart';
let chartGoal = null; app.chartMoving = () => !!chartGoal; app.chartTo = (C) => { if (reduced()) V.chart = { ...C }; else chartGoal = { ...C }; wake(); };
const TRACK_KEYS = { left: 'turn', right: 'turn', rest: 'crank', later: 'now', sooner: 'now', play: 'play', west: 'paper', east: 'paper', up: 'paper', down: 'paper', mute: '', full: '' };
const allowed = (a) => { const t = app.track; if (!t) return true; const need = TRACK_KEYS[a]; return need === '' || (need === 'turn' ? t.turn || t.slider || (onChart() && has('turn')) : need === 'paper' ? onChart() : need === 'play' ? !!t.play : need !== undefined && has(need)); };

// ---- choosing things
const item = (q) => q && app.scene.get(q.id);
export const eventOf = (q) => { const i = item(q); return !i ? null : i.type === 'event' || i.type === 'flash' ? i : i.type === 'path' && q.k !== undefined ? i.pts[q.k] : null; };
const spotName = (q) => { const i = item(q); return i.type === 'path' ? `${i.name}, ${q.k === 0 ? 'start' : q.k === i.pts.length - 1 ? 'end' : 'turn'}` : i.name; };
const pick = (q) => { if (app.measuring && q && eventOf(q) && eventOf(app.sel) && !(q.id === app.sel.id && q.k === app.sel.k)) { app.other = q; app.measuring = false; } else { app.sel = q; app.other = null; app.measuring = false; } if (q && document.body.dataset.tab === 'build') go('read', true); changed(); };
const ownPhi = (q) => { const i = item(q); if (!i) return null; if (i.type === 'ruler') return i.phi; if (i.type !== 'path') return null; const k = q.leg ?? Math.min(q.k ?? 0, i.pts.length - 2); return Math.atanh(P.legSpeed(i.pts, k)); };
app.ride = (q) => { const p = ownPhi(q); if (p === null) return toast('Pick a traveler or a ruler first'); app.turnTo(p); };
const TOOLS = { event: ['Event', 'Tap the glass to mark one place at one moment.'], path: ['Traveler', 'Tap where the trip starts, or drag to draw it. The beads are seconds on the traveler’s own clock.'], flash: ['Light flash', 'Tap the glass. Light leaves both ways, always at 45°.'], ruler: ['Ruler', 'Tap to put its left end. It is measured along your now.'] };
const arm = (t) => { app.tool = app.tool === t ? null : t; app.measuring = false; changed(); };
function place(type, v) { // v is where in the view it was put
  const at = snapHome(P.unboost(v, V.phi)), props = type === 'path' ? newPath(at, V.phi) : type === 'ruler' ? newRuler(P.unboost(e(app.S.snapGrid ? Math.round(v.x * 2) / 2 : v.x, V.now), V.phi), V.phi) : at;
  const it = app.scene.add(type, props); if (!it) { toast('The globe is full. Delete something first.'); return null; }
  app.tool = null; app.sel = { id: it.id, ...(type === 'path' ? { k: 0 } : {}) }; app.other = null; return it;
}
const grid = () => (app.S.snapGrid ? 0.5 : 0), snapHome = (p) => (grid() ? e(Math.round(p.x * 2) / 2, Math.round(p.t * 2) / 2) : e(p.x, p.t));
const keep = (p) => e(Math.max(-60, Math.min(60, p.x)), Math.max(-60, Math.min(60, p.t)));
const remove = () => { if (!item(app.sel)) return; app.scene.remove(app.sel.id); app.sel = app.other = null; changed(); };
const history = (f, word) => { if (!app.scene[f]()) return toast(`Nothing to ${word}`); if (!item(app.sel)) app.sel = null; if (!item(app.other)) app.other = null; changed(); };
function nudge(dx, dt) {
  const i = item(app.sel); if (!i) return toast('Pick something first'); app.scene.mark();
  if (i.type === 'path') { if (app.sel.k !== undefined && app.sel.k >= 0) i.pts[app.sel.k] = P.legalCorner(i.pts, app.sel.k, e(i.pts[app.sel.k].x + dx, i.pts[app.sel.k].t + dt), grid()); else i.pts = i.pts.map((p) => e(p.x + dx, p.t + dt)); } else Object.assign(i, keep(e(i.x + dx, i.t + dt)));
  changed();
}
app.load = (setup, view = {}) => { app.scene.replace(clone(setup.items), setup.card); app.sel = app.other = app.tool = null; V.playing = false; V.R = setup.R ?? V.R; V.now = view.now ?? 0; turnNow(view.phi ?? 0); changed(); };

// ---- readings
let sig = '';
function readings() {
  const box = $('read'), s = app.sel, i = item(s), a = eventOf(s), b = eventOf(app.other), rows = [], acts = []; let say = '', title = 'Readings';
  if (a && b) {
    const A = P.boost(a, V.phi), B = P.boost(b, V.phi), k = P.kind(a, b), s2 = P.interval2(a, b), m = P.meetingView(a, b); title = `${spotName(s)} to ${spotName(app.other)}`;
    rows.push(['Time apart, for you', fmt(B.t - A.t) + ' s'], ['Space apart, for you', fmt(B.x - A.x) + ' ls'], ['Interval, t² − x²', fmt(s2)]);
    if (k === 'time') { rows.push(['A clock going between', fmt(Math.sqrt(s2)) + ' s']); say = 'One clock can visit both, so everyone agrees which came first.'; } else if (k === 'space') { rows.push(['A ruler joining them', fmt(Math.sqrt(-s2)) + ' ls']); say = 'Not even light can visit both. Which came first depends on your speed.'; } else say = k === 'light' ? 'Only light can visit both. The interval is zero for everyone.' : 'The same place and moment.';
    if (m !== null) { if (Math.abs(m) <= P.MAX_PHI) acts.push([k === 'time' ? 'Turn until they share a place' : 'Turn until they share a moment', () => app.turnTo(m)]); else say += ` The view where they line up is past ${fmt(P.MAX_BETA)}c.`; }
    acts.push(['Done', () => { app.other = null; changed(); }]);
  } else if (i) {
    title = a && i.type === 'path' ? spotName(s) : i.name;
    if (i.type === 'path' || i.type === 'ruler') { const own = ownPhi(s), v = P.speedInView(Math.tanh(own), V.phi); rows.push(['Speed, for you', Math.abs(v) < 0.005 ? 'at rest' : `${fmt(Math.abs(v))}c ${v > 0 ? 'right' : 'left'}`]); acts.push(['Ride along', () => app.ride(s)]); }
    if (i.type === 'path') { const c = P.atViewTime(i.pts, V.phi, V.now); rows.push(['Its clock, at your now', c ? fmt(c.tau) + ' s' : 'not there'], ['Its clock, whole trip', fmt(P.properTime(i.pts)) + ' s']); acts.push(['Add a turn', () => { if (!app.scene.addTurn(i.id)) toast('No room for another turn'); changed(); }]); }
    if (i.type === 'ruler') { rows.push(['Length, for you', fmt(P.rulerInView(i, V.phi, V.now).length) + ' ls'], ['Length, at rest', fmt(i.len) + ' ls']); for (const d of [-1, 1]) acts.push([d < 0 ? 'Push left' : 'Push right', () => { app.scene.mark(); i.phi = Math.atanh(Math.max(-0.9, Math.min(0.9, Math.round((Math.tanh(i.phi) + d * 0.1) * 10) / 10))); changed(); }]); }
    if (a) { const v = P.boost(a, V.phi); rows.push(['Time, for you', fmt(v.t) + ' s'], ['Place, for you', fmt(v.x) + ' ls'], ['Time, at home', fmt(a.t) + ' s'], ['Place, at home', fmt(a.x) + ' ls']); acts.push([app.measuring ? 'Tap another…' : 'Compare with…', () => { app.measuring = !app.measuring; changed(); }]); }
    acts.push(['Delete', remove, 'danger']);
  } else { const g = P.gamma(V.phi); rows.push(['Your speed', fmt(P.beta(V.phi)) + 'c'], ['Gamma, γ', fmt(g)], ['Home’s clocks run at', fmt(1 / g) + '×'], ['Home’s rulers look', fmt(1 / g) + '×']); say = 'Tap an event, a traveler or a ruler on the glass to read it.'; }
  const now = JSON.stringify([rows.map((r) => r[0]), acts.map((x) => x[0]), say, i?.id, i?.type]);
  if ($('r-title').textContent !== title) $('r-title').textContent = title;
  if (now !== sig) { // the name is left out of the signature, so typing one doesn't rebuild its own box
    const had = document.activeElement?.closest?.('#read') && document.activeElement.textContent; sig = now; box.replaceChildren();
    const dl = document.createElement('dl'); dl.className = 'rows'; dl.append(...rows.flatMap(([l]) => { const t = document.createElement('dt'); t.textContent = l; return [t, document.createElement('dd')]; })); box.append(dl);
    if (say) { const p = document.createElement('p'); p.className = 'kind'; p.textContent = say; box.append(p); }
    const c = document.createElement('div'); c.className = 'chips'; c.append(...acts.map(([t, f, cl]) => { const q = document.createElement('button'); q.textContent = t; q.onclick = f; if (cl) q.className = cl; if (t.startsWith('Tap another')) q.setAttribute('aria-pressed', true); return q; })); box.append(c);
    if (i && !b) { const n = document.createElement('input'); n.type = 'text'; n.id = 'rename'; n.maxLength = 18; n.value = i.name; n.setAttribute('aria-label', 'Name'); n.onfocus = () => app.scene.mark(); n.oninput = () => { i.name = n.value.trim() || '?'; app.saveScene(); wake(); }; box.append(n); }
    if (had) [...box.querySelectorAll('button')].find((q) => q.textContent === had)?.focus();
  }
  box.querySelectorAll('dd').forEach((d, k) => { if (d.textContent !== rows[k][1]) d.textContent = rows[k][1]; });
}

// ---- panels
const go = (tab, quiet) => { document.body.dataset.tab = tab; if (tab === 'build' || tab === 'learn') document.body.dataset.left = tab; for (const b of $('tabs').children) b.setAttribute('aria-current', b.dataset.go === tab || (innerWidth > 960 && b.dataset.go === document.body.dataset.left)); if (!quiet) wake(); }; app.go = go;
$('tabs').onclick = (ev) => { const t = ev.target.dataset.go; if (t) go(t); };
for (const [t, [l]] of Object.entries(TOOLS)) { const b = document.createElement('button'); b.textContent = l; b.dataset.tool = t; b.onclick = () => arm(t); $('tools').append(b); }
for (const n of Object.keys(PRESETS)) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { app.load(PRESETS[n]); toast('Undo brings the old setup back'); }; $('presets').append(b); }
$('b-undo').onclick = () => history('undo', 'undo'); $('b-redo').onclick = () => history('redo', 'redo');
$('b-clear').onclick = () => { if (!app.scene.items.length) return toast('Already empty'); app.scene.replace([]); app.sel = app.other = null; changed(); toast('Cleared. Undo brings it back.'); };
app.showUI = () => {
  const box = $('show'); box.replaceChildren(); const row = (l, get, set) => { const w = document.createElement('label'), i = document.createElement('input'); w.className = 'check'; i.type = 'checkbox'; i.checked = get(); i.onchange = () => { set(i.checked); app.saveSettings(); wake(); }; w.append(l, i); box.append(w); };
  for (const [k, l] of [['grid', 'Event grid'], ['cone', 'Light cone'], ['hyper', 'Hyperbolas'], ['home', 'Home’s axes'], ['strip', 'Canal strip']]) row(l, () => app.S.show[k], (v) => { app.S.show[k] = v; app.resize(); });
  row('Snap things to the grid', () => app.S.snapGrid, (v) => { app.S.snapGrid = v; }); row('Snap to common speeds', () => app.S.snapSpeed, (v) => { app.S.snapSpeed = v; });
  const c = document.createElement('div'); c.className = 'chips'; for (const [l, f] of [['Zoom in', 0.8], ['Zoom out', 1.25]]) { const b = document.createElement('button'); b.textContent = l; b.onclick = () => zoom(f); c.append(b); } box.append(c);
};
const changed = app.changed = () => { app.saveScene(); app.hooks.scene?.(); wake(); for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.tool === app.tool); $('tool-say').textContent = app.tool ? TOOLS[app.tool][1] : 'Drag things to move them. Tap one to read it.'; $('hint').hidden = !app.tool && !app.measuring; $('hint').textContent = app.measuring ? 'Tap a second event or a corner of a trip' : app.tool ? TOOLS[app.tool][1] : ''; };

// ---- actions and keys
const turnKey = (d) => { if (onChart()) { chartGoal = null; V.chart = turnChart(V.chart, V.chart.a - d * Math.PI / 36); wake(); } else if (app.track?.slider) { V.slide = V.slideTarget = Math.max(0, Math.min(0.8, Math.round((V.slideTarget + d * 0.05) * 20) / 20)); wake(); } else step(d); };
const push = (x, y) => { if (onChart()) { chartGoal = null; V.chart = slideChart(V.chart, V.chart.x + x, V.chart.y + y); wake(); } else nudge(x, y); };
export const ACT = {
  left: () => turnKey(-1), right: () => turnKey(1), later: () => setNow(V.now + 0.25), sooner: () => setNow(V.now - 0.25), rest: () => app.turnTo(0), ride: () => app.ride(app.sel),
  play: () => { V.playing = !V.playing; const [a, b] = app.track?.play || [V.base - V.R * 0.93, V.base + V.R * 0.93]; if (V.playing && (V.now > b - 0.05 || V.now < a - 0.05)) V.now = a; wake(); },
  ...Object.fromEntries(Object.keys(TOOLS).map((t) => [t, () => arm(t)])), hyper: () => { app.S.show.hyper = !app.S.show.hyper; app.showUI(); app.saveSettings(); wake(); },
  next: () => { const l = app.scene.items; if (!l.length) return; const n = l[(l.findIndex((i) => i.id === app.sel?.id) + 1) % l.length]; pick({ id: n.id }); $('live').textContent = n.name; },
  west: () => push(-0.5, 0), east: () => push(0.5, 0), up: () => push(0, 0.5), down: () => push(0, -0.5), remove, undo: () => history('undo', 'undo'), redo: () => history('redo', 'redo'), closer: () => zoom(0.8), wider: () => zoom(1.25),
  full: () => { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => toast('Fullscreen isn’t available here')); else toast('Fullscreen isn’t available here'); }, mute: () => {},
};
$('b-rest').onclick = ACT.rest; $('b-play').onclick = ACT.play;
const heldKeys = new Set();
addEventListener('keydown', (ev) => {
  if (app.listening || document.querySelector('dialog[open]') || ev.altKey) return; const typing = ev.target.matches?.('input[type=text], textarea');
  if ((ev.metaKey || ev.ctrlKey) && !typing && !app.track && ev.code === 'KeyZ') { ev.preventDefault(); ACT[ev.shiftKey ? 'redo' : 'undo'](); return; }
  if (ev.metaKey || ev.ctrlKey || typing) return; if (ev.code === 'Escape' && app.track) return; if (ev.code === 'Escape') { app.tool = null; app.measuring = false; app.other = null; app.sel = null; changed(); return; }
  if (ev.target.id === 'speed' && ['Home', 'End', 'PageUp', 'PageDown'].includes(ev.code)) return;
  const a = Object.keys(app.S.keys).find((k) => app.S.keys[k] === ev.code) || (ev.code === 'Delete' ? 'remove' : null); if (!a || !allowed(a)) return;
  if (ev.target.type === 'range' && ev.target.id !== 'speed' && ev.code.startsWith('Arrow')) return;
  if (ev.target.matches?.('button, input[type=checkbox]') && (ev.code === 'Space' || ev.code === 'Enter')) return; // those keys press the focused control
  ev.preventDefault(); if (app.S.glide && (a === 'left' || a === 'right') && !onChart() && !app.track?.slider) { heldKeys.add(a); wake(); return; }
  if (ev.repeat && !['left', 'right', 'later', 'sooner', 'west', 'east', 'up', 'down', 'closer', 'wider', 'undo', 'redo'].includes(a)) return; ACT[a]();
}, true);
addEventListener('keyup', (ev) => { for (const a of ['left', 'right']) if (app.S.keys[a] === ev.code) heldKeys.delete(a); }); addEventListener('blur', () => heldKeys.clear());
$('speed').oninput = (ev) => turnNow(+ev.target.value); $('speed').onfocus = $('speed').onblur = () => wake();

// ---- pointers: the crank, the dial, the now line, things, or the globe itself
app.pivot = () => P.onDesk(BUOYS.bell, V.chart); let grab = null; app.busy = () => !!grab; const fingers = new Map(); let pinch = null;
const spot = (ev) => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button) return; const [x, y] = spot(ev); fingers.set(ev.pointerId, [x, y]); try { canvas.setPointerCapture(ev.pointerId); } catch { /* scripted pointer */ }
  if (onChart()) { if (fingers.size > 1 || grab) return; chartGoal = null; const p = chart.desk(x, y), what = has('turn') ? chart.hit(x, y, V.chart, ev.pointerType === 'touch') : 'slide', pivot = V.chart.pin ? app.pivot() : V.chart; grab = { what: 'paper', how: what, id: ev.pointerId, p, C: { ...V.chart }, pivot, a: Math.atan2(p.y - pivot.y, p.x - pivot.x) }; canvas.style.cursor = 'grabbing'; wake(); return; }
  if (fingers.size === 2 && !app.track) { if (grab?.marked && !grab.moved) app.scene.unmark(); grab = null; const [a, b] = [...fingers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), R: V.R }; return; } if (fingers.size > 2) return;
  V.target = V.phi; const h = globe.hit(x, y, { ...V, items: app.scene.items, has, move: app.track?.move }, ev.pointerType === 'touch'); if (!h || (h.what === 'globe' && app.track && !app.track.turn && !app.tool)) return; const v = globe.view(x, y); if (h.what === 'globe' || !['crank', 'now', 'dial'].includes(h.what)) V.playing = h.what === 'globe' && !app.tool ? V.playing : false;
  grab = { ...h, id: ev.pointerId, item: h.id, x0: x, y0: y, x, y, v0: v, phi0: V.phi, moved: false };
  if (app.tool && !['crank', 'now', 'dial'].includes(h.what)) { const it = place(app.tool, v); if (!it) { grab = null; return; } grab = { ...grab, item: it.id, what: it.type === 'path' ? 'corner' : it.type === 'ruler' ? 'length' : 'item', k: 1, fresh: true, marked: true }; changed(); return; }
  if (h.what === 'crank') grab.a = Math.atan2(y - globe.ky, x - globe.kx);
  if (h.what === 'globe') grab.e = P.unboost(v, V.phi); if (h.what === 'path') grab.from = clone(app.scene.get(h.id).pts); if (h.what === 'ruler') grab.off = v.x - P.rulerInView(app.scene.get(h.id), V.phi, V.now).left;
  wake();
});
canvas.addEventListener('pointermove', (ev) => {
  const [x, y] = spot(ev); if (onChart()) { if (!grab) { canvas.style.cursor = 'grab'; return; } if (ev.pointerId !== grab.id) return; const p = chart.desk(x, y); if (grab.how === 'slide') V.chart = slideChart(grab.C, grab.C.x + p.x - grab.p.x, grab.C.y + p.y - grab.p.y); else { const a = Math.atan2(p.y - grab.pivot.y, p.x - grab.pivot.x); let d = a - grab.a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; grab.a = a; if (Math.hypot(p.x - grab.pivot.x, p.y - grab.pivot.y) > 0.4) V.chart = turnChart(V.chart, V.chart.a + d); } wake(); return; }
  if (!grab && !pinch && ev.pointerType === 'mouse') { const h = globe.hit(x, y, { ...V, items: app.scene.items, has, move: app.track?.move }); canvas.style.cursor = !h || (h.what === 'globe' && app.track && !app.track.turn && !app.tool) ? '' : app.tool && !['crank', 'dial', 'now'].includes(h.what) ? 'crosshair' : h.what === 'globe' || h.what === 'crank' ? 'grab' : 'pointer'; return; }
  if (fingers.has(ev.pointerId)) fingers.set(ev.pointerId, [x, y]);
  if (pinch && fingers.size === 2) { const [a, b] = [...fingers.values()]; V.R = pinch.R; zoom(pinch.d / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1]))); return; }
  if (!grab || ev.pointerId !== grab.id) return; const G = grab; if (!G.moved && Math.hypot(x - G.x0, y - G.y0) < 5) return; const first = !G.moved; G.moved = true; const v = globe.view(x, y), i = app.scene.get(G.item);
  if (i && first && !G.marked) { app.scene.mark(); G.marked = true; app.sel = { id: i.id, ...(G.what === 'corner' ? { k: G.k } : G.what === 'path' ? { leg: G.leg } : {}) }; app.other = null; changed(); }
  if (G.what === 'crank') { const a = Math.atan2(y - globe.ky, x - globe.kx); let d = a - G.a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; if (Math.hypot(x - globe.kx, y - globe.ky) > 9) { turnNow(V.phi + d / 2 / Math.PI); } G.a = a; }
  if (G.what === 'dial') turnNow(globe.dialPhi(x, y)); if (G.what === 'now') setNow(Math.abs(v.t) < 0.12 ? 0 : app.S.snapGrid ? Math.round(v.t * 4) / 4 : v.t);
  if (G.what === 'globe') { if (Math.hypot(G.v0.x, G.v0.t) < 1) turnNow(G.phi0 - (v.x - G.v0.x) / 2); else turnNow(P.turnToward(G.e, v, V.phi)); } // near the middle there's no lever, so just slide
  if (!i) return; const h = P.unboost(v, V.phi);
  if (G.what === 'item') Object.assign(i, keep(snapHome(h)));
  if (G.what === 'corner') { const p = P.legalCorner(i.pts, G.k, keep(h), grid()); i.pts[G.k] = p; }
  if (G.what === 'path') { const a = P.unboost(G.v0, G.phi0), d = snapHome(e(h.x - a.x, h.t - a.t)); i.pts = G.from.map((p) => e(p.x + d.x, p.t + d.t)); }
  if (G.what === 'ruler') { const l = v.x - G.off; Object.assign(i, keep(P.unboost(e(app.S.snapGrid ? Math.round(l * 2) / 2 : l, V.now), V.phi))); }
  if (G.what === 'length') { const r = P.rulerInView(i, V.phi, V.now), L = (v.x - r.left) * P.gamma(i.phi - V.phi); i.len = Math.max(0.5, Math.min(20, app.S.snapGrid ? Math.round(L * 2) / 2 : L)); }
  app.saveScene(); wake();
});
const drop = (ev) => {
  fingers.delete(ev.pointerId); if (grab?.what === 'paper') { if (ev.pointerId === grab.id) { grab = null; canvas.style.cursor = 'grab'; wake(); } return; } if (pinch) { if (!fingers.size) pinch = null; return; } if (!grab || ev.pointerId !== grab.id) return; const G = grab; grab = null;
  if (!G.moved && ev.type === 'pointerup') { if (G.what === 'dial') app.turnTo(SNAPS.reduce((a, b) => { const p = globe.dialPhi(G.x0, G.y0); return Math.abs(b - p) < Math.abs(a - p) ? b : a; })); else if (G.item && !G.fresh && !app.track) pick({ id: G.item, ...(G.what === 'corner' ? { k: G.k } : G.what === 'path' ? { leg: G.leg } : {}) }); else if (G.what === 'globe') { if (app.sel || app.other) { app.sel = app.other = null; app.measuring = false; } changed(); } }
  if (G.fresh && app.track) app.sel = null;
  if (G.fresh && document.body.dataset.tab === 'build') go('read'); if (G.moved && ['crank', 'dial', 'globe'].includes(G.what)) app.turnTo(nearSnap(V.phi)); changed();
};
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop); canvas.addEventListener('wheel', (ev) => { ev.preventDefault(); if (!app.track) zoom(Math.exp(Math.max(-60, Math.min(60, ev.deltaY)) * 0.003)); }, { passive: false });

// ---- the loop runs only while something moves
let running = false, last = 0, click = 0, spoken = ''; const beats = new Map();
function wake() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } } app.wake = wake;
function frame(t) {
  const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t; let more = false;
  if (heldKeys.size) { const d = (heldKeys.has('right') ? 1 : 0) - (heldKeys.has('left') ? 1 : 0); V.phi = V.target = P.clampPhi(V.phi + d * dt * 0.8); more = true; }
  if (V.phi !== V.target) { const d = V.target - V.phi; V.phi = Math.abs(d) < 5e-4 ? V.target : V.phi + d * (1 - Math.exp(-dt * 9)); more = true; }
  if (V.slide !== V.slideTarget) { const d = V.slideTarget - V.slide; V.slide = Math.abs(d) < 1e-3 || reduced() ? V.slideTarget : V.slide + d * (1 - Math.exp(-dt * 7)); more = true; }
  if (chartGoal) { const C = V.chart, G = chartGoal, k = 1 - Math.exp(-dt * 8); if (Math.hypot(G.x - C.x, G.y - C.y) + Math.abs(G.a - C.a) < 0.004) { V.chart = { ...G }; chartGoal = null; } else V.chart = { ...G, x: C.x + (G.x - C.x) * k, y: C.y + (G.y - C.y) * k, a: C.a + (G.a - C.a) * k }; more = true; }
  if (app.spot) { app.spot.a -= dt; if (app.spot.a <= 0) app.spot = null; more = true; }
  const end = Math.min(app.track?.play?.[1] ?? Infinity, V.base + V.R * 0.97); if (V.playing) { V.now += dt * (app.track ? 1 : 1.2); if (V.now >= end) { V.now = end; V.playing = false; } more = true; for (const i of app.scene.items) if (i.type === 'path') { const c = P.atViewTime(i.pts, V.phi, V.now), n = c ? Math.floor(c.tau + 1e-6) : -1; if (beats.has(i.id) && n > beats.get(i.id)) app.hooks.sound('clock', i.c); beats.set(i.id, n); } } else beats.clear();
  const c = Math.round(V.phi * 20); if (c !== click) { click = c; app.hooks.sound('crank', V.phi); }
  for (const f of app.hooks.change) f(); more ||= V.phi !== V.target || V.slide !== V.slideTarget || !!chartGoal || !!app.spot; draw(); running = more; if (more) requestAnimationFrame(frame);
}
function draw() {
  if (onChart()) { chart.draw(V.chart, has, globe.dpr, (PALETTES[app.S.colors] || PALETTES.Enamel).items); return; }
  globe.R = V.R; globe.base = V.base; const T = app.track, a = eventOf(app.sel), b = eventOf(app.other);
  globe.draw({ phi: V.phi, now: V.now, items: app.scene.items, sel: app.sel, other: app.other, pair: a && b ? [a, b] : null, ...(T ? { has, parts: T.parts, slide: V.slide, unit: T.unit, light: T.light, spot: app.spot, move: T.move } : {}), strip: T ? has('strip') : app.S.show.strip, show: T ? { grid: has('grid'), cone: has('cone'), hyper: has('hyper'), home: has('home') } : app.S.show, colors: app.S.colors, held: grab?.what, keyFocus: document.activeElement === $('speed') && $('speed').matches(':focus-visible') });
  const v = P.beta(V.phi), still = Math.abs(v) < 0.005; $('y-speed').textContent = still ? 'At rest' : fmt(Math.abs(v)) + 'c'; $('y-way').textContent = still ? (T ? '' : 'with home') : `you move ${v > 0 ? 'right' : 'left'}`; $('y-gamma').textContent = still || T ? '' : `home drifts ${v > 0 ? 'left' : 'right'}`;
  $('speed').value = V.phi; $('speed').setAttribute('aria-valuetext', speedWords(V.phi)); $('b-play').textContent = V.playing ? 'Pause' : 'Play'; if (V.phi === V.target && spoken !== speedWords(V.phi)) { spoken = speedWords(V.phi); canvas.setAttribute('aria-label', `Space-time globe. You move ${spoken}.`); }
  readings();
}
app.resize = () => {
  const T = app.track, body = document.body.classList; body.toggle('no-crank', !!T && !has('crank')); body.toggle('no-play', !!T && !T.play); const r = stage.getBoundingClientRect(); if (!r.width || !r.height) return; const k = 0.55 + 0.45 * app.S.size; globe.layout(r.width, r.height, k, { strip: T ? has('strip') : app.S.show.strip, glass: has('glass'), crank: has('crank'), foot: !!T }); chart.layout(r.width, r.height, k);
   stage.classList.toggle('side', globe.side); go(document.body.dataset.tab, true); draw(); };
app.apply = () => { document.documentElement.style.setProperty('--s', app.S.size); app.showUI(); app.resize(); };
new ResizeObserver(app.resize).observe(stage);
Object.assign(app, { KEYS, ACT, FRESH }); startLessons(app); app.apply(); changed(); startSettings(app); startShare(app); if (!app.arrived) app.trackUI.resume(); document.body.dataset.ready = 1; window.slipgrid = app; // for tests
