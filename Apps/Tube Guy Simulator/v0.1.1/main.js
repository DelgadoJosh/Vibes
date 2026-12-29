import * as T from './lib/three.bundle.js';
import { World, TubeGuy, DEFAULTS } from './sim.js';
import { TubeView, FACES, fabricUniforms } from './tube.js';
import { Lot, TIMES } from './lot.js';
import { Sound } from './audio.js';
import { VERSIONS } from './versions.js';

const $ = (id) => document.getElementById(id);
const KEY = 'tubeguy-v1';
const COLORS = { Red: '#cf1f2a', Orange: '#ee6a14', Yellow: '#f2bd12', Green: '#1c9a4a', Blue: '#1c5fc4', Purple: '#7a34b4', Pink: '#ea4f94', White: '#ecebe4' };
const CREW = [['Blue', 'Yellow'], ['Yellow', 'Red']];
const PRESETS = {
  Classic: {},
  Skinny: { height: 6.6, radius: 0.17, fan: 1.1, vent: 0.3 },
  'Big guy': { height: 7.5, radius: 0.34, fan: 1.15, vent: 0.35 },
  Shorty: { height: 3.4, radius: 0.22, vent: 0.7 },
  'Tired fan': { fan: 0.5, vent: 0.5 },
  'Heavy canvas': { fabric: 0.13, fan: 1.25 },
  Storm: { wind: 9, gust: 1, fan: 1.2 },
};
const KEYS = { fan: ['Fan on / off', 'Space'], gust: ['Gust', 'KeyG'], slow: ['Slow-mo', 'KeyS'], xray: ['Air pressure view', 'KeyP'], reset: ['Stand up', 'KeyR'], camera: ['Next camera', 'KeyC'], mute: ['Mute', 'KeyM'], full: ['Fullscreen', 'KeyF'], hide: ['Hide everything on screen', 'KeyH'] };
const FRESH = () => ({ params: { ...DEFAULTS }, look: { color: 'Red', trim: 'Yellow', face: 'Grin' }, count: 1, time: 'Day', sound: { master: 0.7, fan: 0.6, fabric: 0.8, wind: 0.5, mute: false }, quality: 'Auto', size: 1, fanHold: false, keys: Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, v[1]])) });

let S = FRESH();
try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'), f = S; for (const k in f) if (k in o && typeof o[k] === typeof f[k]) S[k] = typeof f[k] === 'object' ? { ...f[k], ...o[k] } : o[k]; } catch { /* damaged or blocked storage: use defaults */ }
if (!TIMES[S.time]) S.time = 'Day'; if (!COLORS[S.look.color]) S.look.color = 'Red'; if (!COLORS[S.look.trim]) S.look.trim = 'Yellow'; S.count = Math.min(3, Math.max(1, S.count | 0));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private window */ } };

let renderer;
try { renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); }
catch { $('fail').hidden = false; $('fail').firstElementChild.textContent = 'This needs WebGL, and the browser couldn’t start it. Try turning on hardware acceleration, or use another browser.'; throw new Error('no WebGL'); }
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(38, 1, 0.1, 900);
const controls = new T.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 2; controls.maxDistance = 24; controls.maxPolarAngle = 1.62; controls.enablePan = false;
const CAMERAS = [[[3.2, 1.7, 12.6], [0, 3.1, 0]], [[-1.6, 0.35, 4.6], [0, 3.5, 0]], [[9.5, 5.2, 5.5], [0, 2.8, 0]], [[-7, 1.6, -4.6], [0, 3.2, 0]]];
let camAt = 0, fit = 1;
// The views are set up for the classic 5.6 m guy; shorter and taller ones get the same framing, scaled.
const fitFor = () => { const f = (S.params.height + 0.6) / 6.2; return S.count > 1 ? Math.max(1, f) : f; };
function reframe(dt) { const to = fitFor(), k = (Math.abs(to - fit) < 0.002 ? to : fit + (to - fit) * Math.min(1, dt * 5)) / fit; if (k === 1) return; fit *= k; camera.position.sub(controls.target).multiplyScalar(k); controls.target.multiplyScalar(k); camera.position.add(controls.target); }
function setCamera(i) { camAt = i; fit = fitFor(); const [p, t] = CAMERAS[i], wide = (camera.aspect < 1 ? 1.35 : 1) * fit; controls.target.set(...t).multiplyScalar(fit); camera.position.set(...p).sub(new T.Vector3(...t)).multiplyScalar(wide).add(controls.target); if (camera.position.y < 0.3) camera.position.y = 0.3; controls.update(); }

const lot = new Lot(scene, renderer), world = new World(), sound = new Sound(); sound.vol = S.sound;
let views = [], slow = false, xray = false, autoDetail = 'high', power = true;

// ---- the tube guys
function detail() {
  const q = S.quality === 'Auto' ? autoDetail : S.quality.toLowerCase();
  return S.count > 1 ? (q === 'high' && S.count === 2 ? 'medium' : 'low') : q;
}
function build() {
  world.guys.forEach((g) => { g.grab = null; }); held = null;
  for (const v of views) { scene.remove(v.group); v.dispose(); }
  world.guys = []; views = [];
  for (let i = 0; i < S.count; i++) {
    const x = S.count === 1 ? 0 : (i - (S.count - 1) / 2) * 4.2, g = new TubeGuy(S.params, { x, seed: (Math.random() * 1e9) | 0, detail: detail() });
    g.on = power; g.spin = power ? 0.8 : 0; world.guys.push(g);
    const v = new TubeView(g, lookOf(i)); views.push(v); scene.add(v.group);
  }
}
function lookOf(i) {
  const l = S.look; if (!i) return { color: COLORS[l.color], trim: COLORS[l.trim], face: l.face };
  let [c, t] = CREW[i - 1]; if (c === l.color) c = 'Green'; return { color: COLORS[c], trim: COLORS[t], face: FACES[(FACES.indexOf(l.face) + i) % FACES.length] };
}

// ---- actions
let toastT; function toast(m) { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 1600); }
function setFan(on) { power = on; world.guys.forEach((g) => { g.on = on; }); buttons(); }
const ACT = {
  fan: () => setFan(!power),
  gust: () => world.guys.forEach((g) => { g.blast = Math.min(16, g.blast + 9); }),
  slow: () => { slow = !slow; buttons(); },
  xray: () => { xray = !xray; fabricUniforms.uXray.value = xray ? 1 : 0; buttons(); if (xray) toast('Dark blue: low pressure. Yellow: high.'); },
  reset: () => { build(); setCamera(camAt); },
  camera: () => setCamera((camAt + 1) % CAMERAS.length),
  mute: () => { S.sound.mute = !S.sound.mute; save(); settingsUI(); toast(S.sound.mute ? 'Sound off' : 'Sound on'); },
  full: () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => toast('Fullscreen isn’t available here')); },
  hide: () => { const h = !$('ui').hidden; $('ui').hidden = h; $('b-show').hidden = !h; },
};
function buttons() {
  $('b-fan').textContent = power ? 'Fan off' : 'Fan on';
  $('b-slow').setAttribute('aria-pressed', slow); $('b-xray').setAttribute('aria-pressed', xray); $('b-panel').setAttribute('aria-pressed', !$('panel').hidden);
}
for (const [id, a] of [['gust', 'gust'], ['slow', 'slow'], ['xray', 'xray'], ['reset', 'reset']]) $('b-' + id).onclick = ACT[a];
$('b-fan').onclick = () => { if (!S.fanHold) ACT.fan(); };
$('b-fan').onpointerdown = (e) => { if (S.fanHold) { try { e.target.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } setFan(false); } };
$('b-fan').onpointerup = $('b-fan').onpointercancel = () => { if (S.fanHold) setFan(true); };
$('b-show').onclick = ACT.hide;
$('b-panel').onclick = $('panel-close').onclick = () => { $('panel').hidden = !$('panel').hidden; if (innerWidth <= 760) $('hint').style.opacity = 0; buttons(); };
$('b-settings').onclick = () => { settingsUI(); $('settings').showModal(); };
$('settings-close').onclick = () => $('settings').close();
$('settings').onclick = (e) => { if (e.target === $('settings')) $('settings').close(); };

// ---- control widgets
function slider(host, label, min, max, step, get, set, fmt, done) {
  const l = document.createElement('label'); l.className = 'slider'; const s = document.createElement('span'), o = document.createElement('output'), i = document.createElement('input');
  s.textContent = label; i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = get(); o.textContent = fmt(+i.value); l.append(s, o, i); host.append(l);
  i.oninput = () => { set(+i.value); o.textContent = fmt(+i.value); save(); }; if (done) i.onchange = done;
}
function chips(host, names, on, pick) { host.replaceChildren(...names.map((n) => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', String(n) === String(on)); b.onclick = () => pick(n); return b; })); }
function swatches(host, on, pick) { host.replaceChildren(...Object.entries(COLORS).map(([n, c]) => { const b = document.createElement('button'); b.style.setProperty('--c', c); b.setAttribute('aria-label', n); b.title = n; b.setAttribute('aria-pressed', n === on); b.onclick = () => pick(n); return b; })); }
const live = (k) => (v) => { S.params[k] = v; world.guys.forEach((g) => { g.params[k] = v; }); };
const pct = (v) => Math.round(v * 100) + '%';
function panelUI() {
  for (const id of ['s-air', 's-body', 's-weather']) $(id).replaceChildren();
  const p = S.params, add = (h, l, k, a, b, st, f, rebuild) => slider($(h), l, a, b, st, () => p[k], rebuild ? (v) => { p[k] = v; } : live(k), f, rebuild && build);
  add('s-air', 'Fan power', 'fan', 0.2, 1.6, 0.05, pct); add('s-air', 'Vents in head and hands', 'vent', 0, 1, 0.05, (v) => (v < 0.2 ? 'Nearly shut' : v > 0.8 ? 'Wide open' : pct(v)));
  add('s-body', 'Height', 'height', 3, 8, 0.1, (v) => `${v.toFixed(1)} m (${Math.round(v * 3.281)} ft)`, true); add('s-body', 'Width', 'radius', 0.16, 0.4, 0.01, (v) => `${Math.round(v * 200)} cm`, true);
  add('s-body', 'Fabric weight', 'fabric', 0.03, 0.2, 0.005, (v) => `${Math.round(v * 1000)} g/m²`);
  add('s-weather', 'Wind', 'wind', 0, 14, 0.2, (v) => `${v.toFixed(1)} m/s (${Math.round(v * 2.237)} mph)`); add('s-weather', 'Gustiness', 'gust', 0, 1, 0.05, pct);
  add('s-weather', 'Wind direction', 'windDir', 0, 6.28, 0.05, (v) => ['from the left', 'from behind', 'from the right', 'from the front'][Math.round(v / (Math.PI / 2)) % 4]);
  chips($('presets'), Object.keys(PRESETS), Object.keys(PRESETS).find((n) => { const q = { ...DEFAULTS, ...PRESETS[n] }; return Object.keys(q).every((k) => Math.abs(q[k] - p[k]) < 1e-6); }), (n) => { S.params = { ...DEFAULTS, ...PRESETS[n] }; build(); save(); panelUI(); });
  const look = (k) => (n) => { S.look[k] = n; views.forEach((v, i) => v.paint(lookOf(i))); save(); panelUI(); };
  swatches($('colors'), S.look.color, look('color')); swatches($('trims'), S.look.trim, look('trim')); chips($('faces'), FACES, S.look.face, look('face'));
  chips($('counts'), [1, 2, 3], S.count, (n) => { S.count = n; build(); save(); panelUI(); }); chips($('times'), Object.keys(TIMES), S.time, (n) => { S.time = n; lot.setTime(n); save(); panelUI(); });
}
const keyName = (c) => c.replace(/^Key|^Digit/, '').replace(/^Arrow/, '') || c;
let listening = null;
function settingsUI() {
  const line = (host, label, small, ...els) => { const d = document.createElement('div'); d.className = 'line'; const s = document.createElement('span'); s.textContent = label; if (small) { const m = document.createElement('small'); m.textContent = small; s.append(m); } d.append(s, ...els); host.append(d); };
  const btn = (t, on, fn) => { const b = document.createElement('button'); b.textContent = t; if (on !== null) b.setAttribute('aria-pressed', on); b.onclick = fn; return b; };
  const group = (names, on, pick) => { const d = document.createElement('div'); d.className = 'chips'; chips(d, names, on, pick); return d; };
  const snd = $('s-sound'), dis = $('s-display'), keys = $('s-keys'); [snd, dis, keys].forEach((e) => e.replaceChildren());
  for (const [k, l] of [['master', 'Everything'], ['fan', 'Fan and rushing air'], ['fabric', 'Flapping fabric'], ['wind', 'Wind']]) slider(snd, l, 0, 1, 0.05, () => S.sound[k], (v) => { S.sound[k] = v; }, pct);
  line(snd, S.sound.mute ? 'Sound is off' : 'Sound is on', '', btn(S.sound.mute ? 'Unmute' : 'Mute', null, () => { S.sound.mute = !S.sound.mute; save(); settingsUI(); }));
  line(dis, 'Quality', S.quality === 'Auto' ? `Auto picks what runs smoothly (now ${autoDetail})` : 'Cloth detail and sharpness', group(['Auto', 'High', 'Medium', 'Low'], S.quality, (q) => { S.quality = q; save(); resize(); build(); settingsUI(); }));
  line(dis, 'Interface size', '', group(['80%', '100%', '120%', '140%'], pct(S.size), (n) => { S.size = parseInt(n, 10) / 100; document.documentElement.style.setProperty('--s', S.size); save(); settingsUI(); }));
  line(dis, 'Fullscreen', '', btn(document.fullscreenElement ? 'Leave' : 'Go fullscreen', null, ACT.full));
  line(keys, 'Fan button and key', '', group(['Press to switch', 'Hold to cut'], S.fanHold ? 'Hold to cut' : 'Press to switch', (n) => { S.fanHold = n[0] === 'H'; setFan(true); save(); settingsUI(); }));
  for (const [k, [l]] of Object.entries(KEYS)) { const b = btn(listening === k ? 'Press a key' : keyName(S.keys[k]), listening === k, () => { listening = k; settingsUI(); }); b.classList.add('key'); b.setAttribute('aria-label', `${l}: ${keyName(S.keys[k])}. Change`); line(keys, l, '', b); }
}
$('log').append(...VERSIONS.flatMap((v) => { const b = document.createElement('b'), u = document.createElement('ul'); b.textContent = `${v.v}, ${v.date}`; u.append(...v.notes.map((n) => { const l = document.createElement('li'); l.textContent = n; return l; })); return [b, u]; }));
$('reset-all').onclick = () => { S = FRESH(); sound.vol = S.sound; save(); applyAll(); settingsUI(); toast('Settings reset'); };
$('settings').addEventListener('close', () => { listening = null; });

addEventListener('keydown', (e) => {
  if (listening) {
    e.preventDefault(); e.stopPropagation();
    if (e.code !== 'Escape') { const other = Object.keys(S.keys).find((k) => S.keys[k] === e.code); if (other && other !== listening) S.keys[other] = S.keys[listening]; S.keys[listening] = e.code; save(); }
    listening = null; settingsUI(); return;
  }
  if ($('settings').open || e.metaKey || e.ctrlKey || e.altKey) return;
  const a = Object.keys(S.keys).find((k) => S.keys[k] === e.code); if (!a) return;
  if (e.target.matches?.('input') || (e.target.matches?.('button') && e.code === 'Enter')) { if (e.code.startsWith('Arrow') || e.code === 'Enter') return; }
  e.preventDefault(); if (e.repeat) return; sound.start();
  if (a === 'fan' && S.fanHold) setFan(false); else ACT[a]();
}, true);
addEventListener('keyup', (e) => { if (e.code === S.keys.fan) { if (!$('settings').open) e.preventDefault(); if (S.fanHold && !power) setFan(true); } }, true);
addEventListener('pointerdown', () => sound.start(), true);
document.addEventListener('visibilitychange', () => { sound.pause(document.hidden); if (S.fanHold && !power) setFan(true); });

// ---- grabbing and poking
const ray = new T.Raycaster(), mouse = new T.Vector2(), plane = new T.Plane(), hitP = new T.Vector3(); let held = null, hintT = 0;
function aim(e) { mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(mouse, camera); }
function pick(e) {
  aim(e); let best = null;
  views.forEach((v, i) => { for (const m of v.meshes) { m.mesh.geometry.boundingSphere = null; const h = ray.intersectObject(m.mesh, false)[0]; if (h && (!best || h.distance < best.d)) best = { d: h.distance, p: h.point, g: world.guys[i] }; } });
  if (!best) return null;
  let k = -1, dm = 1e9; const x = best.g.x; for (let i = best.g.tubes[0].N; i < best.g.n; i++) { const d = (x[3 * i] - best.p.x) ** 2 + (x[3 * i + 1] - best.p.y) ** 2 + (x[3 * i + 2] - best.p.z) ** 2; if (d < dm) { dm = d; k = i; } }
  best.k = k; return best;
}
const el = renderer.domElement;
el.addEventListener('pointerdown', (e) => {
  if (held || e.button) return; const h = pick(e); if (!h) return;
  e.stopImmediatePropagation(); try { el.setPointerCapture(e.pointerId); } catch { /* scripted pointer */ }
  plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new T.Vector3()).negate(), h.p);
  held = { ...h, id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; el.classList.add('held');
}, true);
el.addEventListener('pointermove', (e) => {
  if (!held) { if (e.pointerType === 'mouse' && !e.buttons && performance.now() - hintT > 70) { hintT = performance.now(); el.classList.toggle('over', !!pick(e)); } return; }
  if (e.pointerId !== held.id) return; e.stopImmediatePropagation();
  if (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 6) return;
  aim(e); if (!ray.ray.intersectPlane(plane, hitP)) return; hitP.y = Math.max(0.05, hitP.y);
  if (!held.moved) { held.moved = true; held.g.startGrab(held.k, hitP.toArray()); }
  if (held.g.grab) held.g.grab.target = hitP.toArray(); $('hint').style.opacity = 0;
}, true);
const drop = (e) => {
  if (!held || e.pointerId !== held.id) return; e.stopImmediatePropagation(); el.classList.remove('held');
  if (!held.moved && e.type === 'pointerup' && performance.now() - held.t < 500) held.g.push(held.k, ray.ray.direction.toArray(), 11);
  held.g.grab = null; held = null;
};
el.addEventListener('pointerup', drop, true); el.addEventListener('pointercancel', drop, true);

// ---- drawing
function resize() {
  const q = S.quality === 'Auto' ? autoDetail : S.quality.toLowerCase(), size = q === 'low' ? 1024 : 2048;
  renderer.setPixelRatio(Math.min(devicePixelRatio, q === 'low' ? 1.25 : 2)); renderer.setSize(innerWidth, innerHeight, false);
  const sh = lot.sun.shadow; if (sh.mapSize.x !== size) { sh.mapSize.set(size, size); sh.map?.dispose(); sh.map = null; }
  camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 0.8 ? 50 : 38; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
const tr = $('trace').getContext('2d'), hist = []; let histT = 0;
function gauges(dt) {
  const s = world.guys[0].stats(); histT += dt; if (histT < 0.05) return; histT = 0;
  hist.push([Math.max(0, s.pressure), s.tip]); if (hist.length > 160) hist.shift();
  if (hist.length % 3 === 0 || hist.length === 160) { const n = hist.slice(-5); $('g-p').textContent = Math.round(n.reduce((a, b) => a + b[0], 0) / n.length); $('g-q').textContent = Math.max(0, s.flow).toFixed(1); $('g-h').textContent = s.tip.toFixed(1); }
  const w = 440, h = 88; tr.clearRect(0, 0, w, h); const top = S.params.height + 1;
  for (const [i, max, c] of [[0, 700, 'rgba(255,255,255,.45)'], [1, top, '#f4c21b']]) { tr.strokeStyle = c; tr.lineWidth = i ? 3.5 : 2; tr.beginPath(); hist.forEach((p, k) => tr.lineTo(k / 159 * w, h - 4 - Math.min(1, p[i] / max) * (h - 8))); tr.stroke(); }
}
let last = performance.now(), clock = 0, cost = 0, frames = 0; const W = [0, 0, 0];
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000), speed = slow ? 0.2 : 1; last = now;
  const t0 = performance.now(), sim = dt * speed;
  world.advance(sim, 1 / 30); clock += sim;
  for (const g of world.guys) if (!Number.isFinite(g.x[3 * g.n - 1] + g.tubes[0].Q[0])) { build(); break; } // never leave a broken guy on screen
  views.forEach((v) => v.update(sim));
  const g = world.guys[0]; g.windAt(5, W); lot.update(clock, W); gauges(sim);
  sound.update({ spin: g.spin, fan: g.params.fan, flow: g.tubes[0].Q[0], snap: Math.max(...world.guys.map((q) => q.snap)), wind: Math.hypot(W[0], W[2]), speed: slow ? 0.35 : 1 });
  reframe(dt); controls.update(); renderer.render(scene, camera);
  // Auto quality: judge by how long frames really take, after a settling second
  if (S.quality === 'Auto' && !document.hidden && !slow && dt < 0.1) {
    cost += Math.max(performance.now() - t0, (dt * 1000) * 0.62); if (++frames === 90) { const avg = cost / 90; frames = cost = 0; if (avg > 13.5 && autoDetail !== 'low' && clock > 2.5) { autoDetail = autoDetail === 'high' ? 'medium' : 'low'; resize(); build(); } }
  }
}
function applyAll() { document.documentElement.style.setProperty('--s', S.size); slow = xray = false; fabricUniforms.uXray.value = 0; power = true; lot.setTime(S.time); resize(); build(); panelUI(); buttons(); }
if (innerWidth <= 760) $('panel').hidden = true;
if (matchMedia('(pointer: coarse)').matches) { autoDetail = 'medium'; $('hint').textContent = 'Drag the tube guy to pull him around. Tap to poke. Drag the background to look around.'; }
applyAll(); setCamera(0); setTimeout(() => { $('hint').style.opacity = 0; }, 9000); requestAnimationFrame(frame);
window.tubeguy = { world, views, camera, controls, lot, setCamera, get state() { return S; } }; // for tests
