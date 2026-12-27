/* Manhattan in its real size, turned by 29 degrees so that the avenues run along z: +x is the East Side, +z is Downtown.
   Lodestar Tower stands on the block of Penn Station, at 0, 0. The shapes come from Overture Maps and OpenStreetMap (nydata.js, made by
   tools/pack.py): 44,700 buildings with their real outlines and heights, streets, parks, the shore, trees and bridges. The ground is flat, but for the hills of hills.js.
   - A wall is one stretched square of an instanced mesh, 440 m of town to a mesh (1,760 m on the other shores), largest walls first, so far tiles draw only a part.
   - Roofs are flat pieces in one mesh for each tile.
   - Every building is solid in its true outline (prisms in city.js).
   - A building that falls gets meshes of its own, moved by wreck.js like any other piece. */
import * as THREE from 'three';
import { GLSL_TOPS } from './skyline.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, clamp, lerp, smooth } from './util.js';
import { haze, STATIC, MIRROR } from './sky.js';
import { CITY, MAP } from './place.js';
import { ROAD, alter, tint } from './look-india.js';
import { prepare, build, hurt as scar } from './landmarks.js';
import { furnish } from './streetlife.js';
import { drape, drapeFar, hill, hillEnd, hilly, lie, peak } from './hills.js';
export { hill, hillEnd, lie };

const things = CITY.things && (await import(CITY.things)).default, packed = (await import(CITY.data)).default, U = 0.2, [X0, X1, Z0, Z1] = CITY.box, TILE = 440, CELL = 2.5, SEA = -5;
/* ---------- reading the file ---------- */
class Reader {
  constructor(a) { this.a = a; this.i = 0; this.x = this.z = 0; }
  u() { let r = 0, s = 1, b; do { b = this.a[this.i++]; r += (b & 127) * s; s *= 128; } while (b > 127); return r; }
  s() { const v = this.u(); return v & 1 ? -(v + 1) / 2 : v / 2; }
  go() { this.x += this.s(); this.z += this.s(); return this; }
}
const bytes = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
const raw = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const parts = []; { const v = new DataView(raw.buffer); let at = 28; for (let i = 0; i < 7; i++) { const n = v.getUint32(i * 4, true); parts.push(new Reader(raw.subarray(at, at + n))); at += n; } parts.push(new Reader(raw.subarray(at))); } // an eighth part, when there is one: colours and roofs
const [BR, LR, GR, RR, CR, TR, DR, XR] = parts;

/* ---------- land and water ---------- */
const NX = GR.u(), NZ = GR.u(), wetBits = new Uint8Array((NX * NZ >> 3) + 1), ROUGH = 100, RX = Math.ceil((X1 - X0) / ROUGH), RZ = Math.ceil((Z1 - Z0) / ROUGH), rough = new Uint8Array(RX * RZ);
{ let w = GR.u(), at = 0; for (let n = GR.u(); n--; w ^= 1) { const e = at + GR.u(); if (w) { let k = at; while (k < e && k & 7) wetBits[k >> 3] |= 1 << (k++ & 7); while (k + 8 <= e) { wetBits[k >> 3] = 255; k += 8; } while (k < e) wetBits[k >> 3] |= 1 << (k++ & 7); } at = e; } }
const LAND = CITY.land || [[-24000, X0, -30000, 24000], [X1, 24000, -30000, 24000], [X0, X1, -30000, Z0], [X0, X1, Z1, 24000]], outside = (x, z) => !LAND.some(([a, b, c, d]) => x >= a && x <= b && z >= c && z <= d); // open water beyond the map
export function wet(x, z) { const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL); if (i < 0 || j < 0 || i >= NX || j >= NZ) return outside(x, z) || Math.abs(x) > 24000 || Math.abs(z) > 30000; const k = j * NX + i; return wetBits[k >> 3] >> (k & 7) & 1; }
for (let j = 0; j < RZ; j++) for (let i = 0; i < RX; i++) for (let a = 10; a < ROUGH; a += 20) for (let b = 10; b < ROUGH; b += 20) if (wet(X0 + i * ROUGH + a, Z0 + j * ROUGH + b)) rough[j * RX + i] = 1;
/* About how far it is to open water, up to r metres. */
export function shoreAt(x, z, r = 1200) { let best = r; const a = Math.floor((x - X0) / ROUGH), b = Math.floor((z - Z0) / ROUGH), n = Math.ceil(r / ROUGH); for (let j = Math.max(0, b - n); j <= Math.min(RZ - 1, b + n); j++) for (let i = Math.max(0, a - n); i <= Math.min(RX - 1, a + n); i++) if (rough[j * RX + i]) best = Math.min(best, Math.hypot(i - a, j - b) * ROUGH); return best; }
export const height = (x, z) => wet(x, z) ? -60 : hill(x, z);
export const surface = (x, z) => wet(x, z) ? SEA : hill(x, z);

/* ---------- streets ---------- */
const W = []; // { k: 0 motorway 1 avenue 2 street 3 drive in a park 4 path, one: one way, w, m0, m1: where the crossing begins at either end, p: points, L }
{ for (let n = RR.u(); n--;) { const t = RR.a[RR.i++], w = RR.u() / 5, m0 = RR.u() / 2, m1 = RR.u() / 2, c = RR.u(), p = new Float32Array(c * 2); let m = 0; for (let i = 0; i < c; i++) { RR.go(); const x = RR.x * U, z = RR.z * U; if (m && Math.hypot(x - p[m * 2 - 2], z - p[m * 2 - 1]) < 0.3) continue; p[m * 2] = x; p[m++ * 2 + 1] = z; } let L = 0; for (let i = 1; i < m; i++) L += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); if (m > 1) W.push({ k: t & 7, one: t >> 3, w, m0, m1, p: p.slice(0, m * 2), L, i: W.length }); } }
const SG = 60, sq = (x, z) => Math.floor((x - X0) / SG) * 4096 + Math.floor((z - Z0) / SG), byPlace = new Map(), nodes = new Map(), nodeKey = (x, z) => Math.round(x * 2) * 131072 + Math.round(z * 2);
for (const s of W) { if (s.k < 1 || s.k > 2) continue; const p = s.p, n = p.length, seen = new Set(); for (let i = 2; i < n; i += 2) { const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]), m = Math.ceil(d / 25); for (let k = 0; k <= m; k++) seen.add(sq(lerp(p[i - 2], p[i], k / m), lerp(p[i - 1], p[i + 1], k / m))); } for (const k of seen) byPlace.has(k) ? byPlace.get(k).push(s) : byPlace.set(k, [s]); for (const [x, z, e] of [[p[0], p[1], 0], [p[n - 2], p[n - 1], 1]]) { const k = nodeKey(x, z); nodes.has(k) ? nodes.get(k).push([s, e]) : nodes.set(k, [[s, e]]); } }
/* Is there a street with its pavements here? */
export function street(x, z) {
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of byPlace.get(sq(x + a * 14, z + b * 14)) || []) { const p = s.p, r = (s.w / 2 + 4) ** 2; for (let i = 2; i < p.length; i += 2) { const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)); if ((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 < r) return true; } }
  return false;
}
/* On the carriageway of a street, or less than `more` metres from it? */
export function road(x, z, more = 0) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of byPlace.get(sq(x + a * 14, z + b * 14)) || []) { const p = s.p; for (let i = 2; i < p.length; i += 2) { const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < s.w / 2 + more) return true; } } return false; }
/* Does another street cross here, over one that runs in the direction yaw? */
export function crossing(x, z, yaw) { const c = Math.sin(yaw), k = Math.cos(yaw); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of byPlace.get(sq(x + a * 14, z + b * 14)) || []) { const p = s.p; for (let i = 2; i < p.length; i += 2) { const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, l = Math.hypot(dx, dz) || 1; if (Math.abs(dx * c + dz * k) / l > 0.8) continue; const t = clamp(((x - ax) * dx + (z - az) * dz) / (l * l)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < s.w / 2 + 1) return true; } } return false; }
/* How many metres along a lane for cars the point p lies, or null when the lane does not pass within r. */
export function meets(l, p, r) { if (p.x < l.x0 - r || p.x > l.x1 + r || p.z < l.z0 - r || p.z > l.z1 + r) return null; const q = l.path; let best = null, d = r; for (let i = 1; i < l.cum.length; i++) { const ax = q[i * 2 - 2], az = q[i * 2 - 1], dx = q[i * 2] - ax, dz = q[i * 2 + 1] - az, t = clamp(((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1)), e = Math.hypot(p.x - ax - dx * t, p.z - az - dz * t); if (e < d) { d = e; best = lerp(l.cum[i - 1], l.cum[i], t); } } return best; }
/* The nearest place in the middle of a street, away from its crossings: { x, z, dx, dz, d } or null. */
export function near(x, z, r = 90) {
  const seen = new Set(), n = Math.ceil(r / SG); let best = null; for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const s of byPlace.get(sq(x + a * SG, z + b * SG)) || []) { if (seen.has(s) || s.w < 9 || s.L - s.m0 - s.m1 < 50) continue; seen.add(s); for (let t = s.m0 + 22; t <= s.L - s.m1 - 22; t += 6) { const q = along(s.p, t, 0), d = Math.hypot(q.x - x, q.z - z); if (d < r && (!best || d < best.d)) best = { x: q.x, z: q.z, dx: q.dx, dz: q.dz, d }; } }
  return best;
}
/* A place on a street: s metres along, off metres to its right. */
const spot = { x: 0, z: 0, dx: 0, dz: 1 };
function along(p, s, off) { let i = 2; for (; i < p.length - 2; i += 2) { const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (s <= d) break; s -= d; } const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], d = Math.hypot(dx, dz) || 1; spot.dx = dx / d; spot.dz = dz / d; spot.x = p[i - 2] + spot.dx * s - spot.dz * off; spot.z = p[i - 1] + spot.dz * s + spot.dx * off; return spot; }

/* ---------- people on the pavements: they walk from corner to corner and choose a new street there ---------- */
const PAVE = 2.2;
function aim(o) { const { s, dir, side } = o.way, end = dir > 0, s1 = end ? Math.max(s.L / 2, s.L - s.m1 - 1.5) : Math.min(s.L / 2, s.m0 + 1.5), q = along(s.p, s1, side * (s.w / 2 + PAVE + (o.id - 0.5) * 2)); o.goal = { x: q.x, z: q.z, ax: Math.abs(q.dz) > Math.abs(q.dx) ? 1 : 0, cross: false }; }
export const walk = {
  start(x, z) { const l = byPlace.get(sq(x, z)); if (!l) return null; const s = l[Math.random() * l.length | 0], side = Math.random() < 0.5 ? 1 : -1, id = Math.random(), a = s.m0 + 1.5, b = s.L - s.m1 - 1.5; if (b - a < 6) return null; const q = along(s.p, lerp(a, b, Math.random()), side * (s.w / 2 + PAVE + (id - 0.5) * 2)); return { x: q.x, z: q.z, id, way: { s, side, dir: Math.random() < 0.5 ? 1 : -1 } }; },
  aim,
  next(o) {
    if (o.goal.cross) { aim(o); return; } const { s, dir } = o.way, p = s.p, n = p.length, at = nodes.get(dir > 0 ? nodeKey(p[n - 2], p[n - 1]) : nodeKey(p[0], p[1])) || [], l = at.filter(([q]) => q !== s && q.L - q.m0 - q.m1 > 8); if (!l.length) { this.turn(o); return; }
    const [q, e] = l[Math.random() * l.length | 0]; let best = null; for (const side of [-1, 1]) { const u = along(q.p, e ? q.L - q.m1 - 1.5 : q.m0 + 1.5, side * (q.w / 2 + PAVE + (o.id - 0.5) * 2)), d = Math.hypot(u.x - o.p.x, u.z - o.p.z); if (!best || d < best.d) best = { d, side, x: u.x, z: u.z }; }
    o.way = { s: q, side: best.side, dir: e ? -1 : 1 }; o.goal = { x: best.x, z: best.z, ax: Math.abs(best.x - o.p.x) > Math.abs(best.z - o.p.z) ? 1 : 0, cross: best.d > 6 };
    if (best.d <= 6) aim(o);
  },
  turn(o) { o.way.dir *= -1; aim(o); },
  /* After a fright: back to the nearest street. */
  join(o) { for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) { const q = this.start(o.p.x + (Math.random() - 0.5) * 90 * r, o.p.z + (Math.random() - 0.5) * 90 * r); if (q) { o.way = q.way; o.goal = { x: q.x, z: q.z, ax: 0, cross: true }; return; } } },
};

/* ---------- lanes for cars ---------- */
export function lanes() {
  const out = []; for (let n = CR.u(); n--;) {
    const t = CR.a[CR.i++], w = CR.u() / 5, one = t >> 3, c = CR.u(), p = new Float32Array(c * 2); for (let i = 0; i < c; i++) { CR.go(); p[i * 2] = CR.x * U; p[i * 2 + 1] = CR.z * U; } const st = []; let at = 0; for (let k = CR.u(); k--;) { at += CR.u(); st.push([at, CR.u()]); }
    const m = Math.max(1, Math.min(3, Math.floor((w - (w > 11 ? 4.4 : 3)) / 3.1))), hand = CITY.left ? -1 : 1, offs = one ? Array.from({ length: m }, (_, i) => [1, (i - (m - 1) / 2) * 3.2]) : [[1, hand * (w > 11 ? 2.6 : 2)], [-1, hand * (w > 11 ? 2.6 : 2)]]; // left: they drive on the left
    for (const [dir, off] of offs) {
      const q = new Float32Array(c * 2), cum = new Float32Array(c); let L = 0; const T = i => { const a = clamp(i, 0, c - 2); const dx = p[a * 2 + 2] - p[a * 2], dz = p[a * 2 + 3] - p[a * 2 + 1], d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d]; };
      for (let i = 0; i < c; i++) { const j = dir > 0 ? i : c - 1 - i, [ax, az] = T(j - 1), [bx, bz] = T(j); let nx = ax + bx, nz = az + bz; const d = Math.hypot(nx, nz) || 1; nx /= d; nz /= d; q[i * 2] = p[j * 2] - nz * off * dir; q[i * 2 + 1] = p[j * 2 + 1] + nx * off * dir; if (i) { L += Math.hypot(q[i * 2] - q[i * 2 - 2], q[i * 2 + 1] - q[i * 2 - 1]); cum[i] = L; } }
      const total = at || L; let len = 0; for (let i = 1; i < c; i++) len += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); const end = w / 2 - 1.12, kerb = one ? [...(off === offs[m - 1][1] ? [end - off] : []), ...(off === offs[0][1] ? [-end - off] : [])] : w > 11 ? [hand * end - off] : [], l = { kerb, path: q, cum, a: 0, b: L, dir: 1, cars: [], x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; for (let i = 0; i < c; i++) { l.x0 = Math.min(l.x0, q[i * 2]); l.x1 = Math.max(l.x1, q[i * 2]); l.z0 = Math.min(l.z0, q[i * 2 + 1]); l.z1 = Math.max(l.z1, q[i * 2 + 1]); }
      l.stops = st.map(([s, m]) => (dir > 0 ? s : len - s) / len * L - m - 5.2).filter(s => s > 0).sort((a, b) => a - b); l.ways = l.stops.map(s => { const e = place(l, s, {}); return Math.abs(Math.cos(e.yaw)) > 0.707 ? 1 : 0; }); if (L > 200) out.push(l);
    }
  } return out;
}
/* Where a car is that has gone s metres along its lane. */
export function place(l, s, o) { const c = l.cum, p = l.path; let a = 1, b = c.length - 1; while (a < b) { const m = a + b >> 1; c[m] < s ? a = m + 1 : b = m; } const d = c[a] - c[a - 1] || 1, t = clamp((s - c[a - 1]) / d), dx = p[a * 2] - p[a * 2 - 2], dz = p[a * 2 + 1] - p[a * 2 - 1]; o.x = p[a * 2 - 2] + dx * t; o.z = p[a * 2 - 1] + dz * t; o.yaw = Math.atan2(dx, dz); return o; }

/* ---------- buildings ---------- */
const NB = BR.u(), bx = [], bz = [], S = { st: [], lo: [], hi: [], at: [], n: [], col: [], cap: [] }, BLD = [], IDLE = { mt: { array: new Float32Array(16) }, at: { array: new Float32Array(4) }, k: 0 };
const open_ = [], base = []; // for each wall: does it look onto open ground, and how high a neighbour hides it
for (let i = 0; i < NB; i++) {
  const n = BR.u(), seed = BR.a[BR.i++] / 255, b = { seed, s0: S.st.length, s1: S.st.length + n }; BLD.push(b);
  for (let k = 0; k < n; k++) { const t = BR.a[BR.i++], lo = BR.u() / 2, hi = lo + BR.u() / 2, c = BR.u(), f = []; for (let j = 0; j < c; j += 7) { const v = BR.u(); for (let e = 0; e < 7 && j + e < c; e++) f.push(v >> e & 1); } S.st.push(t & 15); S.lo.push(lo); S.hi.push(hi); S.at.push(bx.length); S.n.push(c); b.m = t >> 4; for (let j = 0; j < c; j++) { BR.go(); bx.push(BR.x * U); bz.push(BR.z * U); } for (let j = 0; j < c; j++) { open_.push(f[j]); base.push(f[j] ? 0 : BR.u() / 2); } }
}
/* What the map knows of a solid's looks: the colour of its walls (1 + 5 bits each of red, green and blue; 0: not known), and in `cap` its roof:
   { k: 1 gabled 2 barrel 3 leaning 4 pyramid 5 hipped 6 mansard 7 dome 8 onion, h: height, a: the way the ridge runs or the slope falls, col }.
   hi is where the walls end; the roof stands on that. */
{ const two = () => 1 + XR.a[XR.i++] + 256 * XR.a[XR.i++], known = XR.a.length > 0; for (let s = 0; s < S.st.length; s++) { const f = known ? XR.a[XR.i++] : 0; S.col.push(f & 1 ? two() : 0); const col = f & 4 ? two() : 0; let c = col ? { k: 0, h: 0, a: 0, col } : null; if (f & 2) { c = { k: XR.a[XR.i++], h: XR.a[XR.i++] / 2, a: XR.a[XR.i++] / 128 * Math.PI, col }; if (c.h === 127.5) c.h = S.hi[s] - S.lo[s]; S.hi[s] = Math.max(S.lo[s], S.hi[s] - c.h); } S.cap.push(c); } }
{ const L = CITY.marks ? (await import(CITY.marks)).default : []; if (L.length) { const N = prepare(L, S, BLD, bx, bz, open_, base); BLD.length = 0; for (const b of N) BLD.push(b); } } // landmarks drawn by hand (landmarks.js)
if (CITY.india) tint(MAP, S, BLD, bx, bz);
/* On a hill a building stands where its lowest corner is, and is dug in at the others. A low one on a cliff stands higher, on walls that go down to its lowest corner. S.up: how high each solid's building stands. */
S.up = new Float32Array(S.st.length);
if (hilly) for (const b of BLD) { let u = 1e9; for (let s = b.s0; s < b.s1; s++) for (let i = S.at[s]; i < S.at[s] + S.n[s]; i++) u = Math.min(u, hill(bx[i], bz[i])); if (b.s0 === b.s1) u = Math.min(...b.marks.map(m => hill(m.x, m.z))); let w = 0, h = 0; for (let s = b.s0; s < b.s1; s++) { h = Math.max(h, S.hi[s]); for (let i = S.at[s]; i < S.at[s] + S.n[s]; i++) w = Math.max(w, hill(bx[i], bz[i])); } const foot = u; if (b.s1 > b.s0) u = Math.max(u, w - h * 0.4); b.up = u; for (const m of b.marks || []) m.up = u; if (w) for (let s = b.s0; s < b.s1; s++) { S.up[s] = u; S.lo[s] = S.lo[s] < 0.5 ? foot : S.lo[s] + u; S.hi[s] += u; for (let i = S.at[s]; i < S.at[s] + S.n[s]; i++) base[i] = Math.max(0, base[i] - 3); } }
/* The largest upright rectangle that fits into an outline, near enough: it hides what is behind it, and roof things stand in it. */
function within(at, n) {
  let z0 = 1e9, z1 = -1e9; for (let i = at; i < at + n; i++) { z0 = Math.min(z0, bz[i]); z1 = Math.max(z1, bz[i]); } const K = 12, lo = [], hi = [];
  for (let k = 0; k < K; k++) { const z = lerp(z0, z1, (k + 0.5) / K), c = []; for (let i = 0; i < n; i++) { const a = at + i, b = at + (i + 1) % n; if (bz[a] > z !== bz[b] > z) c.push(bx[a] + (z - bz[a]) / (bz[b] - bz[a]) * (bx[b] - bx[a])); } c.sort((p, q) => p - q); let m = 0; for (let i = 2; i + 1 < c.length; i += 2) if (c[i + 1] - c[i] > c[m + 1] - c[m]) m = i; lo.push(c[m] ?? 0); hi.push(c[m + 1] ?? 0); }
  let best = null; for (let a = 0; a < K; a++) { let l = -1e9, h = 1e9; for (let b = a; b < K; b++) { l = Math.max(l, lo[b]); h = Math.min(h, hi[b]); if (h <= l) break; const za = lerp(z0, z1, (a ? a + 0.5 : 0) / K), zb = lerp(z0, z1, (b < K - 1 ? b + 0.5 : K) / K), A = (h - l) * (zb - za); if (A > (best?.A || 0)) best = { A, x0: l, x1: h, z0: za, z1: zb }; } } return best;
}
class Building {
  get parts() { if (!this.parts_) this.parts_ = [{ y: 0, sy: this.top, st: S.st[this.s0], box: null, s: this.body }, ...this.solid.map(box => ({ y: box.y0, sy: 0, st: 4, box, s: IDLE }))]; return this.parts_; }
  get body() { return this.body_ ||= new Body(this); }
  get walls() { if (!this.walls_) { this.walls_ = []; for (let s = this.s0; s < this.s1; s++) if (S.hi[s] > 9 && S.lo[s] - S.up[s] < this.h * 0.7) { const r = within(S.at[s], S.n[s]); if (r && r.x1 - r.x0 > 9 && r.z1 - r.z0 > 9) this.walls_.push([r.x0, r.x1, r.z0, r.z1, S.hi[s]]); } } return this.walls_; }
}
/* What wreck.js moves when a building is hit or falls: it writes a matrix or a damage number, and the walls and roofs follow. */
class Body {
  constructor(b) { this.b = b; this.k = 0; const self = this; this.mt = { array: new Float32Array(new THREE.Matrix4().elements), set needsUpdate(v) { self.move(); } }; this.at = { array: new Float32Array(4), set needsUpdate(v) { town.hurt(b, this.array[3]); } }; this.ao = { array: new Float32Array(1) }; }
  move() { const e = this.mt.array, still = e[13] === 0 && e[0] === 1 && e[5] === 1; if (still) { town.rejoin(this.b); return; } const g = this.b.own || town.part(this.b); g.matrix.fromArray(e); g.matrixWorldNeedsUpdate = true; }
}

/* ---------- the town ---------- */
export const town = {
  build(city, T) {
    this.city = city; city.nyw = W; if (hilly) city.sight.rise = peak; this.T = T; const t0 = performance.now(); this.ground(); this.roads(); this.raise(); const t1 = performance.now(); this.shore(); this.bridges(); this.trees(); this.lamps(); this.dress(); this.ms = [Math.round(t1 - t0), Math.round(performance.now() - t1)];
  },
  /* flat pieces lie on the ground in layers, each nudged towards the eye so that they never flicker */
  layer(geo, mat, k) { let far = null; if (hilly) { const own = geo; geo = drape(own); if (geo !== own) { far = drapeFar(own); far.computeBoundingSphere(); } if (!geo.attributes.normal) geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.array.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); } geo.computeBoundingSphere(); const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.renderOrder = 1 + k * 0.1; this.city.scene.add(m);
    if (far) { (this.slopes ||= []).push({ m, near: geo, far }); geo.computeBoundingBox(); const b = geo.boundingBox; this.city.sight.keep(m, { x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z }, 0, 1e9); } return m; },
  /* Hills more than 2 km off are drawn on the wide net, all of them at once so that streets and lawns stay on the land. */
  net(e) { const far = e.z > hillEnd + (this.wide ? 1900 : 2100); if (!this.slopes || far === !!this.wide) return; this.wide = far; for (const s of this.slopes) s.m.geometry = far ? s.far : s.near; },
  sheet(R) { R.x = R.z = 0; const nr = R.u(); let n = 0; for (let i = 0; i < nr; i++) n += R.u(); const p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { R.go(); p[i * 3] = R.x * U; p[i * 3 + 2] = R.z * U; } const t = R.u() * 3, idx = new Uint32Array(t); let l = 0; for (let i = 0; i < t; i++) idx[i] = l += R.s(); for (let i = 0; i < t; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3; if ((p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (p[b + 2] - p[a + 2]) > 0) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g; },

  ground() {
    const { WETLOOK, WETNOISE } = this.T, UP = '#include <beginnormal_vertex>', flat = sh => { sh.vertexShader = sh.vertexShader.replace(UP, hilly ? 'vec3 objectNormal=normalize(vec3(normal.x,max(normal.y,.2),normal.z));' : 'vec3 objectNormal=vec3(0.,1.,0.);'); };
    const wetEnd = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nfloat gR,gPud,gWetK; vec3 gE; vec2 gSl;').replace('void main() {', WETNOISE + 'void main() {').replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(gSl.x,0.,gSl.y,0.)).xyz);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=1.-gWetK; reflectedLight.directDiffuse*=1.-.35*gPud; reflectedLight.indirectDiffuse*=1.-.35*gPud;').replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=.25+.72*openSky(vHazeW,vec3(0.)); reflectedLight.indirectSpecular*=.6;').replace('void main() {', GLSL_TOPS + 'void main() {').replace('#include <opaque_fragment>', WETLOOK); };
    // where streets are known the ground is pavement; elsewhere it stands for the low houses of the other boroughs
    const GN = 40, gx = Math.ceil((X1 - X0) / GN), gz = Math.ceil((Z1 - Z0) / GN), pic = new Uint8Array(gx * gz); for (const s of W) if (s.k < 3) for (let d = 0; d < s.L; d += 20) { const q = along(s.p, d, 0), a = Math.floor((q.x - X0) / GN), b = Math.floor((q.z - Z0) / GN); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (a + i >= 0 && b + j >= 0 && a + i < gx && b + j < gz && i * i + j * j < 7) pic[(b + j) * gx + a + i] = 255; }
    const tex = this.pic = new THREE.DataTexture(pic, gx, gz, THREE.RedFormat); tex.unpackAlignment = 1; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const land = haze(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'nyland', sh => { flat(sh); wetEnd(sh); sh.uniforms.uKnown = { value: tex };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uKnown;').replace('#include <color_fragment>', /* glsl */`
      { vec2 w=vHazeW.xz, fw=fwidth(w); float px=max(fw.x,fw.y), n=fbm(w*.018), n2=fbm(w*.21), L=length(cameraPosition-vHazeW), near_=1.-smoothstep(200.,600.,L); gE=vec3(0.); gSl=vec2(0.); gPud=0.; gWetK=0.; gR=.9;
        float known=smoothstep(.35,.65,texture2D(uKnown,(w-vec2(${X0}.,${Z0}.))/vec2(${gx * GN}.,${gz * GN}.)).r);
        ${CITY.india ? `{ vec2 e=smoothstep(vec2(0.),vec2(40.),min(w-vec2(${X0}.,${Z0}.),vec2(${X1}.,${Z1}.)-w)); known=min(e.x,e.y); }` : ''}
        vec4 tp=surf(1.,w,4.); vec3 walk=vec3(.40,.385,.365)*mix(1.,.22+1.6*tp.r,near_)*(.82+.28*n2)*(.85+.3*n); vec2 jt=abs(fract(w/1.5)-.5); walk*=1.-.28*max(thin(jt.x-.5,.02,px/1.5),thin(jt.y-.5,.02,px/1.5))*(1.-smoothstep(.1,.5,px)); gSl=(tp.gb*2.-1.)*near_*(1.-smoothstep(60.,170.,L));
        ${CITY.india ? `{ vec4 te=surf2(2.,w,5.); float g1=fbm(w*.013+5.), g2=fbm(w*.055+2.); vec3 dust=mix(vec3(.235,.185,.125),vec3(.30,.255,.19),g2)*mix(1.,.45+1.1*te.r,near_)*(.8+.35*n2); vec3 weed=mix(vec3(.085,.10,.038),vec3(.15,.145,.06),n2)*(.7+.6*g2); dust=mix(dust,weed,smoothstep(.50,.62,g1*.6+g2*.4)*.85); walk=mix(dust,vec3(.27,.255,.235)*(.75+.4*n2),smoothstep(.50,.42,g1)*.75); gSl=(te.gb*2.-1.)*.5*near_*(1.-smoothstep(60.,170.,L)); }` : ''}
        // the other boroughs: streets, small roofs and yards, drawn only as a pattern
        vec2 q=w/vec2(210.,72.), id=floor(q), f=(fract(q)-.5)*vec2(210.,72.); float road=1.-smoothstep(6.-px,6.+px,min(105.-abs(f.x),36.-abs(f.y))); vec2 lt=vec2(floor((f.x+105.)/9.),step(0.,f.y)); float r1=h21(lt+id*7.3), r2=h21(lt.yx*3.1+id+5.); float yard=step(abs(abs(f.y)-0.),9.); vec3 roof=mix(vec3(.10,.10,.105),vec3(.36,.34,.31),r1*r1)*(.7+.5*r2); roof=mix(roof,vec3(.26,.13,.09),step(.8,r2)); vec3 sub=mix(roof,vec3(.055,.085,.03)*(.6+.8*n2),yard); sub=mix(sub,vec3(.075,.076,.08),road); vec3 av=mix(vec3(.13,.128,.118),vec3(.07,.095,.045),.35); sub=mix(sub,av*(.8+.4*n),smoothstep(3.,14.,px)); float pk=smoothstep(.60,.64,fbm(w*.0021+3.)); sub=mix(sub,vec3(.055,.095,.032)*(.7+.6*n2),pk);
        gE=vec3(1.,.66,.36)*uNight*.10*(1.-known)*(1.-pk)*mix(step(.985,h21(floor(w/5.))),.02,smoothstep(1.5,6.,px))*8.;
        diffuseColor.rgb=mix(sub,walk,known);
        if(uWet>.01){ float pn=fbm(w*.05+7.)*.62+fbm(w*.23+3.)*.38; gPud=smoothstep(.62-.05*uWet,.69-.05*uWet,pn)*uWet*known; gWetK=uWet*known; gSl*=1.-.93*gPud; } }`); });
    const lift = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = -k; m.polygonOffsetUnits = -k * 3; return m; };
    const far = []; const box = (a, b, c, d) => { const g = new THREE.PlaneGeometry(b - a, d - c, 1, 1).rotateX(-Math.PI / 2).translate((a + b) / 2, 0, (c + d) / 2); g.deleteAttribute('uv'); g.deleteAttribute('normal'); far.push(g); }; for (const l of LAND) box(...l);
    this.layer(mergeGeometries(far), land, 0); this.rims = [];
    for (let n = LR.u(); n--;) if (LR.u()) { const at = LR.i, k = [LR.x, LR.z], g = this.sheet(LR), end = LR.i; this.layer(g, land, 0); const nr = (LR.i = at, LR.u()), c = Array.from({ length: nr }, () => LR.u()); LR.i = end; let o = 0; const p = g.attributes.position.array; for (const m of c) { this.rims.push(p.subarray(o * 3, (o + m) * 3)); o += m; } }
    const lawn = lift(haze(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'nylawn', sh => { flat(sh); wetEnd(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      { vec2 w=vHazeW.xz; float n=fbm(w*.018), n2=fbm(w*.21), L=length(cameraPosition-vHazeW), k=1.-smoothstep(150.,500.,L); vec4 t=surf2(2.,w,3.2); vec3 c=mix(vec3(.045,.078,.026),vec3(.105,.125,.045),n)*2.1*(.75+.5*n2)*mix(1.,.28+1.5*t.r,k); float bare=smoothstep(.62,.72,fbm(w*.045+11.)); c=mix(c,vec3(.24,.19,.13)*(.6+.8*n2),bare*.6); gE=vec3(0.); gR=.95; gPud=0.; gWetK=uWet*.12; gSl=(t.gb*2.-1.)*.4*(1.-smoothstep(60.,170.,L)); diffuseColor.rgb=c; }`); }), 1);
    this.green = lawn; for (let n = LR.u(); n--;) if (LR.u()) this.layer(this.sheet(LR), lawn, 1);
    this.tar = lift(haze(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'nyroad', sh => { flat(sh); wetEnd(sh);
      const done = () => { if (CITY.india) sh.fragmentShader = alter(sh.fragmentShader, ROAD); };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aU; attribute vec3 aE; varying vec2 vU; flat varying vec2 vK; flat varying vec3 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=aU.xy; vK=aU.zw; vE=aE;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU; flat varying vec2 vK; flat varying vec3 vE;').replace('#include <color_fragment>', /* glsl */`
      { vec2 w=vHazeW.xz, fw=fwidth(w); float px=max(fw.x,fw.y), blur=smoothstep(.4,3.,px), n=fbm(w*.018), n2=fbm(w*.21), L=length(cameraPosition-vHazeW), a=vU.x, s=vU.y, hw=vK.x, one=floor(vK.y/8.), kind=vK.y-one*8., b=hw-abs(a);
        vec4 ta=surf2(0.,w,5.5); vec3 c=1.6*vec3(.062,.063,.066)*(.35+1.5*ta.r)*(.85+.3*n); float worn=smoothstep(.62,.36,ta.r+(n2-.5)*.5); gR=mix(.62,1.,ta.a); gSl=(ta.gb*2.-1.)*.42*(1.-smoothstep(60.,170.,L)); gE=vec3(0.); gPud=0.; gWetK=0.; float hard=1.;
        if(kind>3.5&&kind<4.5){ c=mix(vec3(.36,.31,.24),vec3(.17,.165,.16),step(.5,fract(hw*7.1)))*(.5+.9*ta.r)*(.8+.35*n2); hard=.5; }
        else if(kind>4.5){ // the pavement beside a street: slabs, dirt at the walls, light of the lamps
          float e=hw-4.5; vec4 tp=surf(1.,w,4.); float k=1.-smoothstep(200.,600.,L); c=vec3(.40,.385,.365)*mix(1.,.22+1.6*tp.r,k)*(.82+.28*n2)*(.85+.3*n); float jt=max(thin(fract(s/1.5)-.5,.02,px/1.5),thin(fract((abs(a)-e)/1.5)-.5,.02,px/1.5))*(1.-smoothstep(.1,.5,px)); c*=1.-.3*jt; gR=.9; gSl=(tp.gb*2.-1.)*(1.-smoothstep(60.,170.,L)); float spots=smoothstep(.66,.70,fbm(w*1.9)); c*=1.-.22*spots*(1.-blur);
          float l0=length(vec2(e-a+.5,(fract(s/28.+.5)-.5)*28.)), l1=length(vec2(e+a+.5,(fract(s/28.)-.5)*28.)); gE=vec3(1.,.70,.42)*(exp(-l0*l0/64.)+exp(-l1*l1/64.))*uNight*(.012+c*.55)*(1.-blur*.5); }
        else if(kind<2.5){
          float d0=vE.y>3.?s-vE.y:s+40., d1=vE.z>3.?vE.x-vE.z-s:vE.x-s+40., d=min(d0,d1), run=step(0.,min(s-vE.y,vE.x-vE.z-s)); // metres from the crossing
          float wide=2.*hw-(kind<.5?1.2:one>.5?4.4:4.4), lanes=max(1.,floor(wide/3.1)), lw=wide/lanes, g=(a+wide*.5)/lw, e=abs(fract(g+.5)-.5)*lw, inside_=step(.5,g)*step(g,lanes-.5);
          float dash=mix(smoothstep(-.02,.02,abs(fract(s/9.)-.5)-.25),.5,smoothstep(1.5,5.,px)), line=thin(e,.14,px)*inside_*dash*step(1.5,lanes); vec3 lc=vec3(.55);
          if(one<.5&&kind>.5){ line*=step(1.,abs(a)); float y=thin(abs(a)-.16,.13,px); lc=mix(lc,vec3(.58,.42,.10),step(abs(a),.8)); line=max(line,y); }
          if(kind<.5) line=max(line,thin(b-.6,.16,px));
          c*=1.-.16*(1.-smoothstep(.0,.5,abs(abs(fract(g)-.5)*lw-.85)))*(1.-blur);
          c=mix(c,lc,line*run*step(6.,d)*.8*(1.-.55*worn));
          float zeb=step(.7,d)*step(d,3.7)*step(.5,b)*mix(smoothstep(-.03-px*.7,.03+px*.7,abs(fract(a/1.2)-.5)-.25),.5,smoothstep(.4,1.,px)), stop_=step(4.7,d0>d1?d1:99.)*step(d1,5.1)*step(.5,b); if(one<.5) stop_=max(stop_*step(0.,a*${CITY.left ? '-1.' : '1.'}),step(4.7,d0)*step(d0,5.1)*step(a*${CITY.left ? '-1.' : '1.'},0.)); c=mix(c,vec3(.55),max(zeb,stop_*(1.-blur))*step(.5,kind)*.78*(1.-.6*worn));
          vec2 mh=vec2(a-lw*.5*step(1.5,lanes),(fract(s/41.3)-.5)*41.3); float md=length(mh), mp=px*.7; if(md<.6){ float rim=smoothstep(.42-mp,.42+mp,md)*(1.-smoothstep(.46-mp,.46+mp,md)), lid=1.-smoothstep(.42-mp,.42+mp,md); c=mix(c,vec3(.055,.052,.05),lid); c=mix(c,vec3(.015),rim); }
          float kb=(1.-smoothstep(.30-px*.5,.30+px*.5,b))*run; c*=1.-.45*(1.-smoothstep(.0,.7,b-.3))*run*(1.-blur*.6); c=mix(c,vec3(.42,.41,.39)*(.8+.3*ta.r),kb); hard=1.;
          float l0=length(vec2(hw-a+.5,(fract(s/28.+.5)-.5)*28.)), l1=length(vec2(hw+a+.5,(fract(s/28.)-.5)*28.)), lamp=exp(-l0*l0/64.)+exp(-l1*l1/64.); gE=vec3(1.,.70,.42)*lamp*uNight*(.012+c*.9)*(1.-blur*.5)*step(.5,kind);
          float damp_=smoothstep(.50,.72,fbm(w*.06+31.)); c*=1.-.22*damp_; gR=mix(gR,.30,damp_); gSl*=1.-damp_*.85; }
        if(uWet>.01){ float pn=fbm(w*.05+7.)*.62+fbm(w*.23+3.)*.38, low=.13*(1.-smoothstep(.2,1.9,b-.3))*step(kind,4.)-.02*smoothstep(1.,.0,abs(a)); gPud=smoothstep(.565-.05*uWet,.635-.05*uWet,pn+low)*uWet*hard; gWetK=uWet*mix(.3,1.,hard); gSl*=1.-.93*gPud; gE*=mix(vec3(1.),min(c*5.,1.),uWet)*(1.-.65*gPud); }
        diffuseColor.rgb=c; }`); done(); }), 2);
    this.pave = lift(Object.assign(this.tar.clone(), { onBeforeCompile: this.tar.onBeforeCompile, customProgramCacheKey: this.tar.customProgramCacheKey, fog: false }), 1.4);
  },

  /* Ribbons of asphalt along the middle lines, gathered by squares of 1,760 m. Paths first, then streets, then avenues. */
  roads() {
    const by = new Map(); for (const s of [...W].sort((a, b) => b.k - a.k)) { const k = Math.floor((s.p[0] - X0) / 1760) * 100 + Math.floor((s.p[1] - Z0) / 1760); by.has(k) ? by.get(k).push(s) : by.set(k, [s]); }
    for (const under of [true, false]) for (const all of by.values()) {
      const l = under ? all.filter(s => s.k === 1 || s.k === 2) : all; if (!l.length) continue; let nv = 0, ni = 0; for (const s of l) { nv += s.p.length; ni += (s.p.length / 2 - 1) * 6; } const P = new Float32Array(nv * 3), A = new Float32Array(nv * 4), E = new Float32Array(nv * 3), I = new Uint32Array(ni); let v = 0, q = 0;
      for (const s of l) { const p = s.p, n = p.length / 2, hw = s.w / 2 + (under ? 4.5 : 0); let d = 0; for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let ax = p[i * 2] - p[a * 2], az = p[i * 2 + 1] - p[a * 2 + 1], cx = p[b * 2] - p[i * 2], cz = p[b * 2 + 1] - p[i * 2 + 1]; const la = Math.hypot(ax, az), lc = Math.hypot(cx, cz); d += la; if (la) { ax /= la; az /= la; } else { ax = cx / lc; az = cz / lc; } if (lc) { cx /= lc; cz /= lc; } else { cx = ax; cz = az; }
        let mx = ax + cx, mz = az + cz; const lm = Math.hypot(mx, mz) || 1; mx /= lm; mz /= lm; const k = hw / Math.max(0.5, mx * ax + mz * az);
        for (const e of [-1, 1]) { P[v * 3] = p[i * 2] - mz * k * e; P[v * 3 + 1] = 0.02; P[v * 3 + 2] = p[i * 2 + 1] + mx * k * e; A[v * 4] = hw * e; A[v * 4 + 1] = d; A[v * 4 + 2] = hw; A[v * 4 + 3] = under ? 5 : s.k + 8 * s.one; E[v * 3] = s.L; E[v * 3 + 1] = s.m0; E[v * 3 + 2] = s.m1; v++; }
        if (i) { I[q++] = v - 4; I[q++] = v - 2; I[q++] = v - 3; I[q++] = v - 3; I[q++] = v - 2; I[q++] = v - 1; }
      } }
      for (let i = 0; i < q; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; if ((P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[c] - P[a]) * (P[b + 2] - P[a + 2]) > 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aU', new THREE.BufferAttribute(A, 4)); g.setAttribute('aE', new THREE.BufferAttribute(E, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); const lain = this.layer(g, under ? this.pave : this.tar, under ? 1.4 : 2).geometry; for (const a of [...Object.values(lain.attributes), lain.index, ...(lain === g ? [] : [...Object.values(this.slopes.at(-1).far.attributes), this.slopes.at(-1).far.index])]) a.onUpload(function () { this.array = null; }); // never read again
    }
  },

  /* walls and roofs */
  raise() {
    const { facade, addPrism, addBox } = this.T, city = this.city, X = city.sight, tiles = new Map(); this.skin = facade(true, false, true); this.thin = facade(true, true, true); this.quad = new THREE.PlaneGeometry(1, 1);
    this.lid = haze(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'nyroof', sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aR; flat varying vec3 vR; varying float vUp;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal; vR=aR; vUp=normal.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nflat varying vec3 vR; varying float vUp; float gR; vec2 gSl;').replace('#include <color_fragment>', /* glsl */`
      { vec2 w=vHazeW.xz; float s=vR.x, n=fbm(w*.35+s*40.), n2=fbm(w*.06+s*9.), L=length(cameraPosition-vHazeW), k=1.-smoothstep(140.,420.,L); vec4 t=surf(5.,w,5.); float a=fract(s*17.3);
        vec3 c=a<.45?vec3(.085,.085,.09):a<.72?vec3(.27,.265,.25):a<.9?vec3(.44,.445,.45):vec3(.20,.15,.12); c*=mix(1.,.25+1.6*min(t.r,.55),k)*(.75+.45*n)*(.8+.4*n2); c*=1.-.35*smoothstep(.5,.75,fbm(w*.11+s*20.)); // tar, gravel, silver paint; dark stains where water stood
        vec2 sm=abs(fract(w/vec2(1000.,2.4)+s)-.5); c*=1.-.22*thin(sm.y-.5,.03,fwidth(w.y)/2.4)*k; if(vR.y>.5){ float q=vR.y-1.; vec3 own=pow(vec3(mod(q,32768.)-mod(q,1024.),mod(q,1024.)-mod(q,32.),mod(q,32.)*1024.)/vec3(31744.,992.,31744.),vec3(2.2)); c=clamp(own,.02,.8)*(.78+.3*n)*(.85+.3*n2)*mix(1.,.55+.9*min(t.r,.55),k); } else if(vUp<.97) c=mix(vec3(.10,.10,.105),vec3(.17,.12,.10),step(.5,a))*(.8+.4*n);
        if(vUp<.97){ float y=vHazeW.y; c*=1.-.25*thin(fract(y*1.6)-.5,.06,fwidth(y)*1.6)*k; } c=mix(c,vec3(.012),vR.z*.8); gR=mix(.9,max(t.a,.8),k); gSl=clamp(t.gb*2.-1.,-.3,.3)*.4*(1.-smoothstep(40.,120.,L)); diffuseColor.rgb=c; }`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <normal_fragment_maps>', 'normal=normalize(normal-(viewMatrix*vec4(gSl.x,0.,gSl.y,0.)).xyz);'); });
    this.slot = new Int32Array(bx.length).fill(-1); this.tiles = [];
    for (let i = 0; i < BLD.length; i++) {
      const q = BLD[i], b = new Building(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, top = 0; b.s0 = q.s0; b.s1 = q.s1; b.seed = q.seed; b.id = i; b.solid = []; b.home = !q.m; b.own = null; b.parts_ = b.walls_ = b.body_ = null; b.state = b.shown = 0; b.mark = null; b.boxes = []; b.cover = null;
      for (let s = b.s0; s < b.s1; s++) { const at = S.at[s], n = S.n[s]; let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9; for (let k = at; k < at + n; k++) { a0 = Math.min(a0, bx[k]); a1 = Math.max(a1, bx[k]); c0 = Math.min(c0, bz[k]); c1 = Math.max(c1, bz[k]); } x0 = Math.min(x0, a0); x1 = Math.max(x1, a1); z0 = Math.min(z0, c0); z1 = Math.max(z1, c1); top = Math.max(top, S.hi[s] + (S.cap[s]?.h || 0));
        const ring = new Float32Array(n * 2); let area = 0; for (let k = 0; k < n; k++) { ring[k * 2] = bx[at + k]; ring[k * 2 + 1] = bz[at + k]; const e = at + (k + 1) % n; area += bx[at + k] * bz[e] - bx[e] * bz[at + k]; } const full = area / 2 > (a1 - a0) * (c1 - c0) * 0.985, box = full ? addBox((a0 + a1) / 2, S.lo[s] - S.up[s] < 0.5 ? 0 : S.lo[s], (c0 + c1) / 2, (a1 - a0) / 2, S.hi[s], (c1 - c0) / 2) : addPrism(ring, S.lo[s] - S.up[s] < 0.5 ? 0 : S.lo[s], S.hi[s]); box.o = b; b.solid.push(box);
        if (S.cap[s]?.h > 1.2) for (const [r, y0, y1] of this.steps(s)) { const c = addPrism(r, y0, y1); c.o = b; b.solid.push(c); } }
      if (q.marks) { const k = b.mark = build(q.marks, city.scene, X, { box: (...a) => { const c = addBox(...a); c.o = b; b.solid.push(c); }, prism: (...a) => { const c = addPrism(...a); c.o = b; b.solid.push(c); } }), B = k.box; if (!B.isEmpty()) { x0 = Math.min(x0, B.min.x); x1 = Math.max(x1, B.max.x); z0 = Math.min(z0, B.min.z); z1 = Math.max(z1, B.max.z); top = Math.max(top, B.max.y); } else b.mark = null; }
      b.x = (x0 + x1) / 2; b.z = (z0 + z1) / 2; b.hx = (x1 - x0) * 0.47; b.hz = (z1 - z0) * 0.47; b.up = q.up || 0; b.top = top; b.h = top - b.up; city.blds.push(b);
      const c = X.cell(b.x, b.z); if (c) { c.blds.push(b); c.top = Math.max(c.top, top + 9); }
      const T1 = q.m ? TILE : 1760, k = (q.m ? 0 : 1e6) + Math.floor((b.x - X0) / T1) * 1000 + Math.floor((b.z - Z0) / T1); let t = tiles.get(k); if (!t) tiles.set(k, t = { b: [], x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y0: 0, y1: 0 }); t.b.push(b); b.tl = t; t.x0 = Math.min(t.x0, x0); t.x1 = Math.max(t.x1, x1); t.z0 = Math.min(t.z0, z0); t.z1 = Math.max(t.z1, z1); t.y1 = Math.max(t.y1, top);
    }
    for (const t of tiles.values()) this.tile(t);
  },
  /* the matrix of wall i of solid s, standing on height y; returns its smallest measure */
  wall(M, o, s, i, y) {
    const at = S.at[s], n = S.n[s], a = at + i, b = at + (i + 1) % n, dx = bx[a] - bx[b], dz = bz[a] - bz[b], L = Math.hypot(dx, dz), h = S.hi[s] - y; M[o] = dx; M[o + 1] = 0; M[o + 2] = dz; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = h; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = -dz / L; M[o + 9] = 0; M[o + 10] = dx / L; M[o + 11] = 0; M[o + 12] = (bx[a] + bx[b]) / 2; M[o + 13] = y + h / 2; M[o + 14] = (bz[a] + bz[b]) / 2; M[o + 15] = 1; return Math.min(L, h);
  },
  D: (s, i) => [S.lo[s], S.hi[s], open_[S.at[s] + i] + '/' + base[S.at[s] + i], town.slot[S.at[s] + i]],
  low: (s, i) => { const k = S.at[s] + i; return open_[k] ? S.lo[s] : S.lo[s] + base[k]; },
  /* In Indian cities most houses along a street have shops on the ground floor. */
  shops(b, s, i, L) {
    const k = S.at[s] + i, e = S.at[s] + (i + 1) % S.n[s]; if (!CITY.india || !open_[k] || S.lo[s] > 1 || S.hi[s] < 3.6 || L < 2.6 || S.st[s] > 3 || b.seed * 31 % 1 > (S.zone?.[s] === 1 ? 0.3 : 0.8)) return 0;
    const nx = (bz[e] - bz[k]) / L, nz = (bx[k] - bx[e]) / L, x = (bx[k] + bx[e]) / 2 + nx * 4, z = (bz[k] + bz[e]) / 2 + nz * 4;
    for (const w of byPlace.get(sq(x, z)) || []) { const p = w.p, r = w.w / 2 + 6.5; for (let j = 2; j < p.length; j += 2) { const ax = p[j - 2], az = p[j - 1], dx = p[j] - ax, dz = p[j + 1] - az, l = Math.hypot(dx, dz) || 1; if (Math.abs(dx * nx + dz * nz) > l * 0.6) continue; const t = clamp(((x - ax) * dx + (z - az) * dz) / (l * l)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r) return 0.1; } } return 0;
  },
  look(A, o, b, s, i, dmg) { const k = S.at[s] + i, e = S.at[s] + (i + 1) % S.n[s], L = Math.hypot(bx[k] - bx[e], bz[k] - bz[e]); A[o] = b.seed; A[o + 1] = S.st[s] + (L > 2.4 && (open_[k] || S.hi[s] - S.up[s] > 45 || S.hi[s] - S.lo[s] - base[k] > 14) ? this.shops(b, s, i, L) : 0.3); A[o + 2] = S.col[s] + (S.zone?.[s] || 0) * 65536; A[o + 3] = dmg; },
  /* ---------- roofs ---------- */
  frame(s) { // the outline seen along its ridge: u along it, d across it, both from the middle
    const at = S.at[s], n = S.n[s], c = S.cap[s], ax = Math.sin(c.a), az = Math.cos(c.a), U = [], D = []; let u0 = 1e9, u1 = -1e9, d0 = 1e9, d1 = -1e9; for (let i = at; i < at + n; i++) { const u = bx[i] * ax + bz[i] * az, d = bx[i] * az - bz[i] * ax; U.push(u); D.push(d); u0 = Math.min(u0, u); u1 = Math.max(u1, u); d0 = Math.min(d0, d); d1 = Math.max(d1, d); }
    const um = (u0 + u1) / 2, dm = (d0 + d1) / 2, hu = (u1 - u0) / 2 || 1, hd = (d1 - d0) / 2 || 1; return { n, U: U.map(u => u - um), D: D.map(d => d - dm), hu, hd, out: (u, d) => [(u + um) * ax + (d + dm) * az, (u + um) * az - (d + dm) * ax] };
  },
  /* solid steps under a roof that is not flat */
  steps(s) {
    const F = this.frame(s), c = S.cap[s], y = S.hi[s], out = [], m = c.h > 14 ? 5 : c.h > 4 ? 3 : 2; for (let k = 0; k < m; k++) { const t = (k + 0.5) / m, r = new Float32Array(F.n * 2); let su = 1, sd = 1, lo = null; if (c.k === 1) sd = 1 - t; else if (c.k === 2) sd = Math.sqrt(1 - t * t); else if (c.k === 3) lo = t; else if (c.k === 5) { sd = 1 - t; su = 1 - t * Math.min(1, F.hd / F.hu); } else if (c.k === 6) su = sd = 1 - 0.3 * t; else if (c.k > 6) su = sd = Math.sqrt(1 - t * t); else su = sd = 1 - t;
      for (let i = 0; i < F.n; i++) { const [x, z] = F.out(lo === null ? F.U[i] * su : Math.min(F.U[i], F.hu * (1 - 2 * lo)), F.D[i] * sd); r[i * 2] = x; r[i * 2 + 1] = z; } out.push([r, y + c.h * k / m, y + c.h * (k + 1) / m]); } return out;
  },
  /* The roof of a solid as { P: points, N: which way each looks, I: triangles }. */
  cap(s) {
    const at = S.at[s], n = S.n[s], y = S.hi[s], c = S.cap[s], P = [], N = [], I = []; if (!c?.h) { for (let i = 0; i < n; i++) { P.push(bx[at + i], y, bz[at + i]); N.push(0, 1, 0); } for (const f of this.tris(s)) I.push(...f); return { P, N, I }; }
    const F = this.frame(s), face = (...q) => { // one flat piece, turned so that it looks up or outward
      let ax = 0, ay = 0, az = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; ax += (a[1] - b[1]) * (a[2] + b[2]); ay += (a[2] - b[2]) * (a[0] + b[0]); az += (a[0] - b[0]) * (a[1] + b[1]); } let l = Math.hypot(ax, ay, az); if (l < 1e-4) return; if (ay < -1e-6 * l) { q.reverse(); l = -l; } const o = P.length / 3; for (const p of q) { P.push(...p); N.push(ax / l, ay / l, az / l); } for (let i = 1; i < q.length - 1; i++) I.push(o, o + i, o + i + 1); };
    const pt = (u, d, h) => { const [x, z] = F.out(u, d); return [x, y + h, z]; };
    if (c.k <= 3) { // a height for each place: cut the outline into strips in which the roof is flat
      const lean = c.k === 3, K = lean ? F.U : F.D, H = lean ? F.hu : F.hd, cut = lean ? [-1, 1] : c.k === 1 ? [-1, 0, 1] : [-1, -0.92, -0.71, -0.38, 0, 0.38, 0.71, 0.92, 1], h = v => c.h * (lean ? (1 - v) / 2 : c.k === 1 ? 1 - Math.abs(v) : Math.sqrt(Math.max(0, 1 - v * v)));
      const T = this.tris(s), clip = (q, v, side) => { const o = []; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], p = (a[2] - v) * side, r = (b[2] - v) * side; if (p >= 0) o.push(a); if (p > 0 !== r > 0 && Math.abs(p - r) > 1e-9) { const t = p / (p - r); o.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), v]); } } return o; };
      for (const t of T) for (let k = 0; k + 1 < cut.length; k++) { let q = t.map(i => [F.U[i], F.D[i], K[i] / H]); q = clip(clip(q, cut[k], 1), cut[k + 1], -1); if (q.length > 2) face(...q.map(p => pt(p[0], p[1], h(p[2])))); }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = K[i] / H, b = K[j] / H, L = [0, 1]; for (const v of cut) if ((v - a) * (v - b) < 0) L.push((v - a) / (b - a)); L.sort((p, q) => p - q); for (let k = 0; k + 1 < L.length; k++) { const [p, q] = [L[k], L[k + 1]].map(t => [lerp(F.U[i], F.U[j], t), lerp(F.D[i], F.D[j], t), h(lerp(a, b, t))]); if (p[2] + q[2] < 0.1) continue; this.gable(face, pt(p[0], p[1], 0), pt(q[0], q[1], 0), pt(q[0], q[1], q[2]), pt(p[0], p[1], p[2])); } }
      return { P, N, I };
    }
    const rows = c.k === 4 ? [[1, 1, 0], [0, 0, 1]] : c.k === 5 ? [[1, 1, 0], [Math.max(0, 1 - F.hd / F.hu), 0, 1]] : c.k === 6 ? [[1, 1, 0], [0.78, 0.78, 0.8], [0.6, 0.6, 1]] : c.k === 7 ? [0, 0.2, 0.4, 0.6, 0.8, 1].map(t => [Math.cos(t * 1.5708), Math.cos(t * 1.5708), Math.sin(t * 1.5708)]) : [[0.8, 0.8, 0], [1.05, 1.05, 0.16], [1.08, 1.08, 0.3], [0.85, 0.85, 0.48], [0.45, 0.45, 0.66], [0.14, 0.14, 0.82], [0, 0, 1]];
    for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, [a, b, g] = rows[k], [e, f, h] = rows[k + 1], A = pt(F.U[i] * a, F.D[i] * b, g * c.h), B = pt(F.U[j] * a, F.D[j] * b, g * c.h), C = pt(F.U[j] * e, F.D[j] * f, h * c.h), D = pt(F.U[i] * e, F.D[i] * f, h * c.h); if (e || f) face(A, B, C, D); else face(A, B, C); }
    if (c.k === 6) for (const t of this.tris(s)) face(...t.map(i => pt(F.U[i] * 0.6, F.D[i] * 0.6, c.h)));
    return { P, N, I };
  },
  gable(face, a, b, c, d) { face(...[a, b, c, d].filter((p, i, l) => { const q = l[(i + 1) % 4]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-3; })); },
  tris(s) { // the roof of a solid, as triangles seen from above
    const at = S.at[s], n = S.n[s]; let bent = false; for (let i = 0; i < n && !bent; i++) { const a = at + i, b = at + (i + 1) % n, c = at + (i + 2) % n; if ((bx[b] - bx[a]) * (bz[c] - bz[b]) - (bz[b] - bz[a]) * (bx[c] - bx[b]) < -1e-3) bent = true; }
    if (!bent) { const T = []; for (let i = 1; i < n - 1; i++) T.push([0, i + 1, i]); return T; } const C = []; for (let i = 0; i < n; i++) C.push(new THREE.Vector2(bx[at + i], bz[at + i])); return THREE.ShapeUtils.triangulateShape(C, []).map(([a, b, c]) => { const k = (C[b].x - C[a].x) * (C[c].y - C[a].y) - (C[c].x - C[a].x) * (C[b].y - C[a].y); return k > 0 ? [a, c, b] : [a, b, c]; });
  },
  tile(t) {
    const L = []; for (const b of t.b) for (let s = b.s0; s < b.s1; s++) { for (let i = 0; i < S.n[s]; i++) L.push([b, s, i, 0]); } const n = L.length, tmp = new Float32Array(16); for (const w of L) { const y = this.low(w[1], w[2]); w[3] = y >= S.hi[w[1]] - 0.2 ? 0 : this.wall(tmp, 0, w[1], w[2], y); } L.sort((p, q) => q[3] - p[3]);
    const M = new Float32Array(n * 16), A = new Float32Array(n * 4), O = new Float32Array(n), sizes = []; L.forEach(([b, s, i, z], k) => { const y = z ? this.low(s, i) : S.lo[s]; this.slot[S.at[s] + i] = k; if (z) { this.wall(M, k * 16, s, i, y); sizes.push(z); } this.look(A, k * 4, b, s, i, 0); O[k] = y - S.up[s]; });
    const im = this.instanced(M, A, O, sizes.length), ball = im.boundingSphere = new THREE.Sphere(new THREE.Vector3((t.x0 + t.x1) / 2, t.y1 / 2, (t.z0 + t.z1) / 2), Math.hypot(t.x1 - t.x0, t.y1, t.z1 - t.z0) / 2); t.im = im; t.n = n; t.sizes = sizes; this.city.scene.add(im);
    const P = [], N = [], R = [], I = []; let v = 0; for (const b of t.b) { b.v0 = v; b.i0 = I.length; for (let s = b.s0; s < b.s1; s++) { const c = this.cap(s), m = c.P.length / 3, hue = S.cap[s]?.col || 0; for (const i of c.I) I.push(v + i); for (const p of c.P) P.push(p); for (const q of c.N) N.push(Math.round(q * 127)); for (let i = 0; i < m; i++) R.push((b.seed + (s - b.s0) * 0.37) % 1, hue, 0); v += m; } b.v1 = v; b.i1 = I.length; } const nv = v;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(N), 3, true)); g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 3)); g.setIndex(nv > 65535 ? new THREE.BufferAttribute(new Uint32Array(I), 1) : new THREE.BufferAttribute(new Uint16Array(I), 1)); g.boundingSphere = ball; const rm = t.roof = new THREE.Mesh(g, this.lid); for (const m of [im, rm]) { m.receiveShadow = true; m.layers.enable(STATIC); m.layers.enable(MIRROR); } this.city.scene.add(rm);
    const X = this.city.sight; X.keep(im, t, 0, 1e9, { sizes, plain: this.thin, fine: this.skin }); X.keep(rm, t, 0, 1e9); this.tiles.push(t);
  },
  instanced(M, A, O, count) { const g = new THREE.BufferGeometry(); for (const n in this.quad.attributes) g.setAttribute(n, this.quad.attributes[n]); g.setIndex(this.quad.index); g.setAttribute('aB', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aO', new THREE.InstancedBufferAttribute(O, 1)); const im = new THREE.InstancedMesh(g, this.skin, 0); im.instanceMatrix = new THREE.InstancedBufferAttribute(M, 16); im.count = count; return im; },

  /* ---------- damage and falling ---------- */
  each(b, f) { for (let s = b.s0; s < b.s1; s++) for (let i = 0; i < S.n[s]; i++) f(s, i, this.slot[S.at[s] + i]); },
  hurt(b, d) {
    const set = (at, k, z, v) => { at.array[k * z + z - 1] = v; }; const t = b.tl, A = t.im.geometry.attributes.aB, R = t.roof.geometry.attributes.aR; this.each(b, (s, i, k) => set(A, k, 4, d)); for (let v = b.v0; v < b.v1; v++) set(R, v, 3, d); A.needsUpdate = R.needsUpdate = true;
    if (b.mark) scar(b.mark, d);
    if (b.own) { const a = b.own.children[0].geometry.attributes.aB, r = b.own.children[1].geometry.attributes.aR; for (let k = 0; k < a.count; k++) set(a, k, 4, d); for (let k = 0; k < r.count; k++) set(r, k, 3, d); a.needsUpdate = r.needsUpdate = true; }
  },
  /* A building leaves its tile and gets meshes of its own; walls that it hid now show. */
  part(b) {
    let n = 0; for (let s = b.s0; s < b.s1; s++) n += S.n[s]; const t = b.tl, M = new Float32Array(n * 16), A = new Float32Array(n * 4), O = new Float32Array(n); let k = 0; const own = b.own = new THREE.Group(), TM = t.im.instanceMatrix; own.matrixAutoUpdate = false;
    this.each(b, (s, i, q) => { this.wall(M, k * 16, s, i, S.lo[s]); this.look(A, k * 4, b, s, i, b.shown); O[k++] = S.lo[s] - S.up[s]; TM.array.fill(0, q * 16, q * 16 + 16); }); TM.needsUpdate = true;
    const R = t.roof.geometry, P = R.attributes.position, g = new THREE.BufferGeometry(), I = Array.from(R.index.array.subarray(b.i0, b.i1), i => i - b.v0); g.setAttribute('position', new THREE.BufferAttribute(P.array.slice(b.v0 * 3, b.v1 * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(R.attributes.normal.array.slice(b.v0 * 3, b.v1 * 3), 3, true)); g.setAttribute('aR', new THREE.BufferAttribute(R.attributes.aR.array.slice(b.v0 * 3, b.v1 * 3), 3)); g.setIndex(I); for (let i = b.v0; i < b.v1; i++) P.array[i * 3 + 1] = -900; P.needsUpdate = true;
    own.add(this.instanced(M, A, O, n), new THREE.Mesh(g, this.lid)); for (const m of own.children) { m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.layers.enable(STATIC); m.layers.enable(MIRROR); } for (const m of b.mark?.list || []) own.add(m); this.city.scene.add(own); this.bare(b); return own;
  },
  bare(b) { // neighbours show their whole height
    const seen = new Set(); this.city.sight.near(b.x, b.z, Math.max(b.hx, b.hz) + 120, c => { for (const o of c.blds) if (o !== b && !o.own && Math.abs(o.x - b.x) < o.hx + b.hx + 5 && Math.abs(o.z - b.z) < o.hz + b.hz + 5) seen.add(o); });
    for (const o of seen) { let any = false; this.each(o, (s, i, k) => { if (open_[S.at[s] + i]) return; any = true; this.wall(o.tl.im.instanceMatrix.array, k * 16, s, i, S.lo[s]); o.tl.im.geometry.attributes.aO.array[k] = S.lo[s] - S.up[s]; }); if (any) { const t = o.tl; t.im.instanceMatrix.needsUpdate = t.im.geometry.attributes.aO.needsUpdate = true; while (t.sizes.length < t.n) t.sizes.push(3); } } this.city.sight.stale = true;
  },
  rejoin(b) {
    if (!b.own) return; const t = b.tl, own = b.own; b.own = null; this.city.scene.remove(own); for (const m of b.mark?.list || []) { this.city.scene.add(m); m.matrixWorld.identity(); } t.roof.geometry.attributes.position.array.set(own.children[1].geometry.attributes.position.array, b.v0 * 3); for (const m of own.children) m.geometry.dispose(); own.children[0].dispose(); this.each(b, (s, i, k) => { this.wall(t.im.instanceMatrix.array, k * 16, s, i, S.lo[s]); t.im.geometry.attributes.aO.array[k] = S.lo[s] - S.up[s]; }); const P = t.roof.geometry.attributes.position; P.needsUpdate = t.im.instanceMatrix.needsUpdate = t.im.geometry.attributes.aO.needsUpdate = true; this.city.sight.stale = true;
  },

  /* ---------- small things of a building, made when the player comes near (sight.js) ---------- */
  dress() {
    const { Dress, addBox } = this.T, D = new Dress(), X = this.city.sight; D.kinds(X, this.city.small);
    X.make = (b, put) => {
      const r = rng(77 + b.id * 7919); D.to = put; D.r = r; let fire = 1;
      for (let s = b.s0; s < b.s1; s++) {
        const at = S.at[s], n = S.n[s], st = S.st[s], up = S.up[s], hi = S.hi[s] - up, lo = S.lo[s] - up;
        for (let i = 0; i < n; i++) {
          if (!open_[at + i]) continue; const a = at + i, e = at + (i + 1) % n, dx = bx[a] - bx[e], dz = bz[a] - bz[e], L = Math.hypot(dx, dz); if (L < 5) continue; const tx = dx / L, tz = dz / L, nx = -tz, nz = tx, ry = Math.atan2(nx, nz), mx = (bx[a] + bx[e]) / 2, mz = (bz[a] + bz[e]) / 2, on = (kind, u, y, o = 0, sx = 1, h = 1) => D.put(b, kind, mx + tx * u + nx * o, y + up, mz + tz * u + nz * o, ry, st, b.seed, sx, 1, 1, h);
          if ((st === 1 || st === 3) && hi - lo > 7 && hi < 110 && L < 90 && (!CITY.india || b.seed * 7 % 1 < 0.2)) { const k = Math.max(1, Math.round(L / 4)); for (let j = 0; j < k; j++) on('cornice', (j + 0.5 - k / 2) * L / k, hi - 1.05, 0, L / k / 4); }
          if (lo > 3) continue; const hw = L / 2;
          if (!CITY.india && st === 1 && hi > 11 && hi < 34 && L > 6 && fire > 0 && r() < 0.6) { fire--; const u = Math.round((r() - 0.5) * Math.max(0, L - 6) / 3.6) * 3.6; for (let y = 3.8; y < hi - 3.4; y += 3.5) on('stairs', u, y, 0, 1, 3.5); }
          if (CITY.india) { const shop = this.shops(b, s, i, L), k = Math.max(1, Math.floor(hw / 1.95 + 0.5)), sw = L / k;
            if (shop) for (let j = 0; j < k; j++) { const u = (j + 0.5) * sw - hw, q = r(); if (q < 0.3) on('awning', u, 2.02, 0, sw / 4.5); else if (q > 0.9 && hi > 6.5) on('blade', u + sw * 0.46, 3.75); }
            if (st === 1 && hi > 6 && hi < 46 && b.seed * 47 % 1 < 0.6) for (let y = 6.2; y < hi - 0.3; y += 3.5) on('chajja', 0, y, 0, L - 0.5); }
          else if (hi > 5.5) for (let g = -6; g <= 6; g++) { const c = (2 * g + 0.5) * 4.6; if (Math.abs(c) + 4.62 > hw) continue; if (r() < 0.3) on('awning', c + (r() < 0.5 ? -2.3 : 2.3), 3.1); }
          if (hi > 48 && L > 14 && r() < 0.45) on('entrance', 0, 0);
          if (st === 1 && hi < 60) for (let y = 3.5; y < hi - 3; y += 3.5) for (let u = -Math.floor((hw - 2) / 3.6) * 3.6; u < hw - 1.8; u += 3.6) { const q = r(); if (CITY.india && y > 6 && q > 0.72 && b.seed * 13 % 1 < 0.7) { on('balcony', u, y + 0.45); if (r() < 0.4) on('washing', u, y + 0.45); } else if (q < (CITY.india ? 0.2 : 0.07)) on('cooler', u, y + 0.86, 0.02); }
        }
        if (!S.cap[s]?.h && (s === b.s1 - 1 || hi >= b.h * 0.6)) { const w = within(at, n); if (!w) continue; const wx = w.x1 - w.x0, wz = w.z1 - w.z0; if (wx < 6 || wz < 6) continue; const free = []; const set = (kind, R, h, solid) => { for (let k = 0; k < 5; k++) { const x = lerp(w.x0 + R, w.x1 - R, r()), z = lerp(w.z0 + R, w.z1 - R, r()); if (w.x1 - w.x0 < 2 * R || w.z1 - w.z0 < 2 * R || free.some(f => Math.hypot(f[0] - x, f[1] - z) < f[2] + R)) continue; free.push([x, z, R]); D.put(b, kind, x, hi + up, z, (r() * 4 | 0) * Math.PI / 2, st, r(), 1, 1, 1, h); if (solid && !b.dressed) { const c = addBox(x, hi + up, z, solid, hi + up + h, solid); c.o = b; b.solid.push(c); if (b.parts_) { b.parts_.unshift({ y: hi + up, sy: 0, st: 4, box: c, s: IDLE }); b.bare++; } } return; } };
          if (hi > 9 && wx * wz > 70) set('hut', 2.3, 2.8, 1.7); if (CITY.india) { for (let k = hi < 70 ? 1 + (wx * wz > 160) + (wx * wz > 420) : 0; k--;) if (r() < 0.8) set('sintex', 1.7, 2.7, 1.3); for (let k = hi < 60 ? 2 : 0; k--;) if (r() < 0.5) set('dish', 0.7, 1.2); } else if ((st === 1 || st === 3) && hi > 17 && hi < 130 && r() < 0.65) set('tank', 2.2, 7.6, 1.8); if (r() < 0.6) set('pipes', 2.7, 1); if (hi < 60 && r() < 0.12) set('solar', 3.3, 1); if (wx * wz > 700) { set('pipes', 2.7, 1); set('hut', 2.3, 2.8, 1.7); } }
      }
      b.dressed = true; D.to = null;
    };
  },

  trees() { const l = []; for (let n = TR.u(); n--;) { TR.go(); l.push([TR.x * U, TR.z * U]); } this.T.trees(this.city, 110, height, l, street); },

  /* the wall along the water, and the lamps and lights of the streets */
  shore() {
    const P = [], C = [], cut = (a, b) => { for (const [k, o] of [[0, X0], [2, Z0]]) { const u = (a[k] - o) / 1760, v = (b[k] - o) / 1760; if (Math.abs(u - Math.round(u)) < 2e-4 && Math.abs(u - v) < 2e-4) return true; } return Math.abs(a[0] - X1) < 1 && Math.abs(b[0] - X1) < 1 || Math.abs(a[2] - Z1) < 1 && Math.abs(b[2] - Z1) < 1; };
    for (const r of this.rims) for (let i = 0; i < r.length; i += 3) { const j = (i + 3) % r.length, a = [r[i], 0, r[i + 2]], b = [r[j], 0, r[j + 2]]; if (cut(a, b)) continue; const lo = p => [p[0], -9, p[2]]; for (const v of [a, lo(a), lo(b), a, lo(b), b]) { P.push(...v); C.push(...(v[1] ? [0.12, 0.12, 0.10] : [0.33, 0.31, 0.28])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); this.city.add(g, this.stone = haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), 'props2'), false).layers.enable(MIRROR); this.rims = null;
  },
  lamps() {
    const L = [], Q = [[], []], o = new THREE.Object3D(), put = (l, x, z, ry) => { o.position.set(x, hill(x, z), z); o.rotation.set(0, ry, 0); o.updateMatrix(); l.push(o.matrix.clone()); };
    for (const s of W) { if (s.k < 1 || s.k > 2) continue; const hw = s.w / 2 + 0.7;
      for (let d = 14; d < s.L; d += 14) { const side = d / 14 % 2 ? -1 : 1; if (d < s.m0 + 2 || d > s.L - s.m1 - 2) continue; const q = along(s.p, d, side * hw); put(L, q.x, q.z, Math.atan2(side * q.dx, side * q.dz)); }
      for (const [end, dir] of s.one ? [[0, 1]] : [[0, 1], [1, -1]]) { const m = end ? s.m1 : s.m0; if (m <= 3 || s.L < m + 6) continue; const q = along(s.p, end ? s.L - m - 0.6 : m + 0.6, 0), dx = q.dx * dir, dz = q.dz * dir; put(Q[Math.abs(dz) > Math.abs(dx) ? 1 : 0], q.x - dz * hw, q.z + dx * hw, Math.atan2(-dx, -dz)); } }
    this.T.lights(this.city, L, Q); if (things) furnish(this.city, this.T.addPrism, things, CITY, hill, lie);
  },

  /* ---------- bridges ---------- */
  bridges() {
    const { addPrism, addBox } = this.T, paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const LOOK = [[[0.30, 0.31, 0.32]], [[0.36, 0.30, 0.235], 'stone', 43], [[0.17, 0.26, 0.36], 'steel', 42], [[0.33, 0.34, 0.35], 'steel', 42], [[0.42, 0.38, 0.31], 'truss', 41], [[0.42, 0.45, 0.47], 'steel', 64]], TALL = [0, 84, 102, 102, 106, 184]; let big = 0;
    for (let n = DR.u(); n--;) {
      const ty = DR.u(), w = DR.u() / 5, a = DR.u(), b = DR.u(), c = DR.u(), p = new Float32Array(c * 2); for (let i = 0; i < c; i++) { DR.go(); p[i * 2] = DR.x * U; p[i * 2 + 1] = DR.z * U; } let L = 0; for (let i = 1; i < c; i++) L += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
      const id = ty && ty < 4 ? CITY.bridges?.[big++] ?? 3 : 0, [col, kind, H = 8] = ty === 4 ? [[0.50, 0.49, 0.46], 'stayed', 20] : LOOK[id], hw = w / 2, G = [], ramp = ty ? [Math.max(120, a - 20), Math.max(120, L - b - 20)] : [Math.min(120, L * 0.3), Math.min(120, L * 0.3)], y0 = s => H * smooth(0, 1, clamp(s / ramp[0])) * smooth(0, 1, clamp((L - s) / ramp[1])) + 0.05, low = s => { if (!hilly) return 0; const q = along(p, clamp(s, 0, L), 0); return wet(q.x, q.z) ? 0 : hill(q.x, q.z); }, y = s => Math.max(y0(s), low(s) + 0.05), V = (s, o, h) => { const q = along(p, clamp(s, 0, L), o); return new THREE.Vector3(q.x, h, q.z); };
      const bar = (A, B, t, d = t, cc = col) => { const l = A.distanceTo(B), g = new THREE.BoxGeometry(t, d, l), m = new THREE.Matrix4().lookAt(A, B, Math.abs(B.y - A.y) > l * 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)); g.applyMatrix4(m.setPosition(A.clone().add(B).multiplyScalar(0.5))); G.push(paint(g, cc)); };
      // the deck: road on top, girders at the sides, solid in short steps
      const N = Math.ceil(L / 8), P = [], C = [], tar = [0.055, 0.056, 0.058], quad = (q, k) => { for (const v of [q[0], q[1], q[2], q[0], q[2], q[3]]) { P.push(v.x, v.y, v.z); C.push(...k); } }, D = ty ? 3.4 : 1.8;
      for (let i = 0; i < N; i++) { const s0 = i / N * L, s1 = (i + 1) / N * L, h0 = y(s0), h1 = y(s1), k = (s, o, h) => V(s, o, h); quad([k(s0, -hw, h0), k(s0, hw, h0), k(s1, hw, h1), k(s1, -hw, h1)], tar); quad([k(s0, -hw, h0 - D), k(s1, -hw, h1 - D), k(s1, hw, h1 - D), k(s0, hw, h0 - D)], col); for (const e of [-1, 1]) { const q = [k(s0, e * hw, h0 + 1), k(s0, e * hw, h0 - D), k(s1, e * hw, h1 - D), k(s1, e * hw, h1 + 1)]; quad(e > 0 ? q : q.reverse(), col); const r = [k(s0, e * (hw - 0.4), h0), k(s0, e * (hw - 0.4), h0 + 1), k(s1, e * (hw - 0.4), h1 + 1), k(s1, e * (hw - 0.4), h1)]; quad(e > 0 ? r.reverse() : r, col); }
        for (const o of [-hw / 3, hw / 3]) if (i % 2) quad([k(s0, o - 0.09, h0 + 0.03), k(s0, o + 0.09, h0 + 0.03), k(s1, o + 0.09, h1 + 0.03), k(s1, o - 0.09, h1 + 0.03)], [0.5, 0.5, 0.48]);
        const A = V(s0, -hw, 0), B = V(s0, hw, 0), E = V(s1, hw, 0), F = V(s1, -hw, 0), top = (h0 + h1) / 2; addPrism(new Float32Array([A.x, A.z, F.x, F.z, E.x, E.z, B.x, B.z]), Math.max(-20, top - Math.max(D, 0.6)), top); if (h0 - low(s0) < 5) { quad([k(s0, -hw, h0 - D), k(s0, -hw, -9), k(s1, -hw, -9), k(s1, -hw, h1 - D)], col); quad([k(s1, hw, h1 - D), k(s1, hw, -9), k(s0, hw, -9), k(s0, hw, h0 - D)], col); }
        else if (i % 5 === 2 && (!ty || s0 < a - 10 || s0 > b + 10)) for (const o of [-hw * 0.7, hw * 0.7]) { const q = V(s0, o, 0); bar(new THREE.Vector3(q.x, -9, q.z), new THREE.Vector3(q.x, h0 - D, q.z), 2.2, 2.2); addBox(q.x, -9, q.z, 1.1, h0 - D, 1.1); } }
      const deck = new THREE.BufferGeometry(); deck.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); deck.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); deck.computeVertexNormals(); G.push(deck);
      if (ty === 4) { const pale = [0.62, 0.61, 0.58], cable = [0.52, 0.53, 0.53];
        for (const [tx, tz, top, span] of CITY.towers || []) {
          let s = 0, bd = 1e9; for (let d = 0; d < L; d += 4) { const q = along(p, d, 0), r = Math.hypot(q.x - tx, q.z - tz); if (r < bd) { bd = r; s = d; } } if (bd > 80) continue;
          const o1 = hw + 2.2, nape = H + (top - H) * 0.62, t = top > 90 ? 4.2 : 2.6, lean = (top - H) * 0.11; // two pairs of legs lean together above the road and end in one mast
          for (const o of [-1, 1]) for (const u of [-1, 1]) { const A = V(s + u * lean * 1.5, o * o1, -20), B = V(s + u * lean, o * o1, H - 2), M = V(s + u * 1.2, o * t * 0.4, nape); bar(A, B, t, t, pale); bar(B, M, t * 0.9, t * 0.9, pale); for (let k = 0; k < 7; k++) { const w = (k + 0.5) / 7, c = B.clone().lerp(M, w), h = (nape - H + 2) / 14; addBox(c.x, c.y - h, c.z, t * 0.7, c.y + h, t * 0.7); } const q = V(s + u * lean * 1.25, o * o1, 0); addBox(q.x, -20, q.z, t * 0.8, H - 2, t * 0.8); }
          for (const u of [-1, 1]) bar(V(s + u * lean, -o1, H - 3), V(s + u * lean, o1, H - 3), t * 0.9, t * 0.9, pale);
          const N0 = V(s, 0, nape - 2), T0 = V(s, 0, top); bar(N0, T0, t * 1.3, t * 1.3, pale); addBox(N0.x, nape - 2, N0.z, t * 0.7, top, t * 0.7);
          const m = Math.round(span / 12); for (const u of [-1, 1]) for (const o of [-1, 1]) for (let k = 1; k <= m; k++) { const d = clamp(s + u * span * k / m, 0, L); bar(V(s, o * t * 0.5, lerp(nape, top - 2, k / m)), V(d, o * (hw - 0.2), y(d) + 0.6), 0.22, 0.22, cable); }
        } }
      else if (ty) {
        const top = TALL[id], span = b - a, t0 = a + span * (id === 5 ? 0.03 : 0.09), t1 = b - span * (id === 5 ? 0.2 : 0.09), solid = (s, o, t, y1) => { const q = V(s, o, 0); addBox(q.x, -20, q.z, t, y1, t); };
        if (kind !== 'truss') for (const t of [t0, t1]) {
          if (kind === 'stone') { // two pointed arches in a wall of granite
            const f = new THREE.Shape(); f.moveTo(-hw - 3, -20); f.lineTo(hw + 3, -20); f.lineTo(hw + 2, top - 4); f.lineTo(hw + 3.2, top - 3.4); f.lineTo(hw + 3.2, top); f.lineTo(-hw - 3.2, top); f.lineTo(-hw - 3.2, top - 3.4); f.lineTo(-hw - 2, top - 4); const w2 = hw / 2 - 2.2; for (const e of [-1, 1]) { const m = e * hw / 2, q = new THREE.Path(); q.moveTo(m - w2, H + 0.4); q.lineTo(m + w2, H + 0.4); q.lineTo(m + w2, H + 21); q.quadraticCurveTo(m + w2, H + 27, m, H + 32); q.quadraticCurveTo(m - w2, H + 27, m - w2, H + 21); f.holes.push(q); }
            const g = new THREE.ExtrudeGeometry(f, { depth: 13, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -6.5), q = along(p, t, 0); G.push(paint(g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(q.dx, q.dz)).setPosition(q.x, 0, q.z)), col)); for (const o of [-hw - 0.5, 0, hw + 0.5]) solid(t, o, 3.4, top); const m = V(t, 0, 0); addBox(m.x, H + 32, m.z, hw * 0.75, top, 5);
          } else { for (const e of [-1, 1]) { const o = e * (hw + 1.5); for (const u of [-3, 3]) bar(V(t + u, o, -20), V(t + u * 0.6, o, top), 2.6, 2.6); for (let h = -10; h < top - 8; h += 13) { bar(V(t - 2.6, o, h), V(t + 2.4, o, h + 13), 0.8); bar(V(t + 2.6, o, h), V(t - 2.4, o, h + 13), 0.8); } solid(t, o, 3.6, top); }
            for (const h of [H - 8, lerp(H, top, 0.5), top - 3]) bar(V(t, -hw - 1.5, h), V(t, hw + 1.5, h), 4, 4.5); for (const [h, g] of [[H + 6, lerp(H, top, 0.5) - 3], [lerp(H, top, 0.5) + 3, top - 5]]) { bar(V(t, -hw - 1, h), V(t, hw + 1, g), 1.1); bar(V(t, hw + 1, h), V(t, -hw - 1, g), 1.1); } } }
        if (kind !== 'truss') { const e0 = Math.max(10, t0 - (t1 - t0) * 0.55), e1 = Math.min(L - 10, t1 + (t1 - t0) * 0.55), lines = kind === 'stone' ? [-hw, -hw / 3, hw / 3, hw] : [-hw, hw], cable = [0.24, 0.25, 0.26];
          for (const o of lines) for (const [s0, s1, h0, h1, sag] of [[e0, t0, y(e0) + 1, top, 8], [t0, t1, top, top, top - H - 5], [t1, e1, top, y(e1) + 1, 8]]) { let last = null; const m = Math.ceil((s1 - s0) / 12); for (let i = 0; i <= m; i++) { const u = i / m, s = lerp(s0, s1, u), h = Math.max(y(s) + 1, lerp(h0, h1, u) - sag * 4 * u * (1 - u)), q = V(s, o, h); if (last) bar(last, q, 0.75, 0.75, cable); if (h > y(s) + 2.5 && Math.abs(o) > hw * 0.9) bar(V(s, o, y(s)), q, 0.16, 0.16, cable); last = q; } } }
        else { const peak = [a + span * 0.04, a + span * 0.42, a + span * 0.62, b - span * 0.05], roof = s => { let m = 0; for (const t of peak) m = Math.max(m, Math.exp(-(((s - t) / 75) ** 2))); return y(s) + 13 + m * (top - H - 24); }, s0 = peak[0] - 130, s1 = peak[3] + 130, m = Math.ceil((s1 - s0) / 14); // a cantilever: the steel rises over four piers
          for (const o of [-hw, hw]) { let q0 = null, d0 = null; for (let i = 0; i <= m; i++) { const s = clamp(lerp(s0, s1, i / m), 0, L), q = V(s, o, roof(s)), d = V(s, o, y(s) - 2); bar(d, q, 0.9); if (q0) { bar(q0, q, 1.3); i % 2 ? bar(d0, q, 0.7) : bar(q0, d, 0.7); } q0 = q; d0 = d; } for (const t of peak) { bar(V(t, o, -20), V(t, o, roof(t)), 4.5, 4.5); solid(t, o, 2.4, roof(t)); const q = V(t, o, roof(t)); G.push(paint(new THREE.ConeGeometry(1.6, 13, 8).translate(q.x, q.y + 6, q.z), col)); } }
          for (let i = 0; i <= m; i += 2) { const s = clamp(lerp(s0, s1, i / m), 0, L); bar(V(s, -hw, roof(s)), V(s, hw, roof(s)), 0.7); } }
      }
      this.city.add(mergeGeometries(G.map(g => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; })), this.stone);
    }
  },
};
