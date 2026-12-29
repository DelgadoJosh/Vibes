// The coat: colour and markings worked out per pixel from where the skin was at rest, plus hair that shines along its lie.
import * as T from './lib/three.bundle.js';
import { HEAD, EYE } from './rig.js';

const c = (h) => new T.Color(h);
// base, shade (top line and shadows), light (belly, flank), points (lower legs), skin (muzzle), mane, dapple, patches, spots, shine, points height, eye
export const COATS = {
  Bay: { base: '#613119', shade: '#3a1e10', light: '#855030', points: '#0f0b0a', skin: '#1b1615', mane: '#0d0a09', dapple: 0.12, patch: 0, spots: 0, shine: 1, legs: 1, muzzle: 0.9, eye: '#2b1509', swatch: '#6d3419' },
  Chestnut: { base: '#7d3c18', shade: '#59280f', light: '#9c5a2c', points: '#6a3013', skin: '#4a332b', mane: '#80431d', dapple: 0.06, patch: 0, spots: 0, shine: 1, legs: 0.6, muzzle: 0.35, eye: '#321a0b', swatch: '#8f4a20' },
  Black: { base: '#15120f', shade: '#0a0908', light: '#1f1915', points: '#0a0908', skin: '#131111', mane: '#0a0909', dapple: 0.1, patch: 0, spots: 0, shine: 1.15, legs: 1, muzzle: 0.7, eye: '#1f0f07', swatch: '#1b1816' },
  'Dapple grey': { base: '#85868a', shade: '#5c5d61', light: '#abaaa8', points: '#2f2f32', skin: '#2a2829', mane: '#a9a8a6', dapple: 1, patch: 0, spots: 0, shine: 0.75, legs: 0.95, muzzle: 0.75, eye: '#1f0f07', swatch: '#8f9092' },
  Palomino: { base: '#b57f3e', shade: '#93602a', light: '#d2a566', points: '#c08f50', skin: '#5b4a42', mane: '#e4d6b8', dapple: 0.14, patch: 0, spots: 0, shine: 0.9, legs: 0.4, muzzle: 0.35, eye: '#3a200e', swatch: '#cb9a55' },
  Buckskin: { base: '#ab8450', shade: '#80602f', light: '#c8a673', points: '#120e0c', skin: '#231d1b', mane: '#0f0c0b', dapple: 0.1, patch: 0, spots: 0, shine: 0.9, legs: 1, muzzle: 0.8, eye: '#2f190a', swatch: '#b8925c' },
  Pinto: { base: '#5f2f16', shade: '#3a1c0d', light: '#7d4822', points: '#5a2c14', skin: '#3a2b27', mane: '#1a100b', dapple: 0, patch: 1, spots: 0, shine: 0.9, legs: 0.2, muzzle: 0.6, eye: '#2b1509', swatch: 'linear-gradient(120deg,#efe9df 45%,#5f2f16 46%)' },
  White: { base: '#cfccc5', shade: '#aeaaa3', light: '#dcdad5', points: '#b4b0aa', skin: '#4b4141', mane: '#dedbd4', dapple: 0.12, patch: 0, spots: 0, shine: 0.6, legs: 0.5, muzzle: 0.8, eye: '#1f0f07', swatch: '#dad7d1' },
};
export const FACES = ['Plain', 'Star', 'Stripe', 'Blaze'];

const NOISE = /* glsl */`
float h31(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return .5*vn(p)+.27*vn(p*2.1+7.)+.15*vn(p*4.3+3.)+.08*vn(p*8.7+1.); }
// Noise drawn out along the hair, in small overlapping cells so it follows the curve of the lie without smearing.
vec2 strandCell(vec3 p, vec3 d, float o, out float w){ vec3 g = p * 28. + o, c = floor(g) + .5, f = g - c; vec3 e = 1. - 4. * f * f; w = max(0., e.x * e.y * e.z) + 1e-3; vec3 l = f / 28., q = l - d * dot(l, d) * .93 + h33(c) * 3.;
  return vec2(vn(q * 700.) * .6 + vn(q * 300.) * .4, vn(q * 110.)); }
vec2 strands(vec3 p, vec3 d){ float a, b, c; vec2 x = strandCell(p, d, 0., a), y = strandCell(p, d, .5, b), z = strandCell(p, d, .25, c); return (x * a + y * b + z * c) / (a + b + c); }
float worley(vec3 p){ vec3 i = floor(p), f = fract(p); float d = 9.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g = vec3(x,y,z), r = g + .15 + .7*h33(i+g) - f; d = min(d, dot(r,r)); } return sqrt(d); }`;

export const hairLight = /* glsl */`
uniform float uShine; uniform vec3 uGloss; varying vec3 vDir; float gJit; float gHairMask;
void RE_Direct_Coat( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  vec3 H = normalize(directLight.direction + geometryViewDir), t = normalize(vDir - geometryNormal * dot(vDir, geometryNormal));
  float nl = saturate(dot(geometryNormal, directLight.direction)), wrap = smoothstep(-.1, .5, dot(geometryNormal, directLight.direction));
  float a = dot(normalize(t + geometryNormal * (gJit * .22 - .07)), H), b = dot(normalize(t + geometryNormal * (gJit * .3 + .13)), H);
  float nh = saturate(dot(geometryNormal, H));
  float s1 = pow(sqrt(max(0., 1. - a*a)), 36.) * pow(nh, 5.), s2 = pow(sqrt(max(0., 1. - b*b)), 18.) * pow(nh, 3.);
  reflectedLight.directSpecular += directLight.color * wrap * gHairMask * uShine * (s1 * uGloss * .035 + s2 * material.diffuseColor * .2);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Coat
`;

export function coatMaterial() {
  const U = { uShine: { value: 1 }, uGloss: { value: c('#ffe9d2') } };
  for (const k of ['Base', 'Shade', 'Light', 'Points', 'Skin']) U['u' + k] = { value: c('#888') };
  for (const k of ['Dapple', 'Patch', 'Spots', 'Legs', 'Muzzle', 'Face']) U['u' + k] = { value: 0 };
  U.uSocks = { value: new T.Vector4(0, 0, 0, 0) }; U.uTwitchAt = { value: new T.Vector4(0, -9, 0, 0) }; U.uBreath = { value: 0 };
  const m = new T.MeshPhysicalMaterial({ roughness: 0.62, specularIntensity: 0.45, envMapIntensity: 1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 hair; attribute vec4 mask; varying vec3 vRest, vRestDir, vDir; varying vec4 vMask; uniform float uBreath; uniform vec4 uTwitchAt;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { float rib = smoothstep(-.42, -.1, position.x) * smoothstep(.34, .1, position.x) * smoothstep(.86, 1.05, position.y) * smoothstep(1.56, 1.35, position.y); vec3 q = position - uTwitchAt.xyz; float d2 = dot(q, q);
        transformed += normal * (uBreath * rib + uTwitchAt.w * exp(-d2 * 55.) * sin(sqrt(d2) * 60. - uTwitchAt.w * 900.)); }`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
      vec3 hd = hair;
      #ifdef USE_SKINNING
        hd = (skinMatrix * vec4(hair, 0.)).xyz;
      #endif
      vDir = normalMatrix * hd; vRest = position; vRestDir = hair; vMask = mask;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest, vRestDir; varying vec4 vMask; uniform vec3 uBase, uShade, uLight, uPoints, uSkin; uniform float uDapple, uPatch, uSpots, uLegs, uMuzzle, uFace; uniform vec4 uSocks; float gStrand, gFur; ${NOISE}
      const vec2 HO = vec2(${HEAD.o}), HA = vec2(${HEAD.ax});`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${hairLight}`)
      .replace('#include <color_fragment>', /* glsl */`
        vec3 p = vRest; float az = abs(p.z), bare = vMask.y, cav = vMask.z;
        vec2 hq = p.xy - HO; float hu = dot(hq, HA), hv = dot(hq, vec2(-HA.y, HA.x)); float onHead = step(.85, p.x) * step(1.3, p.y) * smoothstep(-.02, .06, hu) * smoothstep(-.21, -.14, hv);
        float big = fbm(p * 3.1), mid = fbm(p * 11.);
        // tone over the body: dark along the top, pale under the belly, behind the elbow and in the flank
        float top = smoothstep(1.25, 1.62, p.y + (big - .5) * .25) * (1. - onHead), under = smoothstep(1.16, .92, p.y + (big - .5) * .14) * smoothstep(.62, .85, p.y);
        vec3 col = mix(uBase, uShade, .55 * top + .35 * (big - .35)); col = mix(col, uLight, .75 * under + .25 * smoothstep(.5, .72, mid) * (1. - top));
        float face = onHead * smoothstep(.05, .22, hu); col = mix(col, uLight, face * .3 * smoothstep(.02, -.09, hv)); col = mix(col, uShade, face * .35 * smoothstep(.03, .075, hv));
        // dapples
        float body = smoothstep(.62, .95, p.y) * (1. - .75 * onHead), w = worley(p * 15.5 + 1.3 * vec3(vn(p*6.), vn(p*6.+9.), vn(p*6.+17.)));
        float net = smoothstep(.12, .7, w + .1 * (mid - .5)); vec3 dap = mix(uLight, mix(uBase, uShade, .55 + .3 * big), net); col = mix(col, dap, uDapple * body * (.25 + .6 * smoothstep(.3, .62, fbm(p * 2.2 + 4.) + .1 * under)));
        // black or pale lower legs, fading up to knee and hock
        float hind = step(p.x, -.1), topL = mix(.6, .7, hind), leg = smoothstep(topL + .1, topL - .16, p.y + (mid - .5) * .12); col = mix(col, uPoints, leg * uLegs);
        float ear = vMask.w; if (ear > .5) col = mix(col, uPoints, uLegs * .55 * smoothstep(1.98, 2.1, p.y));
        // white: patches, face, socks
        float white = 0.; 
        if (uPatch > 0.) { float q = fbm(p * vec3(2.6, 1.9, 2.3) + vec3(4.1, 2.2, 7.7)) + .035 * (mid - .5); white = smoothstep(.492, .507, q) * (1. - onHead); white = max(white, smoothstep(.8, .74, p.y + .1 * (mid - .5))); }
        if (uSpots > 0.) { }
        float fw = -1.; if (uFace > .5 && hv > -.03) { float edge = (mid - .5) * .02 + (big - .5) * .012;
          if (uFace < 1.5) fw = .026 - length(vec2((hu - .165) * .7, p.z * .95)) + edge; else if (uFace < 2.5) fw = min(.011 + .012 * smoothstep(.24, .15, hu), .5) - az + edge * .5 - .5 * max(0., .14 - hu) - 3. * max(0., hu - .54);
          else fw = .032 + .011 * smoothstep(.3, .16, hu) + .012 * smoothstep(.42, .56, hu) - az + edge - .9 * max(0., .13 - hu); white = max(white, onHead * smoothstep(-.0015, .0025, fw)); }
        float sock = p.x > -.1 ? (p.z < 0. ? uSocks.x : uSocks.y) : (p.z < 0. ? uSocks.z : uSocks.w); white = max(white, smoothstep(.004, -.004, p.y - sock + (mid - .5) * .05) * step(.01, sock));
        // skin shows at the muzzle and round the eyes
        vec3 skin = mix(uSkin, vec3(.62, .36, .32), .75 * white * smoothstep(.4, .8, bare)); float skinA = bare * mix(uMuzzle, .85, white * smoothstep(.45, .85, bare));
        // strands: fine noise stretched along the lie of the hair
        vec3 rd = normalize(vRestDir + 1e-4); float px = length(fwidth(p));
        gFur = (1. - bare * .85) * smoothstep(.0042, .0007, px); vec2 h2 = strands(p, rd); float st = h2.x, clump = h2.y; gStrand = mix(.5, st, gFur) ; gJit = (gStrand - .5) * 1.3 + (clump - .5) * .7; gHairMask = 1. - bare * .8;
        col = mix(col, vec3(.71, .69, .65) * (.93 + .12 * mid), white); col *= 1. + (gStrand - .5) * .34 * gFur + (clump - .5) * .13 * (1. - bare);
        col = mix(col, skin, skinA); col *= mix(1., .1, cav);
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(roughness, .5, vMask.y) + cav * .3;`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        { float bh = gStrand * .00034 * gFur + vMask.y * .0007 * vn(vRest * 420.) * step(.35, hu) * smoothstep(.002, .0004, px) + .0007 * (vn(vRest * 26.) + .5 * vn(vRest * 57.)) * (1. - vMask.y);
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec2 dh = vec2(dFdx(bh), dFdy(bh));
          vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); normal = normalize(abs(det) * normal - g); }`)
      .replace('#include <aomap_fragment>', /* glsl */`
        float occ = mix(.22, 1., vMask.x); reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= occ * occ; reflectedLight.directDiffuse *= mix(.65, 1., vMask.x); reflectedLight.directSpecular *= vMask.x;
        float fz = pow(1. - saturate(dot(normal, geometryViewDir)), 4.); reflectedLight.indirectDiffuse += reflectedLight.indirectDiffuse * fz * .8 * gHairMask;`);
  };
  m.userData.U = U; return m;
}
export function hoofMaterial() {
  const U = { uSocks: { value: new T.Vector4() } }, m = new T.MeshPhysicalMaterial({ roughness: 0.55, specularIntensity: 0.4 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 mask; varying vec3 vRest; varying vec4 vMask;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vMask = mask;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying vec4 vMask; uniform vec4 uSocks; ${NOISE}`)
      .replace('#include <color_fragment>', `vec3 p = vRest; float g = vMask.y, sock = p.x > -.1 ? (p.z < 0. ? uSocks.x : uSocks.y) : (p.z < 0. ? uSocks.z : uSocks.w), pale = step(.01, sock);
        float ring = vn(vec3(g * 34., p.z * 9., p.x * 9.)), run = vn(vec3(p.x * 330., g * 3., p.z * 330.)); vec3 dark = mix(vec3(.045,.038,.033), vec3(.095,.078,.062), ring * .6 + run * .3), lite = mix(vec3(.33,.25,.17), vec3(.47,.38,.27), ring * .6 + run * .4);
        vec3 col = mix(dark, lite, pale * (.75 + .25 * run)); col = mix(col, vec3(.13,.1,.075), .55 * smoothstep(.72, 1., g + .2 * (run - .5))); col = mix(col, vec3(.05,.04,.032), vMask.z); diffuseColor.rgb = col;`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(.35, 1., vMask.x) * mix(1., .6, vMask.y);');
  };
  m.userData.U = U; return m;
}
