/* Three cars (saloon, off-roader, delivery van), each built from slices along its length, so bonnet, windscreen, roof and boot have
   their real outline. Panes, lamps, wheels and trim are separate pieces; kind tells the paint shader which is which:
   0 paint, 1 glass, 2 headlamp, 3 tail lamp, 4 rubber and black plastic, 5 metal. */
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/* Slices from nose to tail: [z, half width, underside, shoulder, top, half width of the top]. cab: slices where the cabin starts and ends. */
export const SHAPES = [
  { S: [[2.34, 0.70, 0.40, 0.58, 0.62, 0.62], [2.26, 0.84, 0.27, 0.68, 0.73, 0.72], [1.95, 0.90, 0.21, 0.77, 0.83, 0.76], [1.02, 0.92, 0.20, 0.90, 0.95, 0.76], [0.20, 0.93, 0.20, 0.93, 1.41, 0.60], [-0.35, 0.93, 0.20, 0.94, 1.45, 0.60], [-1.02, 0.93, 0.20, 0.95, 1.38, 0.59], [-1.72, 0.92, 0.21, 0.97, 1.03, 0.72], [-2.20, 0.88, 0.26, 0.95, 1.00, 0.72], [-2.36, 0.76, 0.42, 0.80, 0.86, 0.64]], w: [1.42, -1.40], r: 0.33, panes: [3, 4, 6, 7], cut: -0.42 },
  { S: [[2.32, 0.76, 0.46, 0.78, 0.84, 0.66], [2.22, 0.90, 0.34, 0.92, 0.99, 0.78], [1.90, 0.95, 0.30, 1.00, 1.07, 0.82], [1.12, 0.97, 0.30, 1.08, 1.13, 0.82], [0.48, 0.98, 0.30, 1.09, 1.68, 0.68], [-0.50, 0.98, 0.30, 1.10, 1.74, 0.68], [-1.90, 0.97, 0.30, 1.11, 1.69, 0.66], [-2.28, 0.94, 0.34, 1.10, 1.17, 0.78], [-2.36, 0.84, 0.46, 0.94, 1.02, 0.72]], w: [1.44, -1.42], r: 0.38, panes: [3, 4, 6, 7], cut: -0.30 },
  { S: [[2.62, 0.78, 0.44, 0.92, 0.98, 0.68], [2.52, 0.94, 0.32, 1.06, 1.14, 0.80], [2.05, 0.98, 0.28, 1.20, 1.27, 0.84], [1.35, 1.00, 0.28, 1.32, 2.16, 0.80], [1.05, 1.00, 0.28, 1.34, 2.30, 0.86], [-2.55, 1.00, 0.28, 1.34, 2.30, 0.86], [-2.62, 0.97, 0.36, 1.30, 2.22, 0.82]], w: [1.72, -1.62], r: 0.36, panes: [2, 3, 3, 3], cut: 0.55, van: true }];
const lerp = (a, b, t) => a + (b - a) * t;
export function tag(g, k) { g = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; }
export const flat = (P, k) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return tag(g, k); };

export function car(style, fine) {
  const { S, w, r, panes, cut, van } = SHAPES[style], out = [], box = (sx, sy, sz, x, y, z, k) => out.push(tag(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), k));
  const ring = ([z, W, b, s, t, T]) => { const h = fine ? [[W * 0.84, b], [W * 0.97, b + 0.09], [W, lerp(b, s, 0.55)], [W * 0.985, s - 0.07], [W * 0.945, s], [T + (t - s > 0.2 ? 0.02 : 0.05), t - (t - s > 0.2 ? 0.08 : 0.015)], [T - 0.08, t], [0, t + 0.03]] : [[W * 0.9, b], [W, lerp(b, s, 0.6)], [W * 0.945, s], [T, t - 0.03], [0, t + 0.02]]; return [...h.map(([x, y]) => [x, y, z]), ...h.slice(0, -1).reverse().map(([x, y]) => [-x, y, z])]; };
  const R = S.map(ring), n = R[0].length, P = [], quad = (a, b, c, d) => P.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j + 1 < n; j++) quad(R[i][j], R[i + 1][j], R[i + 1][j + 1], R[i][j + 1]);
  for (const [q, f] of [[R[0], 1], [R[R.length - 1], 0]]) for (let j = 0; j < (n - 1) / 2; j++) { const a = q[j], b = q[j + 1], c = q[n - 2 - j], d = q[n - 1 - j]; f ? quad(a, b, c, d) : quad(d, c, b, a); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (fine) g = toCreasedNormals(g, 0.62); else g.computeVertexNormals(); out.push(tag(g, 0));
  /* panes: laid just outside the body between shoulder and roof */
  const at = z => { let i = 0; while (i < S.length - 2 && z < S[i + 1][0]) i++; const a = S[i], b = S[i + 1], t = (z - a[0]) / (b[0] - a[0]); return a.map((v, k) => lerp(v, b[k], t)); }, side = (z, t, e) => { const [, W, , s, tp, T] = at(z), x0 = W * 0.945, y0 = s, x1 = T + (fine ? 0.02 : 0), y1 = tp - (fine ? 0.08 : 0.03); return [e * (lerp(x0, x1, t) + 0.013), lerp(y0, y1, t) + 0.006, z]; };
  const [a0, a1, c0, c1] = panes.map(i => S[i][0]), slab = (z0, z1, z2, z3) => { const X = fine ? 8 : 5, Y = 2, O = []; for (const e of [-1, 1]) for (let i = 0; i < X; i++) for (let j = 0; j < Y; j++) { const p = (u, v) => side(lerp(lerp(z0, z3, u / X), lerp(z1, z2, u / X), v / Y), lerp(0.07, 0.92, v / Y), e), q = [p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j)]; for (const k of e > 0 ? [0, 3, 2, 0, 2, 1] : [0, 1, 2, 0, 2, 3]) O.push(...q[k]); } out.push(flat(O, 1)); };
  if (van) slab(1.62, 1.32, cut + 0.04, cut + 0.04); else { const f = lerp(a0, a1, 0.30), f1 = a1 - 0.10; slab(f, f1, cut + 0.05, cut + 0.05); slab(cut - 0.05, cut - 0.05, c0 + 0.08, lerp(c0, c1, style ? 0.10 : 0.55)); }
  const screen = (i, j, e) => { const a = S[i], b = S[j], m = (t, u) => { const T = lerp(a[5], b[5], t) - 0.08, x = u * (T - 0.035), up = 0.03 * (1 - Math.abs(u)); return [x, lerp(a[4], b[4], t) + up + 0.014, lerp(a[0], b[0], t) + 0.014 * e]; }, O = []; // follows the slight crown of the body
    for (const u of [-1, 0]) { const q = [m(0.10, u), m(0.10, u + 1), m(0.93, u + 1), m(0.93, u)]; for (const k of e > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) O.push(...q[k]); } out.push(flat(O, 1)); };
  screen(panes[0], panes[1], 1); if (!van) screen(panes[3], panes[2], -1);
  /* wheels in dark arches */
  const seg = fine ? 20 : 8; for (const e of [-1, 1]) for (const z of w) { const W = Math.max(at(z - r)[1], at(z + r)[1], at(z)[1]);
    out.push(tag(new THREE.CircleGeometry(r + 0.065, seg).rotateY(e * Math.PI / 2).translate(e * (W + 0.008), r + 0.02, z), 4));
    out.push(tag(new THREE.CylinderGeometry(r, r, 0.2, seg, 1, !fine).rotateZ(Math.PI / 2).translate(e * (W - 0.08), r, z), 4)); out.push(tag(new THREE.CircleGeometry(r * 0.68, seg).rotateY(e * Math.PI / 2).translate(e * (W + 0.024), r, z), 5)); }
  /* lamps, grille, bumpers, mirrors, handles, number plates */
  const [zf, , bf, sf] = S[0], zb = S[S.length - 1][0], sb = S[S.length - 1][3], tb = S[S.length - 1][1];
  const nose = S[0][1]; for (const e of [-1, 1]) { box(0.32, 0.12, 0.10, e * (nose - 0.20), sf - 0.01, zf - 0.03, 2); if (van) box(0.12, 0.42, 0.06, e * 0.86, 1.05, zb, 3); else box(style ? 0.17 : 0.34, style ? 0.32 : 0.13, 0.08, e * (tb - (style ? 0.13 : 0.21)), sb - 0.05, zb + 0.02, 3); }
  box(nose * 2 - 0.80, 0.13, 0.05, 0, sf - 0.03, zf - 0.01, 4); box(nose * 1.7, 0.13, 0.06, 0, bf + 0.03, zf - 0.01, 4); box(tb * 1.8, 0.13, 0.06, 0, 0.43, zb + 0.01, 4);
  if (fine) { for (const e of [-1, 1]) { const zm = panes[0] === 2 ? 1.62 : a0 - 0.22, q = at(zm); box(0.20, 0.13, 0.09, e * (q[1] + 0.09), q[3] + 0.10, zm, 0); if (!van) for (const z of [cut + 0.26, cut - 0.72]) box(0.025, 0.03, 0.17, e * (at(z)[1] * 0.985 + 0.008), at(z)[3] - 0.10, z, 5); }
    box(0.50, 0.11, 0.02, 0, bf + 0.17, zf + 0.012, 5); box(0.50, 0.11, 0.02, 0, 0.62, zb - 0.012, 5); }
  return mergeGeometries(out);
}
export const CUTS = SHAPES.map(s => [s.van ? 1.72 : s.S[3][0] - 0.12, s.cut, s.van ? -0.7 : s.S[6][0] - 0.05]); // where the doors end
