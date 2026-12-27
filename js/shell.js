import * as THREE from 'three';
import { haze } from './sky.js';
import { SEA, surface } from './city.js';
import { Suit } from './suit.js';
import { clamp, damp, lerp, smooth } from './util.js';

/* The empty suit on its own. Called from outside, it flies to the player, lands with its back to him and opens down the
   back; he steps in and it folds shut round him. It is the worn suit's own body, lifted out of suit.root for a while,
   so it costs nothing extra to draw. The doors are cut out of the armour while the suit is still in the air. */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TURN = 2.0, SIDES = [['R', 1], ['L', -1]];
const STILL = { t: 1, fly: 0, ground: true, run: 0, thrust: 0, bank: 0, aim: null, arms: [0, 0], beam: 0 };
const LINING = haze(new THREE.MeshStandardMaterial({ color: '#4a5256', roughness: 0.6, metalness: 0.35, emissive: '#10171a', side: THREE.BackSide }), 'plain');

/* Cuts a surface along a plane. Triangles that cross it are divided, so the edge of a door is clean.
   A soup is a flat list of corners with every attribute side by side; the first three numbers are the position. */
const LOT = 1500; // triangles between two rests
export function* soup(geo) {
  const names = ['position', ...Object.keys(geo.attributes).filter(n => n !== 'position')], at = names.map(n => geo.attributes[n]), size = at.map(a => a.itemSize), step = size.reduce((a, b) => a + b), I = geo.index?.array, n = I ? I.length : at[0].count, d = new Float32Array(n * step); let base = 0;
  for (const a of at) { const A = a.array, w = a.itemSize, k = a.normalized ? 1 / ({ Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 }[A.constructor.name] || 1) : 1; for (let i = 0; i < n; i++) { const v = (I ? I[i] : i) * w, o = i * step + base; for (let c = 0; c < w; c++) d[o + c] = A[v + c] * k; if (i % (LOT * 6) === 0) yield; } base += w; }
  return { names, size, step, d };
}
export function* split(s, P) {
  const { step, d } = s, tri = step * 3, n = d.length / tri, side = new Uint8Array(n); let na = 0, nb = 0; const at = i => P.x * d[i] + P.y * d[i + 1] + P.z * d[i + 2] + P.w;
  for (let t = 0; t < n; t++) { let up = 0; for (let e = 0; e < 3; e++) if (at(t * tri + e * step) >= 0) up++; side[t] = up; na += [0, 1, 2, 1][up]; nb += [1, 2, 1, 0][up]; if (t % (LOT * 4) === 0) yield; }
  const A = { d: new Float32Array(na * tri), o: 0 }, B = { d: new Float32Array(nb * tri), o: 0 }, put = (T, i) => { for (let c = 0; c < step; c++) T.d[T.o++] = d[i + c]; }, mix = (T, i, j, k) => { for (let c = 0; c < step; c++) T.d[T.o++] = d[i + c] + (d[j + c] - d[i + c]) * k; }, h = [0, 0, 0];
  for (let q = 0; q < n; q++) {
    if (q % LOT === 0) yield; const t = q * tri, up = side[q]; if (up === 3 || !up) { const T = up ? A : B; T.d.set(d.subarray(t, t + tri), T.o); T.o += tri; continue; } for (let e = 0; e < 3; e++) h[e] = at(t + e * step);
    let a = 0; while ((h[a] >= 0) !== (up === 1)) a++; const b = (a + 1) % 3, c = (a + 2) % 3, ia = t + a * step, ib = t + b * step, ic = t + c * step, kb = h[a] / (h[a] - h[b]), kc = h[a] / (h[a] - h[c]), one = up === 1 ? A : B, two = up === 1 ? B : A;
    put(one, ia); mix(one, ia, ib, kb); mix(one, ia, ic, kc); mix(two, ia, ib, kb); put(two, ib); put(two, ic); mix(two, ia, ib, kb); put(two, ic); mix(two, ia, ic, kc);
  }
  return [A, B].map(T => ({ ...s, d: T.d }));
}
export function solid(s) { const g = new THREE.BufferGeometry(), b = new THREE.InterleavedBuffer(s.d, s.step); let o = 0; s.names.forEach((n, i) => { g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, s.size[i], o)); o += s.size[i]; }); g.computeBoundingSphere(); return g; }

export class Shell {
  constructor(P) { this.P = P; this.I = P.I; this.state = null; this.root = new THREE.Group(); this.at = V(); this.cam = 0; }
  get on() { return !!this.state; }

  /* ---------- coming ---------- */
  /* A free place about three metres away, in front of the player if possible, and a clear way down to it. */
  spot() {
    const { me, G } = this.I, o = me.p.clone(), dir = a => V(Math.sin(me.yaw + a), 0, Math.cos(me.yaw + a)); let best = null;
    for (const r of [3.3, 2.4]) { for (const a of [-0.5, 0.5, -0.9, 0, 0.9, 1.5, -1.5, 2.3, -2.3, 3.14]) { const d = dir(a), w = G.cast(o, d, r + 1); if (w && w.t < r + 0.9) continue; const p = o.clone().addScaledVector(d, r), f = G.cast(p, V(0, -1, 0), 6), y = Math.max(surface(p.x, p.z), f?.b ? p.y - f.t : -99); if (y < SEA + 0.1 || Math.abs(o.y - 1 - y) > 0.45) continue; best = { p: p.setY(y), d }; break; } if (best) break; }
    if (!best) return null; const c = best.p.clone().setY(best.p.y + 1.3); let way = null, far = 0;
    for (const e of [0.42, 0.8, 0.2, 1.2, 1.5]) { for (const a of [0.25, -0.25, 0.7, -0.7, 1.3, -1.3, 2.2, -2.2, 3.1]) { const d = dir(a).multiplyScalar(Math.cos(e)).setY(Math.sin(e)), w = G.cast(c, d, 420), t = w ? w.t - 3 : 420; if (t > far) { far = t; way = d; } if (far > 200) break; } if (far > 200) break; }
    return { ...best, way: way || UP.clone(), far: Math.max(far, 12) };
  }
  start() {
    const { suit, sfx, G } = this.I, P = this.P, was = this.state === 'wait' ? this.at.clone() : null, s = this.spot(); if (!s) return this.save(); this.yaw = Math.atan2(s.d.x, s.d.z); this.t = 0; this.state = 'fly'; this.open = 0; this.at.copy(s.p); const L = s.far;
    if (was) { this.path = new THREE.CubicBezierCurve3(was, was.clone().setY(was.y + 26), s.p.clone().addScaledVector(s.way, 14).setY(s.p.y + 16), s.p.clone()); this.time = 3; } else { this.path = new THREE.CubicBezierCurve3(s.p.clone().addScaledVector(s.way, L), s.p.clone().addScaledVector(s.way, L * 0.35), s.p.clone().addScaledVector(s.way, 3).setY(s.p.y + 5), s.p.clone()); this.time = clamp(L / 95, 2.5, 4.2); }
    this.take(); this.old = null; sfx.ignite?.(); if (!was) sfx.boost?.(); this.fly(0); void suit; void P; void G;
  }
  /* Lifts the suit's body out of the player, and gets the doors ready, one part for each picture. */
  take() { const s = this.I.suit, P = this.P; this.root.add(s.body); s.body.visible = true; this.I.scene.add(this.root); this.ready(); }
  /* Cuts the doors a few milliseconds at a time. It starts as soon as he is outside on foot, so calling never holds up the picture. */
  ready(ms = 0) { const s = this.I.suit; this.J = this.P.suitJ; if (this.cutOf !== this.J) { this.drop(); this.cutOf = this.J; this.todo = s.lods.slice(); this.doors = []; this.parts = []; this.hinge = new Map(); this.names = new Map(Object.entries(this.J).map(([k, o]) => [o, k])); this.job = this.work(); } const end = performance.now() + ms; while (this.job && performance.now() < end) if (this.job.next().done) this.job = null; return !this.job; }
  *work() { while (this.todo.length) { yield* this.cut(this.todo.shift()); yield; } }
  pose(dt, q, arms = 0) { const s = this.I.suit, keep = [s.J, s.stride]; s.J = this.J; Suit.prototype.pose.call(s, dt, q); this.P.stance(this.J, arms); [s.J, s.stride] = keep; s.wash.intensity = 0; }
  fly(dt) {
    const { sfx, G, me } = this.I; this.t += dt; const u = clamp(this.t / this.time), e = 1 - (1 - u) ** 2.3, p = this.path.getPoint(e), v = this.path.getTangent(Math.min(0.999, e)), f = 1 - smooth(0.42, 0.74, u), fw = V(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    // flying head first, then swinging upright to come down on the boots
    const head = UP.clone().lerp(v, f * 0.95).normalize(), belly = fw.clone().multiplyScalar(1 - f).addScaledVector(V(0, -1, 0), f); belly.addScaledVector(head, -belly.dot(head)).normalize(); const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(head, belly), head, belly)); dt ? this.root.quaternion.slerp(q, damp(9, dt)) : this.root.quaternion.copy(q); this.root.position.copy(p);
    this.pose(dt || 0.03, { ...STILL, t: G.t, fly: f, ground: u > 0.97, thrust: lerp(0.75, 1.1, f) * (1 - smooth(0.95, 1, u)), crouch: 0 }); if (f < 0.6 && this.t % 0.06 < dt && G.fx && p.y - this.at.y < 7) for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28; G.fx.smoke.emit(this.at.x + Math.cos(a) * 0.5, this.at.y + 0.12, this.at.z + Math.sin(a) * 0.5, Math.cos(a) * 6, 0.35, Math.sin(a) * 6, 1.1, 0.3, 1.8, 0.55, 0.52, 0.48, 0.14, 2); }
    if (u < 1) return; this.root.quaternion.setFromAxisAngle(UP, this.yaw); this.state = 'open'; this.t = 0; sfx.land(0.25); G.fx?.ring(this.at.clone().setY(this.at.y + 0.08), UP, 3, 0.5, this.I.suit.glowCol, 0.4); void me;
  }

  /* ---------- the doors ---------- */
  *cut([m, geo]) {
    let o = m.parent; const rel = new THREE.Matrix4(); if (m.userData.shut) return; while (o && !this.names.has(o)) { o.updateMatrix(); rel.premultiply(o.matrix); o = o.parent; } if (!o) return; let j = this.names.get(o); if (/^(sole|palm|tip|core)/.test(j)) return; if (/^(cap|wr|fing)/.test(j)) return;
    const local = (x, y, z, w) => { const a = new THREE.Vector4(x, y, z, w).applyMatrix4(rel.clone().transpose()); return a; }, side = j.endsWith('R') ? 1 : j.endsWith('L') ? -1 : 0, z0 = j.startsWith('an') ? -0.01 : j === 'chest' ? -0.015 : 0, [front, back] = yield* split(yield* soup(geo), local(0, 0, 1, -z0)); if (!back.d.length) return;
    const add = (s, par, off) => { if (!s.d.length) return; const g = solid(s); this.parts.push(g); for (const mat of m.material.transparent ? [m.material] : [m.material, LINING]) { const q = new THREE.Mesh(g, mat); q.matrixAutoUpdate = false; q.matrix.copy(rel); if (off) q.matrix.premultiply(off); q.castShadow = mat !== LINING; q.receiveShadow = true; q.visible = true; par.add(q); } };
    const key = m.uuid, hold = this.hinge; void key; const group = (id, x, y, z, set) => { let h = hold.get(id); if (!h) { h = new THREE.Group(); h.position.set(x, y, z); h.visible = false; h.userData = { set, home: h.position.clone() }; o.add(h); hold.set(id, h); this.doors.push(h); } return h; };
    const R = this.I.suit.rig, wide = { chest: 0.19, hips: 0.16, hp: 0.075, kn: 0.062, sh: 0.055, el: 0.055 }, part = j.slice(0, 2), y = { hips: 0.35, chest: 0.62, neck: 0.85, head: 0.9, hp: 0.25, kn: 0.12, an: 0, sh: 0.62, el: 0.5 }, when = y[j] ?? y[part] ?? 0.5, off = h => new THREE.Matrix4().makeTranslation(-h.userData.home.x, -h.userData.home.y, -h.userData.home.z);
    const f = group(j + 'front', 0, 0, 0, () => {}); add(front, f); (this.shut ||= []).push(m); m.userData.shut = true;
    if (!f.userData.lamps) { // thin lights inside, to show the way in
      f.userData.lamps = true; const bar = (w, h, x, y0, z) => { const g = new THREE.BoxGeometry(w, h, 0.004); this.parts.push(g); const q = new THREE.Mesh(g, this.I.suit.mats.glow); q.position.set(x, y0, z); f.add(q); };
      if (j === 'chest') { for (const e of [-1, 1]) bar(0.007, 0.26, e * 0.07, 0.17, 0.085); bar(0.1, 0.007, 0, 0.3, 0.085); } if (j === 'hips') bar(0.12, 0.007, 0, 0.06, 0.07); if (part === 'hp' || part === 'kn') bar(0.007, 0.24, 0, -0.22, 0.035); if (j === 'head') bar(0.07, 0.006, 0, 0.09, 0.07);
    }
    if (j === 'chest' || j === 'hips') { const [r, l] = yield* split(back, local(1, 0, 0, 0)); for (const [s, q] of [[1, r], [-1, l]]) { const h = group(j + s, s * wide[j], 0, z0, (g, k) => { g.rotation.set(0, -s * TURN * k, s * 0.1 * k); g.position.copy(g.userData.home); g.position.x += s * 0.05 * k; }); h.userData.when = when; add(q, h, off(h)); } }
    else if (j === 'head' || j === 'neck') { const h = group(j + 'back', 0, j === 'head' ? 0.2 : 0.05, z0, (g, k) => { g.rotation.set((j === 'head' ? 1.5 : 0.5) * k, 0, 0); g.position.copy(g.userData.home); g.position.y += 0.03 * k; if (j === 'neck') g.position.z -= 0.09 * k; }); h.userData.when = when; add(back, h, off(h)); }
    else if (part === 'an') { const h = group(j + 'back', 0, -R.sole + 0.01, z0, (g, k) => { g.rotation.set(-1.15 * k, 0, 0); g.position.copy(g.userData.home); g.position.z -= 0.04 * k; }); h.userData.when = when; add(back, h, off(h)); }
    else { const h = group(j + 'back', side * wide[part], 0, z0, (g, k) => { g.rotation.set(0, -side * TURN * 0.95 * k, 0); g.position.copy(g.userData.home); g.position.x += side * 0.025 * k; }); h.userData.when = when; add(back, h, off(h)); }
  }
  /* k: 0 shut, 1 open. The spine opens first and the limbs follow; shutting runs from the boots up, the helmet last. */
  doorsAt(T, closing) { let all = true; const on = !!(T > 0 || closing); if (on !== this.apart) { this.apart = on; for (const m of this.shut || []) m.visible = !on; for (const h of this.doors) h.visible = on; } for (const h of this.doors) { const w = h.userData.when; if (w === undefined) continue; const k = closing ? 1 - smooth(w * 0.85, w * 0.85 + 0.42, T) : smooth((0.9 - w) * 0.55, (0.9 - w) * 0.55 + 0.7, T), old = h.userData.k ?? 0; h.userData.set(h, k); h.userData.k = k; if (closing && T < 9 && k === 0 && old > 0) { this.I.sfx.plate(); } if (k > 0) all = false; } return all; }

  /* ---------- every frame ---------- */
  tick(dt) {
    const { me, sfx, G, suit } = this.I, P = this.P, t = this.t; if (!this.state) return; if (P.suitJ !== this.J) { this.dismiss(); return; } this.ready(4);
    if (this.state === 'fly') return this.fly(dt); this.t += dt; const F = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)); 
    if (this.state !== 'catch') { this.root.position.copy(this.at); this.pose(dt, { ...STILL, t: G.t, crouch: this.state === 'open' ? 0.9 * Math.exp(-this.t * 5) : 0 }, this.state === 'open' ? smooth(0.1, 0.9, this.t) : 1); }
    if (this.state === 'open') { if (this.job && this.t > 0.4) { this.t = 0.4; return; } if (t < 0.45 && this.t >= 0.45) { sfx.gear(); this.light = 1; } this.doorsAt(Math.max(0, this.t - 0.45)); if (this.t > 1.75) { this.state = 'wait'; sfx.lock(); } }
    else if (this.state === 'wait') this.doorsAt(9);
    else if (this.state === 'enter') this.enter(dt, F); else if (this.state === 'leave') this.leave(dt, F); else if (this.state === 'catch') this.catch(dt);
    void suit; void me;
  }
  get near() { return this.state === 'wait' && Math.hypot(this.I.me.p.x - this.at.x, this.I.me.p.z - this.at.z) < 2.3 && Math.abs(this.I.me.p.y - 1 - this.at.y) < 1.2; }
  get tip() { const m = this.I.me; return this.state === 'fly' || this.state === 'open' ? 'The suit is coming' : this.near ? 'Step into the suit' : this.state === 'wait' ? Math.hypot(m.p.x - this.at.x, m.p.z - this.at.z) > 12 ? 'Call the suit over here' : 'Walk up to the suit' : ''; }
  use() { if (this.near) return this.step(); if (this.state === 'wait' && Math.hypot(this.I.me.p.x - this.at.x, this.I.me.p.z - this.at.z) > 12) { this.shutNow(); this.start(); } }
  /* He walks round to the open back, steps up into the boots, and it closes. */
  step() {
    const { me } = this.I, F = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)), S = V(F.z, 0, -F.x), a = this.at, d = me.p.clone().sub(a), z = d.dot(F), s = d.dot(S) < 0 ? -1 : 1, w = (x, q) => a.clone().addScaledVector(S, s * x).addScaledVector(F, q); this.state = 'enter'; this.t = 0; this.I.frozen = true;
    this.walk = [me.p.clone()]; if (z > 0.45) this.walk.push(w(1.45, 0.5)); if (z > -0.6) this.walk.push(w(1.45, -0.75)); this.walk.push(w(0, -1.25)); this.leg = 0; this.from = null; this.shutT = -1; this.yaw0 = me.yaw;
  }
  enter(dt, F) {
    const { me, sfx } = this.I, P = this.P, to = this.walk[this.leg + 1]; this.doorsAt(9); me.pitch = lerp(me.pitch, -0.12, damp(3, dt)); let dy = this.yaw - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); me.yaw += dy * damp(3.5, dt);
    if (to) { const d = to.clone().sub(this.from ||= this.walk[this.leg].clone()).setY(0), L = d.length(), q = Math.min(L, 2.1 * dt); if (L > 0.03) { d.divideScalar(L); this.from.addScaledVector(d, q); me.v.set(d.x * 2.1, 0, d.z * 2.1); } if (L <= 0.05) this.leg++; me.p.set(this.from.x, this.at.y + 1, this.from.z); me.ground = true; this.in = 0; return; }
    this.in += dt; const e = smooth(0, 0.8, this.in), z = lerp(-1.25, 0, e); me.v.set(0, 0, 0).addScaledVector(F, this.in < 0.62 ? 1.5 : 0); me.p.copy(this.at).addScaledVector(F, z); me.p.y = this.at.y + 1; me.ground = true; if (this.in > 0.3) me.face = this.yaw; P.lift = this.rise * smooth(0.3, 0.75, this.in); P.hold = smooth(0.35, 0.95, this.in);
    const T = this.in - 1.0; if (T < 0) return; if (this.shutT < 0) { this.shutT = 0; sfx.gear(); } this.shutT = T; P.press(smooth(0, 0.35, T)); if (this.doorsAt(T, true)) this.done();
  }
  /* The other way round: he stands outside in the suit, it opens at the back and he steps out. The suit stays there, open.
     First he comes to a stop, turns so that there is room behind him, and holds his arms out. */
  exit() {
    const { me, note, suit, sfx } = this.I, P = this.P; if (this.on || !me.alive) return; if (!me.ground) { note('Land first, then step out of the suit.', 2.2); return; } if (me.hero || me.tk || me.lp || me.jp) return;
    const yaw = this.room(); if (yaw === null) { note('There is no room to step out here.', 2.2); return; }
    P.end(); P.suitJ = suit.J; this.state = 'brace'; this.t = 0; this.yaw = yaw; this.turn = me.face; this.spin = false; this.I.frozen = true; this.have = false; const job = this.asked = P.ready(); job.then(() => { if (this.asked === job) this.have = true; }, () => { if (this.asked === job && this.state === 'brace') { this.dismiss(); note('The suit did not open. Try once more.', 2.5); } });
    suit.pose = (dt, q) => { Suit.prototype.pose.call(suit, dt, q); P.stance(suit.J, smooth(0.05, 0.6, this.t)); }; sfx.settle();
  }
  /* A way to face that leaves two free metres of level ground behind him. */
  room() {
    const { me, G } = this.I, o = me.p;
    for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.14]) { const y = me.face + a, d = V(-Math.sin(y), 0, -Math.cos(y)); let ok = true; for (const h of [0.5, -0.55]) { const w = G.cast(o.clone().setY(o.y + h), d, 2.5); if (w && w.t < 2.3) ok = false; } for (const r of [0.8, 1.7]) { if (!ok) break; const p = o.clone().addScaledVector(d, r), f = G.cast(p, V(0, -1, 0), 6), g = Math.max(surface(p.x, p.z), f?.b ? p.y - f.t : -99); if (g < SEA + 0.1 || Math.abs(o.y - 1 - g) > 0.35) ok = false; } if (ok) return y; }
    return null;
  }
  brace(dt) {
    const { me, sfx, suit } = this.I, P = this.P; if (!me.alive || suit.J !== P.suitJ) { this.dismiss(); return; } this.t += dt; this.ready(4); let d = this.yaw - this.turn; d = Math.atan2(Math.sin(d), Math.cos(d)); this.turn += d * damp(7, dt); me.face = this.turn; if (Math.abs(d) > 0.1) this.spin = true; if (this.spin) { let c = this.yaw - me.yaw; c = Math.atan2(Math.sin(c), Math.cos(c)); me.yaw += c * damp(7, dt); } me.v.x *= 1 - damp(9, dt); me.v.z *= 1 - damp(9, dt);
    if (this.t < 0.6 || !this.have || !me.ground || Math.abs(d) > 0.03 || Math.hypot(me.v.x, me.v.z) > 0.15) { if (this.t > 12) this.dismiss(); return; }
    me.v.set(0, 0, 0); me.face = this.yaw; this.at.copy(me.p).setY(me.p.y - 1); delete suit.pose; P.out(); P.lift = this.rise; P.hold = 1; P.press(1); this.root.position.copy(this.at); this.root.quaternion.setFromAxisAngle(UP, this.yaw); this.take(); this.state = 'leave'; this.t = 0; sfx.gear();
  }
  leave(dt, F) {
    const { me, sfx } = this.I, P = this.P; if (this.job && this.t > 0.2) this.t = 0.2; this.doorsAt(Math.max(0, this.t - 0.2)); let dy = this.yaw - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); me.yaw += dy * damp(3.5, dt); me.pitch = lerp(me.pitch, -0.1, damp(3, dt));
    const u = this.t - 1.35, k = clamp(u / 1.5), z = 1.7 * smooth(0, 1, k); P.press(1 - smooth(0.9, 1.35, this.t)); P.hold = 1 - smooth(0, 0.6, u); P.lift = this.rise * (1 - smooth(0.25, 0.75, u)); me.p.copy(this.at).addScaledVector(F, -z); me.p.y = this.at.y + 1; me.face = this.yaw; me.ground = true; me.v.set(0, 0, 0).addScaledVector(F, u > 0 && k < 1 ? -6.8 * k * (1 - k) : 0);
    if (u < 1.55) return; P.hold = P.lift = 0; P.p.loose(); this.I.frozen = false; this.state = 'wait'; sfx.lock(); this.I.note('The suit waits for you here.', 2.6);
  }
  get rise() { return this.I.suit.hipY - this.P.p.hipY; }
  done(air) {
    const { me, sfx, suit, G } = this.I, P = this.P; this.shutNow(); this.home(); P.p.loose(); P.in(); me.en = 1; me.sp = 0; if (!air) { me.p.copy(this.at).setY(this.at.y + 1); me.v.set(0, 0, 0); me.yaw = me.face = this.yaw; P.settle(); } this.I.frozen = false; this.state = null; sfx.ring?.(); sfx.settle(); G.fx?.light(me.p, suit.glowCol, 2.5); this.I.note('The suit is on.', 1.6);
  }
  /* Falling: it comes in from behind, already open, and closes on him in the air. */
  save() { if (this.state === 'catch') return; if (!this.state) { this.at.copy(this.I.me.p); } else this.shutNow(); this.state = 'catch'; this.t = 0; this.yaw = this.I.me.face; this.take(); this.ready(400); this.I.sfx.ignite?.(); this.I.sfx.boost?.(); }
  catch(dt) {
    const { me, sfx, suit, G } = this.I, P = this.P, e = smooth(0, 0.75, this.t), F = V(Math.sin(me.face), 0, Math.cos(me.face)), T = this.t - 0.72; this.root.quaternion.copy(suit.root.quaternion); this.root.position.copy(suit.root.position).addScaledVector(F, -26 * (1 - e) ** 1.4).addScaledVector(UP, 7 * (1 - e)); if (!me.ground) me.fall = 0.2; P.lift = this.rise * e; P.hold = e; this.pose(dt, { ...STILL, t: G.t, ground: false, thrust: 1.1 * (1 - e * 0.5) }, 1); if (T > 0) P.press(smooth(0, 0.2, T)); if (!this.doorsAt(T > 0 ? T * 1.7 : 9, T > 0)) return;
    this.done(true); if (me.ground) return; me.fall = me.hop = 0; me.up = 0.6; sfx.ignite?.();
  }
  /* A closer look over his shoulder while he steps in. */
  look(dt) {
    const { camera: cam, G, save, me } = this.I; this.cam = clamp(this.cam + (this.state === 'enter' || this.state === 'leave' ? dt / 0.9 : -dt / 0.8)); if (this.cam <= 0 || save.view) return; const e = smooth(0, 1, this.cam), F = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)), S = V(F.z, 0, -F.x), c = this.at.clone().setY(this.at.y + 1.15), d = F.clone().multiplyScalar(-3.1).addScaledVector(S, -1.75).add(V(0, 0.75, 0)), L = d.length(); d.divideScalar(L); const w = G.cast(c, d, L + 0.4), p = c.clone().addScaledVector(d, w ? Math.max(1, w.t - 0.4) : L);
    cam.position.lerp(p, e); cam.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p, c, UP)), e); cam.fov = lerp(60, 50, e); cam.near = 0.15; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); void me;
  }

  /* ---------- leaving ---------- */
  shutNow() { if (this.doors) { this.doorsAt(9, true); this.apart = true; this.doorsAt(0); } }
  /* Gives the body back to the player's own group. */
  home() { const s = this.I.suit; s.root.add(s.body); this.root.removeFromParent(); }
  drop() { this.parts?.forEach(g => g.dispose()); this.doors?.forEach(h => h.removeFromParent()); this.shut?.forEach(m => { m.visible = true; m.userData.shut = false; }); this.parts = this.doors = this.shut = null; this.cutOf = null; this.apart = false; }
  /* Sent away, for a new game or when he goes back into the tower. */
  dismiss() { this.cam = 0; if (!this.state) return; if (/enter|leave|brace/.test(this.state)) this.I.frozen = false; if (this.state === 'brace') delete this.I.suit.pose; this.state = this.asked = null; this.shutNow(); this.home(); this.drop(); this.I.suit.body.visible = !this.P.on; this.P.hold = this.P.lift = 0; this.P.p?.loose(); }
}
