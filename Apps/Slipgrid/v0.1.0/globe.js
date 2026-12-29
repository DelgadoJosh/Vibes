// Draws the instrument and answers "what is under this point?". All positions come from physics.js; nothing here is faked.
import * as P from './physics.js';
import { fmt } from './scene.js';

export const PALETTES = {
  Enamel: { items: ['#74c7f7', '#ff9070', '#62d9a9', '#dda6f3', '#f4f1e6'], light: '#ffd467' },
  'Color-blind safe': { items: ['#56b4e9', '#ec7a3c', '#2dbf97', '#e7a3cb', '#ffffff'], light: '#f0e442' },
};
const SERIF = '"Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif', SANS = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const INK = '#0a1428', CREAM = '#f3ecd9', SPREAD = 48 * Math.PI / 180;
const MARKS = [0, 0.3, 0.6, 0.8, 0.9, 0.95];
export const SNAPS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95].flatMap((v) => (v ? [-v, v] : [0])).map(Math.atanh);

export class Globe {
  constructor(canvas) { this.canvas = canvas; this.g = canvas.getContext('2d'); this.R = 6; }
  layout(W, H, k = 1) {
    const dpr = Math.min(3, devicePixelRatio || 1), small = W < 500 || H < 560;
    this.W = W; this.H = H; this.k = k; this.dpr = dpr; this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
    const bz = this.bz = small ? 11 : 18, dial = this.dial = small ? 30 : 36, cr = this.cr = small ? 36 : 48; this.side = W > H * 1.1;
    if (this.side) { this.rad = Math.min((H - 2 * bz - dial - 26) / 2, (W - 2 * bz - 2 * cr - 40) / 2); const all = 2 * (this.rad + bz) + 2 * cr + 24; this.cx = (W - all) / 2 + bz + this.rad; this.cy = (H - 2 * (this.rad + bz) - dial) / 2 + bz + this.rad; this.kx = this.cx + this.rad + bz + 24 + cr; this.ky = H - cr - 12; }
    else { this.rad = Math.min((W - 2 * bz - 12) / 2, (H - 2 * bz - dial - 2 * cr - 28) / 2); const all = 2 * (this.rad + bz) + dial + 10 + 2 * cr; this.cx = W / 2; this.cy = Math.max(6, (H - all) / 2) + bz + this.rad; this.kx = this.cx; this.ky = this.cy + this.rad + bz + dial + 10 + cr; }
    this.rad = Math.max(40, this.rad); this.frame = null;
  }
  get u() { return this.rad / this.R; }
  px(e) { return [this.cx + e.x * this.u, this.cy - e.t * this.u]; }
  view(x, y) { return { x: (x - this.cx) / this.u, t: (this.cy - y) / this.u }; }
  dialAngle(phi) { return Math.PI / 2 - phi / P.MAX_PHI * SPREAD; }
  dialPhi(x, y) { return P.clampPhi((Math.PI / 2 - Math.atan2(y - this.cy, x - this.cx)) / SPREAD * P.MAX_PHI); }

  // ---- what's under a point
  hit(x, y, s, touch) {
    const near = touch ? 24 : 13, d = Math.hypot(x - this.cx, y - this.cy);
    if (Math.hypot(x - this.kx, y - this.ky) < this.cr + (touch ? 10 : 4)) return { what: 'crank' };
    const [, ny] = this.px({ x: 0, t: s.now });
    if (Math.hypot(x - this.nowX(s.now), y - ny) < near + 3) return { what: 'now' };
    if (d > this.rad) { const a = Math.abs(Math.atan2(y - this.cy, x - this.cx) - Math.PI / 2); return d > this.rad + this.bz - 4 && d < this.rad + this.bz + this.dial + 8 && a < SPREAD + 0.08 ? { what: 'dial' } : null; }
    let best = null; const see = (dist, h) => { if (dist < near && (!best || dist + h.rank < best.dist + best.rank)) best = { ...h, dist }; }; // rank: small things win over long lines
    for (const i of s.items) {
      if (i.type === 'event' || i.type === 'flash') { const [a, b] = this.px(P.boost(i, s.phi)); see(Math.hypot(x - a, y - b), { what: 'item', id: i.id, rank: 0 }); }
      if (i.type === 'path') {
        const q = i.pts.map((p) => this.px(P.boost(p, s.phi)));
        q.forEach(([a, b], k) => see(Math.hypot(x - a, y - b), { what: 'corner', id: i.id, k, rank: 1 }));
        for (let k = 1; k < q.length; k++) see(segment(x, y, ...q[k - 1], ...q[k]), { what: 'path', id: i.id, leg: k - 1, rank: 8 });
      }
      if (i.type === 'ruler') { const r = P.rulerInView(i, s.phi, s.now), [a, b] = this.px({ x: r.left, t: s.now }), [c] = this.px({ x: r.right, t: s.now }); see(Math.hypot(x - c, y - b), { what: 'length', id: i.id, rank: 2 }); see(segment(x, y, a, b, c, b), { what: 'ruler', id: i.id, rank: 5 }); }
    }
    return best || { what: 'globe' };
  }
  nowX(now) { const f = Math.max(-0.999, Math.min(0.999, now / this.R)); return this.cx + Math.sqrt(1 - f * f) * this.rad + this.bz / 2; }

  // ---- drawing. s: { phi, now, items, sel, pair, show, colors, keyFocus, held }
  draw(s) {
    const g = this.g, { cx, cy, rad, k } = this; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.W, this.H);
    this.s = s; this.pal = PALETTES[s.colors] || PALETTES.Enamel; this.boxes = []; this.wanted = [];
    if (!this.frame) this.frame = this.makeFrame(); g.drawImage(this.frame, 0, 0, this.W, this.H);
    g.save(); g.beginPath(); g.arc(cx, cy, rad, 0, 7); g.clip();
    this.plate(); this.vignette(); if (s.show.cone) this.cone(); if (s.show.hyper) this.hyper(); this.axes();
    // longest first and each later one slimmer, so rulers lying on each other all show
    s.items.filter((i) => i.type === 'ruler').map((i) => [P.rulerInView(i, s.phi, s.now).length, i]).sort((a, b) => b[0] - a[0]).forEach(([, i], n) => this.ruler(i, Math.max(4, 13 - 6 * n)));
    for (const i of s.items) if (i.type === 'flash') this.flash(i);
    this.nowLine();
    for (const i of s.items) if (i.type === 'path') this.path(i);
    for (const i of s.items) if (i.type === 'event') this.event(i);
    if (s.pair) this.pairLine(...s.pair);
    this.labels(); g.restore();
    this.nowKnob(); this.pointer(); this.crank(k);
  }
  plate() {
    const g = this.g, { cx, cy, rad, u } = this, { phi, show } = this.s, bg = g.createRadialGradient(cx, cy - rad * 0.2, 0, cx, cy, rad); bg.addColorStop(0, '#16294d'); bg.addColorStop(1, '#0a1530'); g.fillStyle = bg; g.fillRect(cx - rad, cy - rad, 2 * rad, 2 * rad);
    if (!show.grid) return;
    g.lineWidth = 1; g.strokeStyle = `rgba(140,176,226,${0.3 / Math.cosh(phi) ** 0.35})`; g.beginPath();
    for (const l of P.gridLines(phi, this.R)) { g.moveTo(cx + l.x1 * u, cy - l.t1 * u); g.lineTo(cx + l.x2 * u, cy - l.t2 * u); } g.stroke();
    const big = Math.max(1.6, Math.min(2.8, u * 0.055));
    for (const e of P.gridInView(phi, this.R, 0.5)) { const whole = Number.isInteger(e.hx) && Number.isInteger(e.ht); g.fillStyle = whole ? 'rgba(206,223,247,.88)' : 'rgba(160,190,232,.42)'; g.beginPath(); g.arc(cx + e.x * u, cy - e.t * u, whole ? big : big * 0.55, 0, 7); g.fill(); }
  }
  vignette() { const g = this.g, { cx, cy, rad } = this, sh = g.createRadialGradient(cx, cy, rad * 0.86, cx, cy, rad); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,4,16,.55)'); g.fillStyle = sh; g.beginPath(); g.arc(cx, cy, rad, 0, 7); g.fill(); }
  cone() { const g = this.g, { cx, cy, rad } = this, d = rad; g.save(); g.fillStyle = this.pal.light + '12'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - d, cy - d); g.lineTo(cx + d, cy - d); g.closePath(); g.moveTo(cx, cy); g.lineTo(cx - d, cy + d); g.lineTo(cx + d, cy + d); g.closePath(); g.fill(); this.glow([[cx - d, cy - d, cx + d, cy + d], [cx - d, cy + d, cx + d, cy - d]], 1.3, 0.75); g.restore(); }
  glow(lines, w, a) { const g = this.g; for (const [lw, al] of [[w * 6, 0.1], [w * 3, 0.18], [w, a]]) { g.strokeStyle = this.pal.light; g.globalAlpha = al; g.lineWidth = lw; g.beginPath(); for (const [x1, y1, x2, y2] of lines) { g.moveTo(x1, y1); g.lineTo(x2, y2); } g.stroke(); } g.globalAlpha = 1; }
  hyper() {
    const g = this.g, { cx, cy, u, R } = this; g.lineWidth = 1.2; g.strokeStyle = 'rgba(126,214,205,.62)'; g.setLineDash([5, 4]);
    for (let n = 1; n < R; n++) for (const [sx, st] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { g.beginPath(); for (let q = -R; q <= R; q += R / 40) { const r = Math.sqrt(n * n + q * q), x = st ? q : sx * r, t = st ? st * r : q; g.lineTo(cx + x * u, cy - t * u); } g.stroke(); } g.setLineDash([]);
  }
  axes() {
    const g = this.g, { cx, cy, rad, R, k, u } = this, { phi, show } = this.s;
    if (show.home && Math.abs(phi) > 0.004) { // home's own time and space axes, tilted
      const a = P.boost({ x: 0, t: 1 }, phi), n = Math.hypot(a.x, a.t), ax = a.x / n * rad, at = a.t / n * rad; g.strokeStyle = '#e3b873'; g.lineWidth = 2; g.setLineDash([9, 5]); g.beginPath(); g.moveTo(cx - ax, cy + at); g.lineTo(cx + ax, cy - at); g.moveTo(cx - at, cy + ax); g.lineTo(cx + at, cy - ax); g.stroke(); g.setLineDash([]);
      if (Math.abs(phi) > 0.12) { const f = 0.9; this.want('home’s time', cx + ax * f, cy - at * f, '#f0cd92', 2, 12, true); this.want('home’s space', cx + at * f, cy - ax * f, '#f0cd92', 2, 12, true); }
    }
    g.strokeStyle = 'rgba(243,236,217,.75)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(cx, cy - rad); g.lineTo(cx, cy + rad); g.moveTo(cx - rad, cy); g.lineTo(cx + rad, cy);
    const every = R > 9 ? 2 : 1; for (let n = every; n < R; n += every) for (const s of [n, -n]) { g.moveTo(cx - 4, cy - s * u); g.lineTo(cx + 4, cy - s * u); g.moveTo(cx + s * u, cy - 4); g.lineTo(cx + s * u, cy + 4); if (n < R * 0.93) { this.want(fmt(s, 0), cx, cy - s * u, 'rgba(243,236,217,.85)', 6, 12, 'beside', 6); this.want(fmt(s, 0), cx + s * u, cy, 'rgba(243,236,217,.85)', 6, 12, 'under', 5); } } g.stroke();
    this.want('seconds', cx, cy - rad + 14 * k, CREAM, 3, 12, true); this.want('light-seconds', cx + rad - 50 * k, cy, CREAM, 3, 12, 'under', 20 * k);
  }
  color(i) { return this.pal.items[i.c % 5]; }
  shape(n, x, y, r) { const g = this.g; g.beginPath(); if (n === 0) g.arc(x, y, r, 0, 7); else { const sides = [0, 4, 4, 3, 6][n], off = [0, 0, Math.PI / 4, -Math.PI / 2, 0][n], q = n === 3 ? r * 1.25 : r * 1.15; for (let i = 0; i < sides; i++) g.lineTo(x + q * Math.cos(off + i * 2 * Math.PI / sides), y + q * Math.sin(off + i * 2 * Math.PI / sides)); g.closePath(); } }
  halo(x, y, r) { const g = this.g; g.strokeStyle = CREAM; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
  chosen(id, k) { return [this.s.sel, this.s.other].some((q) => q && q.id === id && (k === undefined || (q.k ?? k) === k)); }
  event(i) {
    const g = this.g, [x, y] = this.px(P.boost(i, this.s.phi)); g.fillStyle = this.color(i); g.strokeStyle = INK; g.lineWidth = 2.5; this.shape(i.c, x, y, 7); g.stroke(); g.fill(); if (this.chosen(i.id)) this.halo(x, y, 13);
    this.block(x, y, 8); this.want(i.name, x, y, this.color(i), this.chosen(i.id) ? -1 : 0, 15);
  }
  flash(i) {
    const g = this.g, e = P.boost(i, this.s.phi), [x, y] = this.px(e), d = this.rad * 2.2; this.glow([[x, y, x - d, y - d], [x, y, x + d, y - d]], 2.4, 1);
    g.strokeStyle = this.pal.light; g.lineWidth = 2; g.beginPath(); for (let n = 0; n < 8; n++) { const a = n * Math.PI / 4 + Math.PI / 8; g.moveTo(x + 4 * Math.cos(a), y + 4 * Math.sin(a)); g.lineTo(x + 10 * Math.cos(a), y + 10 * Math.sin(a)); } g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); if (this.chosen(i.id)) this.halo(x, y, 14);
    this.block(x, y, 9); this.want(i.name, x, y, this.pal.light, 1, 13);
  }
  path(i) {
    const g = this.g, { phi, now } = this.s, col = this.color(i), v = i.pts.map((p) => P.boost(p, phi)), q = v.map((e) => this.px(e)), on = this.chosen(i.id); g.lineJoin = g.lineCap = 'round';
    for (const [w, c] of [[on ? 9 : 6, on ? 'rgba(243,236,217,.4)' : INK], [3, col]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); q.forEach(([x, y]) => g.lineTo(x, y)); g.stroke(); }
    const total = P.properTime(i.pts), step = this.u < 16 ? 2 : 1; // one bead per second of the traveler's own clock
    for (let n = step; n < total - 0.02; n += step) { const e = P.boost(P.atProperTime(i.pts, n), phi); if (Math.hypot(e.x, e.t) > this.R) continue; const [x, y] = this.px(e); g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = 1.5; this.shape(i.c, x, y, 4.2); g.fill(); g.stroke(); this.want(String(n), x, y, col, 4, 12); }
    q.forEach(([x, y], k) => { g.fillStyle = INK; g.strokeStyle = col; g.lineWidth = 2.5; this.shape(i.c, x, y, 6); g.fill(); g.stroke(); if (this.chosen(i.id, k) && this.s.sel?.k !== undefined) this.halo(x, y, 12); });
    const c = P.atViewTime(i.pts, phi, now); if (c && Math.hypot(c.x, now) < this.R) this.clock(c, col, i);
    // name and speed, near the last part you can see
    for (let k = q.length - 1; k > 0; k--) { const a = v[k - 1], b = v[k], f = lastInside(a, b, this.R * 0.86); if (f === null) continue; const [x, y] = this.px({ x: a.x + f * (b.x - a.x), t: a.t + f * (b.t - a.t) }), w = P.speedInView(P.legSpeed(i.pts, k - 1), phi); this.want(`${i.name} ${Math.abs(w) < 0.005 ? '(still)' : fmt(Math.abs(w)) + 'c'}`, x, y, col, on ? -1 : 1, 13); break; }
  }
  clock(c, col, i) {
    const g = this.g, [x, y] = this.px(c), r = 11 * Math.min(1.2, this.k); g.fillStyle = CREAM; g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); const a = c.tau / 12 * 2 * Math.PI - Math.PI / 2; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r * 0.72 * Math.cos(a), y + r * 0.72 * Math.sin(a)); g.stroke();
    this.block(x, y, r + 1); this.want(`${fmt(c.tau, 1)} s`, x, y, col, -0.5, 14, 'corner', r + 1);
  }
  ruler(i, thick) {
    const g = this.g, { phi, now } = this.s, r = P.rulerInView(i, phi, now), R = this.R, col = this.color(i), at = (x0, t) => this.px({ x: x0 + r.v * (t - now), t }), on = this.chosen(i.id);
    g.fillStyle = col + '1f'; g.beginPath(); for (const p of [at(r.left, -R), at(r.right, -R), at(r.right, R), at(r.left, R)]) g.lineTo(...p); g.fill(); g.strokeStyle = col + 'b0'; g.lineWidth = 1.5; g.setLineDash([3, 4]); g.beginPath(); for (const x of [r.left, r.right]) { g.moveTo(...at(x, -R)); g.lineTo(...at(x, R)); } g.stroke(); g.setLineDash([]);
    const [a, y] = this.px({ x: r.left, t: now }), [b] = this.px({ x: r.right, t: now }); g.lineWidth = thick + (on ? 6 : 3); g.strokeStyle = on ? CREAM : INK; g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.stroke(); g.lineWidth = thick; g.strokeStyle = col; g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath(); for (let n = 1; n < i.len; n++) { const x = a + (b - a) * n / i.len; g.moveTo(x, y - thick / 2); g.lineTo(x, y + thick / 6); } g.stroke(); g.fillStyle = CREAM; g.strokeStyle = INK; for (const x of [a, b]) { g.beginPath(); g.rect(x - 2.5, y - thick / 2 - 3, 5, thick + 6); g.fill(); g.stroke(); this.block(x, y, 8); }
    this.boxes.push([a, y - 8, b, y + 8]); this.want(`${i.name}: ${fmt(r.length)} long`, (a + b) / 2, y, col, -0.4, 14, 'over', 12);
  }
  nowLine() { const g = this.g, [, y] = this.px({ x: 0, t: this.s.now }); g.strokeStyle = '#fff'; g.globalAlpha = 0.85; g.lineWidth = 1.6; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(this.cx - this.rad, y); g.lineTo(this.cx + this.rad, y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; const w = Math.sqrt(Math.max(0, 1 - (this.s.now / this.R) ** 2)) * this.rad; this.want('your now', this.cx - w + 38 * this.k, y, '#fff', 2.5, 12, 'over', 4); }
  pairLine(a, b) { const g = this.g, [x1, y1] = this.px(P.boost(a, this.s.phi)), [x2, y2] = this.px(P.boost(b, this.s.phi)); g.strokeStyle = CREAM; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); }

  // Labels take turns, most important first, and skip a spot that would cover something already placed.
  block(x, y, r) { this.boxes.push([x - r, y - r, x + r, y + r]); }
  want(text, x, y, color, rank, size, centered = false, gap = 10) { this.wanted.push({ text, x, y, color, rank, size, centered, gap }); }
  labels() {
    const g = this.g, { cx, cy, rad, k } = this; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const l of this.wanted.sort((a, b) => a.rank - b.rank)) {
      if (Math.hypot(l.x - cx, l.y - cy) > rad) continue;
      const size = l.size * k; g.font = `600 ${size}px ${/^[−\d]/.test(l.text) ? SERIF : SANS}`; const w = g.measureText(l.text).width / 2 + 2, h = size * 0.6, d = l.gap;
      const spots = [[w + d, 0], [-w - d, 0], [0, -h - d], [0, h + d], [w + d * 0.6, -h - d * 0.6], [-w - d * 0.6, -h - d * 0.6], [w + d * 0.6, h + d * 0.6], [-w - d * 0.6, h + d * 0.6]]; const only = { beside: [1, 0], under: [3, 2], over: [2, 3] }[l.centered];
      if (l.centered === 'corner') spots.splice(0, 8, ...[0, 1, 2].flatMap((n) => [[w + 2, -1], [-w - 2, -1], [w + 2, 1], [-w - 2, 1], [0, -1], [0, 1]].map(([a, b]) => [a, b * (h + d + n * 2 * h)]))); else if (only) spots.splice(0, 8, ...only.map((n) => spots[n])); else if (l.centered) spots.unshift([0, 0]);
      if (l.rank <= 1 && l.centered !== 'corner') for (const f of [2.2, 3.4]) spots.push([w + d * f, 0], [-w - d * f, 0], [0, -h - d * f], [0, h + d * f], [w + d, -h - d * f], [-w - d, -h - d * f], [w + d, h + d * f], [-w - d, h + d * f]);
      for (const [dx, dy] of spots) {
        const x = l.x + dx, y = l.y + dy, b = [x - w, y - h, x + w, y + h]; if ([[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].some(([p, q]) => Math.hypot(p - cx, q - cy) > rad - 3)) continue;
        if (this.boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
        this.boxes.push(b); l.box = b; g.strokeStyle = INK; g.lineWidth = 4; g.strokeText(l.text, x, y + 0.5); g.fillStyle = l.color; g.fillText(l.text, x, y + 0.5); break;
      }
    }
  }

  // ---- the brass: bezel and speed dial are drawn once per size
  brass(x, y, r) { const g = this.g, a = g.createConicGradient ? g.createConicGradient(0.6, x, y) : g.createLinearGradient(x - r, y - r, x + r, y + r); [['#8a6428', 0], ['#f0d08a', 0.13], ['#b98a3e', 0.27], ['#75531f', 0.42], ['#e2bb6d', 0.6], ['#9c7331', 0.74], ['#f3d796', 0.87], ['#8a6428', 1]].forEach(([c, p]) => a.addColorStop(p, c)); return a; }
  makeFrame() {
    const c = document.createElement('canvas'), keep = this.g; c.width = this.canvas.width; c.height = this.canvas.height; const g = this.g = c.getContext('2d'); g.scale(this.dpr, this.dpr); const { cx, cy, rad, bz, dial, k } = this, r1 = rad + bz, r2 = r1 + dial, A = Math.PI / 2 - SPREAD - 0.1, B = Math.PI / 2 + SPREAD + 0.1;
    g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 16; g.shadowOffsetY = 5; g.fillStyle = this.brass(cx, cy, r2); g.beginPath(); g.arc(cx, cy, r2 + 3, A, B); g.arc(cx, cy, r1 - 4, B, A, true); g.fill(); g.beginPath(); g.arc(cx, cy, r1, 0, 7); g.fill(); g.shadowColor = 'transparent';
    g.fillStyle = CREAM; g.beginPath(); g.arc(cx, cy, r2 - 1, A + 0.02, B - 0.02); g.arc(cx, cy, r1 + 1, B - 0.02, A + 0.02, true); g.fill();
    g.strokeStyle = '#4a3410'; g.lineWidth = 1; for (const r of [rad + 0.5, r1 - 1]) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); }
    g.strokeStyle = 'rgba(60,40,8,.7)'; for (let n = 0; n < 72; n++) { const a = n * Math.PI / 36, q = n % 9 ? 0.32 : 0.6; g.beginPath(); g.moveTo(cx + (r1 - 2) * Math.cos(a), cy + (r1 - 2) * Math.sin(a)); g.lineTo(cx + (r1 - 2 - bz * q) * Math.cos(a), cy + (r1 - 2 - bz * q) * Math.sin(a)); g.stroke(); }
    g.strokeStyle = '#20304f'; for (const phi of SNAPS) { const a = this.dialAngle(phi), big = MARKS.some((m) => Math.abs(Math.atanh(m) - Math.abs(phi)) < 1e-6); g.lineWidth = big ? 2 : 1; g.beginPath(); g.moveTo(cx + (r1 + 2) * Math.cos(a), cy + (r1 + 2) * Math.sin(a)); g.lineTo(cx + (r1 + (big ? 9 : 6)) * Math.cos(a), cy + (r1 + (big ? 9 : 6)) * Math.sin(a)); g.stroke(); }
    const size = Math.min(12.5 * Math.min(k, 1.15), rad * 0.074); g.fillStyle = '#16233f'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${size}px ${SERIF}`;
    for (const m of MARKS) for (const s of m ? [-1, 1] : [1]) { const a = this.dialAngle(s * Math.atanh(m)), r = r1 + dial * 0.62; g.save(); g.translate(cx + r * Math.cos(a), cy + r * Math.sin(a)); g.rotate(a - Math.PI / 2); g.fillText(m === 0 ? '0' : fmt(s * m, 2).replace(/0$/, '').replace('0.', '.'), 0, 0); g.restore(); }
    this.g = keep; return c;
  }
  pointer() { // a red hand outside the dial and a short one inside, so it never covers a number
    const g = this.g, { cx, cy, rad, bz, dial } = this, a = this.dialAngle(this.s.phi), r = rad + bz, at = (q, b) => [cx + q * Math.cos(b), cy + q * Math.sin(b)], w = 7 / r; g.fillStyle = '#d23030'; g.strokeStyle = '#4d0c0c'; g.lineWidth = 1;
    for (const [tip, back] of [[r + 11, r - 4], [r + dial - 5, r + dial + 9]]) { g.beginPath(); g.moveTo(...at(tip, a)); g.lineTo(...at(back, a - w)); g.lineTo(...at(back, a + w)); g.closePath(); g.fill(); g.stroke(); }
    if (this.s.keyFocus) { g.strokeStyle = '#8fd0ff'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r + dial + 6, Math.PI / 2 - SPREAD - 0.1, Math.PI / 2 + SPREAD + 0.1); g.stroke(); }
  }
  nowKnob() { const g = this.g, y = this.px({ x: 0, t: this.s.now })[1], x = this.nowX(this.s.now), r = this.bz * 0.62 + 2; g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(x - r * 1.5, y); g.lineTo(x - r * 0.2, y - r); g.lineTo(x + r, y - r); g.lineTo(x + r, y + r); g.lineTo(x - r * 0.2, y + r); g.closePath(); g.fill(); g.stroke(); g.beginPath(); for (const d of [-2.5, 2.5]) { g.moveTo(x - 1, y + d); g.lineTo(x + r - 3, y + d); } g.lineWidth = 1.3; g.stroke(); }
  crank() {
    const g = this.g, { kx, ky, cr } = this, a = this.s.phi * 2 * Math.PI - Math.PI / 2; // one full turn is one unit of rapidity
    g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 12; g.shadowOffsetY = 4; g.fillStyle = this.brass(kx, ky, cr); g.beginPath(); g.arc(kx, ky, cr, 0, 7); g.fill(); g.restore();
    g.fillStyle = '#1b4a7a'; g.beginPath(); g.arc(kx, ky, cr - 7, 0, 7); g.fill(); g.strokeStyle = '#4a3410'; g.lineWidth = 1; g.stroke(); g.strokeStyle = 'rgba(60,40,8,.8)'; for (let n = 0; n < 20; n++) { const q = a + n * Math.PI / 10; g.beginPath(); g.moveTo(kx + (cr - 1) * Math.cos(q), ky + (cr - 1) * Math.sin(q)); g.lineTo(kx + (cr - 6) * Math.cos(q), ky + (cr - 6) * Math.sin(q)); g.stroke(); }
    g.strokeStyle = this.brass(kx, ky, cr); g.lineCap = 'round'; g.lineWidth = 9; const h = cr - 13, x = kx + h * Math.cos(a), y = ky + h * Math.sin(a); g.beginPath(); g.moveTo(kx - 10 * Math.cos(a), ky - 10 * Math.sin(a)); g.lineTo(x, y); g.stroke(); g.fillStyle = '#d9b468'; g.beginPath(); g.arc(kx, ky, 7, 0, 7); g.fill(); g.strokeStyle = '#4a3410'; g.lineWidth = 1; g.stroke();
    const k = g.createRadialGradient(x - 3, y - 4, 1, x, y, 12); k.addColorStop(0, '#fffaf0'); k.addColorStop(1, '#cbbd98'); g.fillStyle = k; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); g.strokeStyle = this.s.held === 'crank' ? '#fff' : '#4a3410'; g.lineWidth = this.s.held === 'crank' ? 2.5 : 1.2; g.stroke();
  }
}
function segment(x, y, x1, y1, x2, y2) { const dx = x2 - x1, dy = y2 - y1, n = dx * dx + dy * dy, f = n ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / n)) : 0; return Math.hypot(x - x1 - f * dx, y - y1 - f * dy); }
function lastInside(a, b, R) { // the furthest fraction of the leg a→b still inside the circle, or null
  const dx = b.x - a.x, dt = b.t - a.t, A = dx * dx + dt * dt, B = a.x * dx + a.t * dt, C = a.x * a.x + a.t * a.t - R * R, D = B * B - A * C; if (D < 0) return null; const hi = Math.min(1, (-B + Math.sqrt(D)) / A), lo = Math.max(0, (-B - Math.sqrt(D)) / A); return hi < lo ? null : hi;
}
