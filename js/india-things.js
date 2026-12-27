/* What stands along the sea, the river and the markets of Indian cities. streetlife.js draws these together with its own kinds, in the places
   that CITY.things gives. Each: [shape, seen from how far, half width, height, half depth of what is solid, simple shape seen beyond that, how far that one is seen].
   Local +z looks inland (sea front) or at the roadway (streets). */
import * as THREE from 'three';
import { rng } from './util.js';

/* these get a matt surface that the lamps of the promenade light a little at night */
export const MATT = new Set(['20', '21', '22', '26', '27']);
export const more = ({ paint, box, tube, bar }, id) => {
  const { sin, cos, PI } = Math, stone = '#8d867a', pale = '#b9b1a1', dark = '#24282a', LAMP = [7, 5, 2.4], FAR = [9, 6, 2.6];
  /* a coconut palm: a leaning ringed trunk and fronds that droop, each folded along its rib */
  const palm = lite => { const G = [], r = rng(7), top = [0.9, 8.6, 0.2], n = lite ? 2 : 5; for (let i = 0; i < n; i++) { const f = t => [top[0] * t * t, top[1] * t, top[2] * t]; const a = f(i / n), b = f((i + 1) / n); G.push(bar(a, b, 0.19 - 0.012 * i, i % 2 ? '#8d8270' : '#7d7262')); }
    const P = [], N = lite ? 9 : 22; for (let k = 0; k < N; k++) { const a = k / N * 2 * PI + r() * 0.3, up = 0.25 + 0.75 * r(), L = 3.1 + r() * 0.9, S = lite ? 2 : 4, at = t => { const d = L * t; return [top[0] + sin(a) * d * (1 - 0.12 * t), top[1] + up * d * 0.75 - 2.9 * t * t * (0.6 + 0.5 * (1 - up)), top[2] + cos(a) * d * (1 - 0.12 * t)]; };
      for (let s = 0; s < S; s++) { const p = at(s / S), q = at((s + 1) / S), w = t => (lite ? 0.6 : 0.40) * sin(PI * Math.min(1, 0.12 + t * 0.88)) + 0.05, w0 = w(s / S), w1 = w((s + 1) / S); for (const e of [-1, 1]) { const o = (p, w) => [p[0] + cos(a) * w * e, p[1] - w * 0.55, p[2] - sin(a) * w * e], A = o(p, w0), B = o(q, w1); for (const v of [p, q, B, p, B, A]) P.push(...v); for (const v of [p, B, q, p, A, B]) P.push(...v); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.6, 0.6, n.getZ(i) * 0.6); } G.push(paint(g, '#2f4a17')); if (!lite) for (let k = 0; k < 5; k++) G.push(paint(new THREE.IcosahedronGeometry(0.17, 0).translate(top[0] + sin(k * 1.3) * 0.3, top[1] - 0.25, top[2] + cos(k * 1.3) * 0.3), '#6f7a2e')); return G; };
  /* concrete tetrapods heaped against the sea wall */
  const pods = () => { const G = [], r = rng(19), q = new THREE.Quaternion(), D = [[0, 1, 0], [0.94, -0.33, 0], [-0.47, -0.33, 0.82], [-0.47, -0.33, -0.82]]; for (const [x, y, z] of [[-1.4, -3.9, 0.9], [0.5, -4.1, 0.4], [1.7, -3.7, 1.1], [-0.4, -2.9, 1.5], [-1.5, -4.8, -1.3], [0.9, -4.9, -1.5]]) { q.set(r() - 0.5, r() - 0.5, r() - 0.5, r() * 0.8 + 0.2).normalize(); const c = ['#8b8a84', '#7c7b75', '#96948c'][r() * 3 | 0];
      for (const d of D) { const v = new THREE.Vector3(...d).applyQuaternion(q), g = new THREE.CylinderGeometry(0.27, 0.42, 1.25, 6, 1).translate(0, 0.6, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v)); G.push(paint(g.translate(x, y, z), c)); } } return G; };
  const lamp = [tube(0, 0, 0, 0.16, 0.13, 0.9, dark, 8), tube(0, 0.9, 0, 0.09, 0.06, 8.3, '#3a4043', 8), ...[-1, 1].flatMap(e => [bar([0, 9.1, 0], [0, 9.75, e * 1.5], 0.045, '#3a4043'), box(0, 9.68, e * 1.75, 0.26, 0.1, 0.72, '#4a5053'), box(0, 9.64, e * 1.75, 0.2, 0.04, 0.6, LAMP)])];
  /* a stall of the pavement markets: poles, a cloth roof, shirts on hangers, a table heaped with things */
  const stall = (seed, roof) => { const G = [], r = rng(seed), C = ['#b3402e', '#d79a2b', '#2f6f8f', '#7a3b6b', '#3f7d4f', '#d8cfc0', '#20304f', '#c46a86']; for (const x of [-1.35, 1.35]) for (const z of [-0.7, 0.7]) G.push(tube(x, 0, z, 0.03, 0.03, z > 0 ? 2.25 : 2.55, '#6b5a43', 5)); G.push(bar([-1.4, 2.56, -0.7], [1.4, 2.56, -0.7], 0.025, '#6b5a43'), box(0, 2.4, 0, 3, 0.03, 1.75, roof, 0), box(0, 0.55, 0.15, 2.5, 0.06, 0.9, '#7a6044'), box(0, 0, 0.15, 2.4, 0.55, 0.8, '#5b4a38'));
    for (let i = 0; i < 13; i++) { const x = -1.2 + i * 0.2; G.push(box(x, 1.35, -0.55 + r() * 0.12, 0.06, 0.78, 0.42, C[r() * 8 | 0])); } for (let i = 0; i < 16; i++) G.push(box(-1.1 + (i % 8) * 0.31, 0.61, -0.1 + (i / 8 | 0) * 0.38, 0.26, 0.06 + r() * 0.14, 0.3, C[r() * 8 | 0], r() * 0.4)); G.push(box(0, 2.25, 0.1, 0.9, 0.04, 0.05, [2.4, 2.4, 2.5])); return G; };
  /* the red bus shelters of Mumbai, the plain steel ones of Ahmedabad */
  const red = id === 'mumbai' ? '#b3201b' : '#3c5d74', stop = [...[-2, 2].flatMap(x => [tube(x, 0, -0.55, 0.05, 0.05, 2.5, '#c9cccd', 6)]), box(0, 2.5, -0.05, 4.7, 0.12, 1.7, red), box(0, 2.62, -0.05, 4.7, 0.3, 0.08, red), box(0, 0.75, -0.6, 3.9, 1.45, 0.05, '#8c989c'), box(1.2, 0.95, -0.56, 1.1, 1.2, 0.03, '#d7d2bf'), box(-0.4, 0.42, -0.25, 2.4, 0.06, 0.4, '#a9aeb0'), box(-1.4, 0, -0.25, 0.06, 0.42, 0.35, dark), box(0.6, 0, -0.25, 0.06, 0.42, 0.35, dark), tube(2.7, 0, 0.3, 0.035, 0.035, 2.9, '#c9cccd', 6), box(2.7, 2.35, 0.3, 0.5, 0.6, 0.04, red), box(2.7, 2.52, 0.325, 0.4, 0.2, 0.01, '#eee9dc')];
  return {
    20: [palm(false), 200, 0.22, 7, 0.22, palm(true), 900],
    21: [pods(), 300],
    22: [[box(0, 0, 0, 4.04, 0.62, 0.75, pale), box(0, 0.62, 0, 4.04, 0.1, 0.9, '#c6beae')], 900, 2, 0.72, 0.4],
    23: [lamp, 420, 0.12, 9, 0.12, [box(0, 0, 0, 0.13, 9.4, 0.13, '#3a4043'), box(0, 9.5, 0, 0.55, 0.42, 4, FAR)], 6000],
    24: [stop, 260, 2.2, 2.6, 0.7],
    26: [[box(0, 0.015, 0, 4.12, 0.03, 2.64, '#8f887b'), box(0, 0.046, 1.1, 4.12, 0.004, 0.22, '#6f5a4c'), ...[-1, 1].map(e => box(e * 1.03, 0.046, 0, 0.05, 0.003, 2.6, '#7d766a'))], 260, 0, 0, 0, [box(0, 0.015, 0, 4.12, 0.03, 2.64, '#8f887b')], 1500],
    27: [[box(0, 0.4, 0, 1.7, 0.08, 0.5, pale), box(-0.6, 0, 0, 0.2, 0.4, 0.42, stone), box(0.6, 0, 0, 0.2, 0.4, 0.42, stone)], 160, 0.85, 0.48, 0.25],
    28: [stall(31, '#2a5fa0'), 190, 1.4, 2.4, 0.75],
    30: [stall(77, '#b9a98a'), 190, 1.4, 2.4, 0.75],
    29: [[box(0, 0, 0, 4.02, 0.3, 0.3, pale), box(-1.95, 0.3, 0, 0.1, 0.85, 0.1, '#5f676b'), box(0, 1.1, 0, 4.02, 0.07, 0.08, '#5f676b'), box(0, 0.72, 0, 4.02, 0.04, 0.04, '#5f676b'), box(0, 0.48, 0, 4.02, 0.04, 0.04, '#5f676b')], 340, 2, 1.1, 0.12],
  };
};
