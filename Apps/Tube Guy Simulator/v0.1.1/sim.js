// Tube guy physics. Pure (no DOM, no three.js), so Node can test it.
//
// Two coupled models run every substep (about 1 ms of simulated time):
//  1. The fabric: a real cloth tube (24 points around, ~85 rings up, two arms) held together by
//     XPBD distance constraints. Nylon hardly stretches but folds under almost no load.
//  2. The air: a 1D duct along the tube's axis. Every slice between two rings stores air; its
//     pressure depends on how much fabric volume it has. Air is pushed from slice to slice, loses
//     energy at kinks and pinches, and leaves through the head and hands.
// The air pushes the cloth (pressure, plus the force of turning the moving air round a bend), and
// the cloth's shape chokes the air. Nothing scripts the dance: a kink starves everything above it,
// pressure climbs below, the kink pops open and the slug of air whips the tube upright.

export const AIR = 1.2;            // kg/m^3
const G = 9.81;
const K = 2200;                    // air stiffness (Pa). Softer than real air so 1 ms steps are stable.
// Points around the body, and substeps per second. Coarser cloth is steady with longer steps.
export const DETAIL = { high: { N: 24, hz: 960 }, medium: { N: 20, hz: 800 }, low: { N: 16, hz: 640 } };
const BATCH = 8;                   // slow things (masses, self collision, streamers) run every 8 substeps
const BLOWER_TOP = 0.62, BLOWER_R = 0.4; // full size; short guys get a smaller blower (`blow` scales both)

export const DEFAULTS = {
  height: 5.6,        // m of fabric above the blower
  radius: 0.25,       // m
  fan: 1,             // 0..1.5
  vent: 0.35,          // how open the head and hands are, 0..1
  fabric: 0.05,      // kg/m^2
  wind: 1.2,          // m/s
  windDir: 0.5,       // radians
  gust: 0.5,          // 0..1
};
const FAN_P = 330;    // Pa with the outlet blocked, at fan = 1
const FAN_Q = 2.0;    // m^3/s with nothing in the way, at fan = 1

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class TubeGuy {
  constructor(params = {}, { x = 0, z = 0, seed = 1, detail = 'high' } = {}) {
    this.detail = DETAIL[detail]; this.dt = 1 / this.detail.hz;
    this.params = { ...DEFAULTS, ...params };
    this.ox = x; this.oz = z; this.rand = rng(seed);
    this.time = this.rand() * 100;
    this.tick = 0;
    this.on = true; this.spin = 0;
    this.blast = 0;                // extra wind from the Gust button, m/s
    this.grab = null;
    this.snap = 0;                 // how hard the fabric is cracking, for sound
    this.build();
  }

  build() {
    const { height: H, radius: r } = this.params;
    this.blow = Math.min(1, Math.max(H / 4.6, (r + 0.04) / 0.35)); const top = this.top = BLOWER_TOP * this.blow;
    // Tall thin tubes get fewer points around, so the number of rings stays within what the solver can hold taut.
    const most = 3.9 * this.detail.N * 2 * Math.PI * r / H, N = Math.max(12, Math.min(this.detail.N, 4 * Math.round(most / 4))), ds = 2 * Math.PI * r / N, R = Math.round(H / ds) + 1, step = H / (R - 1);
    const M = N / 2, ra = r * 0.42, armLen = H * 0.25, Ra = Math.round(armLen / (2 * Math.PI * ra / M)) + 1;
    const T = this.tubes = [
      { start: 0, N, R, r, vent: 0 },
      { start: N * R, N: M, R: Ra, r: ra, side: 1 },
      { start: N * R + M * Ra, N: M, R: Ra, r: ra, side: -1 },
    ];
    const n = this.n = N * R + 2 * M * Ra;
    this.x = new Float64Array(n * 3); this.q = new Float64Array(n * 3); this.v = new Float64Array(n * 3);
    this.f = new Float64Array(n * 3); this.w = new Float64Array(n); this.fm = new Float64Array(n); // fabric mass share (m^2)
    const x = this.x;
    for (let i = 0; i < R; i++) for (let j = 0; j < N; j++) {
      const a = 2 * Math.PI * j / N, k = 3 * (i * N + j);
      x[k] = r * Math.cos(a); x[k + 1] = top + i * step; x[k + 2] = r * Math.sin(a);
    }
    // Arms: slanted tubes whose first ring lies on the body's surface.
    const phi = 0.5, yj = H * 0.6; this.junction = Math.floor((yj + r * Math.tan(phi)) / step);
    this.attach = [];
    for (const t of [T[1], T[2]]) {
      const ax = t.side * Math.cos(phi), ay = Math.sin(phi), e1 = [ay, -ax, 0]; // e2 = z, e1 x e2 = -axis
      const end = r / Math.cos(phi) + armLen;
      for (let j = 0; j < M; j++) {
        const a = 2 * Math.PI * j / M, px = ra * Math.cos(a) * e1[0], py = ra * Math.cos(a) * e1[1], pz = ra * Math.sin(a);
        const t0 = (t.side * Math.sqrt(r * r - pz * pz) - px) / ax;
        for (let i = 0; i < Ra; i++) {
          const d = t0 + (end - t0) * i / (Ra - 1), k = 3 * (t.start + i * M + j);
          x[k] = px + d * ax; x[k + 1] = top + yj + py + d * ay; x[k + 2] = pz;
        }
        const k = 3 * (t.start + j), u = (Math.atan2(x[k + 2], x[k]) / (2 * Math.PI) + 1) % 1 * N, s = (x[k + 1] - top) / step;
        const j0 = Math.floor(u) % N, i0 = Math.floor(s), fu = u - Math.floor(u), fs = s - i0, j1 = (j0 + 1) % N;
        this.attach.push([t.start + j, i0 * N + j0, i0 * N + j1, (i0 + 1) * N + j0, (i0 + 1) * N + j1,
          (1 - fu) * (1 - fs), fu * (1 - fs), (1 - fu) * fs, fu * fs]);
      }
    }
    // Cloth constraints
    const A = [], B = [], L = [], C = [], bends = [];
    const link = (a, b, type) => {
      if (type === 2) return bends.push([a, b]);
      A.push(a); B.push(b); C.push(type);
      L.push(Math.hypot(x[3 * a] - x[3 * b], x[3 * a + 1] - x[3 * b + 1], x[3 * a + 2] - x[3 * b + 2]));
    };
    for (const t of T) for (let i = 0; i < t.R; i++) for (let j = 0; j < t.N; j++) {
      const id = (ii, jj) => t.start + ii * t.N + (jj + t.N) % t.N;
      link(id(i, j), id(i, j + 1), 0);
      if (i + 1 < t.R) { link(id(i, j), id(i + 1, j), 0); link(id(i, j), id(i + 1, j + 1), 1); link(id(i, j + 1), id(i + 1, j), 1); }
      if (i + 2 < t.R) link(id(i, j), id(i + 2, j), 2);
      link(id(i, j), id(i, j + 2), 2);
    }
    this.links = A.length; for (const [a, b] of bends) link(a, b, 3); // bending links go last
    this.ca = Int32Array.from(A); this.cb = Int32Array.from(B); this.cl = Float64Array.from(L); this.ct = Uint8Array.from(C);
    for (const t of T) for (let i = 0; i < t.R; i++) for (let j = 0; j < t.N; j++)
      this.fm[t.start + i * t.N + j] = 2 * Math.PI * t.r / t.N * (t === T[0] ? step : armLen / (Ra - 1)) * (i === t.R - 1 ? 1.6 : 1);
    // Air state
    for (const t of T) {
      const R = t.R; t.A0 = Math.PI * t.r * t.r; t.len = (t === T[0] ? step : armLen / (Ra - 1));
      t.c = new Float64Array(R * 3); t.cv = new Float64Array(R * 3); t.area = new Float64Array(R).fill(t.A0);
      t.tan = new Float64Array(R * 3); t.p = new Float64Array(R); t.V = new Float64Array(R); t.air = new Float64Array(R);
      t.Q = new Float64Array(R + 1); t.bend = new Float64Array(R); t.jet = 0;
    }
    this.streamers();
    // Start with a slight lean, so he doesn't balance dead upright for seconds first.
    const lean = this.rand() * 7;
    for (let k = 0; k < n; k++) { const u = Math.max(0, (x[3 * k + 1] - top) / H), s = 1.6 * u * u; this.v[3 * k] = s * Math.cos(lean); this.v[3 * k + 2] = s * Math.sin(lean); }
    for (let k = 0; k < n; k++) { x[3 * k] += this.ox + (this.rand() - 0.5) * 0.01; x[3 * k + 2] += this.oz + (this.rand() - 0.5) * 0.01; }
    for (let k = 0; k < this.sx.length; k += 3) { this.sx[k] += this.ox; this.sx[k + 2] += this.oz; }
    this.sq.set(this.sx);
    this.pin = x.slice(0, 3 * N);
    this.measure();
    for (const t of T) for (let i = 0; i < t.R - 1; i++) t.air[i] = t.V[i];
    this.masses();
  }

  // Strips of loose fabric on the head and hands
  streamers() {
    const S = this.strips = [], pts = [], nodes = 6;
    for (const t of this.tubes) for (let j = 0; j < t.N; j += t === this.tubes[0] ? 2 : 1) {
      const root = t.start + (t.R - 1) * t.N + j, len = (t === this.tubes[0] ? 0.42 : 0.3) * (0.8 + 0.4 * this.rand());
      S.push({ root, tube: t, start: pts.length / 3, seg: len / (nodes - 1), phase: this.rand() * 7, side: t.start + (t.R - 1) * t.N + (j + 1) % t.N });
      for (let i = 0; i < nodes; i++) pts.push(this.x[3 * root], this.x[3 * root + 1] + i * len / (nodes - 1), this.x[3 * root + 2]);
    }
    this.stripNodes = nodes; this.sx = Float64Array.from(pts); this.sq = this.sx.slice();
  }

  // Ring centres, cross-section areas, directions, slice volumes
  measure() {
    const { x, v } = this;
    for (const t of this.tubes) {
      const { N, R, start, c, cv, tan, area } = t;
      for (let i = 0; i < R; i++) {
        let a = 0, b = 0, d = 0, e = 0, f = 0, g = 0;
        for (let k = 3 * (start + i * N), z = k + 3 * N; k < z; k += 3) { a += x[k]; b += x[k + 1]; d += x[k + 2]; e += v[k]; f += v[k + 1]; g += v[k + 2]; }
        const m = 3 * i; c[m] = a / N; c[m + 1] = b / N; c[m + 2] = d / N; cv[m] = e / N; cv[m + 1] = f / N; cv[m + 2] = g / N;
      }
      for (let i = 0; i < R; i++) {
        const lo = 3 * Math.max(0, i - 1), hi = 3 * Math.min(R - 1, i + 1), m = 3 * i;
        let tx = c[hi] - c[lo], ty = c[hi + 1] - c[lo + 1], tz = c[hi + 2] - c[lo + 2];
        const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        tan[m] = tx; tan[m + 1] = ty; tan[m + 2] = tz;
        let s = 0; const k0 = 3 * (start + i * N), cx = c[m], cy = c[m + 1], cz = c[m + 2];
        let px = x[k0 + 3 * N - 3] - cx, py = x[k0 + 3 * N - 2] - cy, pz = x[k0 + 3 * N - 1] - cz;
        for (let k = k0, z = k0 + 3 * N; k < z; k += 3) {
          const qx = x[k] - cx, qy = x[k + 1] - cy, qz = x[k + 2] - cz;
          s += (py * qz - pz * qy) * tx + (pz * qx - px * qz) * ty + (px * qy - py * qx) * tz;
          px = qx; py = qy; pz = qz;
        }
        area[i] = Math.max(-0.5 * s, 0.02 * t.A0);
      }
      for (let i = 0; i < R - 1; i++) {
        const m = 3 * i, l = Math.hypot(c[m + 3] - c[m], c[m + 4] - c[m + 1], c[m + 5] - c[m + 2]);
        t.V[i] = Math.max(0.5 * (area[i] + area[i + 1]) * l, 0.03 * t.A0 * t.len);
        t.bend[i] = i ? 1 - Math.max(-1, Math.min(1, tan[m] * tan[m - 3] + tan[m + 1] * tan[m - 2] + tan[m + 2] * tan[m - 1])) : 0;
      }
    }
  }

  masses() {
    const { w, fm, params } = this;
    for (const t of this.tubes) for (let i = 0; i < t.R; i++) {
      const air = AIR * t.area[i] * t.len * 1.5 / t.N; // air carried inside, and pushed aside outside
      for (let j = 0; j < t.N; j++) { const k = t.start + i * t.N + j; w[k] = 1 / (fm[k] * params.fabric + air); }
    }
    for (let j = 0; j < this.tubes[0].N; j++) w[j] = 0;
  }

  // Move air along the duct
  flow(dt) {
    const P = this.params, fan = P.fan * this.spin, [body, ...arms] = this.tubes;
    for (const t of this.tubes) for (let i = 0; i < t.R - 1; i++)
      t.p[i] = Math.max(-40, Math.min(1500, K * (t.air[i] / t.V[i] - 1)));
    const face = (t, i, up, down, extra) => {
      // A squashed slice next to a wide ring can't pass air faster than its own volume allows (or it rings and blows up).
      const A = Math.min(t.area[i], 1.5 * t.V[i] / t.len, i ? 1.5 * t.V[i - 1] / t.len : 1e9), D = 2 * Math.sqrt(A / Math.PI), Q = t.Q[i];
      const pinch = t.A0 / A - 1;
      const loss = (0.035 * t.len / D + 12 * t.bend[Math.min(i, t.R - 2)] + 0.12 * Math.min(pinch * pinch, 60) + extra) / (2 * A * t.len);
      return (Q + dt * A / (AIR * t.len) * (up - down)) / (1 + dt * loss * Math.abs(Q));
    };
    // Blower: strong when blocked, weak when running free. Off, air leaks back out through it.
    const q0 = body.Q[0], kf = FAN_P / (FAN_Q * FAN_Q);
    body.Q[0] = (q0 + dt * body.A0 / (AIR * 0.3) * (FAN_P * fan * fan - body.p[0])) / (1 + dt * body.A0 / (AIR * 0.3) * kf * Math.abs(q0));
    for (const t of this.tubes) {
      for (let i = 1; i < t.R - 1; i++) t.Q[i] = face(t, i, t.p[i - 1], t.p[i], 0);
      const pe = t.p[t.R - 2], hole = 0.62 * t.A0 * (0.08 + 0.92 * P.vent) * Math.min(1, t.area[t.R - 1] / t.A0 + 0.1, 1.5 * t.V[t.R - 2] / (t.A0 * t.len)) * (t === body ? 1 : 0.8);
      t.jet = Math.sign(pe) * Math.sqrt(2 * Math.abs(pe) / AIR);
      t.Q[t.R - 1] = hole * t.jet; t.hole = hole;
    }
    for (const t of arms) t.Q[0] = face(t, 0, body.p[this.junction], t.p[0], 0.6);
    for (const t of this.tubes) for (let i = 0; i < t.R - 1; i++) t.air[i] = Math.max(0.2 * t.V[i], t.air[i] + dt * (t.Q[i] - t.Q[i + 1]));
    for (const t of arms) body.air[this.junction] -= dt * t.Q[0];
  }

  windAt(y, out) {
    const P = this.params, s = this.time, g = P.gust;
    const gust = 1 + g * (0.6 * Math.sin(s * 0.43 + this.ox * 0.2) + 0.45 * Math.sin(s * 1.13 + 1.3) + 0.3 * Math.sin(s * 2.7 + 0.5));
    const sp = (P.wind * Math.max(0, gust) + this.blast) * Math.pow(Math.max(0.1, y) / 5, 0.25), a = P.windDir + g * 0.5 * Math.sin(s * 0.31);
    out[0] = sp * Math.cos(a); out[1] = 0; out[2] = sp * Math.sin(a);
  }

  forces() {
    const { x, v, f, fm, params } = this, W = [0, 0, 0];
    f.fill(0);
    for (let k = 0; k < this.n; k++) f[3 * k + 1] = -G * fm[k] * params.fabric;
    for (const t of this.tubes) {
      const { N, R, start, p, tan, cv, Q, area } = t;
      for (let i = 0; i < R - 1; i++) {
        this.windAt(t.c[3 * i + 1], W);
        const pi = p[i];
        for (let j = 0; j < N; j++) {
          const j1 = j + 1 === N ? 0 : j + 1;
          const a = 3 * (start + i * N + j), b = 3 * (start + i * N + j1), d = a + 3 * N, c = b + 3 * N;
          const ux = x[d] - x[b], uy = x[d + 1] - x[b + 1], uz = x[d + 2] - x[b + 2];
          const wx = x[c] - x[a], wy = x[c + 1] - x[a + 1], wz = x[c + 2] - x[a + 2];
          const nx = 0.5 * (uy * wz - uz * wy), ny = 0.5 * (uz * wx - ux * wz), nz = 0.5 * (ux * wy - uy * wx);
          const area2 = nx * nx + ny * ny + nz * nz + 1e-12;
          const rx = W[0] - 0.25 * (v[a] + v[b] + v[c] + v[d]), ry = W[1] - 0.25 * (v[a + 1] + v[b + 1] + v[c + 1] + v[d + 1]), rz = W[2] - 0.25 * (v[a + 2] + v[b + 2] + v[c + 2] + v[d + 2]);
          const vn = (rx * nx + ry * ny + rz * nz) / Math.sqrt(area2);
          const s = 0.25 * (pi + 0.5 * AIR * 0.8 * Math.abs(vn) * vn);
          const fx = s * nx, fy = s * ny, fz = s * nz;
          f[a] += fx; f[a + 1] += fy; f[a + 2] += fz; f[b] += fx; f[b + 1] += fy; f[b + 2] += fz;
          f[c] += fx; f[c + 1] += fy; f[c + 2] += fz; f[d] += fx; f[d + 1] += fy; f[d + 2] += fz;
        }
      }
      // Turning the moving air costs force, and the cloth pays it (this is what makes a loose hose thrash).
      const min = 0.2 * t.A0;
      for (let i = 1; i < R; i++) {
        const m = 3 * i, l = m - 3, h = i === R - 1 ? m : m + 3, q = AIR * Q[i];
        const u0 = Q[i] / Math.max(min, area[i - 1]), u1 = Q[i] / Math.max(min, area[i]);
        const u = 0.5 * (u0 + u1);
        let fx = q * (u * (tan[l] - tan[h]) * 0.5 + cv[l] - cv[m]), fy = q * (u * (tan[l + 1] - tan[h + 1]) * 0.5 + cv[l + 1] - cv[m + 1]), fz = q * (u * (tan[l + 2] - tan[h + 2]) * 0.5 + cv[l + 2] - cv[m + 2]);
        if (i === R - 1) { // the end cap: pressure on what is closed, recoil from what blows out
          const cap = Math.max(0, p[R - 2]) * (area[i] - 2 * t.hole) + q * u;
          fx += cap * tan[m]; fy += cap * tan[m + 1]; fz += cap * tan[m + 2];
        }
        const mag = Math.hypot(fx, fy, fz), most = 300 * t.A0, s = (mag > most ? most / mag : 1) / N;
        fx *= s; fy *= s; fz *= s;
        for (let k = 3 * (start + i * N), z = k + 3 * N; k < z; k += 3) { f[k] += fx; f[k + 1] += fy; f[k + 2] += fz; }
      }
    }
    const g = this.grab;
    if (g) for (const [k, s] of g.verts) {
      const a = 3 * k, e = 3 * g.center, m = 1 / (this.w[k] || 1);
      for (let d = 0; d < 3; d++) f[a + d] += s * m * Math.max(-900, Math.min(900, 500 * (g.target[d] - x[e + d]) - 28 * v[a + d]));
    }
  }

  solve(dt) {
    const { x, w, ca, cb, cl, ct } = this, h = 1 / (dt * dt);
    const stretch = [h / 3500, h / 260, 0, 0], squash = [h / 22, h / 12, 0, h / 50];
    // Bending is soft, so every other substep (at twice the strength) is enough.
    const end = this.tick & 1 ? ca.length : this.links;
    for (let i = 0; i < end; i++) {
      const ty = ct[i], a = 3 * ca[i], b = 3 * cb[i];
      const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9;
      const C = l - cl[i];
      if (ty === 3 && C > 0) continue;
      const wa = w[ca[i]], wb = w[cb[i]], s = C / ((wa + wb + (C > 0 ? stretch[ty] : squash[ty])) * l);
      const px = dx * s, py = dy * s, pz = dz * s;
      x[a] += px * wa; x[a + 1] += py * wa; x[a + 2] += pz * wa; x[b] -= px * wb; x[b + 1] -= py * wb; x[b + 2] -= pz * wb;
    }
    for (const c of this.attach) {
      const wa = w[c[0]]; let sum = wa;
      for (let m = 0; m < 4; m++) sum += c[5 + m] * c[5 + m] * w[c[1 + m]];
      for (let d = 0; d < 3; d++) {
        let e = x[3 * c[0] + d];
        for (let m = 0; m < 4; m++) e -= c[5 + m] * x[3 * c[1 + m] + d];
        e /= sum; x[3 * c[0] + d] -= e * wa;
        for (let m = 0; m < 4; m++) x[3 * c[1 + m] + d] += e * c[5 + m] * w[c[1 + m]];
      }
    }
  }

  collide() {
    const { x, q, ox, oz, top } = this, br = BLOWER_R * this.blow;
    for (let k = 3 * this.tubes[0].N; k < 3 * this.n; k += 3) {
      if (x[k + 1] < 0.015) { x[k + 1] = 0.015; x[k] += (q[k] - x[k]) * 0.4; x[k + 2] += (q[k + 2] - x[k + 2]) * 0.4; }
      if (x[k + 1] < top) {
        const dx = x[k] - ox, dz = x[k + 2] - oz, d = Math.hypot(dx, dz);
        if (d < br) {
          if (top - x[k + 1] < br - d) x[k + 1] = top;
          else { const s = br / (d + 1e-6); x[k] = ox + dx * s; x[k + 2] = oz + dz * s; }
        }
      }
    }
    x.set(this.pin);
  }

  stepStreamers(dt) {
    const { sx, sq, x, stripNodes: n } = this, W = [0, 0, 0];
    for (const s of this.strips) {
      const t = s.tube, m = 3 * (t.R - 1), jet = Math.max(0, t.jet) * (0.35 + 0.65 * this.params.vent), r = 3 * s.root, b = 3 * s.start;
      this.windAt(x[r + 1], W);
      for (let i = 1; i < n; i++) {
        const k = b + 3 * i, near = jet * Math.exp(-i * 0.28) * 0.8;
        const wob = near * 0.55, ph = this.time * 31 + s.phase * 5 - i * 1.4;
        const ax = t.tan[m] * near + W[0] + wob * Math.sin(ph), ay = t.tan[m + 1] * near + wob * 0.4 * Math.sin(ph * 1.3 + 1), az = t.tan[m + 2] * near + W[2] + wob * Math.cos(ph * 0.83);
        const drag = Math.min(0.9, 9 * dt);
        for (let d = 0; d < 3; d++) {
          let vel = (sx[k + d] - sq[k + d]) / dt; sq[k + d] = sx[k + d];
          vel += drag * ((d ? d === 1 ? ay : az : ax) - vel); if (d === 1) vel -= G * dt;
          sx[k + d] += vel * dt;
        }
        if (sx[k + 1] < 0.02) sx[k + 1] = 0.02;
      }
      for (let d = 0; d < 3; d++) sx[b + d] = sq[b + d] = x[r + d];
      for (let it = 0; it < 3; it++) for (let i = 1; i < n; i++) {
        const k = b + 3 * i, dx = sx[k] - sx[k - 3], dy = sx[k + 1] - sx[k - 2], dz = sx[k + 2] - sx[k - 1], l = Math.hypot(dx, dy, dz) + 1e-9, e = (l - s.seg) / l;
        const wa = i === 1 ? 0 : 0.5, wb = 1 - wa;
        sx[k] -= dx * e * wb; sx[k + 1] -= dy * e * wb; sx[k + 2] -= dz * e * wb;
        sx[k - 3] += dx * e * wa; sx[k - 2] += dy * e * wa; sx[k - 1] += dz * e * wa;
      }
    }
  }

  substep() {
    const dt = this.dt, { x, q, v, f, w, n } = this;
    this.time += dt; this.blast *= 1 - 1.1 * dt;
    this.spin += dt * ((this.on ? 1 : 0) - this.spin) * (this.on ? 2.5 : 1.8);
    this.measure(); this.flow(dt); this.forces();
    const keep = 1 - 0.25 * dt;
    for (let k = 0; k < n; k++) for (let d = 3 * k, e = d + 3; d < e; d++) {
      q[d] = x[d]; v[d] = (v[d] + f[d] * w[k] * dt) * keep; x[d] += v[d] * dt;
    }
    this.solve(dt); this.collide();
    let crack = 0;
    for (let d = 0; d < 3 * n; d++) {
      let nv = (x[d] - q[d]) / dt; if (nv > 40) nv = 40; else if (nv < -40) nv = -40;
      const a = nv - v[d]; crack += a * a; v[d] = nv;
    }
    this.snap += (Math.sqrt(crack / n) - this.snap) * 0.03;
    this.smooth();
    if (++this.tick % BATCH === 0) { this.masses(); this.stepStreamers(dt * BATCH); return true; }
    return false;
  }

  // Fabric's internal friction: neighbours on a ring share a little velocity.
  smooth() {
    const { v } = this, b = 0.03;
    for (const t of this.tubes) for (let i = t === this.tubes[0] ? 1 : 0; i < t.R; i++) for (let d = 0; d < 3; d++) {
      const k0 = 3 * (t.start + i * t.N) + d, last = k0 + 3 * (t.N - 1), first = v[k0]; let prev = v[last];
      for (let k = k0; k <= last; k += 3) { const cur = v[k], nx = k === last ? first : v[k + 3]; v[k] = cur + b * (0.5 * (prev + nx) - cur); prev = cur; }
    }
  }

  startGrab(vertex, target) {
    const { x } = this, verts = [], c = 3 * vertex;
    for (let k = this.tubes[0].N; k < this.n; k++) {
      const d = Math.hypot(x[3 * k] - x[c], x[3 * k + 1] - x[c + 1], x[3 * k + 2] - x[c + 2]);
      if (d < 0.32) verts.push([k, 1 - d / 0.34]);
    }
    this.grab = { center: vertex, verts, target: [...target] };
  }

  push(vertex, dir, speed) {
    const { x, v } = this, c = 3 * vertex;
    for (let k = this.tubes[0].N; k < this.n; k++) {
      const d = Math.hypot(x[3 * k] - x[c], x[3 * k + 1] - x[c + 1], x[3 * k + 2] - x[c + 2]), s = speed * Math.exp(-d * d * 8);
      if (s > 0.01) for (let e = 0; e < 3; e++) v[3 * k + e] += dir[e] * s;
    }
  }

  stats() {
    const b = this.tubes[0], R = b.R; let slack = 0, low = 1, at = 0;
    for (let i = 1; i < R - 1; i++) { const a = b.area[i] / b.A0; if (a < low) { low = a; at = i; } if (a < 0.5) slack++; }
    return { tip: b.c[3 * R - 2], tipX: b.c[3 * R - 3] - this.ox, tipZ: b.c[3 * R - 1] - this.oz, pressure: b.p[1], flow: b.Q[0], out: b.Q[R - 1], pinch: low, pinchAt: at / R, slack: slack / R,
      speed: Math.hypot(b.cv[3 * R - 3], b.cv[3 * R - 2], b.cv[3 * R - 1]) };
  }
}

// Keep parts of tube guys from passing through each other: rings act as soft balls.
function ringContacts(A, B) {
  for (let ta = 0; ta < 3; ta++) for (let tb = A === B ? ta : 0; tb < 3; tb++) {
    const s = A.tubes[ta], t = B.tubes[tb], same = A === B && ta === tb, joined = A === B && ta === 0 && tb > 0;
    for (let i = 1; i < s.R; i++) {
      const ra = Math.sqrt(s.area[i] / Math.PI) * 0.9 + 0.02, gap = Math.ceil(2.6 * s.r / s.len);
      for (let j = same ? i + gap : 1; j < t.R; j++) {
        if (joined && j * t.len < s.r * 1.6 && Math.abs(i - A.junction) * s.len < s.r * 3) continue;
        const a = 3 * i, b = 3 * j, dx = t.c[b] - s.c[a], dy = t.c[b + 1] - s.c[a + 1], dz = t.c[b + 2] - s.c[a + 2];
        const r = ra + Math.sqrt(t.area[j] / Math.PI) * 0.9 + 0.02, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r * r || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
        const vn = (t.cv[b] - s.cv[a]) * nx + (t.cv[b + 1] - s.cv[a + 1]) * ny + (t.cv[b + 2] - s.cv[a + 2]) * nz;
        const want = Math.min(2.5, (r - d) * 14) - vn; if (want <= 0) continue;
        const ma = s.A0 * s.len, mb = t.A0 * t.len, ka = 0.35 * want * mb / (ma + mb), kb = 0.35 * want * ma / (ma + mb);
        for (let k = 3 * (s.start + i * s.N), z = k + 3 * s.N; k < z; k += 3) { A.v[k] -= nx * ka; A.v[k + 1] -= ny * ka; A.v[k + 2] -= nz * ka; }
        for (let k = 3 * (t.start + j * t.N), z = k + 3 * t.N; k < z; k += 3) { B.v[k] += nx * kb; B.v[k + 1] += ny * kb; B.v[k + 2] += nz * kb; }
      }
    }
  }
}

export class World {
  constructor() { this.guys = []; this.acc = 0; }
  get dt() { return this.guys.length ? this.guys[0].dt : 1 / 960; }
  // Run up to `max` seconds of simulation; returns the substeps done.
  advance(seconds, max = 1 / 30) {
    this.acc = Math.min(this.acc + seconds, max);
    let done = 0;
    const dt = this.dt;
    while (this.acc >= dt) { this.acc -= dt; this.substep(); done++; }
    return done;
  }
  substep() {
    let batch = false;
    for (const g of this.guys) batch = g.substep() || batch;
    if (batch) for (let i = 0; i < this.guys.length; i++) for (let j = i; j < this.guys.length; j++) ringContacts(this.guys[i], this.guys[j]);
  }
}
