/* The overhead railway: one track in a loop above four of the city's streets (rail in place.js), with four stations and one train. The train runs
   by itself; an emergency can take over its speed, open a gap in the track and let it fall. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addBox, ny } from './city.js';
import { CITY } from './place.js';
import { Gear, S, gearMat, carriage } from './callkit.js';
import { clamp, damp } from './util.js';

export const DECK = 13, { x0: X0, x1: X1, z0: Z0, z1: Z1, p: SIDE } = CITY.rail || { x0: 0, x1: 100, z0: 0, z1: 100, p: 10 }; const RAD = 36, TOP = DECK + 0.62, GAP = 15.6, CARS = 4, HP = Math.PI / 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), LX = X1 - X0 - 2 * RAD, LZ = Z1 - Z0 - 2 * RAD, ARC = HP * RAD;
/* the loop as pieces: straight up the east side, over the north, down the west and back along the south */
const LEGS = [[X1, Z0 + RAD, 0, LZ], [X1 - RAD, Z1, -HP, LX], [X0, Z1 - RAD, Math.PI, LZ], [X0 + RAD, Z0, HP, LX]];
export const LOOP = 2 * (LX + LZ) + 4 * ARC;
export function along(s, out = {}) { // the place `s` metres round the loop: x, z and the way it points
  s = ((s % LOOP) + LOOP) % LOOP; for (const [x, z, yaw, L] of LEGS) { const c = Math.cos(yaw), n = Math.sin(yaw); if (s < L) { out.x = x + n * s; out.z = z + c * s; out.yaw = yaw; out.straight = true; return out; } s -= L; if (s < ARC) { const a = s / RAD, ex = x + n * L, ez = z + c * L; out.x = ex + n * Math.sin(a) * RAD - c * (1 - Math.cos(a)) * RAD; out.z = ez + c * Math.sin(a) * RAD + n * (1 - Math.cos(a)) * RAD; out.yaw = yaw - a; out.straight = false; return out; } s -= ARC; }
  return along(0, out);
}
const STOPS = [LZ / 2, LZ + ARC + LX / 2, LZ + LX + 2 * ARC + LZ / 2, 2 * LZ + LX + 3 * ARC + LX / 2].map(s => { const L = LEGS.reduce((a, l) => { if (a.done || s < a.at + l[3]) { if (!a.done) { a.done = true; const w = (l[0] + Math.sin(l[2]) * (s - a.at)) * Math.abs(Math.sin(l[2])) + (l[1] + Math.cos(l[2]) * (s - a.at)) * Math.abs(Math.cos(l[2])), m = [0, 15, -15, 30, -30, 45, -45, 60, -60].find(d => ![-34, -17, 0, 17, 34].some(e => ny.crossing(l[0] + Math.sin(l[2]) * (s - a.at + d + e), l[1] + Math.cos(l[2]) * (s - a.at + d + e), l[2]))) ?? 0; void w; a.s = s + m; } } else a.at += l[3] + ARC; return a; }, { at: 0 }); return L.s; }); // each station keeps clear of the crossings where it can

export class Rail {
  constructor(city, fx) {
    this.fx = fx; this.city = city; const step = 10, n = Math.round(LOOP / step), h = LOOP / n, q = {}, bins = new Map(), M = new THREE.Matrix4(), seg = this.seg = [];
    const piece = (() => { const g = new Gear(), L = h + 0.5; g.box(S.concrete, 5.0, 0.5, L, 0, -0.45, 0); g.box(S.concrete, 2.6, 0.9, L, 0, -1.1, 0); for (const s of [-1, 1]) { g.box(S.concrete, 0.24, 0.75, L, s * 2.5, 0.1, 0); g.box(S.steel, 0.1, 0.2, L, s * 0.78, 0.5, 0); g.bar(S.steel, [s * 2.5, 0.85, -L / 2], [s * 2.5, 0.85, L / 2], 0.045, 5); for (let i = 0; i < 2; i++) g.box(S.steel, 0.06, 0.4, 0.06, s * 2.5, 0.66, -h / 4 + i * h / 2); } for (let i = 0; i < 7; i++) g.box(S.dark, 2.4, 0.16, 0.3, 0, 0.32, (i - 3) * h / 7); return g.geometry(); })();
    const plain = (() => { const g = new Gear(), L = h + 0.5; g.box(S.concrete, 5.0, 0.5, L, 0, -0.45, 0); g.box(S.concrete, 2.6, 0.9, L, 0, -1.1, 0); for (const s of [-1, 1]) g.box(S.concrete, 0.24, 0.75, L, s * 2.5, 0.1, 0); g.box(S.grey, 2.0, 0.3, L, 0, 0.2, 0); return g.geometry(); })(); // the same from far away
    for (let i = 0; i < n; i++) { along((i + 0.5) * h, q); const m = M.makeRotationY(q.yaw).setPosition(q.x, DECK, q.z).clone(), k = Math.floor(q.x / 330) + ',' + Math.floor(q.z / 330); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(m); seg.push({ m, k, i: bins.get(k).length - 1, box: null, x: q.x, z: q.z }); }
    // one draw for each stretch of track, so what is out of view costs nothing
    const im = new Map(); this.bins = []; for (const [k, l] of bins) { const o = new THREE.InstancedMesh(plain, gearMat(), l.length); l.forEach((m, i) => o.setMatrixAt(i, m)); o.computeBoundingSphere(); o.receiveShadow = true; o.layers.enable(1); o.layers.enable(3); city.scene.add(o); o.updateMatrixWorld(); im.set(k, o); this.bins.push({ o, x: o.boundingSphere.center.x, z: o.boundingSphere.center.z, r: o.boundingSphere.radius }); } for (const s of seg) { s.o = im.get(s.k); along((seg.indexOf(s) + 0.5) * h, q); const r = Math.abs(Math.sin(q.yaw)), c = Math.abs(Math.cos(q.yaw)); s.box = addBox(q.x, DECK - 1.5, q.z, (r * h + c * 5.2) / 2, DECK + 0.4, (c * h + r * 5.2) / 2); }
    Object.assign(this, { piece, plain, h }); const still = [], col = (x, z, wide) => { const g = new Gear(); for (const e of [-SIDE, SIDE]) { const a = wide ? x : x + e, b = wide ? z + e : z; g.box(S.concrete, 1.1, DECK - 1.4, 1.1, a, (DECK - 1.4) / 2, b); g.box(S.yellow, 1.3, 0.5, 1.3, a, 0.25, b); addBox(a, 0, b, 0.55, DECK - 1.4, 0.55); } g.box(S.concrete, wide ? 1.3 : SIDE * 2 + 1.1, 1.1, wide ? SIDE * 2 + 1.1 : 1.3, x, DECK - 2.05, z); return g.geometry(); }; // a gate over the street, so the lanes stay free
    for (let s = 0; s < LOOP; s += 27.5) { along(s, q); if (!q.straight) continue; const ax = Math.abs(Math.sin(q.yaw)) > 0.5, foot = d => [-SIDE, SIDE].some(e => ax ? ny.road(q.x + d, q.z + e, 1) : ny.road(q.x + e, q.z + d, 1)), d = [0, 5, -5, 10, -10].find(d => !foot(d)); if (d === undefined) continue; still.push(ax ? col(q.x + d, q.z, true) : col(q.x, q.z + d, false)); } // none stand on a carriageway
    for (const s of STOPS) { along(s, q); const g = new Gear(), W = 62; for (const e of [-1, 1]) { g.box(S.concrete, 3.6, 0.7, W, e * 4.6, 1.15, 0, 0.05); g.box(S.yellow, 0.3, 0.02, W, e * 2.95, 1.51, 0); g.box(S.white, 4.4, 0.18, W - 8, e * 4.7, 5.3, 0, 0.06); g.box(S.room, 0.2, 0.06, W - 14, e * 4.2, 5.18, 0); g.box(S.glass, 0.08, 1.8, W - 10, e * 6.25, 2.5, 0); for (let i = 0; i < 7; i++) { const z = (i - 3) * 8.6; g.bar(S.teal, [e * 5.9, 1.5, z], [e * 5.9, 5.3, z], 0.09); g.bar(S.teal, [e * 5.9, 4.4, z], [e * 3.6, 5.2, z], 0.06); if (i % 2) { g.box(S.teal, 0.5, 0.08, 1.9, e * 5.7, 1.95, z + 3); g.box(S.dark, 0.4, 0.4, 0.1, e * 5.7, 1.7, z + 2.3); } g.box(S.concrete, 1.0, 1.0, 1.0, e * 4.2, 0.5, z, 0.1); } g.box(S.concrete, 5, 1.0, 1.5, e * 2.6, -0.6, -13.75 + (e > 0 ? 27.5 : 0)); }
      const geo = g.geometry().rotateY(q.yaw).translate(q.x, DECK, q.z), ax = Math.abs(Math.sin(q.yaw)) > 0.5; geo.computeBoundingSphere(); const o = city.add(geo, gearMat()); o.matrixAutoUpdate = false; for (const e of [-1, 1]) { const dx = Math.cos(q.yaw) * e * 4.6, dz = -Math.sin(q.yaw) * e * 4.6; addBox(q.x + dx, DECK + 0.4, q.z + dz, ax ? W / 2 : 1.8, DECK + 1.5, ax ? 1.8 : W / 2); addBox(q.x + dx, DECK + 5.2, q.z + dz, ax ? W / 2 - 4 : 2.2, DECK + 5.4, ax ? 2.2 : W / 2 - 4); } }
    { const N = Math.ceil(still.length / 6); for (let i = 0; i < still.length; i += N) { const o = city.add(mergeGeometries(still.slice(i, i + N)), gearMat()); o.geometry.computeBoundingSphere(); o.matrixAutoUpdate = false; } }
    const ends = carriage(true), mid = carriage(false); this.cars = Array.from({ length: CARS }, (_, i) => { const o = new THREE.Mesh(i === 0 || i === CARS - 1 ? ends : mid, gearMat()); o.receiveShadow = true; o.rotation.order = 'YXZ'; city.scene.add(o); return { o, p: V(), yaw: 0, fall: null }; });
    this.s = STOPS[0] - 200; this.v = 15; this.wait = 0; this.wild = null; this.gone = []; this.move(0);
  }
  /* front of the train: where it is, and the way it runs */
  nose() { const q = along(this.s, this.nq ||= {}); return this.np = (this.np || V()).set(q.x, TOP + 1.6, q.z); }
  get yaw() { return along(this.s, this.yq ||= {}).yaw; }
  /* metres from the front to the opening in the track */
  get left() { return this.open === undefined || this.open === null ? Infinity : ((this.open - this.s) % LOOP + LOOP) % LOOP; }
  /* Takes `k` pieces out of the track, `ahead` metres in front of the train, on a straight stretch and away from stations. */
  cut(ahead, k = 4) {
    this.mend(); let i = Math.round((this.s + ahead) / this.h), q = {}; const bad = () => { for (let j = -2; j < k + 2; j++) if (!along((i + j + 0.5) * this.h, q).straight) return true; const s = ((i + k / 2) * this.h % LOOP + LOOP) % LOOP; return STOPS.some(t => Math.abs(t - s) < 75); }; while (bad()) i++; const n = this.seg.length, O = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let j = 0; j < k; j++) { const s = this.seg[(i + j) % n]; this.gone.push(s); s.o.setMatrixAt(s.i, O); s.o.instanceMatrix.needsUpdate = true; s.y0 = s.box.y0; s.y1 = s.box.y1; s.box.y0 = s.box.y1 = -1e5; } this.open = (i * this.h) % LOOP; const a = along(this.open, {}), b = along(this.open + k * this.h, {}); this.lip = [V(a.x, DECK, a.z), V(b.x, DECK, b.z)]; return V((a.x + b.x) / 2, DECK, (a.z + b.z) / 2);
  }
  mend() { for (const s of this.gone) { s.o.setMatrixAt(s.i, s.m); s.o.instanceMatrix.needsUpdate = true; s.box.y0 = s.y0; s.box.y1 = s.y1; } this.gone = []; this.open = null; this.lip = null; }
  /* Back to ordinary service; the train is set down again somewhere the player is not looking. */
  reset(away) { this.mend(); this.wild = null; this.wait = 0; this.v = 15; for (const c of this.cars) { c.fall = null; c.o.rotation.set(0, 0, 0); } if (away) { let b = 0, bd = -1; const q = {}; for (let i = 0; i < 24; i++) { along(i / 24 * LOOP, q); const d = Math.hypot(q.x - away.x, q.z - away.z); if (d > bd) { bd = d; b = i; } } this.s = b / 24 * LOOP; } this.move(0); }
  /* wild: a function (dt, v) -> new speed, while an emergency runs the train */
  update(dt, cam) {
    if (this.wild) this.v = Math.max(0, this.wild(dt, this.v)); else {
      const next = STOPS.reduce((a, t) => { const m = this.mid(), d = ((t - m) % LOOP + LOOP) % LOOP; return Math.min(a, d); }, 1e9); if (this.wait > 0) { this.wait -= dt; this.v = 0; if (this.wait <= 0) this.skip = 40; } else { this.skip = Math.max(0, (this.skip || 0) - this.v * dt); const want = this.skip > 0 ? 17 : Math.min(17, Math.sqrt(Math.max(0.05, 2 * 1.1 * next))); this.v += clamp(want - this.v, -2 * dt, 1.1 * dt); if (!this.skip && next < 0.6) { this.wait = 8; this.v = 0; } } }
    if (cam) this.sight(cam); this.move(dt);
  }
  /* sleepers and railings only where they can be made out */
  sight(cam) { for (const b of this.bins) { const d = Math.hypot(b.x - cam.x, b.z - cam.z, cam.y - DECK) - b.r, near = b.o.geometry === this.piece; if (near ? d > 240 : d < 210) b.o.geometry = near ? this.plain : this.piece; } }
  mid() { return this.s - GAP * (CARS - 1) / 2 - 7; }
  move(dt) {
    this.s = (this.s + this.v * dt) % LOOP; const a = {}, b = {}; for (const [i, c] of this.cars.entries()) {
      if (c.fall) { const f = c.fall; f.t += dt; f.v.y -= 9.81 * dt; c.p.addScaledVector(f.v, dt); f.pitch += f.w * dt; if (c.p.y < 0.4 && f.v.y < 0) { if (!f.hit) { f.hit = true; this.onCrash?.(c.p.clone(), i); } c.p.y = 0.4; f.v.y = 0; f.v.multiplyScalar(Math.exp(-3 * dt)); f.w = 0; f.pitch += (0 - f.pitch) * damp(4, dt); f.roll += ((i % 2 ? 1 : -1) * 0.9 - f.roll) * damp(3, dt); } c.o.position.copy(c.p); c.o.rotation.set(f.pitch, c.yaw, f.roll); continue; }
      const s = this.s - 7.5 - i * GAP; along(s + 5, a); along(s - 5, b); c.yaw = Math.atan2(a.x - b.x, a.z - b.z); c.p.set((a.x + b.x) / 2, TOP, (a.z + b.z) / 2); c.o.position.copy(c.p); c.o.rotation.set(0, i === CARS - 1 ? c.yaw + Math.PI : c.yaw, 0); if (i === CARS - 1) c.yaw = c.o.rotation.y; }
  }
  /* one car after the other leaves the track */
  spill(i) { const c = this.cars[i]; if (!c || c.fall) return; const y = i === CARS - 1 ? c.yaw + Math.PI : c.yaw; c.fall = { t: 0, v: V(Math.sin(y), 0, Math.cos(y)).multiplyScalar(this.v * 0.8), w: i === CARS - 1 ? -0.55 : 0.55, pitch: 0, roll: 0, hit: false }; }
  /* The train is solid to the suit: pushes a point out of its cars, returns the car it met. */
  bump(p, r, out) { for (const c of this.cars) { const dx = p.x - c.p.x, dz = p.z - c.p.z, dy = p.y - c.p.y - 1.9; if (dx * dx + dz * dz > 100 || Math.abs(dy) > 1.9 + r) continue; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), a = dx * s + dz * k, b = dx * k - dz * s, ea = 7.6 + r - Math.abs(a), eb = 1.45 + r - Math.abs(b), ey = 1.9 + r - Math.abs(dy); if (ea <= 0 || eb <= 0) continue; if (ey < eb && ey < ea) { p.y += Math.sign(dy) * ey; out.set(0, Math.sign(dy), 0); } else if (eb < ea) { const e = Math.sign(b) * eb; p.x += k * e; p.z -= s * e; out.set(k * Math.sign(b), 0, -s * Math.sign(b)); } else { const e = Math.sign(a) * ea; p.x += s * e; p.z += k * e; out.set(s * Math.sign(a), 0, k * Math.sign(a)); } return c; } return null; }
}
