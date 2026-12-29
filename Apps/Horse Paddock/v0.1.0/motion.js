// How the horse moves. Hooves are planted in the world and the legs are solved to reach them, so feet don't skate.
// Each gait is only a footfall pattern (when each hoof lands, for how long) plus how the trunk rides over it.
import * as T from './lib/three.bundle.js';
import { BONES, IDX, HEAD, headPt } from './rig.js';
const { sin, cos, PI, min, max, abs, hypot, atan2, acos, sqrt, exp, sign } = Math, TAU = 2 * PI;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t, frac = (x) => x - Math.floor(x);
const rest = (n) => BONES[IDX[n]].p, Zax = new T.Vector3(0, 0, 1), Xax = new T.Vector3(1, 0, 0), Yax = new T.Vector3(0, 1, 0);
const rot = (a, x, y) => [cos(a) * x - sin(a) * y, sin(a) * x + cos(a) * y];

export const GAITS = { Stand: 0, Walk: 1.6, Trot: 3.7, Canter: 6.2, Gallop: 11.5 };
// speed: stride length, share of the stride each hoof is down, landing times (LH, LF, RH, RF), lift, trunk bounce (2x and 1x per stride), pitch, spine flex, neck
const ROWS = [
  { v: 0.0, L: 1.25, duty: 0.7, off: [0, 0.25, 0.5, 0.75], lift: 0.07, b2: 0.006, b1: 0, pitch: 0, flex: 0, neck: 0, low: 0 },
  { v: 1.6, L: 1.75, duty: 0.62, off: [0, 0.25, 0.5, 0.75], lift: 0.09, b2: 0.013, b1: 0, pitch: 0, flex: 0, neck: -0.1, low: 0.012 },
  { v: 2.3, L: 1.95, duty: 0.55, off: [0, 0.27, 0.5, 0.77], lift: 0.11, b2: 0.016, b1: 0, pitch: 0, flex: 0, neck: -0.08, low: 0.016 },
  { v: 3.0, L: 2.25, duty: 0.42, off: [0, 0.5, 0.5, 1.0], lift: 0.17, b2: 0.034, b1: 0, pitch: 0, flex: 0, neck: 0.03, low: 0.012 },
  { v: 4.4, L: 2.85, duty: 0.355, off: [0, 0.5, 0.5, 1.0], lift: 0.19, b2: 0.04, b1: 0, pitch: 0, flex: 0, neck: 0.03, low: 0.016 },
  { v: 5.3, L: 3.1, duty: 0.35, off: [-0.12, 0.12, 0.6, 0.88], lift: 0.2, b2: 0, b1: 0.045, pitch: 0.075, flex: 0.1, neck: 0, low: 0.03 },
  { v: 7.2, L: 3.9, duty: 0.29, off: [-0.12, 0.12, 0.6, 0.88], lift: 0.21, b2: 0, b1: 0.05, pitch: 0.075, flex: 0.14, neck: -0.06, low: 0.04 },
  { v: 9.0, L: 4.9, duty: 0.235, off: [-0.26, 0.17, 0.6, 1.03], lift: 0.23, b2: 0, b1: 0.045, pitch: 0.06, flex: 0.22, neck: -0.2, low: 0.055 },
  { v: 13, L: 6.3, duty: 0.185, off: [-0.27, 0.16, 0.6, 1.02], lift: 0.24, b2: 0, b1: 0.045, pitch: 0.055, flex: 0.26, neck: -0.28, low: 0.065 },
];
export function gaitAt(v) {
  let i = 0; while (i < ROWS.length - 2 && v > ROWS[i + 1].v) i++; const a = ROWS[i], b = ROWS[i + 1], t = sm(0, 1, (v - a.v) / (b.v - a.v)), o = {};
  for (const k in a) o[k] = k === 'off' ? a.off.map((x, j) => mix(x, b.off[j], t)) : mix(a[k], b[k], k === 'L' ? clamp((v - a.v) / (b.v - a.v)) : t); return o;
}
export const gaitName = (v) => (v < 0.15 ? 'Standing' : v < 2.6 ? 'Walk' : v < 4.9 ? 'Trot' : v < 8.2 ? 'Canter' : 'Gallop');

const TOE = 0.079, BACK = 0.085; // toe ahead of the coffin joint; joint height
const LEGS = [['hind', 'L'], ['fore', 'L'], ['hind', 'R'], ['fore', 'R']].map(([k, S]) => {
  const f = k === 'fore', names = (f ? ['scap', 'hum', 'rad', 'fcan', 'fpas', 'fhoof'] : ['fem', 'tib', 'hcan', 'hpas', 'hhoof']).map((n) => n + S), p = names.map(rest);
  return { f, S, side: S === 'L' ? -1 : 1, names, p, parent: f ? 'thorax' : 'pelvis', seg: p.slice(1).map((q, i) => [q[0] - p[i][0], q[1] - p[i][1]]), top: p[0], fet: p[p.length - 2], cof: p[p.length - 1], toe: [p[p.length - 1][0] + TOE, 0, p[p.length - 1][2]] };
});
const A = [0, 0], REST_NECK = ['neck1', 'neck2', 'neck3', 'neck4'], NW = [0.34, 0.26, 0.22, 0.18], GW = [0.46, 0.26, 0.16, 0.12];
const spring = (o, k, to, dt, w = 6) => { const v = 'd' + k, a = w * w * (to - o[k]) - 2 * w * (o[v] || 0); o[v] = (o[v] || 0) + a * dt; o[k] += o[v] * dt; return o[k]; };

export class Motion {
  constructor(bones) {
    this.b = bones; this.x = 0; this.z = 0; this.yaw = 0; this.v = 0; this.want = 0; this.turn = 0; this.wantTurn = 0; this.phase = 0; this.t = 0; this.hits = [];
    this.legs = LEGS.map((l) => ({ ...l, down: true, at: [l.toe[0], l.toe[2]], u: 0, u0: 0, from: [0, 0], y: 0, pitch: 0, pas: 0, load: 1, T: [l.toe[0], 0, l.toe[2]], miss: 0, breakover: 0 }));
    this.s = { neck: 0, neckYaw: 0, headP: 0, headY: 0, headR: 0, low: 0, graze: 0, tail: 0, tailYaw: 0, sink: 0, bob: 0, pitch: 0, roll: 0, sway: 0, flex: 0, jaw: 0, shift: 0, bend: 0, earL: 0, earR: 0, earLy: 0, earRy: 0 };
    this.look = null; this.ears = [0, 0, 0, 0]; this.jaw = 0; this.graze = 0; this.rear = -1; this.swish = 0; this.blink = 0; this.lidDown = 0; this.excite = 0; this.lean = 0; this.stampLeg = -1; this.stampT = 0; this.shake = 0; this.nod = 0; this.muzzle = [1.44, 1.42];
    this.q = new T.Quaternion(); this.q2 = new T.Quaternion(); this.m = new T.Matrix4(); this.vv = new T.Vector3(); this.idle = true; this.step(1 / 60);
  }
  /** World point to the horse's own frame (yaw and place only). */
  local(x, z) { const dx = x - this.x, dz = z - this.z, c = cos(this.yaw), s = sin(this.yaw); return [dx * c - dz * s, dx * s + dz * c]; }
  world(x, z) { const c = cos(this.yaw), s = sin(this.yaw); return [this.x + x * c + z * s, this.z - x * s + z * c]; }
  startRear() { if (this.rear < 0 && this.v < 0.4) { this.rear = 0; return true; } return false; }

  step(dt) {
    dt = min(dt, 1 / 20); if (dt <= 0) return; this.t += dt; this.hits.length = 0; const t = this.t, S = this.s;
    const acc = this.want > this.v ? 2.6 : 3.4; this.v += clamp(this.want - this.v, -acc * dt, acc * dt); if (this.v < 0.02 && this.want === 0) this.v = 0;
    const v = this.v, lim = v < 0.3 ? 0.9 : min(1.25, 4.6 / max(v, 0.1)); this.turn += clamp(clamp(this.wantTurn, -lim, lim) - this.turn, -3 * dt, 3 * dt); if (this.rear >= 0) this.turn = 0;
    this.yaw += this.turn * dt; this.x += cos(this.yaw) * v * dt; this.z -= sin(this.yaw) * v * dt;
    const g = this.g = gaitAt(v), spin = abs(this.turn), moving = v > 0.12 || this.want > 0.12 || spin > 0.08, freq = moving ? max(v / g.L, 0.5 + 0.5 * min(1, spin) * (1 - sm(0.5, 1.5, v)) + 0.25 * sm(0, 0.8, this.want - v)) : 0; this.freq = freq; this.phase = frac(this.phase + freq * dt); this.idle = !moving;
    const Tst = moving ? g.duty / freq : 0;

    // ---- rearing: 0..1 through the whole move
    let up = 0, paw = 0; if (this.rear >= 0) { this.rear += dt / 3.1; const r = this.rear; up = r < 0.12 ? -0.09 * sin(r / 0.12 * PI) : sm(0.12, 0.42, r) * (1 - sm(0.66, 0.93, r)); paw = sm(0.3, 0.45, r) * (1 - sm(0.68, 0.84, r)); if (r >= 1) this.rear = -1; }
    this.up = up;

    // ---- hooves
    const stepping = this.legs.some((l) => !l.down);
    this.legs.forEach((l, i) => {
      const reach = v * Tst / 2, nx = l.toe[0] + (l.f ? -0.005 : 0.06) * sm(1, 4, v), nz = l.toe[2] * (1 - 0.22 * sm(1.5, 7, v)), hx = l.toe[0] + (l.f && this.graze > 0.3 ? 0.17 * l.side * (this.lead || 1) : 0); // one foreleg forward to graze
      const land = () => { const a = this.turn * Tst / 2, X = nx + reach, c = cos(a), s = sin(a); return [X * c + nz * s, -X * s + nz * c]; };
      if (this.rear >= 0 && l.f && up > 0.02 || l.air) { // forelegs off the ground
        if (!l.air) { l.air = 1; l.down = false; l.from = this.local(...l.at); }
        if (this.rear < 0 || (this.rear > 0.8 && up < 0.03)) { l.air = 0; l.down = true; l.at = this.world(l.toe[0], l.toe[2]); l.y = 0; l.pitch = 0; l.pas = 0.2; l.load = 1.3; this.hits.push({ leg: i, v: 4, x: l.at[0], z: l.at[1] }); }
        return;
      }
      if (moving) {
        const p = frac(this.phase - g.off[i]), st = p < g.duty;
        if (l.down) {
          const o = this.local(...l.at), late = o[0] < nx - max(reach, 0.25) - 0.13 || o[0] > nx + reach + 0.22 || abs(o[1] - nz) > 0.24 || l.miss > 0.003; if (st) { l.hold = false; l.stp = p / g.duty; }
          if ((!st && !l.hold) || late) { l.down = false; l.u = 0; l.from = o; l.p0 = l.pitch; l.own = p < g.duty * 0.6 || p > mix(g.duty, 1, 0.6); l.p1 = p; l.stp = 0; }
        } else {
          if (l.own) l.u += dt * max(freq / (1 - g.duty), 3.2); else l.u = p >= l.p1 ? max(l.u, (p - l.p1) / (1 - l.p1)) : max(1, l.u); // lands exactly when the footfall pattern says
          if (l.u >= 1) { this.plant(l, i, land()); l.hold = !st; }
        }
      } else {
        l.stp = 0.4; const off = l.down ? this.local(...l.at) : null;
        if (l.down) { const d = hypot(off[0] - hx, off[1] - l.toe[2]), stamp = this.stampLeg === i; if ((d > 0.075 && !stepping && this.rear < 0 && !this.legs.some((q) => !q.down)) || stamp) { l.down = false; l.u = 0; l.u0 = 0; l.from = off; l.p0 = l.pitch; l.stamp = stamp; if (stamp) this.stampLeg = -1; } }
        else { l.u += dt / (l.stamp ? 0.55 : 0.42); if (l.u >= 1) { this.plant(l, i, [hx, l.toe[2]]); l.stamp = false; } }
      }
      if (l.down) {
        const [lx, lz] = this.local(...l.at), s = l.stp ?? 0.4, fast = sm(0.3, 3, v), brk = moving ? sm(0.72 - 0.08 * fast, 1, s) : 0; l.T = [lx, 0, lz]; l.y = 0;
        l.load = moving ? sin(PI * clamp(s * 1.02)) * (0.9 + 0.5 * sm(2, 9, v)) : 1; l.pitch = -brk * brk * (l.f ? 0.95 : 0.95); l.pas = (moving ? 0.02 + 0.3 * l.load * (0.5 + 0.5 * fast) : 0) + l.pitch * 0.55; l.lp = l.pas;
      } else {
        const u = l.u, [ax, az] = l.from, [bx, bz] = moving ? land() : [hx, l.toe[2]], e = u < 1 ? mix(sm(0, 1, u), 1 - (1 - u) ** 2, 0.25) * (1 - 0.0) + 0.05 * sin(PI * u) * u * sm(1, 4, v) : 1;
        const h = moving ? g.lift * (l.f ? 1.05 : 0.85) : l.stamp ? 0.17 : 0.055, arch = u ** 0.75, pk = sin(PI * arch); l.T = [ax + (bx - ax) * e, h * pk * (0.55 + 0.45 * pk), az + (bz - az) * u];
        const fold = moving ? mix(0.7, l.f ? 1.75 : 1.35, sm(1, 4.5, v)) : l.stamp ? 0.9 : 0.45, w = u < 0.36 ? sm(0, 0.36, u) : 1 - sm(0.36, 0.9, u); l.pitch = mix((l.p0 || 0) * (1 - sm(0, 0.45, u)), -fold, w) + 0.1 * sm(0.75, 0.95, u) * (1 - sm(0.96, 1, u)) * sm(0.5, 2, v);
        l.pas = mix(l.lp || 0, l.pitch * 0.8 - 0.25 * w, sm(0, 0.3, u)); l.load = 0;
      }
    });

    // ---- trunk
    const ph = this.phase, two = cos(2 * TAU * (ph - g.duty / 2)), one = cos(TAU * (ph - 0.05)), run = sm(4.6, 5.4, v), k2 = sm(0.2, 1.2, v);
    spring(S, 'bob', -g.b2 * two * k2 - g.b1 * one * -1 * 0 + g.b1 * cos(TAU * (ph - 0.5)) , dt, 40); S.low = mix(S.low, g.low + 0.1 * max(0, -up) + 0.008 * this.graze, 1 - exp(-6 * dt));
    const pitch = g.pitch * cos(TAU * (ph - 0.62)), flex = g.flex * cos(TAU * (ph - 0.5)); spring(S, 'pitch', pitch, dt, 40); spring(S, 'flex', flex, dt, 40);
    const sway = 0.018 * sin(TAU * (ph - 0.06)) * k2 * (1 - sm(2, 3.4, v)); spring(S, 'sway', sway, dt, 30); spring(S, 'roll', clamp(-this.turn * v / 9.8 * 0.55, -0.24, 0.24) + 0.03 * sin(TAU * (ph + 0.12)) * k2 * (1 - sm(2, 3.4, v)), dt, 14); spring(S, 'bend', clamp(this.turn * 0.22, -0.22, 0.22), dt, 5);
    if (this.idle && this.rear < 0) { if (t > (this.nextShift || 0)) { this.nextShift = t + 5 + Math.random() * 7; this.shiftTo = (Math.random() - 0.5) * 0.045; } } else this.shiftTo = 0; spring(S, 'shift', this.shiftTo || 0, dt, 2.2);
    const B = this.b, breath = sin(t * TAU * (this.breathHz = mix(0.2, 0.55, this.excite))); this.breath = breath; this.excite += (sm(2, 11, v) - this.excite) * dt * (sm(2, 11, v) > this.excite ? 0.25 : 0.05);
    const bp = rest('body'), rearA = up * (up > 0 ? 0.82 : 0.6), P = S.pitch + rearA - 0.028 * this.graze, hip = [-0.5, 1.26], r0 = rot(P, bp[0] - hip[0], bp[1] - hip[1]), pivot = clamp(abs(up) * 3), x0 = mix(bp[0], hip[0] + r0[0] - 0.13 * max(0, up), pivot), y0 = mix(bp[1], hip[1] + r0[1] - 0.09 * max(0, up), pivot);
    B.body.position.set(x0 + 0.004 * breath * 0, y0 + S.bob - S.low + 0.0015 * breath, S.sway + S.shift);
    B.body.quaternion.setFromAxisAngle(Zax, P).premultiply(this.q.setFromAxisAngle(Xax, S.roll + S.shift * 0.5));
    B.pelvis.quaternion.setFromAxisAngle(Zax, -S.flex * 0.75 + 0.02 * sin(TAU * 2 * ph) * k2 * (1 - run) - 0.12 * max(0, up)).multiply(this.q.setFromAxisAngle(Yax, -S.bend * 0.45 + 0.045 * sin(TAU * (ph + 0.1)) * k2 * (1 - run))).multiply(this.q.setFromAxisAngle(Xax, -0.05 * sin(TAU * (ph + 0.18)) * k2 * (1 - sm(2.5, 5, v))));
    B.thorax.quaternion.setFromAxisAngle(Zax, S.flex * 0.28).multiply(this.q.setFromAxisAngle(Yax, S.bend * 0.45 - 0.03 * sin(TAU * (ph + 0.1)) * k2 * (1 - run)));
    B.body.updateMatrix(); B.pelvis.updateMatrix(); B.thorax.updateMatrix();
    this.mb = B.body.matrix; this.mp = (this.mp || new T.Matrix4()).multiplyMatrices(B.body.matrix, B.pelvis.matrix); this.mt = (this.mt || new T.Matrix4()).multiplyMatrices(B.body.matrix, B.thorax.matrix);

    this.legs.forEach((l) => { if (l.air) this.tuck(l, paw, up); this.solve(l); });
    this.headNeck(dt, P); this.tail(dt); this.face(dt);
  }
  plant(l, i, at) { l.down = true; l.u = 0; l.stp = 0; const w = this.world(...at); l.at = w; l.T = [at[0], 0, at[1]]; this.hits.push({ leg: i, v: l.stamp ? 3 : this.v, x: w[0], z: w[1] }); }
  tuck(l, paw, up) { // forelegs held up and pawing while the trunk is lifted
    const beat = sin(this.t * 7.5 + (l.side > 0 ? 0 : PI)) * 0.5 + 0.5, v = this.vv.set(l.toe[0] + mix(0, 0.12 + 0.1 * beat, paw) - rest('thorax')[0], mix(0.02, 0.5 + 0.2 * beat, paw) - rest('thorax')[1], l.toe[2] * 0.95 - rest('thorax')[2]).applyMatrix4(this.mt);
    const k = sm(0.0, 0.16, up); l.T = [mix(l.toe[0], v.x, k), max(0, mix(0, v.y, k)), mix(l.toe[2], v.z, k)]; const a = mix(0, 0.75 * up * 0.82 - 1.25 - 0.4 * beat, max(paw, k * 0.35)); l.pitch = a; l.pas = a * 0.85; l.load = 0;
  }
  /** Turn the leg's bones so the hoof sits at l.T with pitch l.pitch. */
  solve(l) {
    const B = this.b, M = l.f ? this.mt : this.mp, par = rest(l.parent), c = rot(l.pitch, -TOE, BACK), cof = [l.T[0] + c[0], l.T[1] + c[1], l.T[2]], n = l.seg.length, pv = l.seg[n - 1], pr = rot(l.pas, pv[0], pv[1]); // toe -> coffin joint -> fetlock
    const w = this.vv.set(cof[0] - pr[0], cof[1] - pr[1], cof[2] + (l.fet[2] - l.cof[2])).applyMatrix4(this.m.copy(M).invert()); // fetlock in the trunk's rest space
    const dx = w.x + par[0] - l.top[0], dy = w.y + par[1] - l.top[1], dz = w.z + par[2] - l.top[2], z0 = l.fet[2] - l.top[2], ry = -sqrt(max(1e-4, dy * dy + dz * dz - z0 * z0)), roll = atan2(dz, -dy) - atan2(z0, -ry); // swing out sideways first, then a flat problem
    const F = [dx, ry]; let ang; l.miss = 0;
    if (l.f) {
      const [v1, v2, v3, v4] = l.seg, f0 = [l.fet[0] - l.top[0], l.fet[1] - l.top[1]], th = clamp(atan2(F[0], -F[1]) - atan2(f0[0], -f0[1]), -0.9, 1.3), L3 = hypot(...v3), L4 = hypot(...v4), L = (L3 + L4) * 0.9985, bent = clamp((hypot(...f0) - hypot(...F)) / 0.35);
      const as = clamp(th * (0.42 + 0.4 * sm(0.05, -0.15, th)), -0.46, 0.42), s0 = rot(as, ...v1), es = 0.6 * ((F[0] - s0[0]) * -s0[1] + (F[1] - s0[1]) * s0[0]) / (hypot(F[0] - s0[0], F[1] - s0[1]) * hypot(...s0)), /* turn the shoulder blade whichever way brings the leg closer */ at = (e) => { const ah = th * 0.42 - 0.38 * bent + e, a = rot(as + e * es, ...v1), b = rot(ah, ...v2), E = [a[0] + b[0], a[1] + b[1]]; return [E, hypot(F[0] - E[0], F[1] - E[1]), ah, as + e * es]; };
      let q = at(0); if (q[1] > L) { let lo = 0, hi = 1.15; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (at(m)[1] > L) lo = m; else hi = m; } q = at(hi); }
      const E = q[0], D = min(q[1], L); l.miss = max(0, q[1] - L); const line = atan2(F[0] - E[0], -(F[1] - E[1])), a3 = acos(clamp((L3 * L3 + D * D - L4 * L4) / (2 * L3 * D), -1, 1)), g3 = line + a3, K = [E[0] + L3 * sin(g3), E[1] - L3 * cos(g3)], g4 = atan2(F[0] - K[0], -(F[1] - K[1]));
      ang = [q[3], q[2], g3 - atan2(v3[0], -v3[1]), g4 - atan2(v4[0], -v4[1])];
    } else { // stifle and hock fold together, as the real leg's tendons make them
      const [v1, v2, v3] = l.seg, a = [v1[0] + v3[0], v1[1] + v3[1]], La = hypot(...a), Lb = hypot(...v2), ga = atan2(a[0], -a[1]), gb = atan2(v2[0], -v2[1]), D0 = hypot(...F), D = clamp(D0, 0.35, (La + Lb) * 0.9965), y = acos(clamp((D * D - La * La - Lb * Lb) / (2 * La * Lb), -1, 1)); l.miss = abs(D0 - D);
      const be = y - (ga - gb), p1 = rot(be / 2, ...a), p2 = rot(-be / 2, ...v2), om = atan2(F[0], -F[1]) - atan2(p1[0] + p2[0], -(p1[1] + p2[1])); ang = [om + be / 2, om - be / 2, om + be / 2]; l.hock = y;
    }
    l.ang = ang; let prev = 0; const Q = new T.Quaternion().setFromRotationMatrix(M);
    ang.forEach((a, i) => { const q = B[l.names[i]].quaternion.setFromAxisAngle(Zax, a - prev); if (!i) q.premultiply(this.q.setFromAxisAngle(Xax, -roll)); Q.multiply(q); prev = a; });
    for (const [n2, a] of [[l.names[ang.length], l.pas], [l.names[ang.length + 1], l.pitch]]) { const want = this.q2.setFromAxisAngle(Zax, a), q = B[n2].quaternion.copy(Q).invert().multiply(want); Q.multiply(q); }
  }
  headNeck(dt, P) {
    const S = this.s, B = this.b, g = this.g, ph = this.phase, v = this.v, gz = this.graze, walk = sm(0.2, 1.2, v) * (1 - sm(2.2, 3, v)), run = sm(4.6, 5.4, v);
    let yaw = S.bend * 1.6 + this.turn * 0.12, pit = 0; const L = this.look;
    if (L && gz < 0.4 && this.rear < 0) { const [lx, lz] = this.local(L.x, L.z), dx = lx - 1.0, a = atan2(-lz, max(0.05, dx) + (dx < 0 ? 0 : 0)), k = (L.k ?? 1) * (1 - 0.75 * sm(1, 5, v)); yaw += clamp(a, -1.15, 1.15) * k; pit = clamp(atan2(L.y - 1.75, hypot(dx, lz)), -0.5, 0.4) * k; }
    spring(S, 'neckYaw', yaw, dt, 3.6); spring(S, 'headP', pit, dt, 3.6);
    const nod = 0.05 * walk * sin(2 * TAU * (ph - 0.1)) + 0.09 * run * -cos(TAU * (ph - 0.62)) * -1 + this.nod * sin(this.t * 9) * 0.12; spring(S, 'neck', g.neck + (this.lift || 0) - 0.3 * max(0, this.up) , dt, 5);
    // grazing: find how far to drop the neck so the muzzle meets the ground
    let drop = 0; if (gz > 0.001) drop = this.dropFor(this.grazeY ?? 0.035, P); const e = sm(0, 1, gz);
    let total = 0; REST_NECK.forEach((n, i) => { const a = mix((S.neck + S.headP * 0.55 + nod) * NW[i] - P * 0.2, -drop * GW[i], e); total += a; const y = S.neckYaw * [0.1, 0.18, 0.22, 0.24][i]; B[n].quaternion.setFromAxisAngle(Yax, y).multiply(this.q.setFromAxisAngle(Zax, a)); });
    const sh = this.shake > 0 ? sin(this.t * 27) * 0.3 * sin(PI * clamp(this.shake)) : 0; this.shake = max(0, this.shake - dt / 0.9);
    const hp = mix(-(S.neck * 0.55 + nod * 0.6) + S.headP * 0.4 - this.up * 0.35 - 0.12 * sm(8, 11, v) * -1, this.headFor(drop), e);
    B.head.quaternion.setFromAxisAngle(Yax, S.neckYaw * 0.26 + sh * 0.5).multiply(this.q.setFromAxisAngle(Zax, hp)).multiply(this.q.setFromAxisAngle(Xax, sh + S.neckYaw * 0.08));
  }
  headFor(drop) { return drop - 0.36; }
  /** Muzzle height for a neck drop, trunk pitch P and the current trunk height. */
  muzzleAt(drop, P) {
    const b = rest('body'), pos = this.b.body.position, tilt = P + this.s.flex * 0.28; let a = P, x = pos.x, y = pos.y, prev = b; const chain = [['thorax', this.s.flex * 0.28], ...REST_NECK.map((n, i) => [n, -drop * GW[i]]), ['head', this.headFor(drop)]];
    for (const [n, d] of chain) { const p = rest(n), r = rot(a, p[0] - prev[0], p[1] - prev[1]); x += r[0]; y += r[1]; a += d; prev = p; } const m = headPt(0.6, -0.035), r = rot(a, m[0] - prev[0], m[1] - prev[1]); return [x + r[0], y + r[1], tilt];
  }
  dropFor(y, P) { let lo = 0, hi = 2.6; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (this.muzzleAt(m, P)[1] > y) lo = m; else hi = m; } this.muzzle = this.muzzleAt(hi, P); return hi; }
  tail(dt) {
    const S = this.s, v = this.v, B = this.b; spring(S, 'tail', 0.25 * sm(1, 4, v) + 0.45 * sm(5, 10, v) + 0.25 * max(0, this.up), dt, 4); this.swish = max(0, this.swish - dt / 1.5); const w = sin(PI * clamp(this.swish * 1.0)), sw = w * sin((1 - this.swish) * 10) * 0.75 + 0.05 * sin(this.t * 1.3) + 0.07 * sin(TAU * this.phase) * sm(0.2, 1, v); spring(S, 'tailYaw', sw, dt, 14);
    ['tail1', 'tail2', 'tail3', 'tail4'].forEach((n, i) => { B[n].quaternion.setFromAxisAngle(Xax, S.tailYaw * [0.35, 0.5, 0.6, 0.6][i]).multiply(this.q.setFromAxisAngle(Zax, -S.tail * [0.75, 0.35, 0.05, -0.15][i])); });
  }
  face(dt) {
    const S = this.s, B = this.b, t = this.t; spring(S, 'jaw', this.jaw, dt, 16); B.jaw.quaternion.setFromAxisAngle(Zax, 0.0185 - S.jaw).multiply(this.q.setFromAxisAngle(Yax, (this.chew || 0) * 0.05 * sin(t * 8.5)));
    if (t > (this.nextEar || 0)) { this.nextEar = t + 0.7 + Math.random() * 2.6; const i = Math.random() < 0.5 ? 0 : 1; this.ears[i] = (Math.random() - 0.4) * 1.1; this.ears[i + 2] = Math.random() * 0.25; }
    const back = this.earsBack || 0, alert = this.alert || 0; [['L', -1], ['R', 1]].forEach(([s, z], i) => { const y = spring(S, 'ear' + s + 'y', mix(this.ears[i] * (1 - alert), 1.3, back), dt, 9), r = spring(S, 'ear' + s, mix(this.ears[i + 2] * (1 - alert), 0.9, back) + 0.25 * sm(7, 11, this.v), dt, 9); B['ear' + s].quaternion.setFromAxisAngle(Zax, r).multiply(this.q.setFromAxisAngle(Yax, -z * y)); });
    if (t > (this.nextBlink ??= 2)) { this.nextBlink = t + 2.5 + Math.random() * 5; this.blink = 1; } this.blink = max(0, this.blink - dt / 0.28); const shut = max(this.lidDown, sin(PI * this.blink)); const ax = this.vv.set(cos(-0.9273 - 0.16), sin(-0.9273 - 0.16), 0);
    for (const [s, z] of [['L', -1], ['R', 1]]) B['lid' + s].quaternion.setFromAxisAngle(ax, -1.6 * z * (1 - shut));
  }
}
/** How far ahead of the horse's middle its muzzle touches the ground when grazing. */
Motion.prototype.muzzleReach = function () { const y = this.b.body.position.y; this.b.body.position.y = BONES[IDX.body].p[1] - 0.008; const f = this.s.flex; this.s.flex = 0; this.dropFor(0.05, -0.028); this.b.body.position.y = y; this.s.flex = f; return this.muzzle[0]; };
