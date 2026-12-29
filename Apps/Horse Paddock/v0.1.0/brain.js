// What the horse decides to do: follow the reins, go to a spot, eat a carrot, stay inside the fence, or potter about by itself. No drawing here.
import { GAITS } from './motion.js';
export const FIELD = 58; // fence radius
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export class Brain {
  constructor(m) { this.m = m; this.gait = 'Stand'; this.steer = 0; this.goal = null; this.carrots = []; this.mode = 'free'; this.still = 0; this.until = 0; this.t = 0; this.events = []; this.chew = 0; this.wantGraze = false; this.next = 9; this.detour = null; this.petT = 0; this.love = 0; this.annoy = 0; this.whinnyT = -1; this.snort = 6; this.swishAt = 4; }
  say(e, d) { this.events.push([e, d]); }
  setGait(g) { this.gait = g; this.goal = null; this.detour = null; this.stopGrazing(); this.still = 0; }
  faster(d) { const n = Object.keys(GAITS), i = clamp(n.indexOf(this.gait) + d, 0, n.length - 1); if (n[i] !== this.gait) this.setGait(n[i]); }
  goTo(x, z) { const r = Math.hypot(x, z), k = Math.min(1, (FIELD - 3) / (r || 1)); this.goal = { x: x * k, z: z * k }; this.detour = null; this.stopGrazing(); this.still = 0; }
  carrot(x, z) { const r = Math.hypot(x, z), k = Math.min(1, (FIELD - 4.5) / (r || 1)); if (this.carrots.length >= 6) this.carrots.shift(); const c = { x: x * k, z: z * k, left: 1 }; this.carrots.push(c); this.gait = 'Stand'; this.goal = null; if (!this.eating) this.stopGrazing(); return c; }
  stopGrazing() { this.wantGraze = false; this.auto = false; this.eating = null; }
  graze() { const on = !this.wantGraze; this.setGait('Stand'); this.wantGraze = on; if (on) this.until = this.t + 1e9; }
  whinny() { if (this.whinnyT >= 0 || this.m.rear >= 0) return; if (this.wantGraze) this.stopGrazing(); this.whinnyT = 0; this.say('whinny'); }
  rear() { this.stopGrazing(); this.gait = 'Stand'; this.goal = null; this.detour = null; this.rearSoon = 4; this.still = 0; }
  /** A touch on the body. */
  pet(zone) {
    this.petT = 1.2; this.still = 0; const m = this.m, first = this.t - (this.petAt || -9) > 1; this.petAt = this.t; m.excite *= 0.97;
    if (zone === 'rump' || zone === 'hind leg') { this.annoy += first ? 0.35 : 0.004; if (first) m.swish = 1; if (this.annoy > 1 && m.idle && !this.legsUp()) { this.annoy = 0; m.stampLeg = this.petSide > 0 ? 2 : 0; this.say('snort'); } }
    else if (zone === 'fore leg' && first && m.idle) m.stampLeg = this.petSide > 0 ? 3 : 1;
    else { this.love = Math.min(1, this.love + (first ? 0.12 : 0.006)); if (zone === 'barrel' && first && Math.random() < 0.6) m.swish = 1; if (zone === 'muzzle' && first) this.say('sniff'); if (this.love > 0.75 && Math.random() < 0.004) this.say('snort'); }
  }
  legsUp() { return this.m.legs.some((l) => !l.down); }

  step(dt) {
    const m = this.m; this.t += dt; const t = this.t, fx = Math.cos(m.yaw), fz = -Math.sin(m.yaw); let want = GAITS[this.gait], turn = this.steer * 1.25, target = this.goal, stop = 0.6, ear = 0;
    const c = this.carrots.reduce((b, q) => (!b || Math.hypot(q.x - m.x, q.z - m.z) < Math.hypot(b.x - m.x, b.z - m.z) ? q : b), null);
    if (c && !this.steer && this.gait === 'Stand' && !this.goal) { target = c; stop = this.reach ??= m.muzzleReach(); ear = 1; }
    if (this.steer) { this.goal = null; this.detour = null; if (target !== c || true) target = null; }
    let busy = false;
    if (target) {
      if (this.detour) { const d = Math.hypot(this.detour.x - m.x, this.detour.z - m.z); if (d < 1.2 || t > this.detour.t) this.detour = null; }
      const T = this.detour || target, dx = T.x - m.x, dz = T.z - m.z, d = Math.hypot(dx, dz), e = wrap(Math.atan2(-dz, dx) - m.yaw), left = d - (this.detour ? 0 : stop), tight = Math.abs(e);
      if (!this.detour && target === c && left < -0.12) { // too close to bend down to: walk off a little and come back
        const s = Math.hypot(m.x + fx * 4, m.z + fz * 4) > FIELD - 3 ? Math.PI * 0.75 : 0, a = m.yaw + s; this.detour = { x: m.x + Math.cos(a) * 3.4, z: m.z - Math.sin(a) * 3.4, t: t + 9 }; }
      const top = this.detour ? 1.6 : d > 16 ? 6.2 : d > 7 ? 3.7 : 1.6; want = left < 0.03 ? 0 : Math.min(top, Math.sqrt(2 * 1.7 * Math.max(0, left)) * 0.9 + 0.1); if (tight > 0.5) want = Math.min(want, d < 6 ? (tight > 1 ? 0 : 0.7) : 1.8); turn = clamp(e * 2.4, -1.3, 1.3); busy = true; if (this.eating) { want = 0; turn = 0; }
      if (left < 0.05 && !this.detour) {
        if (target === this.goal) { this.goal = null; turn = 0; want = 0; }
        else if (this.eating || (tight < 0.05 && m.v < 0.25)) { want = 0; turn = 0; this.eating = c; this.wantGraze = true; if (m.graze > 0.97) { c.left -= dt / 2.6; if (Math.random() < dt * 3.2) this.say('crunch'); if (c.left <= 0) { this.carrots.splice(this.carrots.indexOf(c), 1); this.eating = null; this.wantGraze = false; this.chewFor = 4; this.love = Math.min(1, this.love + 0.3); this.say('ate'); } } }
      }
    } else if (this.eating) { this.eating = null; this.wantGraze = false; }
    // the fence: look as far ahead as it takes to turn, and curve along it
    const lim = m.v < 0.3 ? 0.9 : Math.min(1.25, 4.6 / m.v), soon = Math.max(m.v, want), look = 2.5 + (soon > 0.3 ? soon * Math.max(soon / 4.6, 0.8) * 1.6 : 0), px = m.x + fx * look, pz = m.z + fz * look, r = Math.hypot(px, pz), R = FIELD - 3.4, here = Math.hypot(m.x, m.z);
    if (want > 0 || m.v > 0.3) if (r > R) { const inward = wrap(Math.atan2(m.z, -m.x) - m.yaw), k = clamp((r - R) / 3.5, 0, 1); turn = turn * (1 - k) + k * Math.min(lim, 1) * (inward >= 0 ? 1 : -1); if (here > R - 1.5 && (m.x * fx + m.z * fz) / (here || 1) > 0.35) want = Math.min(want, 1.6); }
    if (here > FIELD - 1.2) { m.x *= (FIELD - 1.2) / here; m.z *= (FIELD - 1.2) / here; }

    if (this.rearSoon > 0) { want = 0; turn = 0; this.rearSoon -= dt; if (m.v < 0.05 && m.graze < 0.05 && !this.legsUp()) { this.rearSoon = 0; if (m.startRear()) this.say('rear'); } }
    if (m.rear >= 0) { want = 0; turn = 0; }
    if (this.whinnyT >= 0) { this.whinnyT += dt / 1.9; if (this.whinnyT >= 1) this.whinnyT = -1; }
    const wh = this.whinnyT >= 0 ? Math.sin(Math.PI * Math.min(1, this.whinnyT * 1.05)) : 0; m.lift = 0.22 * wh + 0.12 * (m.alert || 0) - 0.3 * this.love * Math.min(1, this.petT);

    // left alone it looks about, grazes, swishes and shakes
    this.still = want || turn || busy || m.v > 0.1 || this.steer ? 0 : this.still + dt;
    if (this.still > this.next && !this.wantGraze && m.rear < 0) { this.next = this.still + 6 + Math.random() * 8; const r1 = Math.random(); if (r1 < 0.62) { this.wantGraze = true; this.auto = true; this.until = t + 12 + Math.random() * 22; m.lead = Math.random() < 0.5 ? 1 : -1; } else if (r1 < 0.78) { m.shake = 1; this.say('shake'); } else if (r1 < 0.9) m.stampLeg = 1 + 2 * (Math.random() < 0.5 ? 0 : 1); }
    if (!this.still) this.next = 7 + Math.random() * 5;
    if (this.auto && t > this.until) { this.stopGrazing(); this.next = this.still + 7 + Math.random() * 8; }
    if (want > 0 && this.wantGraze && !this.eating) this.stopGrazing();
    if (t > this.swishAt) { this.swishAt = t + 5 + Math.random() * 11; if (m.v < 2) m.swish = 1; }
    if (t > this.snort) { this.snort = t + 14 + Math.random() * 26; if (Math.random() < 0.6) this.say('snort'); }

    // wait for the head to come up before moving off
    const down = m.graze > 0.35; m.want = down && !this.wantGraze ? 0 : want; m.wantTurn = down ? 0 : turn;
    m.graze = clamp(m.graze + (this.wantGraze && m.v < 0.1 && m.idle ? dt / 1.5 : -dt / 0.9), 0, 1);
    m.grazeY = this.eating ? 0.05 : 0.04 + 0.02 * Math.sin(t * 1.7);
    this.chewFor = Math.max(0, (this.chewFor || 0) - dt); const chewing = (m.graze > 0.95 && (!this.auto || Math.sin(t * 0.6) > -0.6)) || this.chewFor > 0; this.chew += ((chewing ? 1 : 0) - this.chew) * Math.min(1, dt * 5); m.chew = this.chew; m.chewing = chewing;
    if (chewing && !this.eating) { this.bite = (this.bite || 0) - dt; if (this.bite < 0) { this.bite = 0.75; this.say('munch'); } }
    m.jaw = 0.26 * wh * (0.8 + 0.2 * Math.sin(t * 40)) + this.chew * 0.05 * (0.5 + 0.5 * Math.sin(t * 8.5 + 1)); this.petT = Math.max(0, this.petT - dt); this.love = Math.max(0, this.love - dt * 0.02); this.annoy = Math.max(0, this.annoy - dt * 0.12);
    m.lidDown += ((this.petT > 0 ? 0.55 * this.love : m.graze > 0.9 ? 0.25 : 0) - m.lidDown) * Math.min(1, dt * 3); m.earsBack = (m.earsBack || 0) + ((this.annoy > 0.6 ? 1 : 0) - (m.earsBack || 0)) * Math.min(1, dt * 6); m.alert = (m.alert || 0) + ((ear || wh ? 1 : 0) - (m.alert || 0)) * Math.min(1, dt * 4);
  }
}
