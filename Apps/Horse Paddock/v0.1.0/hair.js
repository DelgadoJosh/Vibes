// Mane, forelock and tail. Every lock is a small rope of points that wants to lie as it was baked, but swings, streams and hangs.
import * as T from './lib/three.bundle.js';
import { BONES } from './rig.js';
import { hairLight } from './coat.js';

function strandTexture() { // locks of fine strands: solid at the root, ragged at the tip
  const w = 256, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let q = 0; q < 2; q++) { const x0 = q * 128; x.save(); x.beginPath(); x.rect(x0, 0, 128, h); x.clip();
    for (let i = 0; i < 150; i++) { const a = x0 + 10 + r() * 108, end = h * (0.55 + 0.45 * r() ** 0.6), b = x0 + 64 + (a - x0 - 64) * (0.35 + 0.5 * r()), l = 120 + r() * 135; x.strokeStyle = `rgb(${l},${l},${l})`; let W = 1.4 + r() * 2.2; const wob = (r() - 0.5) * 26, n = 24;
      for (let k = 0; k < n; k++) { const f = (t) => [a + (b - a) * t * t + wob * Math.sin(t * 4 + i) * t, t * end], [px, py] = f(k / n), [qx, qy] = f((k + 1) / n); x.lineWidth = W * (1 - 0.75 * k / n); x.beginPath(); x.moveTo(px, py); x.lineTo(qx, qy); x.stroke(); } }
    x.restore(); }
  const img = x.getImageData(0, 0, w, h); // spread colour into the gaps so mip levels don't pick up black
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] < 8) { img.data[i] = img.data[i + 1] = img.data[i + 2] = 170; } const t = new T.DataTexture(new Uint8Array(img.data.buffer), w, h); t.flipY = false; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const PHYS = [ // spring to the baked shape at root and tip, air drag, damping, stiffness along the lock, share of its weight the baked shape already carries
  { k0: 500, k1: 48, drag: 0.42, damp: 20, bend: 0.3, held: 0.55, lift: 0.8 }, { k0: 700, k1: 60, drag: 0.2, damp: 45, bend: 0.25, held: 0.9, lift: 0.45 }, { k0: 400, k1: 2.5, drag: 0.5, damp: 18, bend: 0.3, held: 0.25 },
];
export class Hair {
  constructor(m, bin, bones) {
    const n = this.n = m.count, S = this.S = m.seg, V = n * S; this.bones = bones; this.rp = new Float32Array(bin, m.p, V * 3); this.rn = new Float32Array(bin, m.n, V * 3); this.w = new Float32Array(bin, m.w, n * 4); this.j = new Uint8Array(bin, m.j, n * 4); this.kind = new Uint8Array(bin, m.k, n);
    this.p = new Float32Array(V * 3); this.v = new Float32Array(V * 3); this.g = new Float32Array(V * 3); this.nr = new Float32Array(V * 3); this.len = new Float32Array(V); this.seed = Float32Array.from({ length: n }, () => Math.random());
    for (let i = 0; i < V; i++) if (i % S) this.len[i] = Math.hypot(this.rp[3 * i] - this.rp[3 * i - 3], this.rp[3 * i + 1] - this.rp[3 * i - 2], this.rp[3 * i + 2] - this.rp[3 * i - 1]);
    this.arc = new Float32Array(V); for (let i = 0; i < V; i++) if (i % S) this.arc[i] = this.arc[i - 1] + this.len[i];
    { let lo = 9, hi = -9; for (let i = 0; i < n; i++) if (!this.kind[i]) { const x = this.rp[3 * i * S]; lo = Math.min(lo, x); hi = Math.max(hi, x); } this.bin = Uint8Array.from({ length: n }, (_, i) => this.kind[i] ? 15 + this.kind[i] : 0); this.along = Float32Array.from({ length: n }, (_, i) => this.kind[i] ? 0 : Math.min(14.999, (this.rp[3 * i * S] - lo) / (hi - lo) * 15)); }
    const geo = this.geo = new T.BufferGeometry(), dyn = (k, s) => { const a = new T.BufferAttribute(new Float32Array(V * 2 * s), s); a.setUsage(T.DynamicDrawUsage); geo.setAttribute(k, a); return a.array; }; this.P = dyn('position', 3); this.N = dyn('normal', 3); this.D = dyn('hair', 3);
    const uv = new Float32Array(V * 4), tint = new Float32Array(V * 2), idx = [];
    for (let i = 0; i < n; i++) { const half = this.seed[i] < 0.5 ? 0 : 0.5, flip = this.seed[i] * 7 % 1 < 0.5, t = 0.78 + 0.44 * (this.seed[i] * 13 % 1); for (let s = 0; s < S; s++) for (let e = 0; e < 2; e++) { const q = (i * S + s) * 2 + e; uv[2 * q] = half + (e ^ flip ? 0.49 : 0.01); uv[2 * q + 1] = s / (S - 1); tint[q] = t; } for (let s = 0; s + 1 < S; s++) { const a = (i * S + s) * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); } }
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2)); geo.setAttribute('tint', new T.BufferAttribute(tint, 1)); geo.setIndex(idx);
    const U = this.U = { uShine: { value: 1 }, uGloss: { value: new T.Color('#fff0dd') }, uTip: { value: new T.Color('#000') } }, map = strandTexture();
    const mat = this.mat = new T.MeshPhysicalMaterial({ map, side: T.DoubleSide, alphaTest: 0.3, alphaToCoverage: true, roughness: 0.6, specularIntensity: 0.3 });
    mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 hair; attribute float tint; varying vec3 vDir; varying float vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDir = normalMatrix * hair; vTint = tint;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTint; uniform vec3 uTip;').replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${hairLight}`)
        .replace('#include <map_fragment>', `vec4 st = texture2D(map, vMapUv); float lum = st.r; st.a = min(1., st.a * (1. + .9 * smoothstep(0., 3., length(fwidth(vMapUv * vec2(256., 512.)))))); diffuseColor.a = st.a; diffuseColor.rgb = mix(diffuse, uTip, .5 * vMapUv.y * vMapUv.y) * (.35 + .95 * lum) * vTint * mix(.62, 1., smoothstep(0., .35, vMapUv.y)); gJit = (lum - .7) * 1.5; gHairMask = .55;`)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
    this.mesh = new T.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.customDepthMaterial = new T.MeshDepthMaterial({ map, alphaTest: 0.45, side: T.DoubleSide }); // so the shadow has gaps too
    this.inv = BONES.map((b) => b.p); this.first = true;
  }
  paint(k) { this.mat.color.set(k.mane); this.U.uTip.value.set(k.mane).lerp(new T.Color(k.base), 0.25); this.U.uShine.value = 0.9; }
  reset() { this.first = true; }
  skin() { // where every point would be if the hair were glued on
    const { n, S, rp, rn, g, nr, bones, inv } = this, M = new Float64Array(12);
    for (let i = 0; i < n; i++) {
      M.fill(0); for (let q = 0; q < 4; q++) { const w = this.w[4 * i + q]; if (!w) continue; const j = this.j[4 * i + q], e = bones[j].matrixWorld.elements, o = inv[j]; for (let r = 0; r < 3; r++) { M[r] += w * e[r]; M[3 + r] += w * e[4 + r]; M[6 + r] += w * e[8 + r]; M[9 + r] += w * (e[12 + r] - e[r] * o[0] - e[4 + r] * o[1] - e[8 + r] * o[2]); } }
      for (let s = 0; s < S; s++) { const a = 3 * (i * S + s), x = rp[a], y = rp[a + 1], z = rp[a + 2], u = rn[a], v = rn[a + 1], w = rn[a + 2]; for (let r = 0; r < 3; r++) { g[a + r] = M[r] * x + M[3 + r] * y + M[6 + r] * z + M[9 + r]; nr[a + r] = M[r] * u + M[3 + r] * v + M[6 + r] * w; } }
      this.down = this.down || new Float32Array(n * 3); for (let r = 0; r < 3; r++) this.down[3 * i + r] = -M[3 + r];
    }
  }
  step(dt, m, wind) {
    this.skin(); const { n, S, p, v, g, nr, len, kind, down } = this; if (this.first) { p.set(g); v.fill(0); this.first = false; }
    dt = Math.min(dt, 1 / 24); const hv = [Math.cos(m.yaw) * m.v, 0, -Math.sin(m.yaw) * m.v], sub = dt > 1 / 45 ? 2 : 1, h = dt / sub, t = m.t;
    for (let i = 0; i < n; i++) {
      const K = PHYS[kind[i]], sd = this.seed[i], gust = 0.65 + 0.5 * Math.sin(t * 1.9 + p[3 * i * S] * 0.8 + sd * 0.7) + 0.3 * Math.sin(t * 5.3 + sd * 2), G = 9.8 * K.held, ax = -G * down[3 * i], ay = -9.8 - G * down[3 * i + 1], az = -G * down[3 * i + 2]; // gravity, less what the baked shape already allows for
      { const a = 3 * i * S; for (let r = 0; r < 3; r++) { p[a + r] = g[a + r]; v[a + r] = 0; } }
      for (let q = 0; q < sub; q++) for (let s = 1; s < S; s++) {
        const a = 3 * (i * S + s), b = a - 3, f = s / (S - 1), k = K.k0 * (K.k1 / K.k0) ** Math.sqrt(f), in0 = K.damp * 0.35, dr = K.drag * (0.4 + 0.6 * f) * (0.88 + 0.24 * sd), c = 1 / (1 + h * (in0 + dr) + h * h * k), ox = p[a], oy = p[a + 1], oz = p[a + 2];
        // implicit in the spring and drag, so it can't blow up
        let vx = (v[a] + h * (k * (g[a] - ox) + ax * (0.3 + 0.7 * f) + dr * wind[0] * gust + in0 * hv[0])) * c, vy = (v[a + 1] + h * (k * (g[a + 1] - oy) + ay * (0.3 + 0.7 * f))) * c, vz = (v[a + 2] + h * (k * (g[a + 2] - oz) + az * (0.3 + 0.7 * f) + dr * wind[2] * gust + in0 * hv[2])) * c;
        if (s > 1) { const u = a - 3, w = K.bend * 0.5; vx += (v[u] - vx) * w; vy += (v[u + 1] - vy) * w; vz += (v[u + 2] - vz) * w; }
        let x = ox + vx * h, y = oy + vy * h, z = oz + vz * h; if (s > 1) { const c0 = b - 3, k2 = K.bend, l1 = len[i * S + s] / len[i * S + s - 1], rx = g[a] - g[b] - (g[b] - g[c0]) * l1, ry = g[a + 1] - g[b + 1] - (g[b + 1] - g[c0 + 1]) * l1, rz = g[a + 2] - g[b + 2] - (g[b + 2] - g[c0 + 2]) * l1; // keep the lock's own curve, so it never kinks
          x += (p[b] + (p[b] - p[c0]) * l1 + rx - x) * k2; y += (p[b + 1] + (p[b + 1] - p[c0 + 1]) * l1 + ry - y) * k2; z += (p[b + 2] + (p[b + 2] - p[c0 + 2]) * l1 + rz - z) * k2; }
        let dx = x - p[b], dy = y - p[b + 1], dz = z - p[b + 2]; const l = Math.hypot(dx, dy, dz) || 1e-6, u = len[i * S + s] / l; x = p[b] + dx * u; y = p[b + 1] + dy * u; z = p[b + 2] + dz * u;
        if (s > 1) { const w = 0.9 * (u - 1) / h; v[b] -= dx * w; v[b + 1] -= dy * w; v[b + 2] -= dz * w; } // hand the pull back up the lock (dynamic follow-the-leader), or the tips whip about
        const e = (x - g[a]) * nr[a] + (y - g[a + 1]) * nr[a + 1] + (z - g[a + 2]) * nr[a + 2], lim = -0.003; if (kind[i] !== 2 && e < lim) { x += nr[a] * (lim - e); y += nr[a + 1] * (lim - e); z += nr[a + 2] * (lim - e); } if (y < 0.03) y = 0.03;
        if (kind[i] !== 2) { // the mane may lift to about level and the forelock less, so neither stands on end when the horse drops away beneath it
          const d = 3 * i, lift = -((x - g[a]) * down[d] + (y - g[a + 1]) * down[d + 1] + (z - g[a + 2]) * down[d + 2]), most = K.lift * this.arc[i * S + s]; if (lift > most * 0.6) { const w = 0.6 * most + 0.4 * most * Math.tanh((lift - 0.6 * most) / (0.4 * most)) - lift; x -= down[d] * w; y -= down[d + 1] * w; z -= down[d + 2] * w; } }
        vx = (x - ox) / h; vy = (y - oy) / h; vz = (z - oz) / h; { const sp = Math.hypot(vx - hv[0], vy, vz - hv[2]), q2 = sp > 5 ? 5 / sp : 1; v[a] = hv[0] + (vx - hv[0]) * q2; v[a + 1] = vy * q2; v[a + 2] = hv[2] + (vz - hv[2]) * q2; } p[a] = x; p[a + 1] = y; p[a + 2] = z;
      }
    }
    this.gather(dt); this.draw();
  }
  gather(dt) { // locks lie against each other: pull each one toward how its neighbours have moved, so the tail and mane stay one body
    const { n, S, p, v, g, kind, bin, along } = this, B = this.sum = this.sum || new Float64Array(18 * S * 7), c = [1 - Math.exp(-dt * 14), 1 - Math.exp(-dt * 10), 1 - Math.exp(-dt * 11)]; B.fill(0);
    // the mane is averaged at 16 places along the neck and blended between them, or it would bunch into 16 tufts
    for (let i = 0; i < n; i++) { const j = bin[i] || Math.floor(along[i]), f = bin[i] ? 0 : along[i] - j; for (let e = 0; e < 2; e++) { const w = e ? f : 1 - f; if (!w) continue; for (let s = 1; s < S; s++) { const a = 3 * (i * S + s), o = ((j + e) * S + s) * 7; for (let r = 0; r < 3; r++) { B[o + r] += w * (p[a + r] - g[a + r]); B[o + 3 + r] += w * v[a + r]; } B[o + 6] += w; } } }
    for (let i = 0; i < n; i++) { const k = c[kind[i]], j = bin[i] || Math.floor(along[i]), f = bin[i] ? 0 : along[i] - j; for (let s = 1; s < S; s++) { const a = 3 * (i * S + s), o = (j * S + s) * 7, q = f ? o + S * 7 : o, u = (1 - f) / (B[o + 6] || 1), w = f / (B[q + 6] || 1); for (let r = 0; r < 3; r++) { p[a + r] += (B[o + r] * u + B[q + r] * w - p[a + r] + g[a + r]) * k; v[a + r] += (B[o + 3 + r] * u + B[q + 3 + r] * w - v[a + r]) * k; } } }
  }
  draw() {
    const { n, S, p, nr, P, N, D, kind } = this;
    for (let i = 0; i < n; i++) for (let s = 0; s < S; s++) {
      const a = 3 * (i * S + s), b = s ? a - 3 : a, c = s < S - 1 ? a + 3 : a, f = s / (S - 1); let dx = p[c] - p[b], dy = p[c + 1] - p[b + 1], dz = p[c + 2] - p[b + 2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      let wx = nr[a + 1] * dz - nr[a + 2] * dy, wy = nr[a + 2] * dx - nr[a] * dz, wz = nr[a] * dy - nr[a + 1] * dx; const wl = Math.hypot(wx, wy, wz) || 1, base = kind[i] === 2 ? 0.024 : kind[i] ? 0.013 : 0.02, half = base * (0.75 + 0.5 * f - 0.35 * f * f) / wl; wx *= half; wy *= half; wz *= half;
      let nx = wy * dz - wz * dy, ny = wz * dx - wx * dz, nz = wx * dy - wy * dx; const nl = Math.hypot(nx, ny, nz) || 1, sg = nx * nr[a] + ny * nr[a + 1] + nz * nr[a + 2] < 0 ? -1 / nl : 1 / nl; nx *= sg; ny *= sg; nz *= sg; const q = 2 * a;
      for (let e = 0; e < 2; e++) { const o = q + 3 * e, sgn = e ? 1 : -1; P[o] = p[a] + wx * sgn; P[o + 1] = p[a + 1] + wy * sgn; P[o + 2] = p[a + 2] + wz * sgn; const cu = sgn * 0.45 / half; N[o] = nx + wx * cu / wl; N[o + 1] = ny + wy * cu / wl; N[o + 2] = nz + wz * cu / wl; D[o] = dx; D[o + 1] = dy; D[o + 2] = dz; }
    }
    for (const k of ['position', 'normal', 'hair']) this.geo.attributes[k].needsUpdate = true;
  }
}
