/* The lie of the land: hills for a real city. A city has them when its entry in place.js names a file (hills); without one the ground is flat at 0.
   The file is a net of squares, each two flat triangles. drape() cuts whatever lies on the ground along the lines of that net and lifts the corners,
   so land, lawns, pavements and asphalt bend at the same lines and never cut through each other. */
import * as THREE from 'three';
import { CITY } from './place.js';
import { WEAK } from './weak.js';

const F = CITY.hills ? (await import(CITY.hills)).default : null; let H = null, NX = F?.nx, NZ = F?.nz, D = F?.d || 32;
if (F) { const raw = new Int16Array(await new Response(new Blob([Uint8Array.from(atob(F.data), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); H = new Float32Array(raw.length); let v = 0; for (let i = 0; i < raw.length; i++) H[i] = (v += raw[i]) / 50;
  if (WEAK) { const n = NX + 1 >> 1, m = NZ + 1 >> 1, h = new Float32Array(n * m); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) h[j * n + i] = H[j * 2 * NX + i * 2]; H = h; NX = n; NZ = m; D *= 2; } } // slower phones: every other line of the net
export const hilly = !!F; export const hillEnd = F ? F.z + (NZ - 1) * D : -1e9; // south of this the ground is flat
const at = (i, j) => i < 0 || j < 0 || i >= NX || j >= NZ ? 0 : H[j * NX + i];
/* How high the ground is, whether or not there is water. */
export function hill(x, z) {
  if (z > hillEnd || !H) return 0; const a = (x - F.x) / D, b = (z - F.z) / D; if (!(a >= 0 && b >= 0 && a < NX - 1 && b < NZ - 1)) return 0;
  const i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * NX + i, p = H[k + 1], q = H[k + NX]; if (u + v < 1) { const o = H[k]; return o + (p - o) * u + (q - o) * v; } const o = H[k + NX + 1]; return o + (q - o) * (1 - u) + (p - o) * (1 - v);
}
/* How much it rises for each metre along x and along z, evened out. */
const S = [0, 0]; export function slope(x, z) { if (!H) { S[0] = S[1] = 0; return S; } const e = D / 2; S[0] = (hill(x + e, z) - hill(x - e, z)) / D; S[1] = (hill(x, z + e) - hill(x, z - e)) / D; return S; }
/* Stand something at x, z that looks along yaw: turned about the upright, and tipped with the ground. */
const UP = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), Q = new THREE.Quaternion();
export function lie(q, x, z, yaw) { q.setFromAxisAngle(UP, yaw); if (!H || z > hillEnd + D) return q; const s = slope(x, z); return s[0] || s[1] ? q.premultiply(Q.setFromUnitVectors(UP, N.set(-s[0], 1, -s[1]).normalize())) : q; }
/* The highest ground within r metres. */
export function peak(x, z, r) { if (!H) return 0; let m = 0; for (let j = Math.floor((z - r - F.z) / D); j <= Math.ceil((z + r - F.z) / D); j++) for (let i = Math.floor((x - r - F.x) / D); i <= Math.ceil((x + r - F.x) / D); i++) m = Math.max(m, at(i, j)); return m; }

/* Cut a flat sheet (any attributes, first the position) along the net and lift it. Triangles where the ground is flat stay as they are. */
export function drape(g) { return H ? cutUp(g) : g; }
/* The same with a net four times as wide, for hills seen from afar. */
export function drapeFar(g) {
  if (!H) return g; const k = Math.round(192 / D), was = [H, NX, NZ, D], n = (NX - 1) / k + 1 | 0, m = (NZ - 1) / k + 1 | 0, h = new Float32Array(n * m); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) h[j * n + i] = H[j * k * NX + i * k];
  H = h; NX = n; NZ = m; D *= k; const o = cutUp(g); [H, NX, NZ, D] = was; return o;
}
function cutUp(g) {
  if (!H) return g; g.computeBoundingBox(); const B = g.boundingBox; if (B.max.x < F.x || B.min.x > F.x + NX * D || B.max.z < F.z || B.min.z > F.z + NZ * D) return g;
  const names = Object.keys(g.attributes), A = names.map(n => g.attributes[n]), size = A.map(a => a.itemSize), W = size.reduce((a, b) => a + b, 0), I = g.index.array, out = [], idx = [], seen = new Map(), at0 = names.indexOf('position'), ox = size.slice(0, at0).reduce((a, b) => a + b, 0);
  const get = i => { const v = []; for (const a of A) for (let k = 0; k < a.itemSize; k++) v.push(a.array[i * a.itemSize + k]); return v; };
  const put = v => { const k = v.join(); let n = seen.get(k); if (n === undefined) { seen.set(k, n = out.length / W); for (const e of v) out.push(e); } return n; };
  // keep the part of a piece where a·x + b·z >= c (side 1) or <= c (side -1)
  const cut = (q, a, b, c, side) => { const o = []; for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length], d = (a * p[ox] + b * p[ox + 2] - c) * side, e = (a * r[ox] + b * r[ox + 2] - c) * side; if (d >= -1e-4) o.push(p); if (d > 1e-4 && e < -1e-4 || d < -1e-4 && e > 1e-4) { const t = d / (d - e); o.push(p.map((v, k) => v + (r[k] - v) * t)); } } return o; };
  const fan = q => { for (let i = 1; i < q.length - 1; i++) { const a = q[0], b = q[i], c = q[i + 1]; if (Math.abs((b[ox] - a[ox]) * (c[ox + 2] - a[ox + 2]) - (c[ox] - a[ox]) * (b[ox + 2] - a[ox + 2])) > 1e-3) idx.push(put(a), put(b), put(c)); } };
  // a half square that is covered whole becomes one triangle again, however many pieces the sheet had there
  const whole = names.length === 1, bits = new Map(), size2 = q => { let m = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; m += a[0] * b[2] - b[0] * a[2]; } return Math.abs(m) / 2; };
  const lay = (q, i, j, h) => { if (q.length < 3) return; if (!whole) { fan(q); return; } const k = (j * NX + i) * 2 + h; let l = bits.get(k); if (!l) bits.set(k, l = { m: 0, q: [] }); l.m += size2(q); l.q.push(q); };
  const raised = (i, j) => at(i, j) || at(i + 1, j) || at(i, j + 1) || at(i + 1, j + 1);
  for (let t = 0; t < I.length; t += 3) {
    const T = [get(I[t]), get(I[t + 1]), get(I[t + 2])], X = T.map(v => v[ox]), Z = T.map(v => v[ox + 2]), i0 = Math.floor((Math.min(...X) - F.x) / D), i1 = Math.floor((Math.max(...X) - F.x) / D), j0 = Math.floor((Math.min(...Z) - F.z) / D), j1 = Math.floor((Math.max(...Z) - F.z) / D);
    let any = false; for (let j = Math.max(0, j0); j <= Math.min(NZ - 2, j1) && !any; j++) for (let i = Math.max(0, i0); i <= Math.min(NX - 2, i1); i++) if (raised(i, j)) { any = true; break; } if (!any) { idx.push(put(T[0]), put(T[1]), put(T[2])); continue; }
    let rest = T; for (let j = j0; j <= j1 && rest.length > 2; j++) { const z = F.z + (j + 1) * D, row = j < j1 ? cut(rest, 0, 1, z, -1) : rest; if (j < j1) rest = cut(rest, 0, 1, z, 1); if (row.length < 3) continue;
      let left = row; for (let i = i0; i <= i1 && left.length > 2; i++) { const x = F.x + (i + 1) * D, sq = i < i1 ? cut(left, 1, 0, x, -1) : left; if (i < i1) left = cut(left, 1, 0, x, 1); if (sq.length < 3) continue; if (!raised(i, j)) { fan(sq); continue; } const c = x + F.z + j * D; lay(cut(sq, 1, 1, c, -1), i, j, 0); lay(cut(sq, 1, 1, c, 1), i, j, 1); } }
  }
  for (const [k, l] of bits) { if (l.m < D * D / 2 - 0.5) { l.q.forEach(fan); continue; } const h = k & 1, c = k >> 1, i = c % NX, j = (c - i) / NX, x = F.x + i * D, z = F.z + j * D, y = l.q[0][0][1]; fan(h ? [[x + D, y, z], [x, y, z + D], [x + D, y, z + D]] : [[x, y, z], [x, y, z + D], [x + D, y, z]]); }
  const n = out.length / W, o = new THREE.BufferGeometry(); let from = 0; names.forEach((name, k) => { const s = size[k], a = new Float32Array(n * s); for (let i = 0; i < n; i++) for (let e = 0; e < s; e++) a[i * s + e] = out[i * W + from + e]; o.setAttribute(name, new THREE.BufferAttribute(a, s)); from += s; });
  const P = o.attributes.position.array, M = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const x = P[i * 3], z = P[i * 3 + 2], s = slope(x, z), l = Math.hypot(s[0], 1, s[1]); P[i * 3 + 1] += hill(x, z); M[i * 3] = -s[0] / l; M[i * 3 + 1] = 1 / l; M[i * 3 + 2] = -s[1] / l; }
  o.setAttribute('normal', new THREE.BufferAttribute(M, 3)); o.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); return o;
}
