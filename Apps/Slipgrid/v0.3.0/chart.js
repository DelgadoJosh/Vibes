// Chapter 1's stage: a paper chart of the harbor on a ruled desk. The desk never moves; the paper slides and turns.
// C is { x, y, a, pin }: where the paper's middle is, how far it's turned, and whether it's pinned through the Bell buoy.
import { onDesk, flatDistance } from './physics.js';
import { fmt } from './scene.js';

export const BUOYS = { bell: { x: -2, y: -1.5 }, lantern: { x: 2, y: 1.5 } };
export const places = (C) => { const bell = onDesk(BUOYS.bell, C), lantern = onDesk(BUOYS.lantern, C); return { bell, lantern, across: lantern.x - bell.x, up: lantern.y - bell.y, string: flatDistance(bell, lantern) }; };
export function turnChart(C, a) { // keep the pin where it is, or else the middle of the paper
  if (!C.pin) return { ...C, a }; const was = onDesk(BUOYS.bell, C), now = onDesk(BUOYS.bell, { ...C, a, x: 0, y: 0 }); return { ...C, a, x: was.x - now.x, y: was.y - now.y };
}
export const slideChart = (C, x, y) => (C.pin ? C : { ...C, x: Math.max(-4, Math.min(4, x)), y: Math.max(-4, Math.min(4, y)) });
const HALF = 4.2, KNOB = { x: 0, y: HALF + 0.75 }, SERIF = '"Iowan Old Style", Palatino, Georgia, serif', SANS = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

export class Chart {
  constructor(canvas) { this.g = canvas.getContext('2d'); }
  layout(W, H, k = 1) { this.W = W; this.H = H; this.k = k; this.u = Math.min(W, H) / 13.2; this.cx = W / 2; this.cy = H / 2; }
  px(p) { return [this.cx + p.x * this.u, this.cy - p.y * this.u]; }
  desk(x, y) { return { x: (x - this.cx) / this.u, y: (this.cy - y) / this.u }; }
  hit(x, y, C, touch) { const [a, b] = this.px(onDesk(KNOB, C)); return Math.hypot(x - a, y - b) < (touch ? 30 : 20) || C.pin ? 'turn' : 'slide'; }
  draw(C, has, dpr, colors) {
    const g = this.g, { u, k } = this, near = 6; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, this.W, this.H); const at = (x, y) => this.px(onDesk({ x, y }, C)), run = (pts) => { g.beginPath(); pts.forEach((p) => g.lineTo(...at(...p))); };
    const [l, t] = this.px({ x: -6.4, y: 6.4 }), side = 12.8 * u; g.fillStyle = '#132649'; g.strokeStyle = '#a9803c'; g.lineWidth = 3; g.beginPath(); g.roundRect(l, t, side, side, 10); g.fill(); g.stroke(); g.save(); g.clip();
    g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 14; g.shadowOffsetY = 4; g.fillStyle = '#efe4c8'; run([[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]]); g.closePath(); g.fill(); g.shadowColor = 'transparent';
    g.fillStyle = '#a9cdd3'; run([[-HALF, 0.4], [-2.6, 0.9], [-0.6, 2.7], [1.4, 3], [HALF, 3.4], [HALF, -HALF], [-HALF, -HALF]]); g.closePath(); g.fill(); g.strokeStyle = '#58756f'; g.lineWidth = 1.6; run([[-HALF, 0.4], [-2.6, 0.9], [-0.6, 2.7], [1.4, 3], [HALF, 3.4]]); g.stroke();
    g.strokeStyle = 'rgba(60,110,125,.35)'; g.lineWidth = 1; for (const d of [0.8, 1.7]) { run([[-HALF, 0.4 - d], [-2.2, 0.8 - d], [-0.2, 2.5 - d], [1.6, 2.8 - d], [HALF, 3.2 - d]]); g.stroke(); }
    g.fillStyle = '#7b8f63'; run([[1.2, -2.6], [2.2, -2.1], [3.2, -2.5], [2.9, -3.4], [1.7, -3.5]]); g.closePath(); g.fill(); g.strokeStyle = '#8c6a35'; g.lineWidth = 2; run([[-3.4, 3.5], [-3.4, 2.4]]); g.stroke(); run([[-3.6, 2.8], [-3.4, 2.3], [-3.2, 2.8]]); g.stroke(); // an island and a painted arrow, so a turn shows
    g.strokeStyle = 'rgba(16,34,68,.34)'; g.lineWidth = 1; g.beginPath(); for (let n = -near; n <= near; n++) { g.moveTo(...this.px({ x: n, y: -6.4 })); g.lineTo(...this.px({ x: n, y: 6.4 })); g.moveTo(...this.px({ x: -6.4, y: n })); g.lineTo(...this.px({ x: 6.4, y: n })); } g.stroke(); g.strokeStyle = 'rgba(150,185,232,.25)'; g.stroke();
    g.strokeStyle = '#c98d22'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(...this.px({ x: -6.4, y: 0 })); g.lineTo(...this.px({ x: 6.4, y: 0 })); g.moveTo(...this.px({ x: 0, y: -6.4 })); g.lineTo(...this.px({ x: 0, y: 6.4 })); g.stroke();
    const P = places(C), text = (s, x, y, size, c, font = SANS, align = 'center') => { g.font = `700 ${size * k}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = '#0a1428'; g.lineWidth = 4; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y); };
    for (let n = -near + 1; n < near; n++) if (n) { const [x, y] = this.px({ x: n, y: 0 }), [a, b] = this.px({ x: 0, y: n }); text(fmt(n, 0), x, y + 13, 12, '#f3ecd9', SERIF); text(fmt(n, 0), a - 13, b, 12, '#f3ecd9', SERIF); }
    const [bx, by] = this.px(P.bell), [lx, ly] = this.px(P.lantern);
    if (has('string')) { g.strokeStyle = '#0a1428'; g.lineWidth = 6; g.beginPath(); g.moveTo(bx, by); g.lineTo(lx, ly); g.stroke(); g.strokeStyle = '#ffd467'; g.lineWidth = 3; g.stroke(); const n = Math.hypot(lx - bx, ly - by) || 1; let ox = -(ly - by) / n, oy = (lx - bx) / n; if (oy > 0) { ox = -ox; oy = -oy; } text(`${fmt(P.string)} squares`, (bx + lx) / 2 + ox * 48, (by + ly) / 2 + oy * 24, 14, '#ffd467'); }
    for (const [x, y, c, sq, name] of [[bx, by, colors[1], true, 'Bell'], [lx, ly, colors[0], false, 'Lantern']]) { g.fillStyle = c; g.strokeStyle = '#0a1428'; g.lineWidth = 2.5; g.beginPath(); if (sq) { for (const [a, b] of [[0, -11], [11, 0], [0, 11], [-11, 0]]) g.lineTo(x + a, y + b); g.closePath(); } else g.arc(x, y, 9, 0, 7); g.fill(); g.stroke(); text(name, x, y + 24, 14, c); }
    if (has('turn')) { const [a, b] = this.px(onDesk(KNOB, C)), [m, n] = at(0, HALF); g.strokeStyle = '#a9803c'; g.lineWidth = 6; g.beginPath(); g.moveTo(m, n); g.lineTo(a, b); g.stroke(); g.fillStyle = '#e2bb6d'; g.strokeStyle = '#4a3410'; g.lineWidth = 2; g.beginPath(); g.arc(a, b, 14, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.arc(a, b, 7, 0.5, 5.2); g.stroke(); }
    if (C.pin) { g.fillStyle = '#c22a2a'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(bx, by, 4.5, 0, 7); g.fill(); g.stroke(); }
    g.restore();
  }
}
