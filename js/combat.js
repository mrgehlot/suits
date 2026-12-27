import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft, damp, clamp, simplify } from './util.js';
import { haze, moving } from './sky.js';
import { cast, collide, inside, surface } from './city.js';
import { sfx } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = () => Math.random() - 0.5, tmp = V();
const TYPES = {
  mite: { name: 'Mite', hp: 34, r: 1.9, scale: 1, speed: 42, gap: 2.4, dmg: 5, range: 90, score: 100 },
  hornet: { name: 'Hornet', hp: 90, r: 2.8, scale: 1.55, speed: 58, gap: 1.5, dmg: 7, range: 130, score: 250 },
  warden: { name: 'Warden', hp: 420, r: 6, scale: 3.4, speed: 24, gap: 0.55, dmg: 9, range: 190, score: 1000 },
};

export class Combat {
  constructor(scene, fx) {
    this.scene = scene; this.fx = fx; this.drones = []; this.missiles = []; this.bolts = []; this.wave = 0; this.wait = 3; this.score = 0; this.kills = 0;
    const N = this.N = 160; this.bm = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.09, 2.4, 4, 8).rotateX(Math.PI / 2), moving(new THREE.MeshBasicMaterial({ toneMapped: false })), N);
    this.bm.setColorAt(0, new THREE.Color()); this.bm.frustumCulled = false; this.bm.count = 0; scene.add(this.bm);
    this.mm = new THREE.InstancedMesh(mergeGeometries([new THREE.CylinderGeometry(0.06, 0.07, 0.7, 10), new THREE.ConeGeometry(0.06, 0.2, 10).translate(0, 0.45, 0), new THREE.BoxGeometry(0.3, 0.14, 0.015).translate(0, -0.27, 0), new THREE.BoxGeometry(0.015, 0.14, 0.3).translate(0, -0.27, 0)].map(g => g.toNonIndexed())).rotateX(Math.PI / 2), haze(new THREE.MeshStandardMaterial({ color: '#c8ccc8', roughness: 0.4, metalness: 0.5 }), 'mover'), 32);
    this.mm.frustumCulled = false; this.mm.count = 0; scene.add(this.mm);
    // drone: a shell with three swept arms, ducted rotors and one eye
    const sec = r => r.map(([y, w, f, b]) => ({ y, w, f, b, p: 2.4 })), shell = [loft(sec([[-0.3, 0.1, 0.2, 0.2], [-0.12, 0.55, 0.75, 0.6], [0.1, 0.6, 0.85, 0.75], [0.3, 0.12, 0.2, 0.4]]), { nu: 28, nv: 14, caps: true })], dark = [], eye = [new THREE.SphereGeometry(0.2, 18, 12).translate(0, -0.02, 0.72), new THREE.BoxGeometry(0.7, 0.03, 0.03).translate(0, 0.14, 0.68)];
    for (const a of [0.9, -0.9, Math.PI]) {
      const at = g => g.rotateY(a); shell.push(at(new THREE.BoxGeometry(0.16, 0.1, 1).rotateX(-0.15).translate(0, 0.08, 1)), at(new THREE.TorusGeometry(0.46, 0.07, 10, 30).rotateX(Math.PI / 2).translate(0, 0.17, 1.7)));
      dark.push(at(new THREE.CylinderGeometry(0.1, 0.07, 0.22, 12).translate(0, 0.17, 1.7)), at(new THREE.BoxGeometry(0.84, 0.015, 0.08).translate(0, 0.2, 1.7)), at(new THREE.BoxGeometry(0.08, 0.015, 0.84).translate(0, 0.2, 1.7)), at(new THREE.ConeGeometry(0.05, 0.5, 8).rotateX(2.2).translate(0, -0.12, 1.2)));
    }
    dark.push(new THREE.TorusGeometry(0.22, 0.05, 10, 24).translate(0, -0.02, 0.74), new THREE.CylinderGeometry(0.07, 0.07, 0.8, 10).rotateX(Math.PI / 2).translate(0, -0.32, 0.4));
    const mg = l => simplify(mergeGeometries(l.map(g => g.index ? g.toNonIndexed() : g)), 0.05);
    this.geo = [mg(shell), mg(dark), mg(eye)];
    this.mat = [haze(new THREE.MeshStandardMaterial({ color: '#5b2f3d', roughness: 0.35, metalness: 0.6 }), 'mover'), haze(new THREE.MeshStandardMaterial({ color: '#15161a', roughness: 0.5, metalness: 0.7 }), 'mover'), haze(new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ff3355', emissiveIntensity: 5 }), 'mover')];
  }
  clear() { this.drones.forEach(d => d.g?.removeFromParent()); this.drones = []; this.missiles = []; this.bolts = []; this.wave = 0; this.wait = 3; this.score = 0; this.kills = 0; }

  spawn(type, p) {
    const t = TYPES[type], g = new THREE.Group(); this.geo.forEach((x, i) => { const m = new THREE.Mesh(x, this.mat[i]); g.add(m); }); g.scale.setScalar(t.scale);
    const a = Math.random() * 6.28; for (let k = 0; k < 40; k++) { const r = 380 + Math.random() * 180, b = a + k * 0.4; g.position.set(p.x + Math.cos(b) * r, Math.max(120, p.y + R() * 120), p.z + Math.sin(b) * r); if (!inside(g.position.x, g.position.y, g.position.z, 12)) break; }
    this.scene.add(g); const d = { ...t, type, max: t.hp, g, p: g.position, v: V(), cd: 1 + Math.random() * 2, ph: Math.random() * 6.28, dir: Math.random() < 0.5 ? 1 : -1, flash: 0 }; this.drones.push(d); return d;
  }
  /* An enemy with a body and a mind of its own: { name, hp, r, g, p }, and if wanted
     think(dt, me, cam, t) instead of flying and shooting like a drone, guard(dmg) giving the damage that gets through,
     die() returning true when it does its own ending, fixed (blasts do not push it), hidden (no mark, no lock),
     prey { p, v, hurt(dmg) } to chase that instead of the suit. */
  add(o) { const d = { type: 'own', scale: 1, speed: 40, gap: 2, dmg: 5, range: 100, score: 0, max: o.hp, v: V(), cd: 2, ph: 0, dir: 1, flash: 0, ...o }; d.p ||= d.g.position; if (d.g && !d.g.parent) this.scene.add(d.g); this.drones.push(d); return d; }
  nextWave(p) { this.wave++; const w = this.wave; for (let i = 0; i < Math.min(9, 2 + w); i++) this.spawn('mite', p); for (let i = 0; i < Math.min(5, Math.floor(w / 2)); i++) this.spawn('hornet', p); if (w % 4 === 0) for (let i = 0; i < Math.min(3, w / 4); i++) this.spawn('warden', p); }

  shoot(o, dir, speed, dmg, col, foe) { if (this.bolts.length < this.N) this.bolts.push({ p: o.clone(), v: dir.clone().multiplyScalar(speed), dmg, col: new THREE.Color(col).multiplyScalar(foe ? 4 : 3).addScalar(foe ? 0 : 1.2), foe, t: 2.6 }); }
  missile(o, dir, target, point) { this.missiles.push({ p: o.clone(), v: dir.clone().multiplyScalar(34), target, point: point.clone(), t: 0 }); }
  /* nearest drone hit by a ray */
  ray(o, d, max, pad = 0) { let best = null; for (const x of this.drones) { const t = tmp.subVectors(x.p, o).dot(d); if (t < 0 || t > max) continue; const q = o.distanceToSquared(x.p) - t * t; if (q < (x.r + pad) ** 2 && (!best || t < best.t)) best = { t, d: x }; } return best; }

  hurt(d, dmg, cam, how) {
    if (d.dead) return; if (d.guard) dmg = d.guard(dmg, how); d.hp -= dmg; if (dmg > 0) d.flash = 1;
    if (d.hp <= 0) { d.dead = true; this.drones.splice(this.drones.indexOf(d), 1); if (d.die?.()) { this.kills++; this.score += d.score; this.onKill?.(d); return; } d.g?.removeFromParent(); this.fx.boom(d.p, d.r * 0.9, cam); this.fx.debris(d.p, d.v, Math.round(6 + d.r * 3), d.r, collide); this.thump(d.p, cam); this.world.boom(d.p, 5 + d.r); this.shove(d.p, 10 + d.r * 5, 5 + d.r * 3); this.kills++; this.score += d.score; this.onKill?.(d); }
  }
  /* a blast wave pushes everything near it, falling off with distance */
  shove(p, rad, push) { for (const x of [...this.drones, this.me]) { if (!x || x.fixed) continue; const d = tmp.subVectors(x.p, p), L = d.length(); if (L > 0.1 && L < rad) { const k = push * (1 - L / rad) / (x.r > 4 ? 3 : 1); x.v.addScaledVector(d, k / L); x.spin?.(d, k); } } }
  thump(p, cam) { const L = p.distanceTo(cam); setTimeout(() => sfx.boom(L), Math.min(1500, L / 0.343)); }
  blast(p, rad, dmg, cam) { this.shove(p, rad * 1.7, 24); for (const d of [...this.drones]) { const q = d.p.distanceTo(p); if (q < rad + d.r) this.hurt(d, dmg * (1 - 0.6 * clamp(q / (rad + d.r))), cam, 'missile'); } }

  update(dt, me, cam, t, waves) {
    this.me = me;
    if (waves && !this.drones.length && me.alive) { this.wait -= dt; if (this.wait <= 0) { this.nextWave(me.p); this.wait = 6; this.onWave?.(this.wave); } }
    const to = V(), want = V(), n = V();
    for (const d of [...this.drones]) {
      if (d.think) { d.flash = Math.max(0, d.flash - dt * 6); d.think(dt, me, cam, t); continue; }
      const foe = d.prey || me; to.subVectors(foe.p, d.p); const L = to.length(); to.divideScalar(L || 1); d.ph += dt;
      want.copy(to).multiplyScalar(clamp((L - d.range * 0.7) / 40, -1, 1)).addScaledVector(n.set(-to.z, 0, to.x), d.dir * 0.8); want.y += Math.sin(d.ph * 0.8) * 0.35;
      for (const o of this.drones) if (o !== d) { const q = d.p.distanceTo(o.p); if (q < 26) want.addScaledVector(tmp.subVectors(d.p, o.p), 1.2 / (q + 1)); }
      const sp = d.v.length(); // climb or veer when a wall is ahead
      if (sp > 1) { tmp.copy(d.v).divideScalar(sp); if (inside(d.p.x + tmp.x * 30, d.p.y + tmp.y * 30, d.p.z + tmp.z * 30, 6)) { want.y += 2.2; want.addScaledVector(tmp, -1); } }
      if (d.p.y < surface(d.p.x, d.p.z) + 25) want.y += 1.5;
      want.normalize().multiplyScalar(d.speed * (L > 300 ? 3 : 1)); d.v.lerp(want, damp(1.7, dt)); d.p.addScaledVector(d.v, dt);
      if (collide(d.p, d.r, n)) d.v.reflect(n).multiplyScalar(0.5);
      d.g.lookAt(foe.p); d.g.rotateZ(clamp(-d.v.dot(n.set(-to.z, 0, to.x)) * 0.012, -0.6, 0.6)); d.flash = Math.max(0, d.flash - dt * 6); d.g.scale.setScalar(d.scale * (1 + d.flash * 0.08));
      d.cd -= dt;
      if (d.cd <= 0 && L < d.range * 2.2 && me.alive) {
        d.cd = d.gap * (0.7 + Math.random() * 0.7); const o = d.p.clone().addScaledVector(to, d.r + 0.5), lead = foe.p.clone().addScaledVector(foe.v, L / 120 * 0.8), hit = cast(o, to, L);
        if (!hit || hit.t > L - 3) { this.shoot(o, lead.sub(o).normalize().add(tmp.set(R(), R(), R()).multiplyScalar(0.05)).normalize(), 120, d.dmg, '#ff3a5c', true); const b = this.bolts.at(-1); if (d.prey && b) b.prey = d.prey; sfx.enemy(L); }
      }
    }
    for (let i = this.bolts.length; i--;) {
      const b = this.bolts[i], sp = b.v.length(), dir = n.copy(b.v).divideScalar(sp), step = sp * dt; b.t -= dt; let done = b.t <= 0;
      if (b.prey) { const q = b.prey, k = clamp(tmp.subVectors(q.p, b.p).dot(dir), 0, step); if (tmp.copy(b.p).addScaledVector(dir, k).distanceTo(q.p) < (q.r || 2)) { q.hurt?.(b.dmg, dir); done = true; } }
      if (b.foe && b.mild) { /* nothing: see battle.js */ } else if (b.foe) { const k = clamp(tmp.subVectors(me.p, b.p).dot(dir), 0, step); if (tmp.copy(b.p).addScaledVector(dir, k).distanceTo(me.p) < 1.15) { me.damage(b.dmg, dir); done = true; } }
      else { const h = this.ray(b.p, dir, step + 1, 0.5); if (h) { const q = b.p.clone().addScaledVector(dir, Math.max(0, h.t - h.d.r)); this.fx.spark(q, dir.clone().negate(), b.col, 12, 16); this.fx.ring(q, dir, 2.6, 0.25, b.col, 0.6); this.hurt(h.d, b.dmg, cam); this.onHit?.(); done = true; } }
      if (!done && !b.foe) { const t = this.world.touch(b.p, dir, step + 0.5, 0.12); if (t) { const q = b.p.clone().addScaledVector(dir, t.t); this.fx.spark(q, dir.clone().negate(), b.col, 10, 9); this.fx.light(q, b.col, 40); this.world.shot(t, b.dmg, dir); done = true; } }
      if (!done) { const h = cast(b.p, dir, step); if (h) { const q = b.p.clone().addScaledVector(dir, h.t); this.fx.spark(q, h.n, b.col, 14, 12); if (q.y > -4) this.fx.decal(q, h.n, b.foe ? 1.4 : 2.4, 1, h.b?.o); this.world.strike(h, q, b.dmg * (b.foe ? 0.8 : 3), dir); this.fx.light(q, b.col, 60); done = true; } }
      if (done) this.bolts.splice(i, 1); else b.p.addScaledVector(b.v, dt);
    }
    for (let i = this.missiles.length; i--;) {
      const m = this.missiles[i]; m.t += dt; if (m.target?.dead) { m.point.copy(m.target.p); m.target = null; } const goal = m.target ? m.target.p : m.point;
      to.subVectors(goal, m.p); const L = to.length(); to.normalize(); const sp = Math.min(230, 34 + Math.max(0, m.t - 0.18) * 330);
      if (m.t > 0.18) m.v.normalize().lerp(to, damp(L < 60 ? 14 : 5.5, dt)).normalize().addScaledVector(tmp.set(Math.sin(t * 9 + i * 2), Math.cos(t * 8 + i * 3), Math.sin(t * 7 + i)), 0.02).normalize(); else m.v.normalize();
      m.v.multiplyScalar(sp); const hit = L < sp * dt + 2.5; let h = cast(m.p, n.copy(m.v).normalize(), sp * dt); if (hit && !h && !m.target) h = cast(m.p, n.copy(to), L + 3); // the last metres to the wall it was sent to
      if (h || hit || m.t > 6) { const q = h ? m.p.clone().addScaledVector(n, Math.max(0, h.t - 0.4)) : m.p.clone(); this.fx.boom(q, 2.6, cam); this.thump(q, cam); if (h) { this.fx.decal(m.p.clone().addScaledVector(n, h.t), h.n, 11, 1, h.b?.o); this.world.strike(h, q, 300, n); } if (m.mild) m.land?.(q); else this.blast(q, 13, 85, cam); this.world.boom(q, 13); this.missiles.splice(i, 1); continue; }
      const k = Math.ceil(sp * dt / 1.4); for (let j = 0; j < k; j++) { const u = j / k * dt; this.fx.smoke.emit(m.p.x + m.v.x * u, m.p.y + m.v.y * u, m.p.z + m.v.z * u, R(), R(), R(), 1.1 + Math.random() * 0.6, 0.25, 1.5, 0.6, 0.6, 0.62, 0.42, 1); }
      this.fx.glow.emit(m.p.x, m.p.y, m.p.z, 0, 0, 0, 0.09, 1.3, 0.5, 4, 2, 0.8, 1); m.p.addScaledVector(m.v, dt);
    }
    const o = new THREE.Object3D(), put = (im, l) => { im.count = l.length; l.forEach((b, i) => { o.position.copy(b.p); o.lookAt(tmp.copy(b.p).add(b.v)); o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (b.col) im.setColorAt(i, b.col); }); im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; };
    put(this.bm, this.bolts); put(this.mm, this.missiles.slice(0, 32));
  }
}
