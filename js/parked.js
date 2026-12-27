/* Cars parked along the kerbs. A block's own are made up when the player comes near and forgotten when he leaves, always the same ones.
   One that gets hit is handed over to the traffic, which can throw and burn it. */
import * as THREE from 'three';
import { bridged, height, hill, inside, lie, ny, P, street } from './city.js';
import { rng } from './util.js';
import * as place from './place.js';

const o = new THREE.Object3D();
/* True where the columns of an overhead railway stand. */
const pillar = (x, z, w) => { const R = place.CITY?.rail; if (!R || x < R.x0 - 14 || x > R.x1 + 14 || z < R.z0 - 14 || z > R.z1 + 14) return false; const d = Math.min(Math.abs(x - R.x0), Math.abs(x - R.x1), Math.abs(z - R.z0), Math.abs(z - R.z1)); return Math.abs(d - R.p) < w; };
export class Parked {
  constructor(sight, geos, mat, paint, pick) {
    this.sight = sight; this.by = []; this.t = 0; geos.forEach(([near, low], i) => sight.kind('parked' + i, [[near, 0, 60], [low, 60, 420]], mat, { color: true, room: 128 }));
    if (ny) this.along(); this.paint = paint; this.pick = pick;
    sight.extra = c => { const r = rng(Math.round(c.x * 7 + c.z * 13) + 90001), L = [], T = [], tree = (x, z) => { if (!pillar(x, z, 1.6) && !inside(x, 4 + hill(x, z), z, 2) && !inside(x, 1 + hill(x, z), z, 0.9)) T.push(x, z, 0.62 + r() * 0.42, r() * 6, 0.75 + r() * 0.5, r()); }, put = (x, z, yaw) => { if (pillar(x, z, 1.7)) return; const style = pick(r, x, z, true); L.push({ parked: c, p: new THREE.Vector3(x, hill(x, z), z), yaw: yaw + (r() - 0.5) * 0.03, style, col: paint(r, style), hp: 60, st: 0 }); };
      if (ny) this.spots(c, r, put, tree); else this.kerbs(c, r, put); c.parked = L; for (let i = 0; i < geos.length; i++) { const l = L.filter(q => q.style === i); if (!l.length) continue; const s = c.k['parked' + i] = { n: l.length, mt: { array: new Float32Array(l.length * 16) }, cl: new Float32Array(l.length * 3), lazy: true }; l.forEach((q, k) => { q.k = k; o.position.copy(q.p); lie(o.quaternion, q.p.x, q.p.z, q.yaw); o.updateMatrix(); o.matrix.toArray(s.mt.array, k * 16); q.col.toArray(s.cl, k * 3); }); }
      c.rows = T; const n = T.length / 6; if (n) { const s = c.k.avenue = { n, mt: { array: new Float32Array(n * 16) }, cl: new Float32Array(n * 3), lazy: true }; for (let i = 0; i < n; i++) { const [x, z, size, turn, k, a] = T.slice(i * 6, i * 6 + 6); o.position.set(x, hill(x, z), z); o.rotation.set(0, turn, 0); o.scale.setScalar(size); o.updateMatrix(); o.matrix.toArray(s.mt.array, i * 16); s.cl.set([k * (0.85 + a * 0.5), k, k * (0.8 + a * 0.2)], i * 3); } o.scale.setScalar(1); } };
  }
  /* The city's own grid: four kerbs to a block, free near the crossings, with a gap here and there. */
  kerbs(c, r, put) { const A = P / 2 - 7.95; for (let side = 0; side < 4; side++) { const e = side & 1 ? 1 : -1, ax = side < 2; for (let s = -33 + r() * 3; s < 33; s += 5.7 + r() * 0.8) { if (r() < 0.24) continue; const x = c.x + (ax ? e * A : s), z = c.z + (ax ? s : e * A); if (!street(x, z) || bridged(x, z) || height(x, z) !== 0) continue; put(x, z, ax ? (e > 0 ? 0 : Math.PI) : e > 0 ? -Math.PI / 2 : Math.PI / 2); } } }
  /* A real city: which stretches of which lanes run past each block, kept as numbers. */
  along() { const q = {}; this.lanes = ny.lanes(); this.lanes.forEach((l, i) => { if (l.kerb?.length) for (let s = 9; s < l.b - 9; s += 24) { ny.place(l, s, q); const c = this.sight.cell(q.x, q.z); if (c) (c.run ||= []).push(i, s); } }); }
  spots(c, r, put, tree) { const q = {}, R = c.run || []; for (let i = 0; i < R.length; i += 2) { const l = this.lanes[R[i]]; for (const e of l.kerb) for (let s = R[i + 1], k = 0; s < R[i + 1] + 23; s += 6.1, k++) { if (s > l.b - 9 || l.stops.some(t => s > t - 7 && s < t + 26)) continue; ny.place(l, s, q); const tx = Math.sin(q.yaw), tz = Math.cos(q.yaw), d = e + Math.sign(e) * 2.15; if (!(k & 1) && r() < 0.72) tree(q.x - tz * d + tx * 3, q.z + tx * d + tz * 3); if (r() > 0.2) put(q.x - tz * e, q.z + tx * e, q.yaw); } } }
  /* Those near enough to be touched, looked up a few times a second. */
  update(dt, e) { if ((this.t -= dt) > 0) return; this.t = 0.2; const by = this.by; by.length = 0; this.sight.near(e.x, e.z, 170, c => { if (c.dress && c.parked) for (const q of c.parked) if (!q.gone && Math.abs(q.p.x - e.x) < 170 && Math.abs(q.p.z - e.z) < 170) by.push(q); }); }
  /* soft shade under the trees nearby */
  shade(e, people) { this.sight.near(e.x, e.z, 70, c => { const T = c.dress && c.rows; if (T) for (let i = 0; i < T.length; i += 6) if (Math.hypot(T[i] - e.x, T[i + 1] - e.z) < 70) people.shade(T[i], T[i + 1], 0, T[i + 2] * 4.2, T[i + 2] * 4.2); }); }
  /* Take one out of the row. */
  free(q) { q.gone = true; const s = q.parked.k['parked' + q.style]; if (s) s.mt.array.fill(0, q.k * 16, q.k * 16 + 16); this.sight.stale = true; const i = this.by.indexOf(q); if (i >= 0) this.by.splice(i, 1); }
}
