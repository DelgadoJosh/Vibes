import * as T from './lib/three.bundle.js';
import { loadHorse } from './horse.js';
import { Motion, GAITS, gaitName } from './motion.js';
import { Brain, FIELD } from './brain.js';
import { Paddock, TIMES } from './scene.js';
import { COATS, FACES } from './coat.js';
import { BONES, IDX, headPt } from './rig.js';
import { Sound } from './audio.js';
import { VERSIONS } from './versions.js';

const $ = (id) => document.getElementById(id), KEY = 'horsepaddock-v1', SOCKS = ['None', 'One', 'Two', 'Four'], coarse = matchMedia('(pointer: coarse)').matches;
const KEYS = { faster: ['Go, or go faster', 'KeyW'], slower: ['Slower', 'KeyS'], left: ['Turn left', 'KeyA'], right: ['Turn right', 'KeyD'], stop: ['Stop', 'Space'], carrot: ['Drop a carrot', 'KeyX'], graze: ['Graze', 'KeyG'], rear: ['Rear', 'KeyR'], whinny: ['Whinny', 'KeyH'], camera: ['Next view', 'KeyC'], slow: ['Slow-mo', 'KeyT'], mute: ['Mute', 'KeyM'], full: ['Fullscreen', 'KeyF'], hide: ['Hide everything on screen', 'KeyU'] };
const ARROWS = { ArrowUp: 'faster', ArrowDown: 'slower', ArrowLeft: 'left', ArrowRight: 'right' };
const FRESH = () => ({ look: { coat: 'Bay', face: 'Star', socks: 1 }, time: 'Morning', sound: { master: 0.7, horse: 0.8, hooves: 0.8, field: 0.5, mute: false }, quality: 'Auto', size: 1, hold: false, keys: Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, v[1]])) });
let S = FRESH();
try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in S) if (k in o && o[k] !== null && typeof o[k] === typeof S[k]) { if (typeof S[k] === 'object') { for (const q in S[k]) if (typeof o[k][q] === typeof S[k][q]) S[k][q] = o[k][q]; } else S[k] = o[k]; } } catch { /* damaged or blocked storage: use defaults */ }
if (!COATS[S.look.coat]) S.look.coat = 'Bay'; if (!FACES.includes(S.look.face)) S.look.face = 'Star'; S.look.socks = Math.min(3, Math.max(0, S.look.socks | 0)); if (!TIMES[S.time]) S.time = 'Morning'; if (!['Auto', 'High', 'Medium', 'Low'].includes(S.quality)) S.quality = 'Auto'; if (!(S.size >= 0.8 && S.size <= 1.4)) S.size = 1; for (const k of ['master', 'horse', 'hooves', 'field']) S.sound[k] = Math.min(1, Math.max(0, S.sound[k]));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private window */ } };
const fail = (m) => { $('load').classList.remove('done'); $('load').firstElementChild.textContent = m; };

let renderer; const canvas = $('view');
try { const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance', stencil: false }); if (!gl) throw new Error('no WebGL'); renderer = new T.WebGLRenderer({ canvas, context: gl }); }
catch (e) { fail('This needs WebGL 2, and the browser couldn’t start it. Try turning on hardware acceleration, or use another browser.'); throw e; }
T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( ?vec3 color ?\) ?\{ ?return color; ?\}/, 'vec3 CustomToneMapping( vec3 color ) { vec3 c = pow(clamp(AgXToneMapping(color), 0., 1.), vec3(1.22)); return max(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.16), 0.); }');
renderer.toneMapping = T.CustomToneMapping; // AgX with some of its contrast and colour put back
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('The graphics card dropped the page. Reload to bring the horse back.'); });
const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, 0.08, 1200), controls = new T.OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, minDistance: 1.1, maxDistance: 22, maxPolarAngle: 1.62, enablePan: false, rotateSpeed: 0.75 });

let horse; try { horse = await loadHorse(); } catch (e) { fail('The horse didn’t load. Check the connection and reload.'); throw e; }
const field = new Paddock(scene, renderer), m = new Motion(horse.b), brain = new Brain(m), sound = new Sound(); sound.vol = S.sound; scene.add(horse.group, horse.hair.mesh); m.yaw = -0.35;

// ---- views, from the horse's own side: [camera, target] with +x ahead and +z its right
const VIEWS = [['Three-quarter', [5.3, 1.75, 4.7], [0.25, 1.12, 0]], ['Side', [0.25, 1.35, 7.4], [0.25, 1.1, 0]], ['Portrait', [2.75, 1.95, 1.75], [1.15, 1.7, 0]], ['Behind', [-5.6, 2.3, 2.2], [0.3, 1.2, 0]], ['Hooves', [2.4, 0.32, 3.9], [0, 0.75, 0]]]; let viewAt = 0; const last = new T.Vector3();
function setView(i) { viewAt = i; const [, p, t] = VIEWS[i], k = camera.aspect < 0.8 ? (i === 2 ? 1.15 : 1.5) : 1, w = (a) => { const [x, z] = m.world(a[0], a[2]); return new T.Vector3(x, a[1], z); }; controls.target.copy(w(t)); camera.position.copy(w(p)).sub(controls.target).multiplyScalar(k).add(controls.target); if (camera.position.y < 0.2) camera.position.y = 0.2; controls.update(); last.set(m.x, 0, m.z); }

// ---- things in the grass: carrots, and a ring where it's been sent
const carrotGeo = new T.CylinderGeometry(0.021, 0.003, 0.17, 12, 6); { const p = carrotGeo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.09 * Math.sin(p.getY(i) * 210); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } carrotGeo.computeVertexNormals(); }
const carrotMat = new T.MeshStandardMaterial({ color: '#d9640f', roughness: 0.6 }), topMat = new T.MeshStandardMaterial({ color: '#4b7a22', roughness: 0.8, side: T.DoubleSide }), leafGeo = new T.CylinderGeometry(0.0022, 0.0015, 0.13, 5), shown = new Map();
function carrotMesh(c) { const g = new T.Group(), b = new T.Mesh(carrotGeo, carrotMat); g.add(b); for (let i = 0; i < 7; i++) { const l = new T.Mesh(leafGeo, topMat); l.position.y = 0.135; l.rotation.set((Math.random() - 0.5) * 0.9, 0, (Math.random() - 0.5) * 0.9); l.position.x = -l.rotation.z * 0.06; l.position.z = l.rotation.x * 0.06; g.add(l); } g.traverse((o) => { o.castShadow = true; }); g.rotation.set(Math.PI / 2 - 0.12, 0, Math.random() * 6); g.position.set(c.x, 0.075, c.z); scene.add(g); return g; }
const ring = new T.Mesh(new T.RingGeometry(0.2, 0.235, 48), new T.MeshBasicMaterial({ color: '#fff6d8', transparent: true, depthWrite: false, fog: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.09; ring.visible = false; ring.renderOrder = 6; scene.add(ring); let ringT = 0;

// ---- actions
let toastT; const toast = (t) => { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 1700); };
let slow = false, placing = false; const hintOff = () => { $('hint').style.opacity = 0; };
function setPlacing(p) { placing = p; canvas.classList.toggle('carrot', p); if (p) { $('hint').textContent = `${coarse ? 'Tap' : 'Click'} the grass to put a carrot down.`; $('hint').style.opacity = 1; } else hintOff(); buttons(); }
function dropCarrot(x, z) { const c = brain.carrot(x, z); shown.set(c, carrotMesh(c)); setPlacing(false); }
const ACT = {
  faster: () => brain.faster(1), slower: () => brain.faster(-1), stop: () => brain.setGait('Stand'), carrot: () => setPlacing(!placing), graze: () => brain.graze(), rear: () => brain.rear(), whinny: () => brain.whinny(),
  camera: () => { setView((viewAt + 1) % VIEWS.length); toast(VIEWS[viewAt][0]); }, slow: () => { slow = !slow; buttons(); }, mute: () => { S.sound.mute = !S.sound.mute; save(); settingsUI(); toast(S.sound.mute ? 'Sound off' : 'Sound on'); },
  full: () => { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => toast('Fullscreen isn’t available here')); else toast('Fullscreen isn’t available here'); }, hide: () => { const h = !$('ui').hidden; $('ui').hidden = h; $('b-show').hidden = !h; },
};
const chips = (host, names, on, pick) => host.replaceChildren(...names.map((n) => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', n === on); b.onclick = () => pick(n); return b; }));
let drawn = ''; function buttons() { const k = [brain.gait, slow, placing, brain.wantGraze, $('panel').hidden].join(); if (k === drawn) return; drawn = k; [...$('gaits').children].forEach((b) => b.setAttribute('aria-pressed', b.textContent === brain.gait)); for (const [id, v] of [['slow', slow], ['carrot', placing], ['graze', brain.wantGraze && !brain.eating], ['panel', !$('panel').hidden]]) $('b-' + id).setAttribute('aria-pressed', v); }
chips($('gaits'), Object.keys(GAITS), brain.gait, (n) => { setPlacing(false); brain.setGait(n); }); for (const a of ['carrot', 'graze', 'rear', 'whinny', 'camera', 'slow']) $('b-' + a).onclick = ACT[a];
$('b-show').onclick = ACT.hide; $('b-panel').onclick = $('panel-close').onclick = () => { $('panel').hidden = !$('panel').hidden; buttons(); resize(); }; $('b-settings').onclick = () => { settingsUI(); $('settings').showModal(); }; $('settings-close').onclick = () => $('settings').close(); $('settings').onclick = (e) => { if (e.target === $('settings')) $('settings').close(); };

function lookUI() {
  $('coats').replaceChildren(...Object.entries(COATS).map(([n, c]) => { const b = document.createElement('button'), i = document.createElement('i'); i.style.setProperty('--c', c.swatch); b.append(i, n); b.setAttribute('aria-pressed', n === S.look.coat); b.onclick = () => { S.look.coat = n; paint(); }; return b; }));
  chips($('faces'), FACES, S.look.face, (n) => { S.look.face = n; paint(); }); chips($('socks'), SOCKS, SOCKS[S.look.socks], (n) => { S.look.socks = SOCKS.indexOf(n); paint(); }); chips($('times'), Object.keys(TIMES), S.time, (n) => { S.time = n; field.setTime(n); save(); lookUI(); });
}
function paint() { horse.paint(S.look); save(); lookUI(); }
const keyName = (c) => c.replace(/^Key|^Digit/, '').replace(/^Arrow/, '') || c, pct = (v) => Math.round(v * 100) + '%'; let listening = null;
function settingsUI() {
  const line = (host, label, small, ...els) => { const d = document.createElement('div'); d.className = 'line'; const s = document.createElement('span'); s.textContent = label; if (small) { const q = document.createElement('small'); q.textContent = small; s.append(q); } d.append(s, ...els); host.append(d); }, btn = (t, on, fn) => { const b = document.createElement('button'); b.textContent = t; if (on !== null) b.setAttribute('aria-pressed', on); b.onclick = fn; return b; }, group = (n, on, pick) => { const d = document.createElement('div'); d.className = 'chips'; chips(d, n, on, pick); return d; };
  const snd = $('s-sound'), dis = $('s-display'), keys = $('s-keys'); [snd, dis, keys].forEach((e) => e.replaceChildren());
  for (const [k, l] of [['master', 'Everything'], ['horse', 'The horse'], ['hooves', 'Hoofbeats'], ['field', 'Wind and birds']]) { const w = document.createElement('label'), s = document.createElement('span'), o = document.createElement('output'), i = document.createElement('input'); w.className = 'slider'; s.textContent = l; Object.assign(i, { type: 'range', min: 0, max: 1, step: 0.05 }); i.value = S.sound[k]; o.textContent = pct(S.sound[k]); i.oninput = () => { S.sound[k] = +i.value; o.textContent = pct(+i.value); save(); }; w.append(s, o, i); snd.append(w); }
  line(snd, S.sound.mute ? 'Sound is off' : 'Sound is on', '', btn(S.sound.mute ? 'Unmute' : 'Mute', null, () => { S.sound.mute = !S.sound.mute; save(); settingsUI(); }));
  line(dis, 'Quality', S.quality === 'Auto' ? `Now ${auto}` : 'Grass, shadows and sharpness', group(['Auto', 'High', 'Medium', 'Low'], S.quality, (q) => { S.quality = q; save(); resize(); settingsUI(); }));
  line(dis, 'Interface size', '', group(['80%', '100%', '120%', '140%'], pct(S.size), (n) => { S.size = parseInt(n, 10) / 100; document.documentElement.style.setProperty('--s', S.size); save(); settingsUI(); })); line(dis, 'Fullscreen', '', btn(document.fullscreenElement ? 'Leave' : 'Go fullscreen', null, ACT.full));
  line(keys, 'Go key', S.hold ? 'Walks while held, stops when let go' : 'Each press goes up a gait', group(['Press', 'Hold'], S.hold ? 'Hold' : 'Press', (n) => { S.hold = n === 'Hold'; save(); settingsUI(); }));
  for (const [k, [l]] of Object.entries(KEYS)) { const b = btn(listening === k ? 'Press a key' : keyName(S.keys[k]), listening === k, () => { listening = k; settingsUI(); }); b.classList.add('key'); b.setAttribute('aria-label', `${l}: ${keyName(S.keys[k])}. Change`); line(keys, l, '', b); if (listening === k) queueMicrotask(() => b.focus()); }
  const p = document.createElement('p'); p.style.cssText = 'font-size:13px;color:var(--dim);margin:6px 0'; p.textContent = 'The arrow keys always steer too.'; keys.append(p);
}
$('log').append(...VERSIONS.flatMap((v) => { const b = document.createElement('b'), u = document.createElement('ul'); b.textContent = `${v.v}, ${v.date}`; u.append(...v.notes.map((n) => { const l = document.createElement('li'); l.textContent = n; return l; })); return [b, u]; }));
$('reset-all').onclick = () => { S = FRESH(); sound.vol = S.sound; save(); applyAll(); settingsUI(); toast('Settings reset'); }; $('settings').addEventListener('close', () => { listening = null; });

addEventListener('click', (e) => { if (e.detail && e.target.closest?.('#ui')) document.activeElement?.blur(); }); // so Space means Stop after a mouse click, not that button again
const held = new Set(); const steer = () => { brain.steer = (held.has('left') ? 1 : 0) - (held.has('right') ? 1 : 0); };
addEventListener('keydown', (e) => {
  if (listening) { e.preventDefault(); e.stopPropagation(); if (e.code !== 'Escape' && e.code) { const o = Object.keys(S.keys).find((k) => S.keys[k] === e.code); if (o && o !== listening) S.keys[o] = S.keys[listening]; S.keys[listening] = e.code; save(); } listening = null; settingsUI(); return; }
  if ($('settings').open || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape' && placing) { setPlacing(false); return; }
  const a = Object.keys(S.keys).find((k) => S.keys[k] === e.code) || ARROWS[e.code]; if (!a) return; if (e.target.matches?.('button') && (e.code === 'Space' || e.code === 'Enter')) return; e.preventDefault(); if (e.repeat) return; sound.start(); hintOff();
  if (a === 'left' || a === 'right') { held.add(a); if (brain.gait === 'Stand') brain.setGait('Stand'); steer(); } else if (a === 'faster' && S.hold) { held.add(a); brain.setGait('Walk'); } else ACT[a]();
}, true);
addEventListener('keyup', (e) => { const a = Object.keys(S.keys).find((k) => S.keys[k] === e.code) || ARROWS[e.code]; if (!held.delete(a)) return; steer(); if (a === 'faster') brain.setGait('Stand'); }, true);
const letGo = () => { if (held.has('faster')) brain.setGait('Stand'); held.clear(); steer(); }; addEventListener('blur', letGo); addEventListener('pointerdown', () => sound.start(), true); addEventListener('pointerup', () => sound.start(), true); document.addEventListener('visibilitychange', () => { sound.pause(document.hidden); letGo(); });

// ---- touching the horse: a set of capsules on its bones stands in for the 63,000-point skin
const at = (n) => BONES[IDX[n]].p, CAP = [['barrel', 'thorax', [0.28, 1.2, 0], [0.0, 1.19, 0], 0.31], ['barrel', 'body', [0.0, 1.2, 0], [-0.32, 1.24, 0], 0.295], ['rump', 'pelvis', [-0.36, 1.27, 0], [-0.62, 1.27, 0], 0.285], ['shoulder', 'thorax', [0.5, 1.2, 0], [0.6, 1.14, 0], 0.235], ['neck', 'neck1', [0.52, 1.4, 0], [0.7, 1.54, 0], 0.19], ['neck', 'neck3', [0.76, 1.6, 0], [0.99, 1.82, 0], 0.13], ['face', 'head', headPt(0.05, 0), headPt(0.24, -0.01), 0.105], ['face', 'head', headPt(0.3, 0), headPt(0.44, 0), 0.072], ['muzzle', 'head', headPt(0.5, -0.005), headPt(0.59, -0.01), 0.062]];
for (const [s, z] of [['L', -1], ['R', 1]]) CAP.push(['fore leg', 'rad' + s, at('rad' + s), at('fcan' + s), 0.075], ['fore leg', 'fcan' + s, at('fcan' + s), at('fpas' + s), 0.045], ['fore leg', 'fpas' + s, at('fpas' + s), at('fhoof' + s), 0.06], ['hind leg', 'tib' + s, at('tib' + s), at('hcan' + s), 0.085], ['hind leg', 'hcan' + s, at('hcan' + s), at('hpas' + s), 0.048], ['hind leg', 'hpas' + s, at('hpas' + s), at('hhoof' + s), 0.06], ['rump', 'fem' + s, [-0.5, 1.22, 0.12 * z], [-0.42, 1.04, 0.14 * z], 0.17]);
const CAPS = CAP.map(([zone, bone, a, b, r]) => ({ zone, bone: horse.b[bone], o: at(bone), a: new T.Vector3(...a.map((v, i) => v - at(bone)[i])), b: new T.Vector3(...b.map((v, i) => v - at(bone)[i])), r })), A = new T.Vector3(), B = new T.Vector3(), P1 = new T.Vector3(), P2 = new T.Vector3(), ray = new T.Raycaster(), mouse = new T.Vector2();
const aim = (e) => { const r = canvas.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(mouse, camera); };
function touch() { // nearest capsule the pointer's ray passes through
  let best = null; const O = ray.ray.origin, D = ray.ray.direction;
  for (const c of CAPS) { A.copy(c.a).applyMatrix4(c.bone.matrixWorld); B.copy(c.b).applyMatrix4(c.bone.matrixWorld); const far = P1.copy(O).addScaledVector(D, 60), d2 = ray.ray.distanceSqToSegment(A, B, P1, P2), r = c.r + (coarse ? 0.02 : 0); if (d2 > r * r) continue; const t = P1.distanceTo(O) - Math.sqrt(r * r - d2); if (!best || t < best.t) { const p = new T.Vector3().copy(O).addScaledVector(D, t), q = p.clone().applyMatrix4(c.bone.matrixWorld.clone().invert()); best = { t, p, zone: c.zone, rest: [q.x + c.o[0], q.y + c.o[1], q.z + c.o[2]] }; } }
  return best;
}
const ground = new T.Plane(new T.Vector3(0, 1, 0), 0), onGround = new T.Vector3(); let press = null, hoverT = 0, mouseT = -99; const twitch = horse.coat.userData.U.uTwitchAt.value; let twitchV = 0; const cursor = new T.Vector3();
function stroke(h) { brain.petSide = h.rest[2]; brain.pet(h.zone); if (twitchV < 0.15 && (h.zone === 'barrel' || h.zone === 'shoulder' || h.zone === 'rump')) { twitch.set(...h.rest, 0); twitchV = 1; } cursor.copy(h.p); mouseT = clock; }
canvas.addEventListener('pointerdown', (e) => {
  if (press || e.button) { press = press && { ...press, moved: true }; return; } aim(e); const h = placing ? null : touch(); press = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), pet: !!h, moved: false };
  if (h) { e.stopImmediatePropagation(); try { canvas.setPointerCapture(e.pointerId); } catch { /* scripted pointer */ } stroke(h); canvas.classList.add('held'); hintOff(); }
}, true);
canvas.addEventListener('pointermove', (e) => {
  aim(e); if (press && e.pointerId === press.id) { if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 7) press.moved = true; if (press.pet) { e.stopImmediatePropagation(); const h = touch(); if (h) stroke(h); } return; }
  if (e.pointerType === 'mouse' && !e.buttons) { mouseT = clock; const head = P1.setFromMatrixPosition(horse.b.head.matrixWorld), d = camera.position.distanceTo(head); cursor.copy(ray.ray.origin).addScaledVector(ray.ray.direction, Math.max(1, d * 0.72)); if (performance.now() - hoverT > 60) { hoverT = performance.now(); canvas.classList.toggle('pet', !placing && !!touch()); } }
}, true);
const lift = (e) => {
  if (!press || e.pointerId !== press.id) return; const p = press; press = null; canvas.classList.remove('held'); if (p.pet) { e.stopImmediatePropagation(); return; } if (p.moved || e.type !== 'pointerup' || performance.now() - p.t > 600) return; aim(e); if (!ray.ray.intersectPlane(ground, onGround) || onGround.distanceTo(camera.position) > 160) return;
  if (placing) dropCarrot(onGround.x, onGround.z); else { brain.gait = 'Stand'; brain.goTo(onGround.x, onGround.z); ring.position.set(brain.goal.x, 0.09, brain.goal.z); ringT = 1; hintOff(); }
};
canvas.addEventListener('pointerup', lift, true); canvas.addEventListener('pointercancel', lift, true); canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---- drawing
let auto = coarse ? 'medium' : 'high', clock = 0, prev = performance.now(), cost = 0, frames = 0, glance = null, glanceT = 3; const wind = [1.4, 0, 0.6];
function resize() { const q = S.quality === 'Auto' ? auto : S.quality.toLowerCase(); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, { high: 2, medium: 1.5, low: 1 }[q])); renderer.setSize(innerWidth, innerHeight, false); field.quality(q); camera.aspect = innerWidth / Math.max(1, innerHeight); camera.fov = camera.aspect < 0.8 ? 42 : 32; if (innerWidth <= 640 && !$('panel').hidden) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.26, innerWidth, innerHeight); else camera.clearViewOffset(); /* keep the horse above the Look sheet on a phone */ camera.updateProjectionMatrix(); } addEventListener('resize', resize);
let stateT = 0; function status(dt) { stateT -= dt; if (stateT > 0) return; stateT = 0.2; buttons(); const v = m.v; $('state').textContent = m.rear >= 0 ? 'Rearing' : brain.eating && m.graze > 0.9 ? 'Eating a carrot' : v < 0.15 ? (m.graze > 0.5 ? 'Grazing' : Math.abs(m.turn) > 0.1 ? 'Turning' : 'Standing') : `${gaitName(v)}, ${Math.round(v * 3.6)} km/h (${Math.round(v * 2.237)} mph)`; }
function tick(dt) { // one step of the world
  clock += dt; if (clock - mouseT < 5) m.look = { x: cursor.x, y: cursor.y, z: cursor.z, k: 0.85 }; else { glanceT -= dt; if (glanceT < 0) { glanceT = 2.5 + Math.random() * 6; const a = (Math.random() - 0.5) * 2.2; glance = Math.random() < 0.3 ? null : [6 * Math.cos(a), 1.2 + Math.random() * 0.9, 6 * Math.sin(a)]; } if (glance) { const [x, z] = m.world(glance[0], glance[2]); m.look = { x, y: glance[1], z, k: 0.6 }; } else m.look = null; }
  brain.step(dt); m.step(dt); for (const h of m.hits) { sound.hoof(h.v, h.leg); field.puff(h.x, h.z, h.v); } for (const [e] of brain.events) { if (e === 'ate') continue; sound.play(e); } brain.events.length = 0;
  horse.group.position.set(m.x, 0, m.z); horse.group.rotation.y = m.yaw; horse.group.updateMatrixWorld(true); horse.hair.step(dt, m, wind);
  const U = horse.coat.userData.U; U.uBreath.value = m.breath * (0.0028 + 0.006 * m.excite); twitchV = Math.max(0, twitchV - dt / 0.45); twitch.w = twitchV > 0 ? 0.0035 * twitchV * Math.abs(Math.sin(twitchV * 22)) : 0; for (const [c, g] of shown) { if (!brain.carrots.includes(c)) { scene.remove(g); shown.delete(c); } else g.scale.set(1, Math.max(0.05, c.left), 1); }
}
function frame(now) {
  requestAnimationFrame(frame); const real = Math.min(0.1, Math.max(0, (now - prev) / 1000)); prev = now; const dt = real * (slow ? 0.2 : 1), n = Math.max(1, Math.ceil(dt / (1 / 45))); for (let i = 0; i < n; i++) if (dt > 0) tick(dt / n);
  const dx = m.x - last.x, dz = m.z - last.z; last.set(m.x, 0, m.z); camera.position.x += dx; camera.position.z += dz; controls.target.x += dx; controls.target.z += dz; controls.update(); if (camera.position.y < 0.15) camera.position.y = 0.15;
  if (ringT > 0) { ringT = brain.goal ? Math.max(0.35, ringT - real) : ringT - real * 1.5; ring.visible = ringT > 0; ring.material.opacity = Math.min(1, ringT) * 0.85; ring.scale.setScalar(1 + 0.12 * Math.sin(clock * 4)); }
  field.update(dt, m, camera); sound.update(real, { v: m.v, breath: m.breath, excite: m.excite, slow }); status(real); renderer.render(scene, camera);
  if (S.quality === 'Auto' && !document.hidden && real < 0.1 && clock > 2) { cost += real * 1000; if (++frames === 100) { const a = cost / 100; frames = cost = 0; if (a > 24 && auto !== 'low') { auto = auto === 'high' ? 'medium' : 'low'; resize(); } } }
}
function applyAll() { document.documentElement.style.setProperty('--s', S.size); field.setTime(S.time); paint(); resize(); buttons(); }
$('hint').textContent = coarse ? 'Stroke the horse. Tap the grass to call it over. Drag to look around.' : 'Stroke the horse. Click the grass to call it over. W to go, A and D to steer. Drag to look around.'; setTimeout(() => { if (!placing) hintOff(); }, 11000);
applyAll(); for (let i = 0; i < 90; i++) tick(1 / 60); setView(0); frame(performance.now()); $('load').classList.add('done'); document.body.dataset.ready = '1';
window.paddock = { m, brain, horse, field, camera, controls, renderer, scene, tick, setView, touch, aim, caps: CAPS, get S() { return S; }, get auto() { return auto; } }; // for tests
