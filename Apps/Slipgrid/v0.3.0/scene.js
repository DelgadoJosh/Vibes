// What's on the globe, with undo, and packing for storage and share links. Pure: no DOM.
import { MAX_BETA, MAX_PHI, beta, clampPhi, legalCorner, unboost } from './physics.js';

export const R_MIN = 3, R_MAX = 14, MOST = 24, NAME_MAX = 40, NOTE_MAX = 200;
const NAMES = { event: '', flash: 'Flash ', path: 'Traveler ', ruler: 'Ruler ' };
const ICONS = ['boat', 'barrel', 'gate', 'person'];
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const fmt = (n, d = 2) => { const s = Math.abs(n).toFixed(d); return (n < 0 && +s !== 0 ? '−' : '') + s; };

export class Scene {
  constructor(items = [], card) { this.items = tidy(items); this.card = tidyCard(card); this.past = []; this.future = []; } // card: the scenario's name and note
  get(id) { return this.items.find((i) => i.id === id); }
  mark(card) { this.past.push({ items: clone(this.items), card }); if (this.past.length > 80) this.past.shift(); this.future = []; }
  undo() { return this.swap(this.past, this.future); }
  redo() { return this.swap(this.future, this.past); }
  swap(from, to) { // the card only comes along when the step replaced the whole setup, so undoing a move never loses typing
    if (!from.length) return false; const s = from.pop(); to.push({ items: this.items, card: s.card && this.card }); this.items = s.items; if (s.card) this.card = s.card; return true;
  }
  unmark() { this.past.pop(); } // a drag that changed nothing
  name(type) {
    const used = new Set(this.items.map((i) => i.name));
    for (let n = 0; ; n++) { const s = type === 'event' ? String.fromCharCode(65 + (n % 26)) + (n >= 26 ? Math.floor(n / 26) : '') : NAMES[type] + (n + 1); if (!used.has(s)) return s; }
  }
  add(type, props) {
    if (this.items.length >= MOST) return null;
    this.mark(); const id = 1 + Math.max(0, ...this.items.map((i) => i.id));
    const kin = this.items.filter((i) => i.type === type).map((i) => i.c); let c = 0; while (kin.includes(c) && c < 5) c++;
    const it = { id, type, name: this.name(type), c: c % 5, ...props }; this.items.push(it); return it;
  }
  remove(id) { if (!this.get(id)) return; this.mark(); this.items = this.items.filter((i) => i.id !== id); }
  replace(items, card) { this.mark(this.card); this.items = tidy(items); this.card = tidyCard(card); }
  addTurn(id) { // put a corner in the longest leg, nudged sideways so it shows
    const it = this.get(id); if (!it || it.type !== 'path' || it.pts.length > 7) return false;
    let k = 1; for (let i = 1; i < it.pts.length; i++) if (it.pts[i].t - it.pts[i - 1].t > it.pts[k].t - it.pts[k - 1].t) k = i;
    const a = it.pts[k - 1], b = it.pts[k]; if (b.t - a.t < 1) return false;
    this.mark(); const pts = [...it.pts.slice(0, k), { x: (a.x + b.x) / 2, t: (a.t + b.t) / 2 }, ...it.pts.slice(k)];
    pts[k] = legalCorner(pts, k, { x: pts[k].x + 1, t: pts[k].t }); it.pts = pts; return true;
  }
}
// A new traveler or ruler starts out at rest in the view it was made in.
export function newPath(at, phi, seconds = 4) { const d = unboost({ x: 0, t: seconds }, phi); return { pts: [{ ...at }, { x: at.x + d.x, t: at.t + d.t }] }; }
export const newRuler = (at, phi, len = 3) => ({ x: at.x, t: at.t, phi, len });

// ---- reading untrusted data (old saves, links): keep what makes sense, drop the rest
const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const point = (p) => (p && typeof p === 'object' && Number.isFinite(p.x) && Number.isFinite(p.t) ? { x: num(p.x, -99, 99, 0), t: num(p.t, -99, 99, 0) } : null);
export function tidy(items) {
  const out = []; if (!Array.isArray(items)) return out;
  for (const i of items.slice(0, MOST)) {
    if (!i || typeof i !== 'object' || !(i.type in NAMES)) continue;
    const it = { id: out.length + 1, type: i.type, name: String(i.name ?? '').slice(0, 18) || '?', c: num(i.c, 0, 4, 0) | 0 };
    if (ICONS.includes(i.icon)) it.icon = i.icon; if (i.where === 'strip' || i.where === 'glass') it.where = i.where; // how the canal strip draws it, and whether it's kept off one of the two views
    if (i.type === 'path') {
      const pts = Array.isArray(i.pts) ? i.pts.slice(0, 8).map(point) : []; if (pts.length < 2 || pts.includes(null)) continue;
      if (pts.some((p, k) => k && !(p.t - pts[k - 1].t > 0.01 && Math.abs(p.x - pts[k - 1].x) <= (MAX_BETA + 1e-6) * (p.t - pts[k - 1].t)))) continue;
      it.pts = pts;
    } else {
      const p = point(i); if (!p) continue; Object.assign(it, p);
      if (i.type === 'ruler') { it.phi = num(i.phi, -MAX_PHI, MAX_PHI, 0); it.len = num(i.len, 0.5, 20, 3); }
    }
    out.push(it);
  }
  return out;
}
export const tidyCard = (c) => { const s = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : ''); return { name: s(c?.name, NAME_MAX), note: s(c?.note, NOTE_MAX) }; };
export const tidyView = (v) => ({ phi: clampPhi(num(v?.phi, -9, 9, 0)), R: num(v?.R, R_MIN, R_MAX, 6), now: num(v?.now, -R_MAX, R_MAX, 0) });

const round = (n) => Math.round(n * 1e6) / 1e6, TYPES = ['event', 'flash', 'path', 'ruler'];
export function pack(items, view, card = {}) { // compact text for a link. Parts after the fifth are newer; older versions ignore them
  const o = [1, round(view.phi), round(view.R), round(view.now), items.map((i) => [TYPES.indexOf(i.type), i.name, i.c, ...(i.type === 'path' ? i.pts.flatMap((p) => [round(p.x), round(p.t)]) : [round(i.x), round(i.t), ...(i.type === 'ruler' ? [round(i.phi), round(i.len)] : [])])])];
  const looks = items.map((i) => [i.icon || 0, i.where || 0]), marked = looks.some(([a, b]) => a || b); if (card.name || card.note || marked) o.push(card.name || '', card.note || ''); if (marked) o.push(looks);
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unpack(text) {
  try {
    if (text.length > 20000) return null;
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))); if (!Array.isArray(o) || o[0] !== 1 || !Array.isArray(o[4])) return null;
    const raw = o[4].map((q, at) => { if (!Array.isArray(q)) return null; const [k, name, c, ...n] = q, type = TYPES[k], [icon, where] = Array.isArray(o[7]?.[at]) ? o[7][at] : []; return type === 'path' ? { type, name, c, icon, where, pts: Array.from({ length: Math.floor(n.length / 2) }, (_, i) => ({ x: n[2 * i], t: n[2 * i + 1] })) } : { type, name, c, icon, where, x: n[0], t: n[1], phi: n[2], len: n[3] }; }), items = tidy(raw);
    return { items, dropped: raw.length - items.length, view: tidyView({ phi: o[1], R: o[2], now: o[3] }), card: tidyCard({ name: o[5], note: o[6] }) };
  } catch { return null; }
}
// A scenario file: plain JSON, so it can be read or edited by hand.
export const toFile = (items, view, card) => JSON.stringify({ app: 'slipgrid', format: 1, ...tidyCard(card), view: { phi: round(view.phi), R: round(view.R), now: round(view.now) }, items: items.map(({ id, ...i }) => i) }, null, 2) + '\n';
// Whatever someone opened, dropped or pasted, a link or a file's text: a setup, or { error: 'bad' | 'newer' }.
export function readShared(text) {
  const bad = { error: 'bad' }, link = text.match(/#s=([\w-]+)/); if (link && !text.trim().startsWith('{')) return unpack(link[1]) || bad;
  let o; try { o = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return bad; }
  if (o?.app !== 'slipgrid' || !Array.isArray(o.items)) return bad; if (o.format > 1) return { error: 'newer' };
  const items = tidy(o.items); if (!items.length && o.items.length) return bad;
  return { items, dropped: o.items.length - items.length, view: tidyView(o.view), card: tidyCard(o) };
}
export const speedWords = (phi) => { const b = beta(phi); return Math.abs(b) < 0.005 ? 'at rest' : `${fmt(Math.abs(b))}c to the ${b > 0 ? 'right' : 'left'}`; };
