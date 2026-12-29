// Small mechanical sounds, all synthesised: crank clicks, clock ticks and a few bell notes. Nothing plays until the first tap or key.
export class Sound {
  constructor(app) { this.app = app; this.last = 0; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), n = this.noise = c.createBuffer(1, c.sampleRate * 0.05, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / d.length * 7);
    this.out = c.createGain(); this.out.connect(c.createDynamicsCompressor()).connect(c.destination); this.level();
  }
  level() { const v = this.app.S.sound; if (this.out) this.out.gain.setTargetAtTime(v.mute ? 0 : v.master, this.ctx.currentTime, 0.02); }
  hush(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }
  tone(f, at, len, vol, type = 'sine') { const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02); }
  knock(f, vol) { const c = this.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 3; g.gain.value = vol; s.connect(b).connect(g).connect(this.out); s.start(); }
  play(kind, x = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return; const v = this.app.S.sound, now = performance.now();
    if (kind === 'crank') { if (now - this.last < 22) return; this.last = now; this.knock(1500 + 350 * Math.abs(x), 0.55 * v.crank); this.tone(210, 0, 0.03, 0.1 * v.crank); }
    if (kind === 'clock') { this.knock(2600 + 330 * x, 0.6 * v.clocks); this.tone(880 * 2 ** (x * 2 / 12), 0, 0.07, 0.07 * v.clocks); }
    if (kind === 'pick') this.tone(520, 0, 0.09, 0.12 * v.chimes, 'triangle');
    if (kind === 'right') [660, 990].forEach((f, i) => { this.tone(f, i * 0.11, 0.9, 0.16 * v.chimes); this.tone(f * 2.76, i * 0.11, 0.35, 0.03 * v.chimes); });
    if (kind === 'finish') [528, 660, 792, 1056].forEach((f, i) => this.tone(f, i * 0.12, 1.1, 0.13 * v.chimes));
  }
}
