// Loads the sculpted horse and puts it on its skeleton. Movement lives in motion.js, hair in hair.js.
import * as T from './lib/three.bundle.js';
import { BONES, IDX, EYE, headPt } from './rig.js';
import { Hair } from './hair.js';
import { COATS, FACES, coatMaterial, hoofMaterial } from './coat.js';

export async function loadHorse() {
  const get = async (u, how) => { const r = await fetch(new URL(u, import.meta.url)); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r[how](); };
  const [meta, bin] = await Promise.all([get('./model/horse.json', 'json'), get('./model/horse.bin', 'arrayBuffer')]);
  return new Horse(meta, bin);
}
export class Horse {
  constructor(meta, bin) {
    this.group = new T.Group(); this.bones = BONES.map((b) => { const o = new T.Bone(); o.name = b.name; return o; });
    BONES.forEach((b, i) => { const par = b.parent && BONES[IDX[b.parent]]; this.bones[i].position.set(...b.p.map((v, a) => v - (par ? par.p[a] : 0))); if (par) this.bones[IDX[b.parent]].add(this.bones[i]); });
    this.b = Object.fromEntries(BONES.map((b, i) => [b.name, this.bones[i]])); this.group.add(this.b.body); this.group.updateMatrixWorld(true);
    this.skeleton = new T.Skeleton(this.bones); this.coat = coatMaterial(); this.hoof = hoofMaterial();
    const mesh = (part, mat) => {
      const m = meta.parts[part], g = new T.BufferGeometry(), q = new Uint16Array(bin, m.p, m.n * 3), pos = new Float32Array(m.n * 3); for (let i = 0; i < pos.length; i++) pos[i] = q[i] / 65535 * meta.span + meta.lo[i % 3];
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(new Int16Array(bin, m.nr, m.n * 3), 3, true)); g.setAttribute('hair', new T.BufferAttribute(new Int8Array(bin, m.d, m.n * 3), 3, true));
      g.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(bin, m.w, m.n * 4), 4, true)); g.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(bin, m.j, m.n * 4), 4)); g.setAttribute('mask', new T.BufferAttribute(new Uint8Array(bin, m.m, m.n * 4), 4, true));
      g.setIndex(new T.BufferAttribute(new Uint16Array(bin, m.i, m.t), 1)); const s = new T.SkinnedMesh(g, mat); s.bind(this.skeleton, new T.Matrix4()); s.frustumCulled = false; s.castShadow = s.receiveShadow = true; this.group.add(s); return s;
    };
    this.skin = mesh('coat', this.coat); this.hooves = mesh('hoof', this.hoof);
    // eyes: dark brown with the wide, flat pupil horses have
    const eye = this.eyeMat = new T.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.5, specularIntensity: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.02, envMapIntensity: 0.3 }); this.eyeU = { uIris: { value: new T.Color('#2b1509') } };
    eye.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.eyeU); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = normalize(position);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vE; uniform vec3 uIris;')
      .replace('#include <color_fragment>', `vec2 e = vE.xy; float r = length(e * vec2(1., 1.08)), a = atan(e.y, e.x); float pu = length(e / vec2(.36, .19)); float fib = .8 + .35 * sin(a * 37. + sin(a * 11.) * 2.) * .5; vec3 iris = uIris * (1.1 + 1.6 * smoothstep(.75, .3, r)) * fib; vec3 col = mix(iris, vec3(.012,.012,.02), smoothstep(1.12, .92, pu)); col = mix(col, vec3(.01,.007,.006), smoothstep(.7, .8, r)); col = mix(col, vec3(.2,.14,.12), smoothstep(.86, .93, r)); diffuseColor.rgb = col;`); };
    this.eyes = [-1, 1].map((s) => { const g = new T.Group(), m = new T.Mesh(new T.SphereGeometry(EYE.r, 32, 24), eye), h = BONES[IDX.head].p; g.position.set(...headPt(EYE.u, EYE.v, EYE.w * s)).sub(new T.Vector3(...h)); m.scale.z = s; if (s < 0) m.material = eye; g.add(m); g.userData.rest = 0.16 + Math.atan2(-0.8, 0.6); g.userData.side = s; this.b.head.add(g); return g; });
    this.eyes.forEach((g) => { g.children[0].scale.z = 1; g.children[0].rotation.y = g.userData.side < 0 ? Math.PI : 0; });
    this.hair = new Hair(meta.hair, bin, this.bones); this.look = { coat: 'Bay', face: 'Star', socks: 0 };
  }
  paint({ coat, face, socks }) {
    const k = COATS[coat], U = this.coat.userData.U; for (const [u, v] of [['Base', k.base], ['Shade', k.shade], ['Light', k.light], ['Points', k.points], ['Skin', k.skin]]) U['u' + u].value.set(v);
    U.uDapple.value = k.dapple; U.uPatch.value = k.patch; U.uSpots.value = k.spots; U.uLegs.value = k.legs; U.uMuzzle.value = k.muzzle; U.uShine.value = k.shine; U.uFace.value = FACES.indexOf(face);
    const S = [[0, 0, 0, 0], [0, 0, 0.3, 0], [0, 0, 0.33, 0.24], [0.3, 0.24, 0.42, 0.36]][socks]; U.uSocks.value.set(...S); this.hoof.userData.U.uSocks.value.set(...(k.patch ? [1, 1, 1, 1] : S)); this.eyeU.uIris.value.set(k.eye); this.hair.paint(k); this.look = { coat, face, socks };
  }
}
