/* Goshawk, the rival suit. It flies with the same body and joints as the player's suits, in its own paint and with blades on its back.
   It circles and shoots, jumps out of the way of shots, and follows the player through the streets by the way they flew.
   Its rush and its beam are both announced first, and each leaves it open for a moment. That is when to hit it. */
import * as THREE from 'three';
import { V, R, cast, collide, surface, SEA, clamp, damp, smooth } from './boss.js';
import { haze, U } from './sky.js';
import { Suit, loadSheets } from './suit.js';

const UP = V(0, 1, 0), SIZE = 1.3, HP = 5000, a0 = V(), a1 = V(), a2 = V(), n0 = V(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), mtx = new THREE.Matrix4();
/* each third of its armour: seconds between bursts, shots in one, damage, seconds between dodges, speed of its beam following you */
const STAGE = [{ gap: 2.3, n: 4, dmg: 7, dodge: 1.7, sweep: 0 }, { gap: 1.9, n: 5, dmg: 8, dodge: 1.3, sweep: 0 }, { gap: 1.5, n: 6, dmg: 8, dodge: 1, sweep: 0.62 }];
const LOOK = { id: 'nightshade', name: 'Goshawk', main: '#322c3c', second: '#d9ccb4', glow: '#ff1c9c', finish: 'matte', wear: 1, bulk: 1 };

export class Rival {
  constructor(F) { this.F = F; this.marks = [1 / 3, 2 / 3]; this.root = new THREE.Group(); }
  async build() {
    const { F } = this, { G } = F; await loadSheets([LOOK.id]); const s = this.s = new Suit({ ...F.SUITS[LOOK.id], ...LOOK }); s.assembleT = 9; for (const l of [s.core, s.wash]) l.removeFromParent(); // one more lamp would make every surface in the game prepare itself again
    this.root = s.root; s.root.scale.setScalar(SIZE); s.root.visible = false; this.blades(); this.col = s.glowCol.clone();
    this.beam = G.fx.big.map(m => { const n = new THREE.Mesh(m.geometry, m.material.clone()); n.material.uniforms.uTime = U.uTime; n.userData.r = m.userData.r * 0.8; n.visible = false; n.frustumCulled = false; n.renderOrder = 9; G.scene.add(n); return n; });
    this.p = V(); this.v = V(); this.q = new THREE.Quaternion(); this.acc = V(); this.crumbs = [];
  }
  /* Three long blades each side, folded along the back in flight and thrown wide open before it strikes. */
  blades() {
    const s = this.s, J = s.J, M = haze(new THREE.MeshStandardMaterial({ color: '#ded2ba', roughness: 0.55, metalness: 0.05 }), 'mover'), D = haze(new THREE.MeshStandardMaterial({ color: '#1a1720', roughness: 0.45, metalness: 0.8 }), 'mover'), E = s.mats.glow; this.wings = [];
    const cut = (l, w, t) => { const h = new THREE.Shape(); h.moveTo(0, -w * 0.5); h.lineTo(l * 0.62, -w * 0.62); h.lineTo(l, w * 0.55); h.lineTo(l * 0.55, w * 0.42); h.lineTo(0, w * 0.5); h.closePath(); return new THREE.ExtrudeGeometry(h, { depth: t, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2 }).translate(0, 0, -t / 2); };
    for (const k of [-1, 1]) { const w = new THREE.Group(); w.position.set(k * 0.1, 0.26, -0.17); J.chest.add(w); w.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 14), D)); const fan = [];
      for (let i = 0; i < 3; i++) { const b = new THREE.Group(), l = [0.98, 0.84, 0.66][i]; b.add(new THREE.Mesh(cut(l, 0.15 - i * 0.02, 0.016), M), new THREE.Mesh(cut(l * 0.42, 0.105 - i * 0.012, 0.034), D)); const e = new THREE.Mesh(new THREE.BoxGeometry(l * 0.6, 0.016, 0.05), E); e.position.set(l * 0.36, -0.045 + i * 0.005, 0); e.rotation.z = -0.03; b.add(e); b.position.y = 0.06 - i * 0.07; w.add(b); fan.push(b); }
      this.wings.push({ w, fan, k }); }
    for (const [n, k] of [['L', -1], ['R', 1]]) { const f = new THREE.Mesh(cut(0.44, 0.1, 0.014).rotateZ(-Math.PI / 2 + 0.05).rotateY(k > 0 ? 0 : Math.PI), M); f.position.set(k * 0.075, 0.02, -0.03); J['el' + n].add(f); }
  }
  spread(k, dt) { this.fan = this.fan === undefined ? k : this.fan + (k - this.fan) * damp(9, dt); for (const { w, fan, k: s } of this.wings) { w.rotation.set(0, s > 0 ? 0.55 - 0.35 * this.fan : Math.PI - 0.55 + 0.35 * this.fan, 0); fan.forEach((b, i) => { b.rotation.z = -1.15 + this.fan * (1.75 - i * 0.5) + i * 0.16; }); } }

  /* ---------- the fight ---------- */
  begin() {
    const { me } = this.F.G; this.stage = 0; this.intro = true; this.t = 0; this.d = this.F.target('Goshawk', 2.4, HP, { p: this.p, v: this.v, guard: () => this.state === 'fall' || this.shield > 0 || this.intro ? 0 : this.state === 'open' ? 1.8 : 1, hurt: n => { this.took = (this.took || 0) + n; }, gone: () => this.fall() });
    this.p.set(me.p.x + 260, me.p.y + 130, me.p.z + 1150); this.v.set(0, 0, -300); this.reset(); this.go('come'); this.root.visible = true; for (const w of this.wings) w.w.visible = true; this.crumbs.length = 0;
  }
  reset() { this.shield = 0; this.cd = { burst: 2.5, dodge: 1, rush: 5, dart: 9, beam: 7, flare: 0 }; this.burst = 0; this.side = Math.random() < 0.5 ? 1 : -1; this.dg = null; this.fire = [0, 0]; this.spin = 0; this.beamK = 0; this.fly = 1; this.bank = 0; this.blind = 0; this.kick = 0; this.sonic = false; }
  go(s) { this.state = s; this.st = 0; }
  calm() { this.go('duel'); this.reset(); this.off(); }
  /* the player lost: the boss starts its present third again */
  again() { this.d.hp = HP * (1 - this.stage / 3); this.reset(); this.go('duel'); }
  end() { this.off(); if (this.root) this.root.visible = false; }
  off() { for (const m of this.beam || []) m.visible = false; this.beamK = 0; }
  health() { return this.d.hp / HP; }
  open() { return this.state === 'open'; }
  tell() { return this.intro ? 'Incoming' : this.state === 'open' ? 'Overheated: hit it now' : this.state === 'aim' ? 'About to rush' : this.state === 'charge' ? 'Charging its beam' : ['Dodges your shots', 'Rushes at you', 'Rushes and fires a beam'][this.stage]; }

  hurt(n) {
    const { fx, camera } = this.F.G; if (Math.random() < n * 0.05) fx.spark(this.p, a0.set(R(), 0.4, R()).normalize(), '#ffc27a', 5, 9); this.kick += Math.min(0.5, n * 0.012);
    const s = Math.min(2, Math.floor((1 - this.d.hp / HP) * 3)); if (s > this.stage && this.d.hp > 0) { // a third is gone: a blast throws the player off, and a set of blades breaks away
      this.stage = s; this.shield = 1.3; this.off(); this.go('duel'); this.reset(); this.shield = 1.3; this.F.earn(75, 'Goshawk damaged'); const w = this.wings[s - 1]; w.w.visible = false; fx.boom(this.p, 1.8, camera.position); fx.debris(this.p, this.v, 9, 0.9, collide, ['#e2d8c3', '#17131c']); fx.ring(this.p.clone(), UP, 26, 0.7, this.col, 1.2); this.F.sfx.boom(this.p.distanceTo(camera.position));
      const me = this.F.G.me; a0.subVectors(me.p, this.p); const L = a0.length(); if (L < 40) { a0.divideScalar(L || 1); me.v.addScaledVector(a0, 26); } this.F.note(s === 1 ? 'Now it rushes. Dodge sideways, then hit it while it is overheated.' : 'Its beam is live. Keep moving sideways until it stops.', 4.2);
    }
  }
  fall() { this.go('fall'); this.off(); this.dg = null; this.tum = V(R() * 7, R() * 3, 5); this.v.multiplyScalar(0.5).setY(6); const { fx, camera } = this.F.G; fx.boom(this.p, 2.4, camera.position); this.F.sfx.boom(20); if (!this.F.calm) this.F.G.slow = 0.6; }

  sees() { a0.subVectors(this.F.G.me.p, this.p); const L = a0.length(); const h = cast(this.p, a0.divideScalar(L || 1), L); return !h || h.t > L - 2.5; }
  /* A straight line is not always free. Then it makes for the last place on the player's own path that it can see. */
  way(out) {
    const me = this.F.G.me; if (this.blind < 0.05) return out.copy(me.p); const C = this.crumbs; if (this.lookT > 0 && this.crumb) return out.copy(this.crumb); this.lookT = 0.12; this.crumb = null;
    for (let i = C.length - 1, n = 0; i >= 0 && n < 26; i -= 1 + (n >> 2), n++) { a1.subVectors(C[i], this.p); const L = a1.length(); if (L < 3) continue; if (!cast(this.p, a1.divideScalar(L), L)) { this.crumb = C[i]; return out.copy(C[i]); } }
    const dx = me.p.x - this.p.x, dz = me.p.z - this.p.z, far = Math.hypot(dx, dz); return far > 25 ? out.set(me.p.x, Math.max(me.p.y + 60, Math.min(me.p.y + 240, this.p.y + (cast(this.p, a1.set(dx / far, 0, dz / far), 60) ? 60 : 0))), me.p.z) : out.set(me.p.x, me.p.y + 12, me.p.z); // over the roofs, then down from above
  }

  update(dt) {
    const { F, p, v, d } = this, { G } = F, { me, fx, camera, war } = G, S = STAGE[this.stage], cam = camera.position, cd = this.cd; this.t += dt; this.st += dt; this.shield -= dt; this.lookT = (this.lookT || 0) - dt; this.kick *= Math.exp(-7 * dt); if (this.state === 'gone') return;
    { const C = this.crumbs; if (C.length && C[C.length - 1].distanceTo(me.p) > 60 + me.v.length() * dt * 3) C.length = 0; const l = C[C.length - 1]; if (!l || l.distanceToSquared(me.p) > 36) { C.push(me.p.clone()); if (C.length > 260) C.shift(); } }
    if (this.took) { this.hurt(this.took); this.took = 0; } if (this.state === 'fall') return this.falling(dt);
    for (const k in cd) cd[k] -= dt; const to = a2.subVectors(me.p, p).clone(), L = to.length(); to.divideScalar(L || 1); const see = this.sees(); this.blind = see ? 0 : this.blind + dt; const away = me.v.length(), hunted = me.alive && !G.room?.foot && !G.room?.on, side = V().crossVectors(UP, to).normalize(), want = V(); let A = 95, top = 0, face = to;
    const cruel = hunted && !this.intro;

    if (this.state === 'come') { // it comes in from the bay faster than sound, passes overhead and turns
      const at = me.p.clone().addScaledVector(V(Math.sin(me.yaw), 0, Math.cos(me.yaw)), 58).setY(me.p.y + 9); a0.subVectors(at, p); const D = a0.length(); want.copy(a0).normalize().multiplyScalar(Math.min(330, D * 1.7)); A = 420; if (D < 14 || this.st > 9) { this.go('greet'); fx.ring(p.clone(), to, 18, 0.6, this.col, 1); F.sfx.far('ignite', 40, { v: 0.7, r: 0.8 }); }
      if (!this.sonic && L < 420) { this.sonic = true; F.sfx.sonic(); fx.ring(p.clone(), v, 30, 0.6, '#dcebf5', 0.8); }
    } else if (this.state === 'greet') { want.copy(me.v).multiplyScalar(0.9); if (this.st > 1.5 && (!me.ground || this.st > 7)) { this.intro = false; this.go('duel'); F.note(F.touch ? 'Goshawk. It dodges, so fire where it is going. The arrows dodge its shots.' : 'Goshawk. It dodges, so fire where it is going. Q and E dodge its shots.', 5); } }
    else if (this.state === 'duel') {
      const fast = away > 75 || L > 190 || !see, goal = this.way(V()), gap = fast ? 34 : 52 + 16 * Math.sin(this.t * 0.37);
      if (fast) { a0.subVectors(goal, p); const D = a0.length(); a0.divideScalar(D || 1); const over = see ? L - gap : Math.max(20, Math.min(L, D * 1.4)); want.copy(a0).multiplyScalar(clamp(over * 1.5, -60, 260) + (see ? 0 : Math.min(60, D))); if (see) want.add(me.v); else want.addScaledVector(a0, away); if (see) want.addScaledVector(side, Math.sin(this.t * 1.7) * 26).addScaledVector(UP, Math.sin(this.t * 1.1) * 14 + 6); A = 170 + away * 2.6; }
      else { want.copy(me.v).addScaledVector(to, clamp((L - gap) * 1.4, -46, 60)).addScaledVector(side, this.side * (30 + 8 * this.stage)); want.y += clamp((me.p.y + 7 + 9 * Math.sin(this.t * 0.6) - p.y) * 1.2, -26, 26); if (Math.random() < dt * 0.35) this.side *= -1; }
      if (cruel) this.attack(S, to, L, see, dt);
      this.watch(S, to, L, side);
    } else if (this.state === 'aim') { // the warning before the rush
      want.copy(me.v).addScaledVector(to, clamp((L - 70) * 1.2, -50, 50)); F.warn('Rush: get ready to dodge'); fx.gather(p, 2.6, this.col, 2); if (this.st > 1.05) { this.go('rush'); this.aimed = to.clone(); this.hitIt = false; F.sfx.far('boost', L, { v: 1.1, r: 0.75 }); fx.ring(p.clone(), to, 14, 0.5, this.col, 1.3); }
    } else if (this.state === 'rush') {
      const sp = 210 + away * 1.15 + 25 * this.stage, lead = a0.copy(me.p).addScaledVector(me.v, L / sp * 0.8).sub(p).normalize(); if (!me.dg && a1.copy(this.aimed).dot(to) > 0.2) this.aimed.lerp(lead, damp(2.2, dt)).normalize(); want.copy(this.aimed).multiplyScalar(sp); A = 900 + away * 4; if (L < 130) F.warn('Dodge');
      if (L < 3.4 && !this.hitIt && me.alive) { this.hitIt = true; if (F.hit(26, this.aimed, 38)) { fx.spark(me.p, this.aimed, '#ffc27a', 30, 16); F.sfx.hit(); } } // the nearest point of this step is used, so a fast pass cannot jump over the player
      else if (!this.hitIt && me.alive) { const s = v.clone().sub(me.v).multiplyScalar(dt), q = clamp(a0.subVectors(me.p, p).dot(s) / Math.max(1e-6, s.lengthSq())), miss = a0.addScaledVector(s, -q).length(); if (miss < 3.2) { this.hitIt = true; F.hit(26, this.aimed, 38); } }
      if (this.st > 0.4 && this.aimed.dot(to) < -0.2 && L > 22 || this.st > 2.4) { this.go('open'); this.long = this.hitIt ? 1.1 : 2.7; F.sfx.far('cut', L, { v: 0.8, r: 0.8 }); }
    } else if (this.state === 'charge') {
      want.copy(me.v).addScaledVector(to, clamp((L - 80) * 1.2, -40, 40)).addScaledVector(side, this.side * 8); this.spin = clamp(this.st / 1.3); fx.gather(p.clone().addScaledVector(to, 0.6), 2, this.col, 3); fx.light(p, this.col, 26 * this.spin); F.warn('Beam: keep moving sideways'); if (this.st > 1.3) { this.go('beam'); this.ray = to.clone(); F.sfx.far('ignite', L, { v: 1.2, r: 0.7 }); }
    } else if (this.state === 'beam') { want.copy(me.v).multiplyScalar(0.7).addScaledVector(to, clamp((L - 85) * 0.8, -20, 30)); this.shine(S, to, L, dt); if (this.st > 2.2) { this.off(); this.spin = 0; this.go('open'); this.long = 2.2; F.sfx.far('beam_end', L, { v: 0.9, r: 0.8 }); } }
    else if (this.state === 'open') { // spent: it drifts, vents and cannot dodge
      want.copy(me.v).multiplyScalar(0.55); want.y -= 5; A = 60; if (Math.random() < dt * 40) fx.smoke.emit(p.x + R(), p.y + 0.5 + R(), p.z + R(), v.x + R() * 3, v.y + 3, v.z + R() * 3, 1, 0.3, 1.8, 0.7, 0.68, 0.66, 0.4, 1.2); if (Math.random() < dt * 9) fx.spark(p, UP, '#ffc27a', 5, 6); if (this.st > this.long) { this.go('duel'); cd.dodge = 0.5; cd.burst = Math.max(cd.burst, 0.9); cd.flare = 0; }
    }

    // out of the way of walls and the ground
    if (this.state !== 'rush') { const sp = v.length(); if (sp > 4) { a0.copy(v).divideScalar(sp); const h = cast(p, a0, clamp(sp * 0.55, 8, 160)); if (h) { const most = Math.max(45, want.length()); want.addScaledVector(h.n, sp * 0.9).y += sp * 0.4 + 12; want.clampLength(0, most); A = Math.max(A, sp * sp / Math.max(6, h.t) * 1.1); } } const low = surface(p.x, p.z) + 7; if (p.y < low) want.y += (low - p.y) * 9 + 8; }
    if (this.dg) { const D = this.dg; D.t += dt; const u = D.t / 0.46; if (u >= 1) this.dg = null; else { want.addScaledVector(D.dir, 74 * (1 - u * 0.5)); A = Math.max(A, 620); } }
    const was = v.clone(); a0.subVectors(want, v); const need = a0.length(); v.addScaledVector(a0, Math.min(1, A * dt / Math.max(need, 1e-3), damp(this.dg ? 14 : this.state === 'rush' ? 16 : 5, dt)));
    const n = Math.min(40, Math.max(1, Math.ceil(v.length() * dt / 3))); for (let i = 0; i < n; i++) { p.addScaledVector(v, dt / n); if (collide(p, 1.3, n0)) { const into = -v.dot(n0); if (into > 0) { v.addScaledVector(n0, into * 1.15); if (into > 30) { fx.spark(p.clone().addScaledVector(n0, -1.2), n0, '#ffc27a', 16, 12); if (this.state === 'rush') { this.go('open'); this.long = 3; F.sfx.crash(L); break; } } } } }
    { a0.subVectors(me.p, p); const D = a0.length(); if (D < 2.4 && D > 0.01 && this.state !== 'rush') { a0.divideScalar(D); p.addScaledVector(a0, D - 2.4); } }
    this.acc.lerp(a0.subVectors(v, was).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 260), damp(8, dt)); void face; this.body(dt, to, L);
  }

  /* what it throws, and when */
  attack(S, to, L, see, dt) {
    const { F, cd, p } = this, { me, war, fx } = F.G; if (this.burst > 0) { this.gapT -= dt; if (this.gapT <= 0) { this.gapT = 0.15; this.burst--; if (see) { const i = this.hand = 1 - (this.hand || 0), o = this.s.J[i ? 'palmR' : 'palmL'].getWorldPosition(V()), sp = 240 + this.v.length() * 0.6, D = o.distanceTo(me.p), at = me.p.clone().addScaledVector(me.v, D / sp * (0.7 + Math.random() * 0.4)).add(a0.set(R(), R(), R()).multiplyScalar(1.5 + D * 0.018)); war.shoot(o, at.sub(o).normalize(), sp, S.dmg, '#ff2f9e', true); fx.ring(o, a0.subVectors(me.p, o), 0.7, 0.2, this.col, 1.5); this.fire[i] = 0.4; F.sfx.enemy(L); } } return; }
    if (!see || L > 330) return; this.fire[0] -= 0; const slow = this.stage > 0;
    if (slow && cd.rush < 0 && L > 24 && L < 190) { cd.rush = 8 - this.stage; cd.beam = Math.max(cd.beam, 4); this.go('aim'); F.sfx.far('gear', L, { v: 1.2, r: 0.7 }); return; }
    if (S.sweep && cd.beam < 0 && L < 230) { cd.beam = 11; cd.rush = Math.max(cd.rush, 4.5); this.go('charge'); F.sfx.far('beam_charge', L, { v: 1.2, r: 0.8 }); return; }
    if (slow && cd.dart < 0) { cd.dart = 10 - this.stage * 1.5; const s = V().crossVectors(UP, to).normalize(); for (let i = 0; i < 2 + this.stage; i++) F.dart(p.clone().addScaledVector(UP, 1), this.v.clone().multiplyScalar(0.4).addScaledVector(UP, 30).addScaledVector(s, (i - (1 + this.stage) / 2) * 36), 9); F.sfx.missile(); return; }
    if (cd.burst < 0) { cd.burst = S.gap * (0.8 + Math.random() * 0.5); this.burst = S.n; this.gapT = 0; }
  }
  /* Jumping aside: it sees bolts and missiles coming, and moves when a beam is about to reach it. */
  watch(S, to, L, side) {
    const { F, p, v, cd } = this, { war, me, fx, suit } = F.G; if (this.dg || cd.dodge > 0) return; let go = false;
    for (const b of war.bolts) { if (b.foe) continue; a0.subVectors(p, b.p); a1.subVectors(b.v, v); const sp = a1.length(), t = a0.dot(a1) / (sp * sp); if (t > 0.04 && t < 0.42 && a0.addScaledVector(a1, -t).lengthSq() < 12) { go = true; break; } }
    const near = war.missiles.some(m => m.p.distanceToSquared(p) < 2600); if (near) { go = true; if (cd.flare < 0) { cd.flare = 7; for (const m of war.missiles) if (m.target === this.d && m.p.distanceToSquared(p) < 9000) { m.target = null; m.point.copy(p).addScaledVector(v, -0.3).add(a0.set(R() * 14, -16, R() * 14)); } for (let i = 0; i < 22; i++) fx.glow.emit(p.x, p.y, p.z, v.x * 0.5 + R() * 46, v.y * 0.5 - 6 + R() * 26, v.z * 0.5 + R() * 46, 1.2 + Math.random(), 0.9, 0.2, 4, 2.4, 1.1, 1, 1.4, 9); F.sfx.far('spark', L, { v: 1 }); } }
    if (!go && (me.bc > 0.85 || me.tc > 0.9 || me.beam > 0.3 || me.big > 0.3)) { const s = suit.J.core.getWorldPosition(a0); a1.subVectors(p, s); const D = a1.length(); if (me.look && a1.divideScalar(D).dot(me.look) > 1 - 0.5 * (4 / D) ** 2 - 2e-5) go = true; }
    if (!go) return; cd.dodge = S.dodge * (0.85 + Math.random() * 0.4); let k = Math.random() < 0.5 ? 1 : -1; if (cast(p, a0.copy(side).multiplyScalar(k), 30)) k = -k; this.dg = { t: 0, s: k, dir: side.clone().multiplyScalar(k).addScaledVector(UP, R() * 0.7).normalize() }; this.side = k; F.sfx.far('boost', L, { v: 0.5, r: 1.25 });
  }
  shine(S, to, L, dt) {
    const { F, p } = this, { fx, wreck, world, me } = F.G, o = p.clone().addScaledVector(this.ray, 1); this.beamK += (1 - this.beamK) * damp(12, dt); this.spin = 1;
    const ang = this.ray.angleTo(to), turn = Math.min(1, S.sweep * dt / Math.max(ang, 1e-3)); this.ray.lerp(to, turn).normalize(); const h = cast(o, this.ray, 700), end = o.clone().addScaledVector(this.ray, h ? h.t : 700); fx.beam(o, end, this.col, this.beamK, this.beam, 0.55); fx.shake = Math.max(fx.shake, 0.12);
    const s = clamp(a0.subVectors(me.p, o).dot(this.ray), 0, h ? h.t : 700), miss = a0.copy(o).addScaledVector(this.ray, s).distanceTo(me.p); if (miss < 30) F.warn('Beam: keep moving sideways'); if (miss < 1.9 && !me.dg && me.alive) { this.burn = (this.burn || 0) + dt; if (this.burn > 0.12) { this.burn = 0; F.hit(5, this.ray, 2); } }
    if (h) { fx.spark(end, h.n, this.col, 3, 14); fx.lights[0].position.copy(end); fx.lights[0].color.copy(this.col); fx.lights[0].intensity = 160; if (h.b?.o) wreck.hurt(h.b.o, 260 * dt, end, this.ray); if (Math.random() < dt * 14 && end.y > SEA + 1) fx.decal(end, h.n, 3, 1, h.b?.o); }
  }
  falling(dt) {
    const { F, p, v } = this, { fx, camera } = F.G; v.y -= 14 * dt; v.x *= Math.exp(-0.3 * dt); v.z *= Math.exp(-0.3 * dt); p.addScaledVector(v, dt); this.q.premultiply(q0.setFromAxisAngle(a0.copy(this.tum).normalize(), this.tum.length() * dt)); this.body(dt, null, 0);
    for (let i = 0; i < 2; i++) fx.smoke.emit(p.x + R(), p.y + R(), p.z + R(), R() * 2, 1, R() * 2, 2, 0.6, 3.4, 0.09, 0.085, 0.085, 0.7, 0.8, -0.4); if (Math.random() < dt * 12) fx.spark(p, UP, '#ffb45e', 6, 9);
    const wet = surface(p.x, p.z) <= SEA + 0.01 && p.y < SEA + 1.5; if (collide(p, 1.2, n0) || wet || this.st > 9) { fx.boom(p, 4.2, camera.position); fx.debris(p, V(0, 5, 0), 26, 1.3, collide, ['#e2d8c3', '#17131c', '#3a3540']); if (wet) F.splash(p, 6); else fx.decal(p.clone().addScaledVector(n0, -1.1), n0, 12); F.G.world.boom(p, 8); F.sfx.boom(p.distanceTo(camera.position)); this.root.visible = false; this.go('gone'); F.win(); }
  }

  /* The body leans into what it does, the same way as the player's suit. */
  body(dt, to, L) {
    const { F, s, v, p } = this, { G } = F, st = this.state, sp = v.length(), dead = st === 'fall'; this.fly += ((dead ? 0.2 : smooth(26, 80, sp)) - this.fly) * damp(4, dt); const f = this.fly; let look = to || V(0, 0, 1); if (st === 'beam') look = this.ray; const hf = V(look.x, 0, look.z).normalize(), vd = sp > 4 ? v.clone().divideScalar(sp) : hf.clone(), right = V(-hf.z, 0, hf.x), side = this.acc.dot(right); this.bank += (clamp(Math.atan2(side, 30), -1.3, 1.3) - this.bank) * damp(7, dt);
    if (!dead) { const head = V(this.acc.x, 0, this.acc.z).multiplyScalar(0.009).clampLength(0, 0.55); head.y = 1; head.normalize().lerp(vd, f * 0.94).normalize(); const belly = hf.clone().multiplyScalar(1 - f).addScaledVector(V(0, -1, 0), f); if (Math.abs(vd.y) > 0.7) belly.addScaledVector(hf, f * Math.sign(vd.y) * 0.9 * (Math.abs(vd.y) - 0.7) * 4); belly.addScaledVector(head, -belly.dot(head)).normalize(); mtx.makeBasis(V().crossVectors(head, belly), head, belly); q0.setFromRotationMatrix(mtx).premultiply(q1.setFromAxisAngle(head, this.bank * f)); this.q.slerp(q0, damp(this.dg ? 6 : 11, dt)); }
    s.root.quaternion.copy(this.q); if (this.dg) s.root.quaternion.premultiply(q1.setFromAxisAngle(f > 0.4 ? vd : hf, this.dg.s * 6.283 * smooth(0, 1, this.dg.t / 0.46))); if (st === 'open') s.root.quaternion.premultiply(q1.setFromAxisAngle(right, 0.35 * Math.sin(Math.min(1, this.st * 2) * 1.57)));
    s.root.position.copy(p).addScaledVector(a0.set(0, 1, 0).applyQuaternion(s.root.quaternion), -1.05 * SIZE);
    const strike = st === 'aim' || st === 'rush' || st === 'charge' || st === 'beam'; this.spread(st === 'open' ? 0.75 : strike ? 1 : 0.22 * (1 - f) + 0.1, dt); for (const i of [0, 1]) this.fire[i] = Math.max(0, this.fire[i] - dt);
    const inv = q1.copy(this.q).invert(), push = this.acc.clone().addScaledVector(UP, 16).normalize().negate(), thr = dead ? 0 : st === 'open' ? 0.25 + 0.2 * Math.random() : clamp(0.45 + this.acc.length() / 130 + sp / 420, 0.4, 1.35);
    s.pose(dt, { t: this.t, fly: f, ground: false, run: 0, thrust: st === 'rush' ? 1.35 : thr, bank: this.bank, aim: G.me.p, arms: [this.fire[0] > 0 ? 1 : 0, this.fire[1] > 0 ? 1 : 0], beam: st === 'beam' ? 1 : 0, brake: false, ctl: this.acc.clone().multiplyScalar(0.012).clampLength(0, 1).applyQuaternion(inv), push, yaw: 0, roll: 0, vel: v, crouch: 0, sway: this.acc.clone().multiplyScalar(0.5).applyQuaternion(inv), takeoff: 0, rise: 0, palms: null, boots: 0, spin: strike ? Math.max(this.spin, st === 'aim' ? clamp(this.st) * 0.8 : 0) : 0, lotus: 0, open: 0, drop: dead ? 0.9 : 0, hop: 0, prep: 0, see: 0, idle: null, face: Math.atan2(hf.x, hf.z), kick: Math.min(0.9, this.kick), slide: false, brace: 0, recoil: this.fire.map(x => x > 0.3 ? 1 : 0), kneel: 0, since: 0, dir: ZF, pull: 0 });
    if (st !== 'beam') this.spin = Math.max(0, this.spin - dt * 2); s.detail(G.camera.position.distanceTo(p) < 5); s.root.updateMatrixWorld(true);
    if (this.F.on && !dead && sp > 60) { // a thread of light behind it, so it can be followed by eye
      const fx = G.fx, n = Math.min(10, Math.ceil(sp * dt / 2.2)); for (const k of ['soleL', 'soleR']) { s.J[k].getWorldPosition(a0); for (let i = 0; i < n; i++) { const u = i / n * dt; fx.glow.emit(a0.x - v.x * u, a0.y - v.y * u, a0.z - v.z * u, v.x * 0.03, v.y * 0.03, v.z * 0.03, 0.42, 0.34, 0.04, this.col.r * 2.2, this.col.g * 2.2 + 0.12, this.col.b * 2.2 + 0.1, 0.55, 0); } } }
    void L;
  }
}
const ZF = V(0, 0, 1);
