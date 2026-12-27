/* Shapes that old and famous buildings are made of: walls with pointed arches, domes, small domed pavilions, hipped roofs, rows of
   windows. draw(k, fine) gives a pen for one landmark. Metres, y up; every shape stands on the y it is given; the front looks towards +z.
   Sizes come first (width, height, depth), then the place. The pen needs only k.add(geometry, colour, kind) and k.prism(points, y0, y1).
   With fine off, windows and small ornaments leave themselves out and round things get fewer sides. */
import * as THREE from 'three';

const tri = P => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g; };
/* outline of a pointed (or, with point 0, round) arch, from its left foot over the top to its right foot */
const arch = (x, w, h, n = 5, point = 1) => { const r = w / 2, rise = Math.min(h, r * (point ? 1.25 : 1)), s = h - rise, O = [[x - r, 0], [x - r, s]]; for (let i = 1; i < n * 2; i++) { const t = i / n - 1, a = Math.abs(t); O.push([x + t * r, s + rise * (point ? Math.sqrt(1 - a * a) * 0.72 + (1 - a) * 0.28 : Math.sqrt(1 - a * a))]); } O.push([x + r, s], [x + r, 0]); return O; };

/* tint: how much windows darken the walls; it goes into the colour of plain blocks when fine is off, so both versions look alike */
const GLASS = new THREE.Color('#39424b'), dim = (c, t) => '#' + new THREE.Color(c).lerp(GLASS, t).getHexString();

const muted = {}, mute = (c, t) => { const h = {}; return t === 1 ? c : muted[c + t] ||= new THREE.Color(c).getHSL(h, THREE.SRGBColorSpace) && '#' + new THREE.Color().setHSL(h.h, h.s * t, h.l * 0.96, THREE.SRGBColorSpace).getHexString(); };

/* tone: 1 keeps colours as given; less takes strength out of painted and stone walls, which the game's sun makes stronger */
export function draw(k, fine = true, tint = 0, tone = 0.7) {
  let M = new THREE.Matrix4(); const v = new THREE.Vector3(), sides = n => fine ? n : Math.max(4, Math.min(8, n >> 1));
  const put = (g, c, kind) => { g.deleteAttribute('uv'); g.applyMatrix4(M); k.add(g, kind && kind !== 'wall' ? c : mute(c, tone), kind); };
  const d = {
    fine,
    /* everything drawn in f is moved to x, y, z and turned by ry */
    at(x, y, z, ry, f) { const old = M; M = old.clone().multiply(new THREE.Matrix4().makeRotationY(ry || 0).setPosition(x, y, z)); f(d); M = old; },
    solid(w, h, dp, x, y, z) { const P = [], Y = v.set(0, y, 0).applyMatrix4(M).y; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(x + a * w / 2, y, z + b * dp / 2).applyMatrix4(M); P.push(v.x, v.z); } if (fine) k.prism(P, Y, Y + h); },
    round(r, h, x, y, z, n = 8) { const P = [], Y = v.set(0, y, 0).applyMatrix4(M).y; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 6.2832; v.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r).applyMatrix4(M); P.push(v.x, v.z); } if (fine) k.prism(P, Y, Y + h); },
    /* box: only to look at; block: solid as well */
    box(c, w, h, dp, x, y, z, kind) { put(new THREE.BoxGeometry(w, h, dp).translate(x, y + h / 2, z), c, kind); },
    block(c, w, h, dp, x, y, z) { d.box(fine || !tint ? c : dim(c, tint), w, h, dp, x, y, z); d.solid(w, h, dp, x, y, z); },
    small(c, ...a) { if (fine) d.box(c, ...a); },
    cyl(c, r0, r1, h, x, y, z, n = 12, kind) { put(new THREE.CylinderGeometry(r1, r0, h, sides(n), 1, h < 0.4).rotateY(n === 4 || sides(n) === 4 ? Math.PI / 4 : Math.PI / sides(n)).translate(x, y + h / 2, z), c, kind); },
    /* turned on a lathe: [[radius, height], ...] from the bottom up */
    turn(c, P, x, y, z, n = 16, kind) { const s = sides(n); put(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), s).rotateY(Math.PI / s).translate(x, y, z), c, kind); },
    /* dome of radius r and height h; onion bulges out over its foot; tip is a finial on top */
    dome(c, r, h, x, y, z, { n = 16, onion = 0, tip = 0, gold = '#c9a13b' } = {}) { if (r >= 2) for (const [a, b, q] of [[0, 0.4, 0.97], [0.4, 0.75, 0.8], [0.75, 0.97, 0.5]]) d.round(r * q, h * (b - a), x, y + h * a, z); const m = fine ? 9 : 4, P = []; for (let i = 0; i <= m; i++) { const t = i / m, a = t * Math.PI / 2; P.push([r * Math.cos(a) * (1 + onion * Math.sin(t * Math.PI) * (1 - t * 0.6)) + 0.001, h * (onion ? Math.sin(a) * 0.86 + t * t * t * 0.14 : Math.sin(a))]); } d.turn(c, P, x, y, z, n); if (tip && fine) d.turn(gold, [[tip * 0.1, -0.1], [tip * 0.05, tip * 0.2], [tip * 0.16, tip * 0.34], [tip * 0.05, tip * 0.5], [tip * 0.09, tip * 0.62], [0.01, tip]], x, y + h, z, 8); },
    /* four sloping sides up to a ridge of the given length along x; 0 a pyramid, w a gable roof */
    roof(c, w, h, dp, x, y, z, ridge = 0, wall = c) { if (h > 1.2) { const n = Math.min(5, Math.ceil(h / 1.3)); for (let i = 0; i < n; i++) { const t = (i + 0.35) / n; d.solid(w - (w - ridge) * t, h / n, dp * (1 - t), x, y + h * i / n, z); } } const a = w / 2, b = dp / 2, r = ridge / 2, A = [-a, 0, b], B = [a, 0, b], C = [a, 0, -b], D = [-a, 0, -b], R = [r, h, 0], L = [-r, h, 0]; put(tri([...A, ...B, ...R, ...A, ...R, ...L, ...C, ...D, ...L, ...C, ...L, ...R]).translate(x, y, z), c); put(tri([...B, ...C, ...R, ...D, ...A, ...L]).translate(x, y, z), wall); },
    /* wall with openings that start at its foot: [[middle, width, height], ...]; round ones with point 0 */
    arches(c, w, h, dp, x, y, z, holes, point = 1) { const S = new THREE.Shape(); S.moveTo(-w / 2, 0); for (const [a, b, e] of [...holes].sort((p, q) => p[0] - q[0])) for (const [px, py] of arch(a, b, e, fine ? 5 : 2, point)) S.lineTo(px, py); S.lineTo(w / 2, 0); S.lineTo(w / 2, h); S.lineTo(-w / 2, h); put(new THREE.ExtrudeGeometry(S, { depth: dp, bevelEnabled: false }).translate(x, y, z - dp / 2), c); },
    /* windows on a wall that looks towards +z: nx by ny of them, the lowest row standing on y, w and h between their middles */
    panes(nx, ny, w, h, pw, ph, x, y, z, { point = 0, round = 0, c = '#39424b', kind = 'glass' } = {}) { if (!fine) return; const P = [], O = point || round ? arch(0, pw, ph, 3, point) : [[-pw / 2, 0], [-pw / 2, ph], [pw / 2, ph], [pw / 2, 0]]; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const X = x + (i - (nx - 1) / 2) * w, Y = y + j * h; for (let q = 1; q + 1 < O.length; q++) for (const e of [0, q + 1, q]) P.push(X + O[e][0], Y + O[e][1], z + 0.12); } put(tri(P), c, kind); },
    /* the same on all four sides of a block standing at x, z */
    around(w, dp, x, z, f) { for (let i = 0; i < 4; i++) d.at(x, 0, z, i * Math.PI / 2, () => f(i % 2 ? dp : w, (i % 2 ? w : dp) / 2, i)); },
    /* small open pavilion with a dome, as on every old Indian roof */
    chhatri(c, r, x, y, z, { top = c, h = r * 2.1, n = 8, tip = r * 0.7, onion = 0.12 } = {}) { if (fine) { d.cyl(c, r * 1.12, r * 1.12, r * 0.16, x, y, z, n); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 6.2832; d.box(c, r * 0.17, h, r * 0.17, x + Math.cos(a) * r * 0.92, y, z + Math.sin(a) * r * 0.92); } } else d.cyl(c, r * 0.8, r * 0.8, h, x, y, z, 4); d.cyl(c, r * 1.35, r * 1.2, r * 0.16, x, y + h, z, n); d.dome(top, r, r * 0.95, x, y + h + r * 0.14, z, { n: 12, onion, tip }); },
    /* battlements along x */
    teeth(c, w, x, y, z, { s = 1.1, h = 1.1, dp = 0.5 } = {}) { if (!fine) return; const n = Math.max(2, Math.round(w / s / 1.7)); for (let i = 0; i < n; i++) d.box(c, s, h, dp, x + (i + 0.5 - n / 2) * w / n, y, z); },
    bush(c, r, x, y, z) { put(new THREE.IcosahedronGeometry(r, 0).translate(x, y + r * 0.7, z), c); },
    /* flat shape between points on the ground plan */
    slab(c, P, y0, y1, solid = true) { const S = new THREE.Shape(P.map(([a, b]) => new THREE.Vector2(a, -b))); put(new THREE.ExtrudeGeometry(S, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0), c); if (solid && fine) { const Q = [], Y = v.set(0, 0, 0).applyMatrix4(M).y; for (const [a, b] of P) { v.set(a, 0, b).applyMatrix4(M); Q.push(v.x, v.z); } k.prism(Q, Y + y0, Y + y1); } },
    /* round or square bar between two points */
    bar(c, a, b, r, n = 6) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r, r, A.distanceTo(B), sides(n), 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())).translate(...A.add(B).multiplyScalar(0.5).toArray()); put(g, c); },
    /* loose triangles: [x, y, z, ...]; both: seen from either side */
    skin(c, P, both, kind) { const Q = [...P]; if (both) for (let i = 0; i < P.length; i += 9) Q.push(...P.slice(i, i + 3), ...P.slice(i + 6, i + 9), ...P.slice(i + 3, i + 6)); put(tri(Q), c, kind); },
    /* curved temple spire, square with stepped corners */
    spire(c, r, h, x, y, z, { gold = '#c9a13b' } = {}) { if (r >= 2) for (let i = 0; i < 4; i++) { const t = (i + 0.4) / 4, q = 2 * r * (1 - t * t * 0.62 - t * 0.16) * 0.9; d.solid(q, h / 4, q, x, y + h * i / 4, z); } const m = fine ? 8 : 4, P = []; for (let i = 0; i <= m; i++) { const t = i / m; P.push([r * 1.414 * (1 - t * t * 0.62 - t * 0.16), h * t]); } const s = 4; for (const [a, q] of fine ? [[Math.PI / 4, 1], [Math.PI / 4, 0.8], [0, 0.66]] : [[Math.PI / 4, 1]]) put(new THREE.LatheGeometry(P.map(([p, e]) => new THREE.Vector2(p * (q === 0.8 ? 0.86 : q === 0.66 ? 0.8 : 1), e * (q === 1 ? 0.93 : 1))), s).toNonIndexed().rotateY(a).translate(x, y, z), c); d.turn(c, [[r * 0.2, 0], [r * 0.42, r * 0.1], [r * 0.42, r * 0.22], [r * 0.12, r * 0.34]], x, y + h, z, 12); d.turn(gold, [[r * 0.08, 0], [r * 0.2, r * 0.18], [r * 0.06, r * 0.36], [0.01, r * 0.62]], x, y + h + r * 0.32, z, 8); },
    /* a stadium: rings of points [x, z], outside and inside; prof(t) gives heights */
    bowl(outer, inner, { c = '#b9b4a8', seat = ['#3b6ea5'], h = 20, low = 2, rim = c } = {}) { const n = outer.length, X = (t, i) => { const a = outer[i % n], b = inner[i % n]; return [b[0] + (a[0] - b[0]) * t, b[1] + (a[1] - b[1]) * t]; }; const rows = fine ? 6 : 2, wall = [], S = seat.map(() => []), R = [];
      for (let i = 0; i < n; i++) { const q = (T, A, ya, B, yb) => { const p = X(A, i), e = X(A, i + 1), f = X(B, i + 1), g = X(B, i); T.push(p[0], ya, p[1], e[0], ya, e[1], f[0], yb, f[1], p[0], ya, p[1], f[0], yb, f[1], g[0], yb, g[1]); }, Y = t => low + (h - low) * t; q(R, 0, 0, 0, low); for (let j = 0; j < rows; j++) { const a = j / rows, b = (j + 1) / rows, m = b - 0.045; q(S[(i + (j > rows / 2)) % S.length], a, Y(a), m, Y(m)); if (fine) q(R, m, Y(m), b, Y(b)); } q(wall, 1, h, 1, 0); if (fine) for (const [a, b] of [[0, 0.2], [0.2, 0.4], [0.4, 0.6], [0.6, 0.8], [0.8, 1]]) { const P = []; for (const [t, j] of [[a, i], [b, i], [b, i + 1], [a, i + 1]]) { const p = X(t, j); v.set(p[0], 0, p[1]).applyMatrix4(M); P.push(v.x, v.z); } k.prism(P, 0, Y((a + b) / 2)); } }
      d.skin(c, wall, true); d.skin(rim, R, true); S.forEach((s, i) => d.skin(seat[i], s, true)); },
  };
  return d;
}
/* the points of an outline seen from the middle at even steps of angle, so two rings match */
export function ring(P, x, z, n) { const O = []; for (let i = 0; i < n; i++) { const a = i / n * 6.283185, ux = Math.cos(a), uz = Math.sin(a); let best = 0; for (let j = 0; j < P.length; j++) { const p = P[j], q = P[(j + 1) % P.length], ax = p[0] - x, az = p[1] - z, bx = q[0] - p[0], bz = q[1] - p[1], D = ux * -bz + uz * bx; if (Math.abs(D) < 1e-9) continue; const t = (ax * -bz + az * bx) / D, s = (ux * az - uz * ax) / D; if (t > 0 && s >= -1e-6 && s <= 1.000001) best = Math.max(best, t); } O.push([ux * best, uz * best]); } return O; }
export const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
