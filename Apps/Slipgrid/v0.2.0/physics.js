// Special relativity in one space dimension. Pure: no DOM, no state. Units: seconds and light-seconds, so c = 1.
// An event is { x, t } in the home frame. A view is a rapidity phi: the viewer moves at tanh(phi) as home sees it.
export const MAX_BETA = 0.95, MAX_PHI = Math.atanh(MAX_BETA);
export const beta = (phi) => Math.tanh(phi), gamma = (phi) => Math.cosh(phi), rapidity = (v) => Math.atanh(v);
export const clampPhi = (phi) => Math.max(-MAX_PHI, Math.min(MAX_PHI, phi));

// x' = γ(x − βt), t' = γ(t − βx), written with cosh φ = γ and sinh φ = γβ.
export function boost(e, phi) { const c = Math.cosh(phi), s = Math.sinh(phi); return { x: c * e.x - s * e.t, t: c * e.t - s * e.x }; }
export const unboost = (e, phi) => boost(e, -phi);

export const addSpeeds = (u, v) => (u + v) / (1 + u * v);
export const speedInView = (v, phi) => addSpeeds(v, -beta(phi)); // works for light too, where rapidity is infinite

export const interval2 = (a, b) => (b.t - a.t) ** 2 - (b.x - a.x) ** 2;
export function kind(a, b) {
  const s = interval2(a, b), size = (b.t - a.t) ** 2 + (b.x - a.x) ** 2;
  if (size < 1e-12) return 'same';
  return Math.abs(s) < 1e-9 * (1 + size) ? 'light' : s > 0 ? 'time' : 'space';
}
// The view in which two events share a place (timelike) or a moment (spacelike). null for light.
export function meetingView(a, b) {
  const k = kind(a, b), dx = b.x - a.x, dt = b.t - a.t;
  return k === 'time' ? Math.atanh(dx / dt) : k === 'space' ? Math.atanh(dt / dx) : null;
}

// ---- worldlines: a list of events, each later than the last, joined by straight legs
export const legSpeed = (pts, k) => (pts[k + 1].x - pts[k].x) / (pts[k + 1].t - pts[k].t);
export function properTime(pts) { let s = 0; for (let k = 1; k < pts.length; k++) s += Math.sqrt(Math.max(0, interval2(pts[k - 1], pts[k]))); return s; }
export function atProperTime(pts, tau) { // the event where the traveler's own clock (0 at the start) reads tau
  for (let k = 1; k < pts.length; k++) {
    const d = Math.sqrt(Math.max(0, interval2(pts[k - 1], pts[k])));
    if (tau <= d + 1e-9) { const f = d ? tau / d : 0; return { x: pts[k - 1].x + f * (pts[k].x - pts[k - 1].x), t: pts[k - 1].t + f * (pts[k].t - pts[k - 1].t), leg: k - 1 }; }
    tau -= d;
  }
  return null;
}
export function atViewTime(pts, phi, now) { // where the path crosses the viewer's moment `now`, and what its clock reads there
  let tau = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = boost(pts[k - 1], phi), b = boost(pts[k], phi), d = Math.sqrt(Math.max(0, interval2(pts[k - 1], pts[k])));
    if (now >= a.t - 1e-9 && now <= b.t + 1e-9) { const f = (now - a.t) / (b.t - a.t); return { x: a.x + f * (b.x - a.x), t: now, tau: Math.max(0, tau + f * d), leg: k - 1 }; }
    tau += d;
  }
  return null;
}
// Move one corner of a path, kept later than the one before and slower than light on both sides.
export function legalCorner(pts, k, p, step = 0) {
  const lo = pts[k - 1], hi = pts[k + 1], gap = 0.5; let { x, t } = p;
  if (step) { x = Math.round(x / step) * step; t = Math.round(t / step) * step; }
  if (lo) t = Math.max(t, lo.t + gap); if (hi) t = Math.min(t, hi.t - gap);
  if (lo && hi && hi.t - lo.t < 2 * gap) t = (lo.t + hi.t) / 2;
  let a = -Infinity, b = Infinity;
  if (lo) { a = lo.x - MAX_BETA * (t - lo.t); b = lo.x + MAX_BETA * (t - lo.t); }
  if (hi) { a = Math.max(a, hi.x - MAX_BETA * (hi.t - t)); b = Math.min(b, hi.x + MAX_BETA * (hi.t - t)); }
  const c = Math.max(a, Math.min(b, x));
  if (step && c !== x) { const g = (c > x ? Math.ceil(a / step - 1e-9) : Math.floor(b / step + 1e-9)) * step; if (g >= a - 1e-9 && g <= b + 1e-9) return { x: g, t }; }
  return { x: c, t };
}

// ---- rulers: { x, t } is an event on the left end, phi the ruler's own rapidity, len its length at rest
export function rulerInView(r, phi, now) {
  const e = boost(r, phi), v = Math.tanh(r.phi - phi), left = e.x + v * (now - e.t), length = r.len / Math.cosh(r.phi - phi);
  return { left, right: left + length, length, v };
}

// ---- the home grid, as the viewer sees it, cut to a round window of radius R
export function gridInView(phi, R, step = 1) {
  const g = Math.cosh(phi), b = Math.tanh(phi), out = [], T = Math.ceil(R * Math.exp(Math.abs(phi)) / step);
  for (let j = -T; j <= T; j++) {
    const t = j * step, lo = Math.ceil((b * t - R / g) / step), hi = Math.floor((b * t + R / g) / step);
    for (let i = lo; i <= hi; i++) { const e = boost({ x: i * step, t }, phi); if (e.x * e.x + e.t * e.t <= R * R) out.push({ x: e.x, t: e.t, hx: i * step, ht: t }); }
  }
  return out;
}
export function gridLines(phi, R) { // home's lines of equal time and equal place, as chords
  const g = Math.cosh(phi), b = Math.tanh(phi), n = Math.hypot(1, b), top = Math.floor(R * g * n), out = [];
  for (let k = -top; k <= top; k++) {
    const d = k / g / n, h = Math.sqrt(Math.max(0, R * R - d * d));
    for (const [nx, nt, what] of [[b / n, 1 / n, 't'], [1 / n, b / n, 'x']]) out.push({ what, k, x1: d * nx - h * nt, t1: d * nt + h * nx, x2: d * nx + h * nt, t2: d * nt - h * nx });
  }
  return out;
}
// Dragging the globe: the turn that keeps home event e closest to the finger at p. It can only slide along its hyperbola.
export function turnToward(e, p, phi) {
  for (let i = 0; i < 6; i++) { const q = boost(e, phi), n = q.t * q.t + q.x * q.x; if (n < 1e-6) break; phi = clampPhi(phi + Math.max(-0.4, Math.min(0.4, ((q.x - p.x) * q.t + (q.t - p.t) * q.x) / n))); }
  return phi;
}

// ---- before relativity: everyday speeds, and a flat paper chart
// Changing seats at everyday speeds: places slide by v·t, times stay. It's what boost becomes when v is tiny next to light.
export const slide = (e, v) => ({ x: e.x - v * e.t, t: e.t });
export function slideGrid(v, R) { // home's grid lines and dots after a slide; the caller cuts them to the window
  const n = Math.ceil(R * (1 + Math.abs(v))), lines = [], dots = [];
  for (let k = -n; k <= n; k++) { const a = slide({ x: k, t: -R }, v), b = slide({ x: k, t: R }, v); lines.push({ what: 'x', k, x1: a.x, t1: a.t, x2: b.x, t2: b.t }); if (Math.abs(k) <= R) lines.push({ what: 't', k, x1: -R, t1: k, x2: R, t2: k }); }
  for (let i = -2 * n; i <= 2 * n; i++) for (let j = -2 * Math.ceil(R); j <= 2 * R; j++) { const d = slide({ x: i / 2, t: j / 2 }, v); if (Math.hypot(d.x, d.t) <= R) dots.push({ ...d, hx: i / 2, ht: j / 2 }); }
  return { lines, dots };
}
export const onDesk = (p, chart) => { const c = Math.cos(chart.a), s = Math.sin(chart.a); return { x: c * p.x - s * p.y + chart.x, y: s * p.x + c * p.y + chart.y }; }; // a spot on a paper chart that's been turned by a and slid by x, y
export const flatDistance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
