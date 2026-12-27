/* What the player can really see, worked out before anything is sent to the graphics card.
   1. Horizon: the buildings nearby, taken from near to far, raise a skyline all round the eye, kept as one slope for each half degree.
      Whatever lies wholly below the skyline of nearer buildings is hidden, and so is not drawn. Buildings count as 3 m thinner and lower
      than they are, so one answer stays right until the eye has moved 3 m.
   2. Small things (balconies, ledges, lamps, trees...) live in plain lists, one for each block. Only those close enough, in view and not
      hidden are copied into one buffer for each shape, so the whole town costs one draw for each shape however large it is.
   3. The small things of a building are made up when the player comes near and forgotten when he leaves; fixed seeds bring back the same. */
import * as THREE from 'three';
import { WEAK } from './weak.js';
import { P } from './metro.js';

const BINS = 720, STEP = Math.PI * 2 / BINS, COS = new Float32Array(BINS + 1), SIN = new Float32Array(BINS + 1); for (let k = 0; k <= BINS; k++) { COS[k] = Math.cos(k * STEP); SIN[k] = Math.sin(k * STEP); }
const sky = new Float32Array(BINS), SLACK = 3, REACH = 1300, HALF = 128;
const hit = { a: 0, b: 0 };
/* where a ray from the eye along direction k enters and leaves a box, seen from above */
function slab(k, x0, x1, z0, z1) {
  const c = COS[k], s = SIN[k]; let a = 0, b = 1e9, p, q;
  if (c > 1e-6 || c < -1e-6) { p = x0 / c; q = x1 / c; if (p > q) { const t = p; p = q; q = t; } if (p > a) a = p; if (q < b) b = q; } else if (x0 > 0 || x1 < 0) return false;
  if (s > 1e-6 || s < -1e-6) { p = z0 / s; q = z1 / s; if (p > q) { const t = p; p = q; q = t; } if (p > a) a = p; if (q < b) b = q; } else if (z0 > 0 || z1 < 0) return false;
  hit.a = a; hit.b = b; return a <= b;
}
const span = { a: 0, b: 0 };
/* first and last direction a box takes up, in half degrees; false when the eye is over it */
function arc(x0, x1, z0, z1) {
  if (x0 <= 0 && x1 >= 0 && z0 <= 0 && z1 >= 0) return false; const m = Math.atan2((z0 + z1) / 2, (x0 + x1) / 2); let lo = 0, hi = 0;
  for (let i = 0; i < 4; i++) { let d = Math.atan2(i & 1 ? z0 : z1, i & 2 ? x0 : x1) - m; if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; if (d < lo) lo = d; if (d > hi) hi = d; }
  span.a = (m + lo) / STEP; span.b = (m + hi) / STEP; return true;
}
const wrap = k => ((k % BINS) + BINS) % BINS;
const nearest = (x0, x1, z0, z1) => Math.hypot(x0 > 0 ? x0 : x1 < 0 ? x1 : 0, z0 > 0 ? z0 : z1 < 0 ? z1 : 0), farthest = (x0, x1, z0, z1) => Math.hypot(Math.max(-x0, x1), Math.max(-z0, z1));

class List { constructor(own, a) { this.own = own; this.array = a; } set needsUpdate(v) { this.own.stale = true; } } // wreck.js changes these like any buffer

export class Sight {
  constructor(scene) {
    this.scene = scene; this.grid = new Array(HALF * 2 * HALF * 2).fill(null); this.cells = []; this.kinds = {}; this.still = []; this.stale = true; this.at = new THREE.Vector3(1e9, 0, 0); this.dir = new THREE.Vector3(); this.k = 0; this.full = null; this.dressed = new Set(); this.make = null; this.on = true;
    this.fr = new THREE.Frustum(); this.m = new THREE.Matrix4(); this.stats = { hidden: 0, ms: 0 };
  }
  cell(x, z) { const i = Math.round(x / P) + HALF, j = Math.round(z / P) + HALF; if (i < 0 || j < 0 || i >= HALF * 2 || j >= HALF * 2) return null; const k = j * HALF * 2 + i; let c = this.grid[k]; if (!c) { const up = this.rise ? this.rise((i - HALF) * P, (j - HALF) * P, P * 0.75) : 0; c = this.grid[k] = { x: (i - HALF) * P, z: (j - HALF) * P, blds: [], top: 12 + up, low: 12 + up, y: 0, k: {}, dress: null, vis: true, seen: true, d: 0 }; this.cells.push(c); } return c; }
  /* Can anything standing at street level here be seen? (cars, people) */
  sees(x, z) { const i = Math.round(x / P) + HALF, j = Math.round(z / P) + HALF, c = this.grid[j * HALF * 2 + i]; return !c || c.seen; }

  /* A kind of small thing. levels: [shape, from, to] in metres. */
  kind(name, levels, mat, { data = false, color = false, pad = 0, room = 512 } = {}) {
    const K = this.kinds[name] = { data, color, pad, far: levels[levels.length - 1][2] + pad, out: levels.map(([geo, a, b]) => {
      let g = geo; if (data) { g = new THREE.BufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]); g.setIndex(geo.index); }
      const m = new THREE.InstancedMesh(g, mat, 0), o = { m, a, b, n: 0 }; m.frustumCulled = false; m.receiveShadow = true; m.count = 0; this.scene.add(m); o.room = 0; this.grow(o, K0(data, color), room); return o; }) }; return K;
  }
  grow(o, { data, color }, n) {
    const mk = (z, old) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * z), z); a.setUsage(THREE.DynamicDrawUsage); if (old) a.array.set(old.array); return a; }, m = o.m; o.room = n; m.instanceMatrix = mk(16, m.instanceMatrix); if (color) m.instanceColor = mk(3, m.instanceColor);
    if (data) { m.geometry.setAttribute('aB', mk(4, m.geometry.attributes.aB)); m.geometry.setAttribute('aO', mk(1, m.geometry.attributes.aO)); }
  }
  /* Put things that are always known (lamps, trees) into their blocks. */
  sow(name, M, colors, tile) {
    const by = new Map(); M.forEach((m, i) => { const c = this.cell(m.elements[12], m.elements[14]); if (!c) return; by.has(c) ? by.get(c).push(i) : by.set(c, [i]); c.low = Math.max(c.low, m.elements[13] + 14); c.top = Math.max(c.top, c.low); });
    for (const [c, l] of by) { const s = c.k[name] = { n: l.length, mt: new List(this, new Float32Array(l.length * 16)), cl: colors && new Float32Array(l.length * 3), tile: tile?.(M[l[0]]) }; l.forEach((i, k) => { M[i].toArray(s.mt.array, k * 16); if (colors) colors[i].toArray(s.cl, k * 3); }); }
  }
  /* A mesh that stays where it is; box is what it takes up. a, b: shown between these distances. sizes: how small its parts are, largest first. */
  keep(mesh, box, a, b, more = {}) { mesh.matrixAutoUpdate = false; this.still.push({ mesh, ...box, a, b, vis: true, on: true, ...more }); }

  /* ---------- the small things of a building, made up on arrival ---------- */
  bins() { return new Map(); }
  dress(c) {
    const bins = new Map(); c.dress = []; for (const b of c.blds) if (!b.state) { b.bare = b.parts.length; this.make(b, (kind, q, m, seed, st, x) => { let l = bins.get(kind); if (!l) bins.set(kind, l = { m: [], d: [], q: [] }); for (let i = 0; i < 16; i++) l.m.push(m[i]); l.d.push(seed, st, x, b.shown || 0); l.q.push(q); b.parts.push(q); }); c.dress.push(b); }
    for (const [kind, l] of bins) { const n = l.q.length, s = c.k[kind] = { n, mt: new List(this, new Float32Array(l.m)), at: new List(this, new Float32Array(l.d)), ao: new List(this, new Float32Array(n)), lazy: true }; l.q.forEach((q, k) => { q.s = { mt: s.mt, at: s.at, ao: s.ao, k }; }); }
    this.extra?.(c); this.dressed.add(c); this.stale = true;
  }
  strip(c) { for (const b of c.dress || []) b.parts.length = b.bare; for (const k in c.k) if (c.k[k].lazy) delete c.k[k]; c.dress = null; this.dressed.delete(c); this.stale = true; }
  /* A fallen building has been put back: make its block up again. */
  renew(b) { const c = this.cell(b.x, b.z); if (c?.dress) this.strip(c); }
  near(x, z, r, f) { const i0 = Math.max(0, Math.round((x - r) / P) + HALF), i1 = Math.min(HALF * 2 - 1, Math.round((x + r) / P) + HALF), j0 = Math.max(0, Math.round((z - r) / P) + HALF), j1 = Math.min(HALF * 2 - 1, Math.round((z + r) / P) + HALF); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = this.grid[j * HALF * 2 + i]; if (c) f(c); } }
  stream(e, ms) {
    const want = this.want ||= []; want.length = 0; this.near(e.x, e.z, 560, c => { if (!c.dress && c.blds.length && (c.d = Math.hypot(c.x - e.x, c.z - e.z, Math.max(0, e.y - 150))) < 540) want.push(c); });
    if (want.length) { want.sort((a, b) => a.d - b.d); const t = performance.now(); for (const c of want) { this.dress(c); if (performance.now() - t > ms) break; } }
    if (this.dressed.size > 170) for (const c of this.dressed) if (Math.hypot(c.x - e.x, c.z - e.z) > 760 && !c.blds.some(b => b.state === 1)) this.strip(c);
  }

  /* e: the eye. cam: the camera whose view counts, or none to show everything round the eye (reflections, the view from the tower). */
  update(e, cam, scale = 1) {
    const t0 = performance.now(), all = !cam || !this.on; this.stream(e, all ? 1e9 : 1.2);
    if (cam) { const w = cam.matrixWorld.elements, p = cam.projectionMatrix.elements; const same = !this.stale && this.full === all && this.scale === scale && this.at.distanceToSquared(e) < (SLACK * 0.9) ** 2 && -(this.dir.x * w[8] + this.dir.y * w[9] + this.dir.z * w[10]) > 0.9988 && Math.abs(this.k - p[5] / (1 + p[0])) < 0.02; if (same) return; this.dir.set(-w[8], -w[9], -w[10]); this.k = p[5] / (1 + p[0]); this.fr.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); }
    this.stale = false; this.full = all; this.scale = scale; this.at.copy(e);
    const pl = this.fr.planes, inView = (x, y, z, r, d) => { if (all) return true; r += SLACK + d * 0.052; for (let i = 0; i < 4; i++) { const n = pl[i]; if (n.normal.x * x + n.normal.y * y + n.normal.z * z + n.constant < -r) return false; } return true; };
    const cells = this.list ||= []; cells.length = 0; if (this.was) for (const c of this.was) c.seen = c.vis = false; if (this.full !== this.last) { for (const c of this.cells) c.seen = c.vis = all; this.last = all; }
    this.near(e.x, e.z, REACH, c => { const h = c.top / 2, d = Math.hypot(c.x - e.x, h - e.y, c.z - e.z); c.d = d; c.in = inView(c.x, h, c.z, Math.hypot(82, h), d); c.vis = c.seen = c.in; if (c.in) cells.push(c); });
    if (all) for (const s of this.still) s.vis = true; else this.horizon(e, cells); this.was = cells.slice();
    // things that stay put: far enough, near enough, and not behind the skyline. Shadows and reflections still see them (their layers stay on)
    for (const s of this.still) { const d = Math.hypot(Math.max(s.x0 - e.x, 0, e.x - s.x1), Math.max(s.y0 - e.y, 0, e.y - s.y1), Math.max(s.z0 - e.z, 0, e.z - s.z1)) / scale, on = s.vis && d >= s.a && d < s.b; if (on !== s.on) { s.on = on; if (on) s.mesh.layers.enable(0); else s.mesh.layers.disable(0); }
      s.dist = d; if (s.sizes && on) { let n = s.sizes.length; if (!all && d > 600) { const lim = d / (WEAK ? 800 : 1400); let lo = 0, hi = n; while (lo < hi) { const m = lo + hi >> 1; s.sizes[m] >= lim ? lo = m + 1 : hi = m; } n = lo; } else if (all) n = s.sizes.length; s.mesh.count = n; } if (s.coarse && on) { s.mesh.geometry = d > (WEAK ? 400 : 900) ? s.coarse : s.shape; if (WEAK) s.mesh.count = Math.ceil(s.mesh.instanceMatrix.count * (d > 1400 ? 0.35 : d > 700 ? 0.6 : 1)); /* far woods: fewer trees */ } if (s.plain && on) s.mesh.material = d > (WEAK ? 220 : 640) ? s.plain : s.fine; }
    this.fill(e, cells, scale); this.stats.ms = performance.now() - t0;
  }
  /* What is drawn once from the sun has to hold everything. */
  whole() { for (const s of this.still) if (s.sizes) s.mesh.count = s.sizes.length; this.stale = true; }

  horizon(e, cells) {
    const jobs = this.jobs ||= []; jobs.length = 0; sky.fill(-1e9); let gone = 0;
    this.near(e.x, e.z, 1000, c => { if (!c.in && c.d > 160) return; for (const b of c.blds) if (!b.state) for (const o of b.walls) { const x0 = o[0] + SLACK - e.x, x1 = o[1] - SLACK - e.x, z0 = o[2] + SLACK - e.z, z1 = o[3] - SLACK - e.z; if (x1 - x0 < 4 || z1 - z0 < 4) continue; const far = farthest(x0, x1, z0, z1), H = o[4] - SLACK - e.y; if (H / far < -0.5) continue; jobs.push({ d: far, x0, x1, z0, z1, H, c: null, s: null }); } });
    for (const c of cells) { const x0 = c.x - 56 - e.x, x1 = c.x + 56 - e.x, z0 = c.z - 56 - e.z, z1 = c.z + 56 - e.z; jobs.push({ d: nearest(x0, x1, z0, z1) - SLACK, x0, x1, z0, z1, H: c.top - e.y, c, s: null }); }
    for (const s of this.still) { const x0 = s.x0 - e.x, x1 = s.x1 - e.x, z0 = s.z0 - e.z, z1 = s.z1 - e.z; jobs.push({ d: nearest(x0, x1, z0, z1) - SLACK, x0, x1, z0, z1, H: s.y1 - e.y, c: null, s }); }
    jobs.sort((a, b) => a.d - b.d);
    for (const j of jobs) {
      if (!j.c && !j.s) { // a building raises the skyline
        if (!arc(j.x0, j.x1, j.z0, j.z1)) continue; const a = Math.ceil(span.a), b = Math.floor(span.b); if (b <= a) continue; let ok = slab(wrap(a), j.x0, j.x1, j.z0, j.z1), pa = hit.a, pb = hit.b;
        for (let k = a; k < b; k++) { const o2 = slab(wrap(k + 1), j.x0, j.x1, j.z0, j.z1); if (ok && o2) { const h = j.H > 0 ? j.H / Math.max(pa, hit.a, 0.5) : j.H / Math.min(pb, hit.b); const q = wrap(k); if (h > sky[q]) sky[q] = h; } ok = o2; pa = hit.a; pb = hit.b; }
        continue;
      }
      const o = j.c || j.s; if (j.d <= 1 || !arc(j.x0, j.x1, j.z0, j.z1)) { o.vis = true; if (j.c) o.seen = true; continue; }
      const far = farthest(j.x0, j.x1, j.z0, j.z1), up = h => (h > 0 ? h / j.d : h / far) + 0.004, H = up(j.H), L = j.c ? up(j.c.low - e.y) : 0; let v = false, l = false;
      for (let k = Math.floor(span.a - 0.5), b = Math.floor(span.b + 0.5); k <= b; k++) { const q = sky[wrap(k)]; if (q < H) { v = true; if (!j.c) break; } if (j.c && q < L) { l = true; break; } }
      o.vis = v || l; if (j.c) o.seen = l; if (!o.vis) gone++;
    }
    this.stats.hidden = gone;
  }
  /* Small things keep their fine shape much further out in the middle of the view than towards its edges, where nobody looks closely. */
  fill(e, cells, scale) {
    const D = this.dir, look = this.full ? 0 : 1, wide = look ? 1.5 : 1;
    for (const name in this.kinds) {
      const K = this.kinds[name], out = K.out, L = out.length; for (const o of out) o.n = 0; const reach = K.far * scale * wide;
      for (const c of cells) {
        if (!c.vis || c.d - 125 > reach) continue; const s = c.k[name]; if (!s) continue; if (!s.lazy && !c.seen || s.tile && s.tile.dist >= s.tile.a) continue; const M = s.mt.array;
        for (let i = 0; i < s.n; i++) {
          const q = i * 16, dx = M[q + 12] - e.x, dy = M[q + 13] - e.y, dz = M[q + 14] - e.z, far = Math.sqrt(dx * dx + dy * dy + dz * dz), mid = look && far > 12 ? (dx * D.x + dy * D.y + dz * D.z) / far : 0, k = look ? mid > 0.985 ? 1.5 : mid > 0.8 ? 0.8 + (mid - 0.8) * 3.784 : 0.8 : 1, d = Math.max(0, far - K.pad) / (scale * k); let o = null; for (let l = 0; l < L; l++) if (d < out[l].b) { o = out[l]; break; } if (!o && k < 1 && d * k < out[L - 1].b) o = out[L - 1]; if (!o) continue;
          if (o.n >= o.room) this.grow(o, K, o.room * 2); const n = o.n++, T = o.m.instanceMatrix.array, t = n * 16; for (let k = 0; k < 16; k++) T[t + k] = M[q + k];
          if (K.color) { const C = o.m.instanceColor.array; C[n * 3] = s.cl[i * 3]; C[n * 3 + 1] = s.cl[i * 3 + 1]; C[n * 3 + 2] = s.cl[i * 3 + 2]; }
          if (K.data) { const A = o.m.geometry.attributes, B = A.aB.array, D = s.at.array; B[n * 4] = D[i * 4]; B[n * 4 + 1] = D[i * 4 + 1]; B[n * 4 + 2] = D[i * 4 + 2]; B[n * 4 + 3] = D[i * 4 + 3]; A.aO.array[n] = s.ao.array[i]; }
        }
      }
      for (const o of out) { const m = o.m; m.count = o.n; m.visible = o.n > 0; if (!o.n) continue; const send = a => { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * a.itemSize); a.needsUpdate = true; }; send(m.instanceMatrix); if (K.color) send(m.instanceColor); if (K.data) { send(m.geometry.attributes.aB); send(m.geometry.attributes.aO); } }
    }
  }
}
const K0 = (data, color) => ({ data, color });
