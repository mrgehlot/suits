/* What drives in Mumbai and Ahmedabad: small cars, off-roaders, vans, black and yellow taxis, auto rickshaws, red city buses and
   motorbikes with their riders. Front is +z, wheels stand on y = 0. Kinds beyond those in cars.js: 6 yellow, 7 cream,
   8 shirt in the colour of the instance, 9 skin, 10 dark cloth, 11 a woman's bright cloth. Kinds from 8 up are people; they are gone from a wreck. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { car, CUTS, flat, SHAPES, tag } from './cars.js';

const HATCH = SHAPES.push({ S: [[1.80, 0.66, 0.38, 0.62, 0.68, 0.56], [1.72, 0.76, 0.26, 0.74, 0.80, 0.64], [1.46, 0.80, 0.21, 0.83, 0.89, 0.68], [0.86, 0.81, 0.20, 0.93, 0.98, 0.68], [0.16, 0.82, 0.20, 0.95, 1.47, 0.56], [-0.40, 0.82, 0.20, 0.96, 1.52, 0.57], [-1.34, 0.81, 0.20, 0.98, 1.44, 0.55], [-1.72, 0.79, 0.24, 0.98, 1.03, 0.62], [-1.80, 0.72, 0.38, 0.84, 0.90, 0.58]], w: [1.14, -1.14], r: 0.29, panes: [3, 4, 6, 7], cut: -0.38 }) - 1;
const none = [99, 99, 99];
const kit = fine => { const out = [], d = {
  out, box(k, w, h, l, x, y, z, rx = 0) { out.push(tag(new THREE.BoxGeometry(w, h, l).rotateX(rx).translate(x, y, z), k)); },
  wheel(r, w, x, z) { const n = fine ? 14 : 7; out.push(tag(new THREE.CylinderGeometry(r, r, w, n).rotateZ(Math.PI / 2).translate(x, r, z), 4)); if (fine) out.push(tag(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.03, 10).rotateZ(Math.PI / 2).translate(x, r, z), 5)); },
  /* a hull through slices [z, half width, bottom, top], with corners taken off by c */
  hull(k, S, c = 0.12) { const P = [], R = S.map(([z, w, a, b]) => { const q = Math.min(c, w * 0.45, (b - a) * 0.4); return [[w, a], [w, b - q], [w - q, b], [q - w, b], [-w, b - q], [-w, a]].map(([x, y]) => [x, y, z]); }), quad = (a, b, e, f) => P.push(...a, ...b, ...e, ...a, ...e, ...f); for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < 6; j++) quad(R[i][j], R[i + 1][j], R[i + 1][(j + 1) % 6], R[i][(j + 1) % 6]); for (const [q, f] of [[R[0], 1], [R[R.length - 1], 0]]) for (let j = 1; j < 5; j++) f ? P.push(...q[0], ...q[j], ...q[j + 1]) : P.push(...q[0], ...q[j + 1], ...q[j]); out.push(flat(P, k)); },
  limb(k, r, a, b) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r * 0.85, r, A.distanceTo(B), fine ? 6 : 4); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())).translate(...A.add(B).multiplyScalar(0.5).toArray()); out.push(tag(g, k)); },
  ball(k, r, x, y, z, s = 1) { out.push(tag((fine ? new THREE.SphereGeometry(r, 10, 7) : new THREE.IcosahedronGeometry(r, 0)).scale(1, s, 1).translate(x, y, z), k)); },
}; return d; };

/* three wheels, a round nose, a cloth roof and open sides */
function auto(fine) {
  const d = kit(fine); d.hull(0, [[1.30, 0.16, 0.50, 0.80], [1.20, 0.30, 0.42, 0.98], [0.95, 0.44, 0.34, 1.02], [0.72, 0.54, 0.30, 0.98]]); d.hull(0, [[0.74, 0.54, 0.28, 0.40], [0.10, 0.62, 0.28, 0.40]], 0.03); d.hull(0, [[-0.02, 0.62, 0.28, 0.62], [-0.55, 0.65, 0.28, 0.88], [-1.15, 0.65, 0.30, 0.90], [-1.34, 0.60, 0.38, 0.84]]);
  d.hull(6, [[0.72, 0.52, 1.56, 1.64], [0.45, 0.60, 1.55, 1.74], [-0.70, 0.62, 1.54, 1.76], [-1.18, 0.58, 1.50, 1.68]], 0.1); d.hull(6, [[-0.86, 0.63, 0.88, 1.60], [-1.20, 0.61, 0.88, 1.60]], 0.05); d.box(1, 0.62, 0.24, 0.02, 0, 1.34, -1.215);
  d.out.push(flat([-0.46, 1.0, 0.80, 0.46, 1.0, 0.80, 0.46, 1.58, 0.68, -0.46, 1.0, 0.80, 0.46, 1.58, 0.68, -0.46, 1.58, 0.68], 1)); d.box(2, 0.20, 0.18, 0.08, 0, 0.84, 1.27); for (const e of [-1, 1]) { d.box(3, 0.10, 0.14, 0.05, e * 0.5, 0.66, -1.31); d.wheel(0.22, 0.12, e * 0.54, -0.86); if (fine) { d.limb(4, 0.022, [e * 0.52, 0.98, 0.74], [e * 0.50, 1.58, 0.62]); d.limb(4, 0.02, [e * 0.61, 0.62, -0.04], [e * 0.60, 1.56, -0.04]); d.box(5, 0.03, 0.05, 1.1, e * 0.655, 0.52, -0.6); d.box(4, 0.10, 0.12, 0.03, e * 0.62, 1.16, 0.74); } } d.wheel(0.22, 0.11, 0, 0.98);
  if (fine) { d.box(4, 1.06, 0.12, 0.42, 0, 0.62, -0.62); d.box(4, 1.06, 0.42, 0.10, 0, 0.92, -0.84); d.box(4, 0.7, 0.1, 0.3, 0, 0.66, 0.08); d.limb(5, 0.018, [-0.3, 0.98, 0.46], [0.3, 0.98, 0.46]); d.box(6, 0.24, 0.05, 0.42, 0, 0.47, 1.02); d.box(7, 0.34, 0.09, 0.02, 0, 0.52, -1.345); }
  d.hull(8, [[0.20, 0.17, 0.72, 1.18], [0.02, 0.20, 0.70, 1.22]], 0.08); d.ball(9, 0.105, 0, 1.35, 0.13, 1.15); if (fine) { d.ball(10, 0.11, 0, 1.39, 0.10, 0.9); for (const e of [-1, 1]) { d.limb(8, 0.05, [e * 0.2, 1.12, 0.1], [e * 0.24, 0.96, 0.44]); d.limb(10, 0.075, [e * 0.1, 0.72, 0.14], [e * 0.14, 0.62, 0.5]); d.limb(10, 0.06, [e * 0.14, 0.62, 0.5], [e * 0.14, 0.42, 0.56]); } }
  return mergeGeometries(d.out);
}
/* city bus with two doors on the left */
function bus(fine) {
  const d = kit(fine), L = 5.4; d.hull(0, [[L, 1.14, 0.42, 2.86], [L - 0.12, 1.24, 0.34, 3.0], [-L + 0.1, 1.24, 0.34, 3.0], [-L, 1.18, 0.42, 2.92]], 0.16); d.hull(7, [[L - 0.6, 1.0, 3.0, 3.12], [-L + 0.8, 1.0, 3.0, 3.12]], 0.05);
  for (const e of [-1, 1]) { const n = fine ? 7 : 1, w = (L * 2 - 1.5) / n; for (let i = 0; i < n; i++) d.box(1, 0.02, 0.86, w - (fine ? 0.09 : 0), e * 1.245, 2.08, -L + 0.75 + (i + 0.5) * w); d.box(7, 0.02, 0.16, L * 2 - 0.5, e * 1.245, 1.46, 0); for (const z of [3.1, -2.9]) d.wheel(0.48, 0.28, e * 1.12, z); d.box(3, 0.16, 0.34, 0.03, e * 1.0, 1.0, -L - 0.005); d.box(2, 0.26, 0.16, 0.05, e * 0.86, 0.78, L); if (fine) { d.box(4, 0.10, 0.34, 0.16, e * 1.40, 2.2, L + 0.12); d.limb(4, 0.02, [e * 1.2, 2.6, L - 0.05], [e * 1.40, 2.36, L + 0.12]); } }
  d.box(1, 2.06, 1.16, 0.03, 0, 1.96, L + 0.005); d.box(1, 1.8, 0.7, 0.03, 0, 2.16, -L - 0.005); d.box(4, 1.7, 0.26, 0.04, 0, 2.70, L - 0.05); if (fine) { d.box(6, 1.1, 0.13, 0.02, 0, 2.71, L - 0.018); d.box(4, 2.2, 0.18, 0.08, 0, 0.48, L); d.box(4, 2.2, 0.18, 0.08, 0, 0.48, -L); for (const z of [4.55, -0.4]) { d.box(4, 0.03, 2.0, 0.95, 1.243, 1.5, z); for (const q of [-0.22, 0.22]) d.box(1, 0.03, 1.7, 0.38, 1.25, 1.55, z + q); } }
  return mergeGeometries(d.out);
}
/* motorbike; riders 0, 1 or 2 */
function bikeParts(d, fine, k = 4) {
  d.wheel(0.29, 0.10, 0, 0.62); d.wheel(0.29, 0.11, 0, -0.62); if (!fine) { d.box(k, 0.24, 0.30, 0.95, 0, 0.66, -0.05); d.box(2, 0.14, 0.12, 0.05, 0, 0.88, 0.62); return; }
  d.hull(k, [[0.36, 0.08, 0.66, 0.84], [0.18, 0.15, 0.62, 0.92], [-0.08, 0.12, 0.64, 0.84]], 0.06); d.hull(4, [[-0.04, 0.12, 0.74, 0.82], [-0.40, 0.14, 0.74, 0.84], [-0.80, 0.10, 0.80, 0.90]], 0.03); d.hull(k, [[-0.30, 0.13, 0.52, 0.74], [-0.86, 0.09, 0.66, 0.80]], 0.03); d.box(4, 0.24, 0.30, 0.36, 0, 0.42, 0.04); d.box(5, 0.28, 0.12, 0.22, 0, 0.42, 0.06);
  for (const e of [-1, 1]) { d.limb(5, 0.022, [e * 0.08, 0.32, 0.64], [e * 0.08, 0.90, 0.42]); d.limb(4, 0.02, [e * 0.08, 0.30, -0.62], [e * 0.10, 0.62, -0.46]); } d.limb(4, 0.018, [-0.34, 0.98, 0.32], [0.34, 0.98, 0.32]); d.limb(5, 0.035, [0.15, 0.32, -0.1], [0.16, 0.38, -0.8]); d.box(k, 0.14, 0.03, 0.5, 0, 0.60, 0.64); d.box(2, 0.15, 0.13, 0.06, 0, 0.86, 0.52); d.box(3, 0.12, 0.07, 0.04, 0, 0.78, -0.90); d.box(7, 0.18, 0.08, 0.02, 0, 0.62, -0.92);
}
function person(d, z, shirt, front, fine) {
  d.hull(shirt, [[z + 0.12, 0.15, 0.84, 1.34], [z - 0.10, 0.19, 0.82, 1.40]], 0.07); d.ball(9, 0.10, 0, 1.52, z + 0.04, 1.15); d.ball(front ? 4 : 10, front ? 0.125 : 0.112, 0, 1.56, z + 0.01, front ? 1.05 : 1); if (!fine) return;
  for (const e of [-1, 1]) { if (front) { d.limb(shirt, 0.052, [e * 0.2, 1.30, z], [e * 0.28, 1.08, z + 0.20]); d.limb(9, 0.04, [e * 0.28, 1.08, z + 0.20], [e * 0.31, 1.0, z + 0.46]); } else d.limb(shirt, 0.05, [e * 0.2, 1.30, z], [e * 0.2, 1.02, z + 0.24]); if (shirt === 11) continue; d.limb(10, 0.08, [e * 0.10, 0.86, z], [e * 0.20, 0.70, z + 0.36]); d.limb(10, 0.062, [e * 0.20, 0.70, z + 0.36], [e * 0.19, 0.36, z + 0.20]); d.box(4, 0.09, 0.07, 0.22, e * 0.19, 0.31, z + 0.24); }
  if (shirt === 11) { d.limb(11, 0.15, [-0.02, 0.88, z + 0.02], [-0.26, 0.68, z + 0.06]); d.limb(11, 0.12, [-0.26, 0.70, z + 0.06], [-0.30, 0.34, z + 0.08]); d.limb(11, 0.03, [0.1, 1.34, z - 0.12], [0.02, 0.95, z - 0.30]); } // she sits sideways, feet on the left
}
const bike = (fine, n) => { const d = kit(fine); bikeParts(d, fine); if (n) person(d, -0.18, 8, true, fine); if (n > 1) person(d, -0.52, 11, false, fine); return mergeGeometries(d.out); };
/* three of them side by side on their stands, as they fill every kerb */
const row = fine => mergeGeometries([-1, 0, 1].map(i => { const d = kit(fine); bikeParts(d, fine, 0); return mergeGeometries(d.out).rotateZ(0.12).rotateY(1.15).translate(0.1 * i, 0, i * 1.15); }));
/* the black and yellow taxi: a small car whose paint is yellow above the windows' foot */
function taxi(fine) { const g = car(HATCH, fine), K = g.attributes.kind.array, Y = g.attributes.position.array; for (let i = 0; i < K.length; i += 3) if (!K[i] && (Y[i * 3 + 1] + Y[i * 3 + 4] + Y[i * 3 + 7]) / 3 > 1.12) K[i] = K[i + 1] = K[i + 2] = 6; const e = kit(fine); e.box(7, 0.36, 0.13, 0.14, 0, 1.60, -0.25); return mergeGeometries([g, ...e.out]); }

const hc = SHAPES[HATCH], hatchCut = [hc.S[3][0] - 0.12, hc.cut, hc.S[6][0] - 0.05];
/* make(fine), where the doors end, half length, half width, how much it takes to burn it */
const TYPES = [
  { make: f => car(HATCH, f), cut: hatchCut, l: 1.85, w: 0.88, hp: 60 }, { make: f => car(1, f), cut: CUTS[1], l: 2.35, w: 1.05, hp: 70 }, { make: f => car(2, f), cut: CUTS[2], l: 2.6, w: 1.05, hp: 70 }, { make: taxi, cut: hatchCut, l: 1.85, w: 0.88, hp: 60 },
  { make: auto, cut: none, l: 1.35, w: 0.68, hp: 40 }, { make: bus, cut: none, l: 5.4, w: 1.28, hp: 220 }, { make: f => bike(f, 1), cut: none, l: 0.95, w: 0.36, hp: 25 }, { make: f => bike(f, 2), cut: none, l: 0.95, w: 0.36, hp: 25 }, { make: row, cut: none, l: 1.7, w: 0.9, hp: 30 }];

export function india(id) {
  const mumbai = id === 'mumbai', col = l => l.map(c => new THREE.Color(c)), pal = col(['#d9dad8', '#e4e4e0', '#cfd1d0', '#a5a9ab', '#7d8386', '#8c2320', '#23456c', '#1b1e22', '#6a4b33', '#b9a98c']), shirts = col(['#d8d4c8', '#8fb3cf', '#c9574a', '#3f5f8a', '#d9b45a', '#6f8f5f', '#e0dedb', '#7a4a6a', '#2c3f58', '#c98a5a']), bikes = col(['#141518', '#1c1d20', '#7c1c1a', '#1b3152', '#4a4d50', '#141518']), red = col(['#b3201c', '#a81d1a']), black = new THREE.Color('#111214'), green = new THREE.Color('#1c6a36'), white = new THREE.Color('#dcdcd6');
  /* autos may not go south of Mahim creek and Sion, so the old town of Mumbai has taxis instead; in Ahmedabad it is the other way round */
  const share = z => mumbai && z > -6700 ? [0.25, 0.41, 0.46, 0.67, 0.67, 0.72, 0.90] : mumbai ? [0.23, 0.37, 0.41, 0.45, 0.67, 0.71, 0.90] : [0.17, 0.27, 0.31, 0.31, 0.53, 0.56, 0.84];
  return {
    types: TYPES, dense: 70,
    pick(q, x, z, parked) { const a = q(), S = share(z); if (parked && a > 0.62) return 8; let i = 0; while (i < 7 && a >= S[i]) i++; return parked && i >= 5 ? 0 : i; },
    paint(q, i) { return i === 3 ? black : i === 4 ? mumbai ? black : green : i === 5 ? red[q() * 2 | 0] : i === 2 ? white : i === 8 ? bikes[q() * bikes.length | 0] : i > 5 ? shirts[q() * shirts.length | 0] : pal[q() * pal.length | 0]; },
    side: i => i > 5 ? 1.9 : i === 4 ? 1.0 : i === 5 ? 0.1 : 0.4, // how far they wander from the middle of the lane
  };
}
