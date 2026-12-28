// The dealership: sky, light, asphalt, showroom, cars, pennants. All built in code, no downloads.
import * as T from './lib/three.bundle.js';
import { fabricUniforms } from './tube.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

export const TIMES = {
  Day: { sun: V(0.55, 0.78, 0.5), sunCol: 0xfff1dc, sunI: 4.6, hemi: 0.2, env: 0.62, top: 0x1f5cb4, hor: 0xbfd9ec, cloud: 0xffffff, cloudAmt: 0.5, fog: 0xb9d0e2, exp: 0.92, lamp: 0, night: 0 },
  Sunset: { sun: V(-0.86, 0.2, -0.42), sunCol: 0xffa860, sunI: 3.3, hemi: 0.3, env: 0.8, top: 0x2c4c8c, hor: 0xffa45c, cloud: 0xe88f7e, cloudAmt: 0.46, fog: 0xd7a58b, exp: 0.95, lamp: 0.05, night: 0.45 },
  Night: { sun: V(-0.4, 0.75, 0.5), sunCol: 0x9db8ff, sunI: 0.32, hemi: 0.12, env: 0.5, top: 0x060a18, hor: 0x1b2440, cloud: 0x1f2947, cloudAmt: 0.35, fog: 0x121a2e, exp: 1.05, lamp: 0.75, night: 1 },
};

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}

function sky() {
  return new T.Mesh(new T.SphereGeometry(400, 48, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new T.Color() }, hor: { value: new T.Color() }, cloud: { value: new T.Color() }, amt: { value: 0.5 }, sun: { value: V(0, 1, 0) }, sunCol: { value: new T.Color() }, night: { value: 0 }, time: { value: 0 }, sunSize: { value: 1 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 top,hor,cloud,sun,sunCol; uniform float amt,night,time,sunSize;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}
      void main(){ vec3 r=normalize(d); float y=max(r.y,0.);
        vec3 c=mix(hor,top,pow(y,.48)); float s=max(dot(r,normalize(sun)),0.);
        c+=sunCol*(pow(s,8.)*.16+pow(s,90.)*.3)*(1.-night*.6);
        vec2 p=r.xz/(y+.12)*1.15+vec2(time*.006,0.); float f=fbm(p), g=fbm(p+normalize(sun).xz*.16);
        float m=smoothstep(1.-amt,1.-amt+.28,f)*smoothstep(.0,.16,r.y);
        vec3 cc=cloud*(.72+.5*clamp((f-g)*3.+.45,0.,1.))+sunCol*pow(s,6.)*.18*(1.-night);
        c=mix(c,cc,m*.85);
        c+=sunCol*smoothstep(.9994,.9998,s)*6.*(1.-m)*sunSize*(1.-night*.7);
        vec2 q=r.xz/(r.y+.4)*160.; float st=step(.9975,h(floor(q)))*smoothstep(.45,.0,length(fract(q)-.5)); c+=st*smoothstep(.6,1.,night)*(1.-m)*smoothstep(.05,.4,r.y)*.8;
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
}

function asphalt() {
  const S = 1024;
  const col = canvasTex(S, S, (g) => {
    g.fillStyle = '#5b5c5f'; g.fillRect(0, 0, S, S);
    const im = g.getImageData(0, 0, S, S); for (let i = 0; i < im.data.length; i += 4) { const v = (rnd() + rnd() - 1) * 34; im.data[i] += v; im.data[i + 1] += v; im.data[i + 2] += v; } g.putImageData(im, 0, 0);
    for (let i = 0; i < 40; i++) { const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 150, q = g.createRadialGradient(x, y, 0, x, y, r), dark = rnd() < 0.6; q.addColorStop(0, dark ? 'rgba(20,20,22,.13)' : 'rgba(170,170,165,.09)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    for (let i = 0; i < 9; i++) { g.strokeStyle = 'rgba(22,22,24,.5)'; g.lineWidth = 1 + rnd() * 1.6; g.beginPath(); let x = rnd() * S, y = rnd() * S, a = rnd() * 7; g.moveTo(x, y); for (let k = 0; k < 40; k++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); } g.stroke(); }
  });
  col.wrapS = col.wrapT = T.RepeatWrapping; col.repeat.set(26, 26);
  const m = new T.Mesh(new T.PlaneGeometry(260, 260), new T.MeshStandardMaterial({ map: col, bumpMap: col, bumpScale: 0.6, roughness: 0.93 }));
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m;
}

// side profile, metres, front of the car at +x
const CARS = {
  sedan: { body: [[-2.28, 0.36], [-2.33, 0.72], [-2.24, 0.98], [-1.5, 1.03], [0.85, 0.98], [1.7, 0.88], [2.2, 0.72], [2.3, 0.5], [2.22, 0.3]], cab: [[-1.75, 0.98], [-1.05, 1.42], [-0.5, 1.48], [0.15, 1.44], [1.15, 0.94]], w: 1.78 },
  suv: { body: [[-2.25, 0.42], [-2.32, 0.85], [-2.25, 1.12], [1.0, 1.1], [1.85, 1.02], [2.2, 0.86], [2.28, 0.55], [2.18, 0.38]], cab: [[-2.2, 1.08], [-1.95, 1.68], [-1.3, 1.76], [0.05, 1.72], [1.02, 1.08]], w: 1.88 },
  truck: { body: [[-2.75, 0.5], [-2.78, 1.12], [-0.72, 1.12], [1.3, 1.12], [2.35, 1.04], [2.6, 0.85], [2.64, 0.5], [2.55, 0.42]], cab: [[-0.85, 1.08], [-0.75, 1.74], [-0.45, 1.8], [0.5, 1.76], [1.38, 1.08]], w: 1.94 },
};
const chrome = new T.MeshStandardMaterial({ color: 0xc9ced3, metalness: 1, roughness: 0.22 }), rubber = new T.MeshStandardMaterial({ color: 0x141416, roughness: 0.88 });
const glass = new T.MeshPhysicalMaterial({ color: 0x0b1014, roughness: 0.06, clearcoat: 1, envMapIntensity: 1.5 });
const headlight = new T.MeshStandardMaterial({ color: 0xeef3f7, emissive: 0xfff2d8, emissiveIntensity: 0.1, roughness: 0.15 }), tail = new T.MeshStandardMaterial({ color: 0x8c0f14, emissive: 0xff1a1a, emissiveIntensity: 0.1, roughness: 0.25 });

function car(kind, color, price) {
  const d = CARS[kind], g = new T.Group(), paint = new T.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.05 });
  const half = d.w / 2, ax = d.body[d.body.length - 1][0], front = ax - 0.78, back = d.body[0][0] + 0.86, rw = kind === 'sedan' ? 0.33 : 0.38, y0 = d.body[0][1] - 0.06;
  const s = new T.Shape(), p = d.body; s.moveTo(p[0][0], y0);
  s.lineTo(...p[0]); s.splineThru(p.slice(1).map((q) => new T.Vector2(...q))); s.lineTo(ax, y0);
  for (const cx of [front, back]) { const a = Math.asin(Math.max(-0.9, Math.min(0.9, (y0 - rw) / (rw + 0.07)))); s.lineTo(cx + Math.cos(a) * (rw + 0.07), y0); s.absarc(cx, rw, rw + 0.07, a, Math.PI - a, false); }
  const mk = (shape, depth, bevel, mat, taper, base, top) => {
    const geo = new T.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 14 }); geo.translate(0, 0, -(depth - 2 * bevel) / 2);
    const a = geo.attributes.position; for (let i = 0; i < a.count; i++) { const k = Math.max(0, Math.min(1, (a.getY(i) - base) / (top - base))); a.setZ(i, a.getZ(i) * (1 - taper * k)); } geo.computeVertexNormals();
    const m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); return m;
  };
  mk(s, d.w, 0.09, paint, 0.06, 0.7, 1.1);
  const c = d.cab, top = Math.max(...c.map((q) => q[1])), base = c[0][1], cs = new T.Shape(); cs.moveTo(...c[0]); for (const q of c.slice(1)) cs.lineTo(...q);
  mk(cs, d.w - 0.18, 0.06, glass, 0.2, base, top);
  // roof skin and pillars in body colour
  const rs = new T.Shape(), [a1, a2, a3] = [c[1], c[2], c[3]]; rs.moveTo(a1[0] - 0.04, a1[1] + 0.02); rs.lineTo(a2[0], a2[1] + 0.05); rs.lineTo(a3[0] + 0.03, a3[1] + 0.04); rs.lineTo(a3[0] + 0.02, a3[1] - 0.01); rs.lineTo(a2[0], a2[1] - 0.01); rs.lineTo(a1[0], a1[1] - 0.03);
  mk(rs, d.w - 0.16, 0.04, paint, 0.19, base, top);
  const box = (w, h, l, mat, x, y, z, rz = 0) => { const m = new T.Mesh(new T.BoxGeometry(w, h, l), mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; g.add(m); return m; };
  const nose = Math.max(...p.map((q) => q[0])) + 0.09, ny = p[p.length - 2][1];
  for (const z of [-1, 1]) {
    const mid = (c[1][0] + c[3][0]) / 2 - 0.05, pz = z * (half - 0.09) * 0.9; const pil = box(0.09, top - base, 0.03, paint, mid, (top + base) / 2, pz); pil.rotation.x = -z * 0.32;
    { const h = box(0.12, 0.15, 0.42, headlight, nose - 0.075, ny + 0.17, z * (half - 0.33), 0.3); h.rotation.y = -z * 0.22; } box(0.05, 0.09, 0.2, rubber, nose + 0.005, ny - 0.1, z * (half - 0.32)); box(0.08, 0.2, 0.3, tail, p[1][0] + 0.03, p[1][1] + 0.08, z * (half - 0.24));
    box(0.16, 0.1, 0.14, paint, c[4][0] - 0.18, base + 0.1, z * (half + 0.03)); box(0.2, 0.025, 0.02, chrome, mid - 0.25, base - 0.12, z * (half - 0.005));
    for (const x of [front, back]) {
      const t = new T.Mesh(new T.CylinderGeometry(rw, rw, 0.22, 32), rubber); t.rotation.x = Math.PI / 2; t.position.set(x, rw, z * (half - 0.13)); t.castShadow = true; g.add(t);
      const rim = new T.Mesh(new T.CylinderGeometry(rw * 0.66, rw * 0.6, 0.02, 28), new T.MeshStandardMaterial({ color: 0x3b3f44, metalness: 0.7, roughness: 0.4 })); rim.rotation.x = Math.PI / 2; rim.position.set(x, rw, z * (half - 0.015)); g.add(rim);
      for (let i = 0; i < 5; i++) { const sp = box(0.05, rw * 0.62, 0.02, chrome, x + Math.sin(i * 1.2566) * rw * 0.32, rw + Math.cos(i * 1.2566) * rw * 0.32, z * (half + 0.002), -i * 1.2566); sp.castShadow = false; }
    }
  }
  box(0.08, 0.17, d.w * 0.46, rubber, nose - 0.045, ny + 0.17, 0, 0.3); for (const y of [0.12, 0.17, 0.22]) box(0.085, 0.012, d.w * 0.45, chrome, nose - 0.04 - (y - 0.17) * 0.32, ny + y, 0, 0.3);
  box(0.06, 0.14, d.w * 0.58, rubber, nose - 0.02, ny - 0.13, 0); box(0.03, 0.13, 0.34, new T.MeshStandardMaterial({ color: 0xf0efe8, roughness: 0.6 }), nose + 0.02, ny + 0.01, 0); box(0.03, 0.13, 0.34, headlight, p[1][0] - 0.09, p[1][1], 0);
  // windshield price
  const tx = canvasTex(256, 96, (q) => { q.fillStyle = '#ffe14a'; q.font = '900 58px "Arial Black", Arial, sans-serif'; q.textAlign = 'center'; q.lineWidth = 8; q.strokeStyle = '#c81420'; q.strokeText(price, 128, 70); q.fillText(price, 128, 70); });
  const f = new T.Mesh(new T.PlaneGeometry(0.95, 0.36), new T.MeshStandardMaterial({ map: tx, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  const A = c[3], B = c[4], sl = Math.atan2(A[1] - B[1], B[0] - A[0]); f.position.set((A[0] + B[0]) / 2 + 0.085 * Math.sin(sl), (A[1] + B[1]) / 2 + 0.085 * Math.cos(sl), 0); f.rotation.set(-Math.PI / 2 + 0, 0, 0); f.rotation.order = 'YXZ'; f.rotation.y = Math.PI / 2; f.rotation.x = -(Math.PI / 2 - sl); g.add(f);
  return g;
}

export class Lot {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.sky = sky(); scene.add(this.sky);
    this.sun = new T.DirectionalLight(); this.sun.castShadow = true; const c = this.sun.shadow.camera; c.left = c.bottom = -11; c.right = c.top = 11; c.near = 1; c.far = 70; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.hemi = new T.HemisphereLight(0xffffff, 0x77736a, 1); scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new T.Fog(0xffffff, 55, 420);
    this.lampMat = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 0 });
    scene.add(asphalt()); this.ground(); this.building(); this.cars(); this.poles(); this.trees();
    this.pmrem = new T.PMREMGenerator(renderer);
  }
  add(geo, mat, x, y, z, shadow = true) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; this.scene.add(m); return m; }
  ground() {
    const paint = new T.MeshStandardMaterial({ color: 0xd8d6cc, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 });
    const flat = (w, l, x, z, mat = paint) => { const m = this.add(new T.PlaneGeometry(w, l), mat, x, 0.006, z, false); m.rotation.x = -Math.PI / 2; return m; };
    for (let i = -6; i <= 6; i++) flat(0.1, 5.2, i * 2.8, -9.4);
    // grass strip and kerb along the street, in front
    const grass = canvasTex(256, 256, (g) => { g.fillStyle = '#4d6b2c'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { g.fillStyle = `hsl(${78 + rnd() * 30},${30 + rnd() * 25}%,${18 + rnd() * 24}%)`; g.fillRect(rnd() * 256, rnd() * 256, 1, 2 + rnd() * 4); } });
    grass.wrapS = grass.wrapT = T.RepeatWrapping; grass.repeat.set(60, 2);
    this.add(new T.BoxGeometry(120, 0.12, 3.4), new T.MeshStandardMaterial({ map: grass, roughness: 1 }), 0, 0.05, 9.2, false);
    const kerb = new T.MeshStandardMaterial({ color: 0xa9a69e, roughness: 0.9 }); this.add(new T.BoxGeometry(120, 0.16, 0.2), kerb, 0, 0.08, 7.4); this.add(new T.BoxGeometry(120, 0.16, 0.2), kerb, 0, 0.08, 11);
    flat(120, 0.14, 0, 16, new T.MeshStandardMaterial({ color: 0xd2a92e, roughness: 0.8 }));
    this.add(new T.BoxGeometry(38, 0.14, 3), kerb, 0, 0.07, -19.4);
  }
  building() {
    const wall = new T.MeshStandardMaterial({ color: 0xdedcd6, roughness: 0.75 }), blue = new T.MeshStandardMaterial({ color: 0x173d7a, roughness: 0.45, emissive: 0x173d7a, emissiveIntensity: 0.12 });
    this.add(new T.BoxGeometry(36, 6.6, 12), wall, 0, 3.3, -27);
    this.add(new T.BoxGeometry(37, 1.5, 13.6), blue, 0, 6.2, -26.6);
    this.window = new T.MeshPhysicalMaterial({ color: 0x1b2a33, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.6, emissive: 0xffd9a0, emissiveIntensity: 0,
      emissiveMap: canvasTex(1024, 192, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#fff'); q.addColorStop(1, '#998'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.fillStyle = '#332d26'; for (let i = 0; i < 4; i++) { const x = 90 + i * 250; g.beginPath(); g.moveTo(x - 30, h * 0.9); g.lineTo(x - 32, h * 0.76); g.quadraticCurveTo(x - 28, h * 0.7, x, h * 0.69); g.quadraticCurveTo(x + 25, h * 0.55, x + 60, h * 0.55); g.quadraticCurveTo(x + 92, h * 0.55, x + 112, h * 0.69); g.quadraticCurveTo(x + 160, h * 0.72, x + 160, h * 0.9); g.fill(); g.beginPath(); g.arc(x + 5, h * 0.9, 15, 0, 7); g.arc(x + 122, h * 0.9, 15, 0, 7); g.fill(); } g.fillRect(500, 60, 16, 130); }) });
    this.add(new T.PlaneGeometry(31, 4.7), this.window, 0, 2.55, -20.98, false);
    const fr = new T.MeshStandardMaterial({ color: 0x9ea4a9, metalness: 0.8, roughness: 0.35 });
    for (let i = 0; i <= 12; i++) this.add(new T.BoxGeometry(0.09, 4.8, 0.12), fr, -15.5 + i * 31 / 12, 2.55, -20.93, false);
    for (const y of [0.18, 3.4, 4.92]) this.add(new T.BoxGeometry(31, 0.09, 0.12), fr, 0, y, -20.93, false);
    this.sign = new T.MeshStandardMaterial({ transparent: true, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.05, map: canvasTex(2048, 160, (g, w, h) => { g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 118px "Arial Black", Arial, sans-serif'; g.fillText('WOBBLY  WAYNE’S  AUTO', w / 2, h / 2 + 6); }) });
    this.sign.emissiveMap = this.sign.map; this.add(new T.PlaneGeometry(19.2, 1.5), this.sign, 0, 6.2, -19.78, false);
  }
  cars() {
    const list = [['sedan', 0xa3161c, '$8,995'], ['suv', 0xe9e9e6, '$14,500'], ['truck', 0x1d3557, '$21,999'], ['sedan', 0x3f4449, '$6,488'], ['suv', 0x2f5d3a, '$12,250'], ['sedan', 0xb9bfc4, '$9,777'], ['truck', 0x8f1d1d, '$18,900'], ['suv', 0x20242a, '$15,995'], ['sedan', 0x2e6fb0, '$7,250'], ['suv', 0xb06a24, '$11,111']];
    list.forEach(([k, c, p], i) => { const g = car(k, c, p); g.rotation.y = -Math.PI / 2 + (rnd() - 0.5) * 0.04; g.position.set((i - 4.5) * 2.8, 0, -9.3 + (rnd() - 0.5) * 0.3); this.scene.add(g); });
  }
  poles() {
    const m = new T.MeshStandardMaterial({ color: 0x5b6066, metalness: 0.6, roughness: 0.5 }), xs = [-15, 15], z = -5.4, cols = [0xd32029, 0xf5f5f0, 0x1d5fbf, 0xf4c21b];
    this.spots = [];
    for (const x of xs) {
      this.add(new T.CylinderGeometry(0.07, 0.1, 8, 12), m, x, 4, z); this.add(new T.CylinderGeometry(0.28, 0.3, 0.7, 20), m, x, 0.35, z);
      const s = -Math.sign(x); this.add(new T.BoxGeometry(1.2, 0.1, 0.3), m, x + s * 0.6, 8, z); this.add(new T.BoxGeometry(0.7, 0.03, 0.26), this.lampMat, x + s * 0.8, 7.93, z, false);
      const l = new T.SpotLight(0xffe4bd, 0, 45, 1.1, 0.8, 1.4); l.position.set(x + s * 0.8, 7.9, z); l.target.position.set(x * 0.35, 0, 0); this.scene.add(l, l.target); this.spots.push(l);
    }
    // pennants: strings from pole to pole and to the roof
    const pts = [], col = [], base = [], c = new T.Color();
    const string = (a, b, sag, n) => { for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, p = a.clone().lerp(b, u); p.y -= sag * 4 * u * (1 - u); const dir = b.clone().sub(a).normalize().multiplyScalar(0.13); c.set(cols[i % 4]); for (const q of [[-1, 0], [1, 0], [0, -0.42]]) { pts.push(p.x + dir.x * q[0], p.y + q[1], p.z + dir.z * q[0]); base.push(q[1]); col.push(c.r, c.g, c.b); } } };
    string(V(-15, 7.4, z), V(15, 7.4, z), 1.3, 64); string(V(-15, 7.4, z), V(-9, 6.9, -19.8), 0.7, 32); string(V(15, 7.4, z), V(9, 6.9, -19.8), 0.7, 32);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pts), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(col), 3)); g.computeVertexNormals();
    this.flags = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.6 })); this.flags.castShadow = true; this.scene.add(this.flags); this.flagBase = Float32Array.from(pts); this.flagDrop = base;
  }
  trees() {
    // Leafy clumps: bumpy spheres with a speckled leaf texture, several to a tree.
    const leaf = canvasTex(256, 256, (g) => { g.fillStyle = '#777'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 5200; i++) { const v = 40 + rnd() * 200 | 0; g.fillStyle = `rgb(${v},${v},${v * 0.85 | 0})`; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 1 + rnd() * 1.6, rnd() * 3, 0, 7); g.fill(); } });
    leaf.wrapS = leaf.wrapT = T.RepeatWrapping; leaf.repeat.set(5, 3);
    const g = new T.SphereGeometry(1, 18, 12), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), s = 1 + 0.1 * Math.sin(x * 6 + y * 5 + 1) * Math.cos(z * 6 - y * 4) + 0.07 * Math.sin(x * 13 + z * 11) * Math.sin(y * 12); a.setXYZ(i, x * s, y * s, z * s); } g.computeVertexNormals();
    const trees = 110, per = 7, m = new T.InstancedMesh(g, new T.MeshStandardMaterial({ map: leaf, bumpMap: leaf, bumpScale: 5, roughness: 1, envMapIntensity: 0.5 }), trees * per), M = new T.Matrix4(), Q = new T.Quaternion(), c = new T.Color(); let n = 0;
    for (let i = 0; i < trees; i++) {
      const back = i < 70, x = (rnd() - 0.5) * 170, z = back ? -44 - rnd() * 20 : 30 + rnd() * 22, h = 5 + rnd() * 5, hue = 0.2 + rnd() * 0.08, l = 0.16 + rnd() * 0.1;
      for (let k = 0; k < per; k++) { const u = k / (per - 1), an = rnd() * 7, w = h * 0.24 * (1.25 - u * 0.75), s = h * (0.2 + rnd() * 0.08); Q.setFromEuler(new T.Euler(rnd() * 6, rnd() * 6, 0)); M.compose(V(x + Math.cos(an) * w, h * (0.2 + 0.68 * u), z + Math.sin(an) * w), Q, V(s, s * 0.85, s)); m.setMatrixAt(n, M); m.setColorAt(n++, c.setHSL(hue, 0.42, l * (0.75 + 0.45 * u))); }
    }
    this.scene.add(m);
  }

  setTime(name) {
    const t = TIMES[name], u = this.sky.material.uniforms, dir = t.sun.clone().normalize();
    u.top.value.set(t.top); u.hor.value.set(t.hor); u.cloud.value.set(t.cloud); u.amt.value = t.cloudAmt; u.sun.value.copy(dir); u.sunCol.value.set(t.sunCol); u.night.value = t.night;
    this.sun.color.set(t.sunCol); this.sun.intensity = t.sunI; this.sun.position.copy(dir).multiplyScalar(34); this.sun.target.position.set(0, 2.5, 0);
    this.hemi.intensity = t.hemi; this.hemi.color.set(t.hor); this.scene.fog.color.set(t.fog); this.renderer.toneMappingExposure = t.exp;
    this.lampMat.emissiveIntensity = t.night * 6; this.spots.forEach((s) => { s.intensity = t.night * t.night * 260; });
    this.window.emissiveIntensity = t.night * 1.1; this.sign.emissiveIntensity = 0.05 + t.night * 1.4; headlight.emissiveIntensity = 0.1; tail.emissiveIntensity = 0.1 + t.night * 0.15;
    fabricUniforms.uSunDir.value.copy(dir); fabricUniforms.uSunCol.value.set(t.sunCol).multiplyScalar(t.sunI); fabricUniforms.uLamp.value = t.lamp;
    // reflections and soft light come from this same sky
    const s = new T.Scene(); this.scene.remove(this.sky); s.add(this.sky); u.sunSize.value = 0;
    const floor = new T.Mesh(new T.CircleGeometry(300, 32), new T.MeshBasicMaterial({ color: new T.Color(t.fog).multiplyScalar(0.32) })); floor.rotation.x = -Math.PI / 2; floor.position.y = -6; s.add(floor);
    const tm = this.renderer.toneMapping; this.renderer.toneMapping = 0; this.env?.dispose(); this.env = this.pmrem.fromScene(s, 0.02, 0.1, 900); this.renderer.toneMapping = tm;
    u.sunSize.value = 1; this.scene.add(this.sky); this.scene.environment = this.env.texture; this.scene.environmentIntensity = t.env;
  }
  update(time, wind) {
    this.sky.material.uniforms.time.value = time;
    const p = this.flags.geometry.attributes.position, b = this.flagBase, s = Math.min(1.2, 0.12 + wind[2] * 0.09), sx = Math.min(1.2, wind[0] * 0.09);
    for (let i = 2; i < p.count; i += 3) { const k = 3 * i, f = Math.sin(time * (5 + s * 5) + i * 1.7) * 0.09; p.array[k] = b[k] + sx * 0.5 + f * 0.6; p.array[k + 1] = b[k + 1] + 0.18 * Math.min(1, s * s + sx * sx); p.array[k + 2] = b[k + 2] + (s - 0.12) * 0.5 + f; }
    p.needsUpdate = true;
  }
}
