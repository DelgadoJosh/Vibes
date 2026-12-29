// Draws one TubeGuy: a smooth fabric skin over the simulated cloth, plus its streamers and blower.
import * as T from './lib/three.bundle.js';

const SUB = 2;            // render points per simulated point, each way
const CAP = 3;            // extra rows that close the open end down to the vent hole

export const FACES = ['Grin', 'Shocked', 'Sleepy', 'Grumpy', 'Cool'];

export const fabricUniforms = {
  uSunDir: { value: new T.Vector3(0, 1, 0) }, uSunCol: { value: new T.Color(1, 1, 1) },
  uLamp: { value: 0 }, uXray: { value: 0 },
};

function paintBody(cv, { color, trim, face }) {
  const W = cv.width, H = cv.height, g = cv.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, W, H);
  // woven tone variation
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},0.012)`; g.fillRect(0, Math.random() * H, W, 2 + Math.random() * 50); }
  // sewn panels
  g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 2;
  for (const u of [0.02, 0.5]) { g.beginPath(); g.moveTo(u * W, 0); g.lineTo(u * W, H); g.stroke(); }
  for (const v of [0.24, 0.62]) { g.beginPath(); g.moveTo(0, v * H); g.lineTo(W, v * H); g.stroke(); }
  g.fillStyle = trim; g.fillRect(0, H * 0.965, W, H * 0.035); g.fillRect(0, 0, W, H * 0.012);
  // face, centred on the front, in square units: 1 unit = the tube's width
  g.save(); g.translate(W * 0.75, H * Math.max(0.115, 0.036 + 0.76 * 0.36 * cv.aspect)); g.scale(W * 0.36, H * 0.36 * cv.aspect);
  const oval = (x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  const line = (w, c, fn) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); fn(); g.stroke(); };
  const ink = '#15151a', white = '#fbfaf4';
  const eyes = (ry, py = 0) => { for (const s of [-1, 1]) { oval(s * 0.27, -0.3, 0.2, ry, ink); oval(s * 0.27, -0.3, 0.175, ry - 0.025, white); oval(s * 0.25, -0.27 + py, 0.085, Math.min(0.11, ry * 0.6), ink); oval(s * 0.25 + 0.03, -0.31 + py, 0.026, 0.03, white); } };
  if (face === 'Grin') {
    eyes(0.27);
    g.fillStyle = ink; g.beginPath(); g.moveTo(-0.5, 0.16); g.quadraticCurveTo(0, 0.3, 0.5, 0.16); g.quadraticCurveTo(0.42, 0.78, 0, 0.78); g.quadraticCurveTo(-0.42, 0.78, -0.5, 0.16); g.fill();
    g.fillStyle = white; g.beginPath(); g.moveTo(-0.44, 0.21); g.quadraticCurveTo(0, 0.34, 0.44, 0.21); g.lineTo(0.39, 0.38); g.quadraticCurveTo(0, 0.5, -0.39, 0.38); g.fill();
    oval(0, 0.66, 0.2, 0.09, '#d8434e');
  } else if (face === 'Shocked') { eyes(0.32); oval(0, 0.46, 0.24, 0.32, ink); oval(0, 0.6, 0.14, 0.13, '#d8434e'); line(0.05, ink, () => { g.moveTo(-0.42, -0.74); g.lineTo(-0.16, -0.7); g.moveTo(0.42, -0.74); g.lineTo(0.16, -0.7); }); }
  else if (face === 'Sleepy') { line(0.07, ink, () => { g.arc(-0.27, -0.32, 0.17, 0.2, 2.95); g.moveTo(0.27 + 0.17, -0.3); g.arc(0.27, -0.32, 0.17, 0.2, 2.95); }); oval(0.05, 0.4, 0.13, 0.15, ink); }
  else if (face === 'Grumpy') { eyes(0.2, -0.02); line(0.1, ink, () => { g.moveTo(-0.52, -0.62); g.lineTo(-0.1, -0.42); g.moveTo(0.52, -0.62); g.lineTo(0.1, -0.42); }); line(0.09, ink, () => { g.moveTo(-0.36, 0.56); g.quadraticCurveTo(0, 0.16, 0.36, 0.56); }); }
  else { g.fillStyle = ink; g.beginPath(); g.roundRect(-0.56, -0.5, 0.5, 0.36, 0.1); g.roundRect(0.06, -0.5, 0.5, 0.36, 0.1); g.rect(-0.1, -0.46, 0.2, 0.08); g.fill(); line(0.05, 'rgba(255,255,255,.55)', () => { g.moveTo(-0.45, -0.25); g.lineTo(-0.3, -0.42); g.moveTo(0.17, -0.25); g.lineTo(0.32, -0.42); }); line(0.085, ink, () => { g.moveTo(-0.34, 0.3); g.quadraticCurveTo(0.05, 0.62, 0.38, 0.22); }); }
  g.restore();
}

function fabricMaterial(map) {
  const m = new T.MeshPhysicalMaterial({ map, side: T.DoubleSide, roughness: 0.58, sheen: 0.35, sheenRoughness: 0.45, sheenColor: new T.Color(0.5, 0.5, 0.5), envMapIntensity: 0.9 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, fabricUniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aFab; varying vec4 vFab; varying float vY;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vFab = aFab; vY = position.y;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vFab; varying float vY; // xy: metres on the cloth, z: slack, w: pressure
      uniform vec3 uSunDir, uSunCol; uniform float uLamp, uXray;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vn2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
      float ridge(vec2 p){ return 1.-abs(2.*vn2(p)-1.); }
      // creases: long ones run along the tube when it is full, cross folds appear as it goes slack
      float cloth(vec2 p, float s){
        vec2 q = p + .05*vec2(vn2(p*5.), vn2(p*5.+9.));
        float full = .0022*ridge(q*vec2(17.,2.2)) + .001*ridge(q*vec2(31.,5.)+3.);
        float limp = .013*ridge(q*vec2(6.,10.)+q.yx*3.) + .006*ridge(q*vec2(15.,21.)+7.);
        return full + limp*s; }
      vec3 heat(float t){ t=clamp(t,0.,1.); return t<.5 ? mix(vec3(.02,.03,.22),vec3(.1,.45,.6),t*2.) : mix(vec3(.1,.45,.6),vec3(1.,.8,.1),t*2.-1.); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float s = clamp(vFab.z,0.,1.), hh = cloth(vFab.xy, s);
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
        float far = 1. - smoothstep(9., 34., length(vViewPosition)) * .75;
        vec3 gr = sign(det) * (dFdx(hh)*r1 + dFdy(hh)*r2) * far;
        normal = normalize(abs(det)*normal - gr); }`)
      .replace('#include <opaque_fragment>', `
      { vec3 L = normalize((viewMatrix * vec4(uSunDir,0.)).xyz);
        float thru = max(0., dot(-normal, L)), rim = pow(1.-abs(dot(normal, normalize(vViewPosition))), 2.);
        outgoingLight += diffuseColor.rgb * uSunCol * (thru*.30 + .03) * (1.-.35*rim); // sun shining through thin nylon
        outgoingLight += diffuseColor.rgb * uLamp * (.25 + 1.5*exp(-max(0., vFab.y)*.42)) * (1.-.45*rim);
        vec3 hc = heat(vFab.w) * (.45 + .55*abs(dot(normal, normalize(vViewPosition))));
        outgoingLight = mix(outgoingLight, hc, uXray); }
      #include <opaque_fragment>`);
  };
  return m;
}

const cr = (a, b, c, d) => 0.5625 * (b + c) - 0.0625 * (a + d); // Catmull-Rom midpoint

export class TubeView {
  constructor(guy, look) {
    this.guy = guy; this.group = new T.Group(); this.meshes = []; this.look = { ...look };
    this.canvas = document.createElement('canvas'); this.canvas.width = 1024; this.canvas.height = 2048;
    const body = guy.tubes[0];
    this.canvas.aspect = 2 * Math.PI * body.r / guy.params.height; // width : height of the cloth
    this.map = new T.CanvasTexture(this.canvas); this.map.colorSpace = T.SRGBColorSpace; this.map.anisotropy = 8;
    this.armMap = new T.CanvasTexture(Object.assign(document.createElement('canvas'), { width: 64, height: 256 })); this.armMap.colorSpace = T.SRGBColorSpace;
    guy.tubes.forEach((t, i) => this.meshes.push(this.tube(t, i ? this.armMap : this.map)));
    this.meshes.forEach((m) => this.group.add(m.mesh));
    this.ribbons(); this.blower(); this.paint(look); this.update();
  }

  paint(look) {
    Object.assign(this.look, look); paintBody(this.canvas, this.look); this.map.needsUpdate = true;
    const g = this.armMap.image.getContext('2d'); g.fillStyle = this.look.color; g.fillRect(0, 0, 64, 256); g.fillStyle = this.look.trim; g.fillRect(0, 0, 64, 18); this.armMap.needsUpdate = true;
    const c = new T.Color(this.look.color), d = new T.Color(this.look.trim), col = this.rib.geometry.attributes.color;
    this.guy.strips.forEach((s, i) => { const u = i % 2 ? c : d; for (let k = 0; k < 2 * this.guy.stripNodes; k++) col.setXYZ(i * 2 * this.guy.stripNodes + k, u.r, u.g, u.b); }); col.needsUpdate = true;
  }

  tube(t, map) {
    const cols = t.N * SUB + 1, rows = (t.R - 1) * SUB + 1, all = rows + CAP, n = cols * all;
    const geo = new T.BufferGeometry(), pos = new T.BufferAttribute(new Float32Array(n * 3), 3), nor = new T.BufferAttribute(new Float32Array(n * 3), 3), fab = new T.BufferAttribute(new Float32Array(n * 4), 4);
    [pos, nor, fab].forEach((a) => a.setUsage(T.DynamicDrawUsage));
    const uv = new Float32Array(n * 2), idx = [];
    for (let i = 0; i < all; i++) for (let j = 0; j < cols; j++) {
      const k = i * cols + j; uv[2 * k] = 1 - j / (cols - 1); uv[2 * k + 1] = Math.min(1, i / (rows - 1));
      fab.array[4 * k] = j / (cols - 1) * 2 * Math.PI * t.r; fab.array[4 * k + 1] = i * t.len / SUB;
      if (i + 1 < all && j + 1 < cols) { const b = k + 1, d = k + cols, c = d + 1; idx.push(k, d, b, b, d, c); }
    }
    geo.setAttribute('position', pos); geo.setAttribute('normal', nor); geo.setAttribute('aFab', fab); geo.setAttribute('uv', new T.BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mesh = new T.Mesh(geo, fabricMaterial(map)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    return { mesh, t, cols, rows, all, pos: pos.array, nor: nor.array, fab: fab.array };
  }

  ribbons() {
    const { strips, stripNodes: n } = this.guy, geo = new T.BufferGeometry(), idx = [];
    for (const name of ['position', 'color']) geo.setAttribute(name, new T.BufferAttribute(new Float32Array(strips.length * n * 6), 3).setUsage(T.DynamicDrawUsage));
    strips.forEach((s, i) => { for (let k = 0; k < n - 1; k++) { const a = (i * n + k) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
    geo.setIndex(idx);
    this.rib = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.6 }));
    this.rib.castShadow = true; this.rib.frustumCulled = false; this.group.add(this.rib);
  }

  blower() {
    const g = new T.Group(), k = this.guy.blow, r = this.guy.params.radius / k; g.position.set(this.guy.ox, 0, this.guy.oz); g.scale.setScalar(k);
    const add = (geo, mat, x, y, z, rx = 0, rz = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    const shell = new T.MeshStandardMaterial({ color: 0xe0a81c, roughness: 0.42, metalness: 0.1 }), dark = new T.MeshStandardMaterial({ color: 0x17181b, roughness: 0.6 }), steel = new T.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.85 });
    add(new T.CylinderGeometry(0.33, 0.35, 0.36, 40), shell, 0, 0.27, 0);
    add(new T.CylinderGeometry(r + 0.015, 0.33, 0.13, 40, 1, true), shell, 0, 0.515, 0);
    add(new T.TorusGeometry(r + 0.012, 0.014, 10, 48), steel, 0, 0.6, 0, Math.PI / 2);
    add(new T.CylinderGeometry(0.36, 0.36, 0.03, 40), dark, 0, 0.09, 0);
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; add(new T.CylinderGeometry(0.045, 0.055, 0.09, 14), dark, Math.cos(a) * 0.3, 0.045, Math.sin(a) * 0.3); }
    // intake on the front, with a guard you can see the fan through
    add(new T.CylinderGeometry(0.17, 0.17, 0.1, 36, 1, true), dark, 0, 0.27, 0.33, Math.PI / 2);
    add(new T.CircleGeometry(0.168, 32), new T.MeshBasicMaterial({ color: 0x050506 }), 0, 0.27, 0.352);
    this.fan = new T.Group(); this.fan.position.set(0, 0.27, 0.36);
    for (let i = 0; i < 5; i++) { const b = new T.Mesh(new T.PlaneGeometry(0.055, 0.13), new T.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.4, metalness: 0.6, side: T.DoubleSide })); const a = i * Math.PI * 0.4; b.position.set(Math.sin(a) * 0.085, Math.cos(a) * 0.085, 0); b.rotation.set(0, 0.5, -a, 'ZYX'); this.fan.add(b); }
    g.add(this.fan);
    for (const q of [0.05, 0.095, 0.14, 0.17]) add(new T.TorusGeometry(q, 0.0035, 6, 40), steel, 0, 0.27, 0.382);
    for (let i = 0; i < 4; i++) add(new T.CylinderGeometry(0.003, 0.003, 0.34, 6), steel, 0, 0.27, 0.382, 0, i * Math.PI / 4);
    // power cord
    const c = new T.CatmullRomCurve3([[-0.3, 0.14, -0.12], [-0.55, 0.02, -0.3], [-1.1, 0.012, -0.1], [-1.9, 0.012, -0.9], [-2.6, 0.012, -3], [-2.2, 0.012, -7]].map((p) => new T.Vector3(...p)));
    add(new T.TubeGeometry(c, 70, 0.011, 6), new T.MeshStandardMaterial({ color: 0xd9601c, roughness: 0.6 }), 0, 0, 0);
    this.group.add(g);
  }

  update(dt = 0) {
    const { guy } = this, X = guy.x;
    this.fan.rotation.z -= dt * guy.spin * guy.params.fan * 26;
    for (const { mesh, t, cols, rows, all, pos, nor, fab } of this.meshes) {
      const { N, R, start } = t, stride = SUB * cols;
      // simulated points, then midpoints around, then midpoints along
      for (let i = 0; i < R; i++) {
        const o = i * stride * 3, k = 3 * (start + i * N), slackA = 1 - Math.min(1, t.area[i] / t.A0);
        const pr = t.p[Math.min(i, R - 2)] / 420, i1 = i < R - 1 ? k + 3 * N : k - 3 * N;
        for (let j = 0; j < N; j++) for (let d = 0; d < 3; d++) {
          const c = k + 3 * j;
          pos[o + 6 * j + d] = X[c + d];
          pos[o + 6 * j + 3 + d] = cr(X[k + 3 * ((j + N - 1) % N) + d], X[c + d], X[k + 3 * ((j + 1) % N) + d], X[k + 3 * ((j + 2) % N) + d]);
        }
        for (let d = 0; d < 3; d++) pos[o + 6 * N + d] = pos[o + d];
        for (let j = 0; j <= N; j++) {
          const c = k + 3 * (j % N), e = i1 + 3 * (j % N), short = 1 - Math.hypot(X[e] - X[c], X[e + 1] - X[c + 1], X[e + 2] - X[c + 2]) / t.len;
          const s = Math.min(1, slackA * 0.9 + Math.max(0, short) * 2.2), q = (i * stride + 2 * j) * 4;
          fab[q + 2] += (s - fab[q + 2]) * 0.35; fab[q + 3] = pr;
          if (j < N) { fab[q + 6] = fab[q + 2]; fab[q + 7] = pr; }
        }
      }
      for (let i = 0; i < R - 1; i++) for (let j = 0; j < cols; j++) {
        const b = i * stride + j, c = b + stride, a = i ? b - stride : b, d = i < R - 2 ? c + stride : c, m = b + cols;
        for (let e = 0; e < 3; e++) pos[3 * m + e] = cr(pos[3 * a + e], pos[3 * b + e], pos[3 * c + e], pos[3 * d + e]);
        fab[4 * m + 2] = 0.5 * (fab[4 * b + 2] + fab[4 * c + 2]); fab[4 * m + 3] = 0.5 * (fab[4 * b + 3] + fab[4 * c + 3]);
      }
      // gathered end around the vent
      const l = 3 * (R - 1), cx = t.c[l], cy = t.c[l + 1], cz = t.c[l + 2], hole = 0.25 + 0.5 * guy.params.vent;
      for (let i = 0; i < CAP; i++) {
        const u = (i + 1) / CAP, s = 1 - (1 - hole) * u, up = t.r * 0.5 * Math.sin(u * 1.5) * Math.min(1, t.area[R - 1] / t.A0);
        for (let j = 0; j < cols; j++) {
          const f = 3 * ((rows - 1) * cols + j), o = 3 * ((rows + i) * cols + j), pleat = 1 + 0.06 * u * (j % 4 < 2 ? 1 : -1);
          pos[o] = cx + (pos[f] - cx) * s * pleat + t.tan[l] * up; pos[o + 1] = cy + (pos[f + 1] - cy) * s * pleat + t.tan[l + 1] * up; pos[o + 2] = cz + (pos[f + 2] - cz) * s * pleat + t.tan[l + 2] * up;
          fab[4 * (o / 3) + 2] = 0.25; fab[4 * (o / 3) + 3] = t.p[R - 2] / 420;
        }
      }
      for (let i = 0; i < all; i++) {
        const up = i < all - 1 ? cols : 0, dn = i ? cols : 0;
        for (let j = 0; j < cols; j++) {
          const k = i * cols + j, a = 3 * (k + up), b = 3 * (k - dn), c = 3 * (i * cols + (j + 1 === cols ? 1 : j + 1)), d = 3 * (i * cols + (j ? j - 1 : cols - 2));
          const ax = pos[a] - pos[b], ay = pos[a + 1] - pos[b + 1], az = pos[a + 2] - pos[b + 2], bx = pos[c] - pos[d], by = pos[c + 1] - pos[d + 1], bz = pos[c + 2] - pos[d + 2];
          const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, q = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12);
          nor[3 * k] = nx * q; nor[3 * k + 1] = ny * q; nor[3 * k + 2] = nz * q;
        }
      }
      const at = mesh.geometry.attributes; at.position.needsUpdate = at.normal.needsUpdate = at.aFab.needsUpdate = true;
    }
    const { strips, stripNodes: n, sx } = guy, rp = this.rib.geometry.attributes.position;
    strips.forEach((s, i) => {
      const a = 3 * s.root, b = 3 * s.side; let wx = X[b] - X[a], wy = X[b + 1] - X[a + 1], wz = X[b + 2] - X[a + 2];
      const q = 0.021 / (Math.hypot(wx, wy, wz) + 1e-9); wx *= q; wy *= q; wz *= q;
      for (let k = 0; k < n; k++) {
        const c = 3 * (s.start + k), o = 2 * (i * n + k), tw = 1 - 0.12 * k;
        rp.setXYZ(o, sx[c] - wx * tw, sx[c + 1] - wy * tw, sx[c + 2] - wz * tw); rp.setXYZ(o + 1, sx[c] + wx * tw, sx[c + 1] + wy * tw, sx[c + 2] + wz * tw);
      }
    });
    rp.needsUpdate = true; this.rib.geometry.computeVertexNormals();
  }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.map.dispose(); this.armMap.dispose();
  }
}
