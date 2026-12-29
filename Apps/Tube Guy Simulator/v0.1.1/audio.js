// Fan drone, rushing air and cracking nylon, all synthesised. The simulation drives the levels.
export class Sound {
  constructor() { this.vol = { master: 0.7, fan: 0.6, fabric: 0.8, wind: 0.5, mute: false }; }
  start() { // must run from a click or key press
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.out = c.createGain(); this.out.gain.value = 0; const lim = c.createDynamicsCompressor(); this.out.connect(lim).connect(c.destination);
    const noise = (type, f, q, rate = 1) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(0, Math.random() * 3); return { b, g }; };
    this.rush = noise('bandpass', 420, 0.5); this.low = noise('lowpass', 140, 0.6); this.flap = noise('bandpass', 1300, 0.7, 0.9); this.crisp = noise('highpass', 3200, 0.5); this.wind = noise('bandpass', 260, 1.1, 0.7);
    this.hum = c.createGain(); this.hum.gain.value = 0; this.hum.connect(this.out);
    this.osc = [[58, 'sawtooth', 0.12], [116, 'triangle', 0.35], [290, 'sine', 0.12]].map(([f, t, g]) => { const o = c.createOscillator(), a = c.createGain(); o.type = t; o.frequency.value = f; a.gain.value = g; o.connect(a).connect(this.hum); o.start(); return { o, f }; });
  }
  pause(p) { if (this.ctx) p ? this.ctx.suspend() : this.ctx.resume(); }
  update({ spin, fan, flow, snap, wind, speed }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = this.vol, set = (p, x) => p.setTargetAtTime(x, t, 0.05), w = Math.min(1.3, spin * fan);
    set(this.out.gain, v.mute ? 0 : v.master * 0.9);
    set(this.hum.gain, 0.13 * w * v.fan); this.osc.forEach(({ o, f }) => set(o.frequency, f * (0.25 + 0.75 * Math.min(1.4, w)) * (0.6 + 0.4 * speed)));
    set(this.low.g.gain, 0.5 * w * v.fan); set(this.rush.g.gain, 0.16 * Math.min(2.2, Math.abs(flow)) * v.fan); set(this.rush.b.frequency, 260 + 260 * Math.abs(flow));
    const f = Math.max(0, snap - 0.25), jitter = 0.45 + 0.55 * Math.abs(Math.sin(t * 23) * Math.sin(t * 14.3 + 1));
    set(this.flap.g.gain, Math.min(0.5, 0.42 * f * f * jitter) * v.fabric * (0.4 + 0.6 * speed)); set(this.crisp.g.gain, Math.min(0.2, 0.13 * f * f * jitter) * v.fabric * (0.4 + 0.6 * speed));
    set(this.wind.g.gain, Math.min(0.5, 0.045 * wind) * v.wind); set(this.wind.b.frequency, 200 + wind * 28);
  }
}
