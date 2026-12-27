/* Lanes for the cars on the flyovers of a real city, in the form of ny.lanes() with a height for every point: ys. traffic.js adds them to its own.
   The roads come from CITY.lines, the order and direction from `ways` in CITY.things: [1 when both directions share the road, road number + 1, ...], negative when run backwards. */
import { CITY } from './place.js';
import { WEAK } from './weak.js';

const get = async f => f ? (await import(f)).default : null, D = await get(CITY.lines), T = await get(CITY.things);
export const deckways = () => {
  const out = []; if (!D || !T?.ways) return out; const hand = CITY.left ? -1 : 1;
  const road = n => { const a = D.roads[Math.abs(n) - 1], p = []; let x = 0, z = 0, y = 0; for (let i = 1; i < a.length; i += 3) { x += a[i]; z += a[i + 1]; y += a[i + 2]; p.push([x / 5, y / 5, z / 5]); } return n < 0 ? p.reverse() : p; };
  for (const [both, ...list] of T.ways) {
    const P = []; let w = 99; for (const n of list) { w = Math.min(w, D.roads[Math.abs(n) - 1][0] / 5); for (const q of road(n)) { const e = P[P.length - 1]; if (!e || Math.hypot(q[0] - e[0], q[2] - e[2]) > 0.5) P.push(q); } }
    const m = Math.max(1, Math.min(3, Math.floor((w - 1) / 3.1)));
    for (const [dir, off] of both ? [[1, hand * w / 4], [-1, hand * w / 4]] : Array.from({ length: WEAK ? 1 : m }, (_, i) => [1, (i - ((WEAK ? 1 : m) - 1) / 2) * 3.1])) {
      const p = dir > 0 ? P : [...P].reverse(), n = p.length, path = new Float32Array(n * 2), ys = new Float32Array(n), cum = new Float32Array(n), l = { kerb: [], path, ys, cum, a: 0, dir: 1, cars: [], stops: [], ways: [], x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; let L = 0;
      for (let i = 0; i < n; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], d = Math.hypot(dx, dz) || 1, x = p[i][0] - dz / d * off, z = p[i][2] + dx / d * off; if (i) cum[i] = L += Math.hypot(x - path[i * 2 - 2], z - path[i * 2 - 1]); path[i * 2] = x; path[i * 2 + 1] = z; ys[i] = p[i][1] + 0.03; l.x0 = Math.min(l.x0, x); l.x1 = Math.max(l.x1, x); l.z0 = Math.min(l.z0, z); l.z1 = Math.max(l.z1, z); }
      l.b = L; if (L > 200) out.push(l);
    }
  } return out;
};
/* the height at s metres along, and how steep it is there (radians, up is positive) */
export function rise(l, s, o) { const c = l.cum; let a = 1, b = c.length - 1; while (a < b) { const m = a + b >> 1; c[m] < s ? a = m + 1 : b = m; } const d = c[a] - c[a - 1] || 1, h = l.ys[a] - l.ys[a - 1]; o.y = l.ys[a - 1] + h * Math.min(1, Math.max(0, (s - c[a - 1]) / d)); o.up = Math.atan2(h, d); return o; }
