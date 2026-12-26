import * as THREE from 'three';
import { clamp, D, rng } from './util.js';

/* Armour modelling kit.
   A "skin" is the smooth body surface under the plates: rows of [y, half width, front, back, x, z, squareness], lowest first.
   A "panel" is a plate cut from that skin: a list of [angle, y] corners, 0 degrees outwards, 90 front, 180 inwards, -90 back.
   Every row of a panel is filled from its leftmost to its rightmost edge, so a plate must not be hollow sideways. */
const DEF = [0, 0.05, null, null, 0, 0, 2.4];
export function skin(rows) {
  const R = rows.map(r => { const o = DEF.map((d, i) => r[i] ?? d); o[2] ??= o[1]; o[3] ??= o[2]; return o; }).sort((a, b) => a[0] - b[0]), n = R.length;
  const T = R.map((r, i) => { const a = R[Math.max(0, i - 1)], b = R[Math.min(n - 1, i + 1)], h = b[0] - a[0] || 1; return r.map((_, k) => (b[k] - a[k]) / h); });
  const row = y => {
    y = clamp(y, R[0][0], R[n - 1][0]); let i = 0; while (i < n - 2 && y > R[i + 1][0]) i++;
    const A = R[i], B = R[i + 1], h = B[0] - A[0], t = (y - A[0]) / h, t2 = t * t, t3 = t2 * t;
    return A.map((v, k) => (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * h * T[i][k] + (3 * t2 - 2 * t3) * B[k] + (t3 - t2) * h * T[i + 1][k]);
  };
  const pw = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);
  const at = (a, y, out = new THREE.Vector3()) => { const r = row(y), c = Math.cos(a * D), s = Math.sin(a * D), e = 2 / Math.max(0.8, r[6]); return out.set(Math.max(0, r[1]) * pw(c, e) + r[4], y, Math.max(0, s > 0 ? r[2] : r[3]) * pw(s, e) + r[5]); };
  const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p3 = new THREE.Vector3();
  const normal = (a, y, out = new THREE.Vector3()) => { at(a + 1.5, y, p1); at(a - 1.5, y, p2); p1.sub(p2); at(a, y + 0.002, p2); at(a, y - 0.002, p3); p2.sub(p3); out.crossVectors(p2, p1); return out.lengthSq() < 1e-14 ? out.set(0, 1, 0) : out.normalize(); };
  return { at, normal, y0: R[0][0], y1: R[n - 1][0] };
}

/* Smooth shading, except across folds sharper than `deg`, so ridges and bevels catch the light. */
function creased(g, deg) {
  const P = g.attributes.position.array, I = g.index.array, n = P.length / 3, F = new Float32Array(I.length), at = Array.from({ length: n }, () => []), lim = Math.cos(deg * D);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < I.length; i += 3) { a.fromArray(P, I[i] * 3); b.fromArray(P, I[i + 1] * 3).sub(a); c.fromArray(P, I[i + 2] * 3).sub(a); b.cross(c); F[i] = b.x; F[i + 1] = b.y; F[i + 2] = b.z; if (b.lengthSq() > 1e-18) for (let k = 0; k < 3; k++) at[I[i + k]].push(i); }
  const o = g.toNonIndexed(), N = new Float32Array(I.length * 3), L = i => Math.hypot(F[i], F[i + 1], F[i + 2]) || 1;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { let x = 0, y = 0, z = 0; const l = L(i); for (const j of at[I[i + k]]) if ((F[i] * F[j] + F[i + 1] * F[j + 1] + F[i + 2] * F[j + 2]) / l / L(j) > lim) { x += F[j]; y += F[j + 1]; z += F[j + 2]; } const m = Math.hypot(x, y, z) || 1, q = (i + k) * 3; N[q] = x / m; N[q + 1] = y / m; N[q + 2] = z / m; }
  o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return o;
}

function finish(pos, uv, edge, idx, side, m, deg = 0) {
  const g = new THREE.BufferGeometry();
  if (side < 0) { for (let i = 0; i < pos.length; i += 3) pos[i] *= -1; for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aE', new THREE.Float32BufferAttribute(edge, 1));
  g.setIndex(idx); if (m) g.applyMatrix4(m); if (deg) return creased(g, deg); g.computeVertexNormals(); return g;
}

/* t: thickness, b: bevel width, crown: extra height gained over the first `cw` metres from the edge, which leaves faceted ridges,
   folds: [a0, y0, a1, y1, slope] lines: the plate stands proud up to the line and slopes away over the next 5 cm. */
export function panel(S, pts, o = {}) {
  if (!o.cuts) return plateGeo(S, pts, o);
  // cuts: [a0, y0, a1, y1] seams that split a plate into separate pieces with a hairline gap between them
  let list = [pts]; const { cuts, gap = 0.0016, ...rest } = o;
  for (const [a0, y0, a1, y1] of cuts) { const ym = (y0 + y1) / 2, am = (a0 + a1) / 2, k = Math.max(1e-4, S.at(am + 4, ym).distanceTo(S.at(am - 4, ym)) / 8), ux = (a1 - a0) * k, uy = y1 - y0, l = Math.hypot(ux, uy); list = list.flatMap(p => [1, -1].map(s => clip(p, ([a, y]) => s * ((a - a0) * k * uy - (y - y0) * ux) / l - gap)).filter(q => q.length > 2)); }
  return list.map(p => plateGeo(S, p, rest));
}
function clip(p, f) { const o = []; for (let i = 0; i < p.length; i++) { const A = p[i], B = p[(i + 1) % p.length], a = f(A), b = f(B); if (a >= 0) o.push(A); if (a * b < 0) { const t = a / (a - b); o.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } return o; }

/* Rows normally run across the limb. A plate that is wider than tall, or hollow on top, is filled along its other axis instead. */
function plateGeo(S, pts, { t = 0.008, b = 0.006, crown = 0, cw = 0.04, lift = 0.002, dx = 0.011, folds = [], side = 1, m } = {}) {
  let ca = 0, cy = 0, lo = 1e9, hi = -1e9; for (const [a, y] of pts) { ca += a / pts.length; cy += y / pts.length; lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const k = Math.max(1e-4, S.at(ca + 4, cy).distanceTo(S.at(ca - 4, cy)) / 8), n = pts.length; let P = pts.map(([a, y]) => [a * k, y]);
  const spill = Q => { let l = 1e9, h = -1e9, A = 0, fill = 0; Q.forEach(([x, y], i) => { const [u, v] = Q[(i + 1) % n]; A += x * v - u * y; l = Math.min(l, y); h = Math.max(h, y); }); for (let i = 0; i < 40; i++) { const y = l + (h - l) * (i + 0.5) / 40; let a = 1e9, b = -1e9; for (let j = 0; j < n; j++) { const [ax, ay] = Q[j], [bx, by] = Q[(j + 1) % n]; if ((ay <= y) === (by <= y)) continue; const x = ax + (bx - ax) * (y - ay) / (by - ay); a = Math.min(a, x); b = Math.max(b, x); } if (b > a) fill += (b - a) * (h - l) / 40; } return [fill / Math.abs(A / 2) - 1, h - l]; };
  const T = P.map(([x, y]) => [y, x]), [e0, l0] = spill(P), [e1, l1] = spill(T), turn = Math.abs(e0 - e1) > 0.03 ? e1 < e0 : l1 > l0; if (turn) { P = T; lo = 1e9; hi = -1e9; for (const [, y] of P) { lo = Math.min(lo, y); hi = Math.max(hi, y); } }
  const dist = (x, y) => { let d = 1e9; for (let i = 0; i < n; i++) { const [ax, ay] = P[i], [bx, by] = P[(i + 1) % n], ux = bx - ax, uy = by - ay, q = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)); d = Math.min(d, Math.hypot(x - ax - ux * q, y - ay - uy * q)); } return d; };
  const F = folds.map(([a0, y0, a1, y1, s]) => { const ux = (a1 - a0) * k, uy = y1 - y0, l = Math.hypot(ux, uy); return (x, y) => Math.abs(s) * (Math.min(0.05, Math.max(0, Math.sign(s) * ((x - a0 * k) * uy - (y - y0) * ux) / l)) - 0.05); });
  b = Math.min(b, (hi - lo) * 0.3); const e = b * 0.22, ys = new Set([lo, lo + e, lo + b, hi - b, hi - e, hi]);
  for (const [, y] of P) ys.add(clamp(y, lo, hi)); const rows = Math.max(3, Math.ceil((hi - lo) / dx)); for (let i = 1; i < rows; i++) ys.add(lo + (hi - lo) * i / rows);
  const Y = [...ys].sort((a, c) => a - c).filter((y, i, A) => !i || y - A[i - 1] > 1e-5), span = y => { let l = 1e9, r = -1e9; y = clamp(y, lo + 1e-6, hi - 1e-6); for (let i = 0; i < n; i++) { const [ax, ay] = P[i], [bx, by] = P[(i + 1) % n]; if ((ay <= y) === (by <= y)) continue; const x = ax + (bx - ax) * (y - ay) / (by - ay); l = Math.min(l, x); r = Math.max(r, x); } return [l, r]; };
  const W = Math.max(...Y.map(y => { const [l, r] = span(y); return r - l; })), nc = clamp(Math.ceil(W / dx), 3, 40);
  const pos = [], uv = [], edge = [], idx = [], N = new THREE.Vector3(), Q = new THREE.Vector3(), cols = nc + 5;
  for (const y of Y) {
    const [l, r] = span(y), w = r - l, bb = Math.min(b, w * 0.4), ee = Math.min(e, w * 0.12), xs = [0, ee, bb]; for (let i = 1; i < nc; i++) xs.push(bb + (w - 2 * bb) * i / nc); xs.push(w - bb, w - ee, w);
    for (const q of xs) {
      const x = l + q, d = dist(x, y); let h = d < e ? -0.5 * t + 1.25 * t * d / e : d < b ? t * (0.75 + 0.25 * Math.sin((d - e) / (b - e) * Math.PI / 2)) : t; h += crown * Math.min(1, d / cw); const X = turn ? y : x, yy = turn ? x : y; for (const f of F) h -= f(X, yy);
      S.normal(X / k, yy, N); S.at(X / k, yy, Q).addScaledVector(N, h + lift); pos.push(Q.x, Q.y, Q.z); uv.push(X, yy); edge.push(clamp(1 - d / (b * 1.3)));
    }
  }
  for (let j = 0; j < Y.length - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i, c = a + cols; turn ? idx.push(a, a + 1, c, a + 1, c + 1, c) : idx.push(a, c, a + 1, a + 1, c, c + 1); }
  return finish(pos, uv, edge, idx, side, m, 25);
}

/* Splits a region of the body into irregular interlocking blocks. Returns the blocks and the edges between them. */
export function shatter(S, region, count, seed, gap) {
  const r = rng(seed), cy = region.reduce((s, p) => s + p[1], 0) / region.length, ca = region.reduce((s, p) => s + p[0], 0) / region.length, k = S.at(ca + 6, cy).distanceTo(S.at(ca - 6, cy)) / 12, P = region.map(([a, y]) => [a * k, y]);
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); let seeds = [];
  for (let i = 0; i < count; i++) { let best, far = -1; for (let t = 0; t < 14; t++) { const c = [x0 + (x1 - x0) * r(), y0 + (y1 - y0) * r()], d = Math.min(1e9, ...seeds.map(s => Math.hypot(s[0] - c[0], s[1] - c[1]))); if (d > far) { far = d; best = c; } } seeds.push(best); }
  const cell = (s, g) => { let q = P; for (const o of seeds) if (o !== s) { const nx = s[0] - o[0], ny = s[1] - o[1], l = Math.hypot(nx, ny), mx = (s[0] + o[0]) / 2, my = (s[1] + o[1]) / 2; q = clip(q, ([x, y]) => ((x - mx) * nx + (y - my) * ny) / l - g); if (q.length < 3) break; } return q.length > 2 ? q.map(([x, y]) => [x / k, y]) : null; };
  return { blocks: seeds.map(s => cell(s, gap)).filter(Boolean), seams: seeds.flatMap(s => { const c = cell(s, 0); return c ? c.map((p, i) => [p, c[(i + 1) % c.length]]) : []; }), r };
}

/* One hewn block: straight sides, a chipped rim and a few flat faces meeting at an off-centre peak. */
export function block(S, poly, { t = 0.016, b = 0.004, peak = 0.006, r = Math.random, side = 1 } = {}) {
  const ca = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length, k = Math.max(1e-4, S.at(ca + 4, cy).distanceTo(S.at(ca - 4, cy)) / 8), ring = [];
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], n = Math.hypot((q[0] - p[0]) * k, q[1] - p[1]) > 0.045 ? 2 : 1; for (let j = 0; j < n; j++) ring.push([p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n]); });
  const size = Math.min(...ring.map(([a, y]) => Math.hypot((a - ca) * k, y - cy))), pull = d => ring.map(([a, y]) => { const l = Math.hypot((a - ca) * k, y - cy) || 1, f = 1 - Math.min(0.5, d / l); return [ca + (a - ca) * f, cy + (y - cy) * f]; });
  const put = (a, y, h) => { const P = S.at(a, y), N = S.normal(a, y); return [P.x + N.x * h, P.y + N.y * h, P.z + N.z * h]; }, R = [[ring, -0.3 * t, 1], [ring, t - b, 0.8], [pull(b * 1.5), t, 0.45], [pull(Math.min(size * 0.55, 0.02)), t + peak * 0.75, 0]].map(([p, h, e]) => [p.map(([a, y]) => put(a, y, h + (e ? 0 : (r() - 0.5) * peak))), e]);
  const top = put(ca + (r() - 0.5) * size / k * 0.5, cy + (r() - 0.5) * size * 0.5, t + peak), pos = [], edge = [], uv = [], n = ring.length, tri = (...v) => { if (side < 0) v = [v[0], v[2], v[1]]; for (const [p, e] of v) { pos.push(p[0] * side, p[1], p[2]); edge.push(e); uv.push(p[0] + p[2] * 0.7, p[1] + p[2] * 0.3); } };
  let area = 0; ring.forEach(([a, y], i) => { const [c, d] = ring[(i + 1) % n]; area += a * d - c * y; }); const w = area > 0 ? (a, b, c) => tri(a, c, b) : tri;
  for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) { const m = (i + 1) % n, [A, e] = R[j], [B, f] = R[j + 1]; w([A[i], e], [A[m], e], [B[i], f]); w([A[m], e], [B[m], f], [B[i], f]); }
  for (let i = 0; i < n; i++) w([R[3][0][i], 0], [R[3][0][(i + 1) % n], 0], [top, 0]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aE', new THREE.Float32BufferAttribute(edge, 1)); g.computeVertexNormals(); return g;
}

/* A strip of even width laid along a path on the body. */
export function ribbon(S, pts, w, lift, side = 1) {
  const pos = [], uv = [], edge = [], idx = [], line = [], N = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Vector3();
  for (let i = 0; i < pts.length - 1; i++) { const [a, y] = pts[i], [c, d] = pts[i + 1], n = Math.max(2, Math.ceil(S.at(a, y).distanceTo(S.at(c, d)) / 0.006)); for (let j = i ? 1 : 0; j <= n; j++) line.push([a + (c - a) * j / n, y + (d - y) * j / n]); }
  const at = i => { const [a, y] = line[clamp(i, 0, line.length - 1)]; return S.at(a, y); };
  line.forEach(([a, y], i) => { S.normal(a, y, N); T.subVectors(at(i + 1), at(i - 1)).normalize(); B.crossVectors(N, T).normalize(); S.at(a, y, Q); const f = Math.min(1, 0.35 + Math.min(i, line.length - 1 - i) * 0.2); for (const [u, h] of [[-1, -0.004], [-0.8, 0], [0.8, 0], [1, -0.004]]) { const p = Q.clone().addScaledVector(N, lift + h).addScaledVector(B, u * w * f); pos.push(p.x, p.y, p.z); uv.push(u * w, i * 0.006); edge.push(0); } });
  for (let i = 0; i < line.length - 1; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j, c = a + 4; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  return finish(pos, uv, edge, idx, side, null);
}

/* The closed body surface itself. ribs: [y0, y1, count, depth] makes a flexible ringed section. */
export function tube(S, { side = 1, nu = 28, dy = 0.018, ribs = [], y0 = S.y0, y1 = S.y1, grow = 0, m } = {}) {
  const pos = [], uv = [], edge = [], idx = [], P = new THREE.Vector3(), N = new THREE.Vector3(), Y = [];
  for (let y = y0; y < y1 - 1e-4;) { Y.push(y); const r = ribs.find(q => y >= q[0] - 1e-4 && y < q[1]); y += r ? (r[1] - r[0]) / r[2] / 6 : dy; } Y.push(y1);
  for (const y of Y) { const r = ribs.find(q => y >= q[0] && y <= q[1]), o = grow + (r ? r[3] * (Math.pow(Math.abs(Math.sin((y - r[0]) / (r[1] - r[0]) * r[2] * Math.PI)), 0.6) - 0.6) : 0);
    for (let i = 0; i <= nu; i++) { const a = i / nu * 360; S.at(a, y, P); if (o) P.addScaledVector(S.normal(a, y, N).setY(0).normalize(), o); pos.push(P.x, P.y, P.z); uv.push(a * D * 0.06, y); edge.push(0); } }
  const w = nu + 1; for (let j = 0; j < Y.length - 1; j++) for (let i = 0; i < nu; i++) { const a = j * w + i, c = a + w; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  for (const [j, up] of [[0, false], [Y.length - 1, true]]) { const c = pos.length / 3; S.at(0, Y[j], P); const q = S.at(180, Y[j], N); pos.push((P.x + q.x) / 2, Y[j], S.at(90, Y[j], P).z * 0.5 + S.at(270, Y[j], N).z * 0.5); uv.push(0, 0); edge.push(0);
    for (let i = 0; i <= nu; i++) { const s = (j * w + i) * 3; pos.push(pos[s], pos[s + 1], pos[s + 2]); uv.push(pos[s], pos[s + 2]); edge.push(0); } for (let i = 1; i <= nu; i++) up ? idx.push(c, c + i + 1, c + i) : idx.push(c, c + i, c + i + 1); }
  const g = finish(pos, uv, edge, idx, side, m), A = g.attributes.normal, v = new THREE.Vector3();
  for (let j = 0; j < Y.length; j++) { const a = j * w, c = a + nu; v.set(A.getX(a) + A.getX(c), A.getY(a) + A.getY(c), A.getZ(a) + A.getZ(c)).normalize(); A.setXYZ(a, v.x, v.y, v.z); A.setXYZ(c, v.x, v.y, v.z); }
  return g;
}

/* A tapering blade from p0 to p1: w half width, h half height, bow lifts the middle, sharp makes the section a diamond. */
export function spike(p0, p1, w, h, { bow = 0, sharp = 1.5, side = 1, up = [0, 1, 0] } = {}) {
  const a = new THREE.Vector3(...p0), z = new THREE.Vector3(...p1).sub(a), L = z.length(); z.normalize(); const x = new THREE.Vector3(...up).cross(z).normalize(), y = z.clone().cross(x);
  const pos = [], uv = [], edge = [], idx = [], nv = 16, nu = 20;
  for (let j = 0; j <= nv; j++) { const t = j / nv, s = Math.pow(1 - t, 0.75) * (0.55 + 0.45 * Math.min(1, 0.4 + t * 3)); for (let i = 0; i <= nu; i++) { const q = i / nu * Math.PI * 2, e = 2 / sharp, c = Math.cos(q), n = Math.sin(q); const P = a.clone().addScaledVector(z, t * L).addScaledVector(x, -w * s * Math.sign(c) * Math.pow(Math.abs(c), e)).addScaledVector(y, h * s * Math.sign(n) * Math.pow(Math.abs(n), e) + bow * Math.sin(t * Math.PI)); pos.push(P.x, P.y, P.z); uv.push(q * 0.03, t * L); edge.push(clamp(Math.pow(Math.abs(c), 8) * 0.8 + (t > 0.93 ? 0.6 : 0))); } }
  const W = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * W + i, c = k + W; idx.push(k, c, k + 1, k + 1, c, c + 1); }
  return finish(pos, uv, edge, idx, side, null, 22);
}

/* A plate given as lines of points: `top[row][i]` is the outer face, `off` leads from it to the inner face. The rim is bevelled, folds sharper than `deg` stay crisp. */
export function sheetMetal(top, off, side = 1, deg = 24) {
  const n = top[0].length, N = 2 * n, rings = top.map(r => [...r, ...r.slice().reverse().map(p => [p[0] + off[0], p[1] + off[1], p[2] + off[2]])]), pos = [], uv = [], edge = [], idx = [];
  rings.forEach((r, j) => r.forEach((p, i) => { pos.push(...p); uv.push(p[0] + p[2], p[1]); edge.push(i === 0 || i === n - 1 || j === 0 || j === rings.length - 1 ? 0.7 : 0); }));
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N, c = a + N, d = b + N; idx.push(a, c, b, b, c, d); }
  for (const j of [0, rings.length - 1]) for (let i = 0; i < n - 1; i++) { const a = j * N + i, b = a + 1, c = j * N + N - 1 - i, d = c - 1; j ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c); }
  const v = i => new THREE.Vector3().fromArray(pos, i * 3), m = (rings.length >> 1) * N + (n >> 1), q = m - N, f = v(m).sub(v(q)).cross(v(q + 1).sub(v(q))); if (f.dot(new THREE.Vector3(...off)) > 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  return finish(pos, uv, edge, idx, side, null, deg);
}
/* A closed cap: rings of points around the head, from the rim up to the crown. */
export function dome(rings, deg = 20) {
  const n = rings[0].length, pos = [], uv = [], edge = [], idx = []; rings.forEach((r, j) => r.forEach((p, i) => { pos.push(...p); uv.push(i / n, p[1]); edge.push(j === 1 ? 0.8 : 0); }));
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; idx.push(a, b, a + n, b, b + n, a + n); }
  return finish(pos, uv, edge, idx, 1, null, deg);
}
/* A flat blade with a bevelled rim, drawn as an outline in its own plane. */
export function blade(pts, thick, bevel) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: thick * 1.1, bevelSegments: 1 });
  return g.translate(0, 0, -thick / 2);
}
