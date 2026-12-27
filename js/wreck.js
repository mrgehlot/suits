/* Buildings that can be damaged and brought down. Every building is a list of stretched boxes (city.js); this file marks
   them as damaged, drops them, leaves rubble behind and can put the whole city back. */
import * as THREE from 'three';
import { STATIC, MIRROR, haze } from './sky.js';
import { addBox, collide, hill, inside, SEA } from './city.js';
import { clamp, lerp, smooth, rng } from './util.js';
import { sfx } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = () => Math.random() - 0.5, UP = V(0, 1, 0), M = new THREE.Matrix4(), M1 = new THREE.Matrix4(), Q = new THREE.Quaternion(), GONE = -1e5;
export const CONCRETE = ['#8d8a83', '#77756f', '#a09a8e', '#5f5e5b', '#8a7f72'];

export class Wreck {
  constructor(scene, city, sky, fx) {
    this.city = city; this.sky = sky; this.fx = fx; this.falling = []; this.hurtList = new Set(); this.fires = []; this.piles = []; this.count = 0; this.dirty = 0;
    for (const b of city.blds) { b.max = b.hp = 220 + b.h * 9; b.state = 0; b.shown = 0; }
    // broken slabs and blocks for the heaps
    const g = new THREE.BoxGeometry(1, 1, 1, 2, 1, 2).toNonIndexed(), p = g.attributes.position, r = rng(5), at = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].join(); if (!at.has(k)) at.set(k, [r() - 0.5, r() - 0.5, r() - 0.5]); const j = at.get(k); p.setXYZ(i, p.getX(i) + j[0] * 0.34, p.getY(i) + j[1] * 0.3, p.getZ(i) + j[2] * 0.34); } g.computeVertexNormals();
    this.N = 3000; this.ri = 0; this.rub = new THREE.InstancedMesh(g, haze(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'rubble', sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{ float n=fbm(vHazeW.xz*1.3+vHazeW.y*1.7); diffuseColor.rgb*=.55+.8*n; }'); }), this.N);
    this.rub.setColorAt(0, new THREE.Color()); this.rub.count = 0; this.rub.frustumCulled = false; this.rub.receiveShadow = true; this.rub.layers.enable(STATIC); this.rub.layers.enable(MIRROR); scene.add(this.rub);
  }
  /* Where each piece belongs, noted when a building is first hit. Its small pieces come and go with the player (sight.js), so this looks again before a fall. */
  note(b) { for (const q of b.spare ? [...b.parts, b.spare] : b.parts) if (!q.m) { q.m = new THREE.Matrix4().fromArray(q.s.mt.array, q.s.k * 16); if (q.box) q.y0 = q.box.y0, q.y1 = q.box.y1; } }
  put(q, m) { m.toArray(q.s.mt.array, q.s.k * 16); q.s.mt.needsUpdate = true; }
  show(b, d) { b.shown = d; for (const q of b.spare ? [...b.parts, b.spare] : b.parts) { q.s.at.array[q.s.k * 4 + 3] = d; q.s.at.needsUpdate = true; } }

  /* dmg at `point`, coming from direction `dir`, which decides the way a tower falls */
  hurt(b, dmg, point, dir) {
    if (!b || b.state) return false; this.note(b); b.hp -= dmg; this.hurtList.add(b); const d = clamp(1 - b.hp / b.max) * 0.72 + 0.05; if (d - b.shown > 0.025) this.show(b, d);
    if (b.hp < b.max * 0.55 && !b.burn) { b.burn = true; this.fires.push({ b, p: point.clone(), t: 0 }); if (this.fires.length > 9) this.fires.shift(); }
    if (b.hp <= 0) this.fall(b, point, dir); return true;
  }
  fall(b, point, dir) {
    const d = V(dir.x, 0, dir.z); if (d.lengthSq() < 0.01) d.set(R(), 0, R()); d.normalize(); this.note(b); b.state = 1; this.city.sight.stale = true; this.show(b, 0.9); b.d = d; b.ax = V().crossVectors(UP, d).normalize(); b.t = b.sink = b.vs = 0; b.stub = Math.min(2.6, b.h * 0.2); this.falling.push(b); this.hurtList.add(b); this.count++; this.fires = this.fires.filter(f => f.b !== b);
    b.upper = null; const cut0 = point.y; b.wait = 0.25;
    if (b.spare && cut0 > b.h * 0.22 && cut0 < b.h * 0.86) { // a tall one breaks where it was hit
      const main = b.parts.filter(q => q.st !== 4 && q.st !== 5).find(q => q.y < cut0 - 4 && q.y + q.sy > cut0 + 6);
      if (main) {
        const c = main.y + Math.round((cut0 - main.y) / 4) * 4, up = [], hw = Math.abs(d.x) * main.sx / 2 + Math.abs(d.z) * main.sz / 2, sp = b.spare;
        for (const q of b.parts) { if (q.y >= c - 0.6) up.push(q); else if (q.y + q.sy > c + 0.5) this.put(q, M.makeScale(q.sx, c - q.y, q.sz).setPosition(q.x, (q.y + c) / 2, q.z)), q.cut = new THREE.Matrix4().copy(M); }
        const top = main.y + main.sy; sp.cut = new THREE.Matrix4().makeScale(main.sx, top - c, main.sz).setPosition(main.x, (c + top) / 2, main.z); sp.s.at.array[sp.s.k * 4] = main.seed; sp.s.at.array[sp.s.k * 4 + 1] = main.st; sp.s.ao.array[sp.s.k] = c - main.y; sp.s.ao.needsUpdate = sp.s.at.needsUpdate = true; up.push(sp); this.put(sp, sp.cut);
        for (const q of up) if (q.box) q.box.y0 = q.box.y1 = GONE; if (main.box) main.box.y1 = c;
        b.upper = { list: up, piv: V(main.x + d.x * hw, c, main.z + d.z * hw), c, H: b.top - c, a: 0.015, w: 0.06, mid: V(main.x, c, main.z), r: Math.max(main.sx, main.sz) / 2 }; b.wait = 2.1; this.puff(V(b.x, c, b.z), b.hx, 16, 7);
      }
    }
    const L = point.distanceTo(this.cam); sfx.collapse(L, clamp(b.h / 160, 0.35, 1)); this.glass(point, d, 40); this.onFall?.(b);
  }
  glass(p, d, n) { for (let i = 0; i < n; i++) this.fx.glow.emit(p.x + R() * 9, p.y + R() * 9, p.z + R() * 9, -d.x * 9 * Math.random() + R() * 11, R() * 8, -d.z * 9 * Math.random() + R() * 11, 0.9 + Math.random() * 1.6, 0.16, 0.1, 0.9, 1.1, 1.2, 0.8, 0.3, 11); }
  puff(p, r, n, size, up = 1) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, c = Math.cos(a), s = Math.sin(a), k = 0.62 + Math.random() * 0.2; this.fx.smoke.emit(p.x + c * r, p.y + R() * 3, p.z + s * r, c * (6 + Math.random() * 9), (1 + Math.random() * 4) * up, s * (6 + Math.random() * 9), 3 + Math.random() * 3.2, size * 0.45, size * (1.6 + Math.random()), k, k * 0.94, k * 0.86, 0.78, 0.8, -0.25); } }

  update(dt, cam) {
    this.cam = cam;
    for (const f of this.fires) { if (f.b.state || f.p.distanceTo(cam) > 1100) continue; f.t += dt; while (f.t > 0.07) { f.t -= 0.07; this.fx.smoke.emit(f.p.x + R() * 3, f.p.y + R() * 2, f.p.z + R() * 3, 2 + R() * 2, 4 + Math.random() * 3, 1 + R() * 2, 3.4, 1.6, 7.5, 0.07, 0.065, 0.06, 0.5, 0.35, -0.5); if (Math.random() < 0.6) this.fx.glow.emit(f.p.x + R() * 3, f.p.y + R() * 2, f.p.z + R() * 3, R(), 3 + Math.random() * 3, R(), 0.5, 2.2, 0.5, 2.4, 0.75, 0.14, 0.7, 1); } }
    for (let i = this.falling.length; i--;) if (this.step(this.falling[i], dt)) this.falling.splice(i, 1);
    if (this.dirty > 0 && (this.dirty -= dt) <= 0) this.shadows();
  }
  shadows() { this.sky.renew(); this.city.skyline?.draw(); }

  step(b, dt) {
    const fx = this.fx, near = 60 + b.h, dist = Math.hypot(b.x - this.cam.x, b.z - this.cam.z), was = b.t; b.t += dt; if (dist < 900) fx.shake = Math.max(fx.shake, 0.75 * clamp(1 - (dist - near) / 420));
    const go = b.t > b.wait; if (go) { b.vs = Math.min(34, b.vs + 6.2 * dt); b.sink += b.vs * dt; }
    const D0 = (b.upper ? b.upper.c : b.top - (b.up || 0)) - b.stub, u = clamp(b.sink / D0), lean = (b.upper ? 0.05 : 0.17) * u * u;
    M1.makeRotationAxis(b.ax, lean); M.makeTranslation(b.x, -Math.min(b.sink, D0), b.z).multiply(M1).multiply(M1.makeTranslation(-b.x, 0, -b.z)); const T = M.clone();
    if (go) for (const q of b.parts) if (!b.upper?.list.includes(q)) { this.put(q, M1.copy(T).multiply(q.cut || q.m)); if (q.box) { const h = (q.cut ? b.upper.c : q.y1) - Math.min(b.sink, D0); q.box.y0 = -20; q.box.y1 = h; } }
    if (b.upper && !b.upper.done) {
      const U = b.upper; U.w += 9.81 * 1.25 / Math.max(14, U.H * 0.62) * Math.sin(U.a + 0.02) * dt; U.a += U.w * dt; const sk = Math.min(b.sink, D0);
      M1.makeRotationAxis(b.ax, U.a); M.makeTranslation(U.piv.x, U.piv.y - sk, U.piv.z).multiply(M1).multiply(M1.makeTranslation(-U.piv.x, -U.piv.y, -U.piv.z)); const TU = M.clone(); for (const q of U.list) this.put(q, M1.copy(TU).multiply(q === b.spare ? q.cut : q.m));
      if (Math.random() < dt * 50) this.puff(V(U.mid.x, U.c - sk, U.mid.z), U.r, 1, 8, 0.3);
      if (U.a > 0.3) for (const k of [0.45, 0.7, 0.95]) { const p = V(U.mid.x, U.c + U.H * k, U.mid.z).applyMatrix4(TU).addScaledVector(b.d, U.r * 0.6); if (p.y < 4 || inside(p.x, p.y, p.z, 1) || U.a > 2.1) { this.crash(b, TU, p); break; } }
    }
    if (go && u < 1) {
      const n = dist < 700 ? 150 * dt : 40 * dt; for (let k = 0; k < n + Math.random() - 0.5; k++) { const a = Math.random() * 6.283, c = Math.cos(a), s = Math.sin(a), g = 0.62 + Math.random() * 0.2; fx.smoke.emit(b.x + c * b.hx, (b.up || 0) + 1 + Math.random() * 6, b.z + s * b.hz, c * (11 + Math.random() * 15), 1.5 + Math.random() * 6, s * (11 + Math.random() * 15), 3.5 + Math.random() * 3.5, 7, 21 + Math.random() * 15, g, g * 0.94, g * 0.86, 0.8, 0.75, -0.2); }
      if (Math.random() < dt * 14) fx.debris(V(b.x + R() * 2 * b.hx, (b.up || 0) + Math.max(4, (b.top - (b.up || 0) - b.sink) * Math.random()), b.z + R() * 2 * b.hz), V(R() * 10, 0, R() * 10), 3, 1.7, collide, CONCRETE);
      if (Math.floor(b.t * 3) !== Math.floor(was * 3)) this.onCrush?.(V(b.x, 1 + (b.up || 0), b.z), Math.max(b.hx, b.hz) + 12);
    }
    if (u >= 1 && (!b.upper || b.upper.done)) { b.state = 2; this.pile(b.x, b.z, b.hx, b.hz, clamp(b.h / 14, 2.4, 6), b.stub); this.puff(V(b.x, 3 + (b.up || 0), b.z), b.hx, 26, 15, 0.5); this.dirty = 0.05; return true; }
    return false;
  }
  /* the broken-off top meets the street or a neighbour */
  crash(b, T, p) {
    const U = b.upper, fx = this.fx; U.done = true; const o = p.clone().addScaledVector(b.d, 6), dist = p.distanceTo(this.cam); for (const q of U.list) this.put(q, M1.makeScale(0, 0, 0).setPosition(0, -50, 0));
    for (let k = 0; k < 7; k++) { const c = V(U.mid.x, U.c + U.H * (k + 0.5) / 7, U.mid.z).applyMatrix4(T); this.puff(c, U.r * 0.7, 7, 13, 0.6); fx.debris(c, V(b.d.x * 14, -6, b.d.z * 14), 8, 2.2, collide, CONCRETE); }
    sfx.boom(dist); fx.shake = Math.min(1.2, fx.shake + 40 / (30 + dist)); const seen = new Set(); for (const n of this.city.blds) if (n !== b && !n.state && Math.abs(n.x - o.x) < n.hx + U.r + 6 && Math.abs(n.z - o.z) < n.hz + U.r + 6) seen.add(n); for (const n of seen) this.hurt(n, 380 + U.H * 6, o, b.d);
    const c = V(U.mid.x, 0, U.mid.z).addScaledVector(b.d, clamp(U.c * 0.5 + U.H * 0.5, 10, 60)); this.onCrush?.(V(c.x, 1, c.z), U.r + 16); b.wait = Math.min(b.wait, b.t + 0.15); this.pile(c.x, c.z, U.r * 0.8, U.r * 0.8, 2.2, 0, false);
  }
  pile(x, z, hx, hz, h, base = 0, solid = true) {
    const n = solid ? clamp(hx * hz / 2.6 | 0, 60, 210) : 36, o = new THREE.Object3D(), col = new THREE.Color();
    for (let i = 0; i < n; i++) { const e = 1.22, ux = R() * 2 * e, uz = R() * 2 * e, r = Math.max(Math.abs(ux), Math.abs(uz)), px = x + ux * hx, pz = z + uz * hz; if (!solid && inside(px, 1 + hill(px, pz), pz, 0.5)) continue;
      const s = 1.1 + Math.random() ** 2 * 4.6; o.position.set(px, (solid ? r < 1 ? base + h * 0.62 * Math.max(0, 1 - Math.hypot(ux, uz)) * Math.random() : base * (e - r) / (e - 1) * Math.random() : 0) + 0.1 + hill(px, pz), pz); o.rotation.set(R() * 1.3, Math.random() * 6, R() * 1.3); o.scale.set(s * (0.7 + Math.random()), s * (0.16 + Math.random() * 0.4), s * (0.6 + Math.random() * 0.7)); o.updateMatrix(); const k = this.ri++ % this.N; this.rub.setMatrixAt(k, o.matrix); col.set(CONCRETE[Math.random() * CONCRETE.length | 0]); this.rub.setColorAt(k, col); this.rub.count = Math.min(this.N, Math.max(this.rub.count, k + 1)); }
    this.rub.instanceMatrix.needsUpdate = true; this.rub.instanceColor.needsUpdate = true;
    if (solid) this.piles.push(addBox(x, -5, z, hx * 0.45, hill(x, z) + base + h * 0.3, hz * 0.45));
  }
  /* put every building back */
  restore() {
    if (!this.hurtList.size && !this.piles.length) return; for (const b of this.hurtList) { b.hp = b.max; b.state = 0; b.burn = false; this.note(b); b.upper = null; this.show(b, 0); for (const q of b.spare ? [...b.parts, b.spare] : b.parts) { q.cut = null; this.put(q, q.m); if (q.box) { q.box.y0 = q.y0; q.box.y1 = q.y1; } } this.city.sight.renew(b); }
    for (const p of this.piles) p.y0 = p.y1 = GONE; this.hurtList.clear(); this.falling = []; this.fires = []; this.piles = []; this.rub.count = 0; this.ri = 0; this.count = 0; this.fx.wipe(); this.shadows();
  }
}
