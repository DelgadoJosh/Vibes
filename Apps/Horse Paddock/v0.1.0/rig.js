// The skeleton at rest, shared by the sculptor (Node) and the page. Metres; +x forward, +y up, +z the horse's right.
// Every bone rests unrotated, so a bone's turn in the sagittal plane is just an angle about z (positive lifts what's in front).
export const HEAD = { o: [1.075, 1.915], ax: [0.6, -0.8] }; // poll, and the direction from poll to muzzle
/** Head space (u down the face, v out of the forehead) to rest space. */
export const headPt = (u, v, w = 0) => [HEAD.o[0] + HEAD.ax[0] * u - HEAD.ax[1] * v, HEAD.o[1] + HEAD.ax[1] * u + HEAD.ax[0] * v, w];
export const EYE = { u: 0.2, v: 0.04, w: 0.0735, r: 0.0255 };

const B = [];
const add = (name, parent, p) => B.push({ name, parent, p });
add('body', null, [-0.1, 1.3, 0]);
add('pelvis', 'body', [-0.3, 1.42, 0]);
add('thorax', 'body', [0.02, 1.36, 0]);
add('neck1', 'thorax', [0.46, 1.36, 0]);
add('neck2', 'neck1', [0.64, 1.5, 0]);
add('neck3', 'neck2', [0.8, 1.645, 0]);
add('neck4', 'neck3', [0.945, 1.785, 0]);
add('head', 'neck4', [1.06, 1.895, 0]);
add('jaw', 'head', headPt(0.12, -0.02));
for (const [s, z] of [['L', -1], ['R', 1]]) { add('ear' + s, 'head', headPt(0.012, 0.045, 0.04 * z)); add('lid' + s, 'head', headPt(EYE.u, EYE.v, EYE.w * z)); }
add('tail1', 'pelvis', [-0.765, 1.465, 0]);
add('tail2', 'tail1', [-0.85, 1.4, 0]);
add('tail3', 'tail2', [-0.885, 1.3, 0]);
add('tail4', 'tail3', [-0.895, 1.2, 0]);
for (const [s, z] of [['L', -1], ['R', 1]]) {
  add('scap' + s, 'thorax', [0.38, 1.44, 0.11 * z]);
  add('hum' + s, 'scap' + s, [0.68, 1.09, 0.165 * z]);
  add('rad' + s, 'hum' + s, [0.43, 0.91, 0.155 * z]);
  add('fcan' + s, 'rad' + s, [0.455, 0.475, 0.128 * z]);
  add('fpas' + s, 'fcan' + s, [0.455, 0.212, 0.12 * z]);
  add('fhoof' + s, 'fpas' + s, [0.522, 0.085, 0.12 * z]);
  add('fem' + s, 'pelvis', [-0.5, 1.26, 0.135 * z]);
  add('tib' + s, 'fem' + s, [-0.35, 0.96, 0.18 * z]);
  add('hcan' + s, 'tib' + s, [-0.685, 0.575, 0.13 * z]);
  add('hpas' + s, 'hcan' + s, [-0.7, 0.218, 0.125 * z]);
  add('hhoof' + s, 'hpas' + s, [-0.635, 0.088, 0.125 * z]);
}
export const BONES = B;
export const IDX = Object.fromEntries(B.map((b, i) => [b.name, i]));
