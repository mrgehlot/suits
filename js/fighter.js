/* The people and computer pilots in a battle. Fighter holds one pilot's numbers and what others hear about them; Body is the
   suit that is seen, for everyone but the player; pilot() flies a computer opponent. battle.js runs the match. */
import * as THREE from 'three';
import { clamp, damp, smooth, lerp } from './util.js';
import { cast, collide, surface, inside, SEA } from './city.js';
import { U } from './sky.js';
import { Suit, SUITS, FINISH, loadSheets } from './suit.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const R = () => Math.random() - 0.5, a0 = V(), a1 = V(), a2 = V(), n0 = V(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), mtx = new THREE.Matrix4(), ZF = V(0, 0, 1);
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, num = (v, a, b, or = a) => Number.isFinite(v) ? clamp(v, a, b) : or, hex = (v, or) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : or;
export const cleanName = s => String(s ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 14);

/* What a suit looks like, from this player's choice or from another device. */
export function look(c) { const id = SUITS[c?.id] ? c.id : 'heron', S = SUITS[id]; return { id, main: hex(c?.main, S.main), second: hex(c?.second, S.second), glow: hex(c?.glow, S.glow), finish: FINISH[c?.finish] ? c.finish : S.finish, wear: [0, 1, 2].includes(c?.wear) ? c.wear : S.wear ?? 1 }; }
const key = l => [l.id, l.main, l.second, l.glow, l.finish, l.wear].join();

export class Fighter {
  constructor(id, name, o = {}) {
    Object.assign(this, { id, name, team: null, bot: false, mine: false, look: look(o.look), life: 1, hp: 100, max: 100, alive: true, p: V(), v: V(), q: new THREE.Quaternion(), aim: V(0, 0, 1), fly: 0, ground: false, thrust: 0.4, brake: false, beam: 0, big: 0, bc: 0, tc: 0, shots: [0, 0, 0], safe: 0, dodging: false, round: '', deaths: 0, by: {}, led: {}, felt: {}, snaps: [], fire: [0, 0], far: 0, seen: false, unseen: 9, shownBy: {}, u: [], uSeen: null, uN: 0, help: {}, shownHelp: {}, dealt: 0, hurt: {}, guard: 0, power: 0, puff: 0 }, o); this.look = look(o.look); this.max = SUITS[this.look.id].armour;
  }
  clear(round) { this.round = round; this.deaths = 0; this.by = {}; this.shownBy = {}; this.led = {}; this.felt = {}; this.u = []; this.uN = 0; this.help = {}; this.shownHelp = {}; this.dealt = 0; this.hurt = {}; this.guard = this.power = 0; }
  /* everything others need, in short names */
  pack() {
    return { i: this.id, n: this.name, c: Object.values(this.look), l: this.life, h: r2(this.hp), x: this.max, p: this.p.toArray().map(r2), v: this.v.toArray().map(r2), q: this.q.toArray().map(r3), a: this.aim.toArray().map(r2), f: r2(this.fly), t: r2(this.thrust), b: [this.beam, this.big, this.bc, this.tc].map(r2),
      k: (this.ground ? 1 : 0) | (this.alive ? 2 : 0) | (this.brake ? 4 : 0) | (this.dodging ? 8 : 0) | (this.safe > 0 ? 16 : 0) | (this.guard > 0 ? 32 : 0) | (this.power > 0 ? 64 : 0), s: this.shots, d: this.led, r: this.round, m: this.deaths, w: this.by, e: this.help, g: Math.round(this.dealt), u: this.u }; // e: who helped against this pilot, g: damage done, u: the last supplies taken, numbered
  }
  /* the same, from another device: numbers are held to what is possible */
  hear(o, sent) {
    if (!o || typeof o !== 'object') return; const v3 = (a, m) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? V(...a.map(x => clamp(x, -m, m))) : null, p = v3(o.p, 4e4), v = v3(o.v, 500), a = v3(o.a, 6e4), q = Array.isArray(o.q) && o.q.length === 4 && o.q.every(Number.isFinite) ? new THREE.Quaternion(...o.q).normalize() : null; if (!p || !v || !a || !q || !(q.lengthSq() > 0.5)) return;
    const [id, main, second, glow, finish, wear] = Array.isArray(o.c) ? o.c : []; this.look = look({ id, main, second, glow, finish, wear }); this.name = cleanName(o.n) || 'Player'; this.max = SUITS[this.look.id].armour; this.hp = num(o.h, 0, this.max); const life = num(o.l, 1, 1e6) | 0, k = o.k | 0; this.alive = !!(k & 2); this.safe = k & 16 ? 1 : 0; this.dodging = !!(k & 8); this.life = life; this.guard = k & 32 ? 1 : 0; this.power = k & 64 ? 1 : 0; this.dealt = num(o.g, 0, 1e6); this.u = (Array.isArray(o.u) ? o.u.slice(-5) : []).filter(x => Array.isArray(x) && Number.isFinite(x[0]) && typeof x[1] === 'string' && /^-?\d{1,3},-?\d{1,3},[0-6]$/.test(x[1])).map(x => [clamp(x[0] | 0, 0, 1e5), x[1]]);
    const ids = (w, f) => { const r = {}; if (w && typeof w === 'object') for (const [i, x] of Object.entries(w).slice(0, 12)) { const y = f(x); if (y !== null && i.length < 65) r[i] = y; } return r; }; this.led = ids(o.d, x => Array.isArray(x) && x.every(Number.isFinite) ? [x[0] | 0, clamp(x[1], 0, 1e5)] : null); this.by = ids(o.w, x => Number.isFinite(x) ? clamp(x | 0, 0, 999) : null); this.help = ids(o.e, x => Number.isFinite(x) ? clamp(x | 0, 0, 999) : null); this.round = String(o.r ?? '').slice(0, 24); this.deaths = num(o.m, 0, 999) | 0;
    const b = Array.isArray(o.b) ? o.b : [], s = Array.isArray(o.s) ? o.s.slice(0, 3).map(x => num(x, 0, 1e7) | 0) : [0, 0, 0]; if (!this.heard) { this.heard = true; this.shots = s; this.p.copy(p); this.q.copy(q); }
    this.news = s; this.snaps.push({ t: sent, p, v, q, a, life, f: num(o.f, 0, 1), th: num(o.t, 0, 1.5), b: [0, 1, 2, 3].map(i => num(b[i], 0, 1)), g: !!(k & 1), br: !!(k & 4) }); if (this.snaps.length > 24) this.snaps.shift();
  }
  /* where a pilot from another device was at time t of that device */
  replay(t, dt) {
    const S = this.snaps; if (!S.length) return; while (S.length > 2 && S[1].t <= t) S.shift(); const a = S[0], b = S[1]; let s = a;
    if (b && t > a.t && a.life === b.life && a.p.distanceToSquared(b.p) < 40000) { const L = b.t - a.t, u = clamp((t - a.t) / L), u2 = u * u, u3 = u2 * u; this.p.copy(a.p).multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(a.v, (u3 - 2 * u2 + u) * L).addScaledVector(b.p, 3 * u2 - 2 * u3).addScaledVector(b.v, (u3 - u2) * L); this.v.lerpVectors(a.v, b.v, u); this.q.slerpQuaternions(a.q, b.q, u); this.aim.lerpVectors(a.a, b.a, u); s = u > 0.5 ? b : a; if (t > b.t) this.p.addScaledVector(b.v, Math.min(0.2, t - b.t)); }
    else { s = b && t > a.t ? b : a; this.p.copy(s.p).addScaledVector(s.v, clamp(t - s.t, 0, 0.2)); this.v.copy(s.v); this.q.copy(s.q); this.aim.copy(s.a); }
    this.fly = s.f; this.thrust = s.th; this.ground = s.g; this.brake = s.br; [this.beam, this.big, this.bc, this.tc] = s.b; void dt;
  }
}

/* ---------- the suit everyone sees ---------- */
export class Body {
  constructor(B) { this.B = B; this.root = new THREE.Group(); this.root.visible = false; this.acc = V(); this.was = V(); this.key = ''; B.G.scene.add(this.root); }
  async wear(l) {
    const k = key(l); if (k === this.want) return; this.want = k; try { await loadSheets([l.id]); if (this.want !== k || this.gone) return; const cfg = { ...SUITS[l.id], ...l };
      if (!this.s) { this.s = new Suit(cfg); this.root.add(this.s.root); } else if (this.s.id === l.id) { Object.assign(this.s.cfg, cfg); this.s.paint(this.s.cfg); } else this.s.build(cfg, l.id);
      const s = this.s; s.assembleT = 9; for (const o of [s.core, s.wash]) o.removeFromParent(); s.near = null; s.detail(false); // one more lamp would make every surface in the game prepare itself again
      if (this.for !== l.id) { this.for = l.id; await this.B.compile(this.root); } this.key = k; } catch (e) { console.warn(e); this.want = ''; this.retry = 3; }
  }
  drop() { this.gone = true; this.root.removeFromParent(); for (const m of [...(this.b1 || []), ...(this.b2 || [])]) m.removeFromParent(); this.s?.geos?.forEach(g => g.dispose()); }
  rays(name, set) { return this[name] ||= set.map(m => { const n = new THREE.Mesh(m.geometry, m.material.clone()); n.material.uniforms.uTime = U.uTime; n.userData.r = m.userData.r; n.visible = false; n.frustumCulled = false; n.renderOrder = 9; this.B.G.scene.add(n); return n; }); }
  palm(i) { return this.s.J[i ? 'palmR' : 'palmL'].getWorldPosition(V()); }
  show(f, dt) {
    const { G } = this.B, { fx, camera, sfx } = { fx: this.B.G.fx, camera: this.B.G.camera, sfx: this.B.sfx }; if (this.retry > 0 && (this.retry -= dt) <= 0) this.want = ''; this.wear(f.look); const s = this.s, on = !!(this.key && s && f.alive); this.root.visible = on;
    if (!on) { for (const m of [...(this.b1 || []), ...(this.b2 || [])]) m.visible = false; this.was.copy(f.v); return; }
    const { v, p } = f, sp = v.length(), L = camera.position.distanceTo(p); this.acc.lerp(a0.subVectors(v, this.was).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 200), damp(8, dt)); this.was.copy(v);
    s.root.quaternion.copy(f.q); s.root.position.copy(p).addScaledVector(a0.copy(UP).applyQuaternion(f.q), -1 - 0.15 * f.fly); for (const i of [0, 1]) f.fire[i] = Math.max(0, f.fire[i] - dt);
    const inv = q1.copy(f.q).invert(), hf = a1.set(f.aim.x - p.x, 0, f.aim.z - p.z); if (hf.lengthSq() < 0.01) hf.set(0, 0, 1); hf.normalize(); const face = Math.atan2(hf.x, hf.z), run = Math.hypot(v.x, v.z), way = run > 0.05 ? V(v.x / run, 0, v.z / run).applyQuaternion(inv) : ZF, wind = Math.max(f.bc, f.tc);
    s.pose(dt, { t: G.t + f.far, fly: f.fly, ground: f.ground, run, thrust: f.thrust, bank: 0, aim: f.aim, arms: f.fire.map(x => x > 0 ? 1 : 0), beam: f.beam, brake: f.brake, ctl: this.acc.clone().multiplyScalar(0.012).clampLength(0, 1).applyQuaternion(inv), push: this.acc.clone().addScaledVector(UP, 14).normalize().negate(), yaw: 0, roll: 0, vel: v, crouch: 0, sway: f.ground ? null : this.acc.clone().multiplyScalar(0.5).applyQuaternion(inv), takeoff: 0, rise: 0, palms: null, boots: 0, spin: f.bc, lotus: f.tc > 0.02 || f.big > 0.05 ? 1 : 0, open: f.tc > 0.02 ? 1 : 0, drop: 0, hop: 0, prep: 0, see: 0, idle: null, face, kick: f.big > 0.3 ? 0.4 : f.beam > 0.3 ? 0.3 : 0, slide: false, brace: 0, recoil: f.fire.map(x => { const t = 0.55 - x; return x > 0 ? (t < 0.04 ? t / 0.04 : Math.exp(-(t - 0.04) * 10)) : 0; }), kneel: 0, since: 0, dir: way, pull: 0 });
    s.detail(L < 5); s.root.updateMatrixWorld(true); const col = s.glowCol;
    if (wind > 0.02 && wind < 1) { const o = f.tc > 0.02 ? this.palm(0).lerp(this.palm(1), 0.5) : s.J.core.getWorldPosition(V()); fx.gather(o, f.tc > 0.02 ? 1.6 : 0.8, col, 2); fx.light(o, col, 14 * wind); if (!this.wound) sfx.far(f.tc > 0.02 ? 'twin_charge' : 'beam_charge', L, { v: 1.1 }); }
    this.wound = wind > 0.02; const c1 = f.beam > 0.35, c2 = f.big > 0.05; if (c1 && !this.lit) sfx.far('ignite', L, { v: 0.9, r: 0.8 }); this.lit = c1 || c2;
    for (const [is, name, set, from, k, dim] of [[c1, 'b1', fx.beams, () => s.J.core.getWorldPosition(V()), f.beam, 1], [c2, 'b2', fx.big, () => this.palm(0).lerp(this.palm(1), 0.5), f.big, 0.62]]) {
      if (!is) { if (this[name]) for (const m of this[name]) m.visible = false; continue; } const o = from(), d = a2.subVectors(f.aim, o).normalize(), h = cast(o, d, 700), end = o.clone().addScaledVector(d, h ? h.t : 700); fx.beam(o, end, col, k, this.rays(name, set), dim); if (h) { fx.spark(end, h.n, col, 2, 12); if (Math.random() < dt * 12 && end.y > SEA + 1) fx.decal(end, h.n, 3, 1, h.b?.o); }
    }
    if (sp > 45) { const n = Math.min(8, Math.ceil(sp * dt / 2)); for (const k of ['soleL', 'soleR']) { s.J[k].getWorldPosition(a0); for (let i = 0; i < n; i++) { const u = i / n * dt; fx.glow.emit(a0.x - v.x * u, a0.y - v.y * u, a0.z - v.z * u, 0, 0, 0, 0.36, 0.3, 0.04, col.r * 2, col.g * 2, col.b * 2, 0.5, 0); } } }
  }
}

/* ---------- computer pilots ---------- */
export const SKILL = {
  easy: { name: 'Easy', gap: 2.4, n: 3, miss: 3.4, lead: 0.55, dodge: 0.25, rate: 2.4, fast: 46, missile: 16 },
  normal: { name: 'Normal', gap: 1.6, n: 5, miss: 1.9, lead: 0.85, dodge: 0.55, rate: 1.5, fast: 62, missile: 11 },
  hard: { name: 'Hard', gap: 1.05, n: 7, miss: 1.05, lead: 1, dodge: 0.85, rate: 1, fast: 78, missile: 8 },
};
const FARSIGHT = 700; // metres; beyond this nobody is seen, and no ray has to cross the city
const clear = (a, b) => { a0.subVectors(b, a); const L = a0.length(); if (L < 1) return true; if (L > FARSIGHT) return false; const h = cast(a, a0.divideScalar(L), L); return !h || h.t > L - 2; };
export function pilot(B, f, S, dt) {
  const A = f.ai ||= { burst: 0, cd: 1 + Math.random() * 2, hand: 0, gapT: 0, side: Math.random() < 0.5 ? 1 : -1, dodge: 1, dg: 0, dir: V(), miss: S.missile * (0.6 + Math.random() * 0.6), acc: V(), bank: 0, lookT: 0, see: false, blind: 0, ph: Math.random() * 9, pick: 0, want: 0 }, { p, v } = f;
  A.ph += dt; A.cd -= dt; A.miss -= dt; A.dodge -= dt; A.dg -= dt; A.lookT -= dt; A.pick -= dt; f.dodging = A.dg > 0;
  const foes = B.enemies(f); if (A.pick <= 0 || !A.t?.alive || !foes.includes(A.t)) { A.pick = 1.2; A.t = foes.map(o => [o, o.p.distanceTo(p) * (clear(p, o.p) ? 1 : 1.8) * (o === A.t ? 0.8 : 1)]).sort((a, b) => a[1] - b[1])[0]?.[0] || null; }
  const T = A.t, want = V(), to = V(), side = V(); let L = 1e9, acc = 90, most = 110;
  if (T) {
    to.subVectors(T.p, p); L = to.length(); to.divideScalar(L || 1); side.crossVectors(UP, to).normalize(); if (A.lookT <= 0) { A.lookT = 0.12; A.see = clear(p, T.p); } A.blind = A.see ? 0 : A.blind + dt; f.aim.lerp(a0.copy(T.p).addScaledVector(T.v, 0.1), damp(9, dt));
    if (A.see) { const gap = 46 + 16 * Math.sin(A.ph * 0.4); want.copy(T.v).multiplyScalar(0.55).addScaledVector(to, clamp((L - gap) * 1.2, -34, S.fast)).addScaledVector(side, A.side * S.fast * 0.5); want.y += clamp((T.p.y + 6 + 10 * Math.sin(A.ph * 0.7) - p.y) * 1.1, -26, 26); if (Math.random() < dt * 0.4) A.side *= -1; }
    else { /* far away it climbs over the roofs and hurries */ a0.set(T.p.x - p.x, 0, T.p.z - p.z); const D = a0.length(), far = smooth(260, 700, D), top = Math.max(T.p.y + 12, A.blind > 0.5 ? 75 + 45 * Math.min(1, A.blind / 5) : p.y, far * B.high), fast = lerp(S.fast, 210, far); most = Math.max(most, fast); if (D > 30) want.copy(a0).multiplyScalar(fast / D).setY(clamp((top - p.y) * 1.4, -40, 40)); else want.copy(a0).setY(clamp((T.p.y - p.y) * 1.2, -40, 40)); }
  } else { a0.copy(B.zone.c).setY(B.zone.y + 60).sub(p); want.copy(a0).multiplyScalar(0.12).addScaledVector(V(-a0.z, 0, a0.x).normalize(), 18); f.aim.copy(p).addScaledVector(v, 1).add(a0.set(0.01, 0, 0)); }
  /* a supply it needs and can see is worth a detour */
  A.shop = (A.shop ?? Math.random()) - dt; if (A.shop <= 0) { A.shop = 0.7; A.go = B.supply(f); if (A.go && !clear(p, A.go.p)) A.go = null; } if (A.go) { a0.subVectors(A.go.p, p); const D = a0.length(); want.copy(a0).multiplyScalar(Math.min(S.fast, D * 2.2 + 8) / (D || 1)); if (D < 3.5) A.go = null; }
  { // away from walls and the ground
    const sp = v.length(); if (sp > 4) { a0.copy(v).divideScalar(sp); const h = cast(p, a0, clamp(sp * 0.8, 8, 170)); if (h) { want.addScaledVector(h.n, sp * 0.9 + 8).y += sp * 0.35 + 9; acc = Math.max(acc, sp * sp / Math.max(5, h.t) * 1.1); } }
    const low = surface(p.x, p.z) + (A.go ? 2 : 7), high = Math.max(B.high + 40, T && !T.bot ? T.p.y + 15 : 0); if (p.y > high) want.y -= Math.min(60, (p.y - high) * 1.5 + 12); else if (T?.bot && A.see) want.y -= clamp((p.y - 130) * 0.3, 0, 24); // two of them would climb after each other for ever if (p.y < low) want.y += (low - p.y) * 7 + 6;
  }
  if (A.dodge <= 0) { // it sees shots coming, but not every time
    let go = false; for (const b of B.G.war.bolts) { if (b.from === f || b.team === f.team && b.team != null) continue; a0.subVectors(p, b.p); a1.subVectors(b.v, v); const q = a1.lengthSq(), t = a0.dot(a1) / q; if (t > 0.03 && t < 0.4 && a0.addScaledVector(a1, -t).lengthSq() < 10) { go = true; break; } }
    if (!go) go = B.G.war.missiles.some(m => m.foeOf === f && m.p.distanceToSquared(p) < 1600) || foes.some(o => (o.beam > 0.3 || o.big > 0.2) && o.p.distanceTo(p) < 300 && a1.subVectors(o.aim, o.p).normalize().dot(a0.subVectors(p, o.p).normalize()) > 0.999);
    if (go) { A.dodge = S.rate * (0.8 + Math.random() * 0.5); if (Math.random() < S.dodge) { let k = Math.random() < 0.5 ? 1 : -1; a1.copy(side.lengthSq() ? side : ZF); if (cast(p, a0.copy(a1).multiplyScalar(k), 22)) k = -k; A.dir.copy(a1).multiplyScalar(k).addScaledVector(UP, R() * 0.6).normalize(); A.dg = 0.45; A.side = k; A.roll = k; B.sfx.far('boost', p.distanceTo(B.G.camera.position), { v: 0.4, r: 1.25 }); } }
  }
  if (A.dg > 0) { want.addScaledVector(A.dir, 60); acc = 480; }
  const old = a2.copy(v); want.clampLength(0, most); a0.subVectors(want, v); const need = a0.length(); v.addScaledVector(a0, Math.min(1, acc * dt / Math.max(need, 1e-3), damp(A.dg > 0 ? 12 : 4.5, dt))); A.acc.lerp(a0.subVectors(v, old).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 200), damp(8, dt));
  const n = Math.min(12, Math.max(1, Math.ceil(v.length() * dt / 0.9))); for (let i = 0; i < n; i++) { p.addScaledVector(v, dt / n); if (collide(p, 1.1, n0)) { const into = -v.dot(n0); if (into > 0) v.addScaledVector(n0, into * 1.2); } }
  { // the body leans into what it does, as the player's does
    const sp = v.length(), fl = f.fly += (smooth(20, 60, sp) - f.fly) * damp(3.5, dt), hf = V(f.aim.x - p.x, 0, f.aim.z - p.z); if (hf.lengthSq() < 0.01) hf.set(0, 0, 1); hf.normalize(); const vd = sp > 4 ? v.clone().divideScalar(sp) : hf.clone(), right = V(-hf.z, 0, hf.x), head = V(A.acc.x, 0, A.acc.z).multiplyScalar(0.012).clampLength(0, 0.55); A.bank += (clamp(Math.atan2(A.acc.dot(right), 30), -1.2, 1.2) - A.bank) * damp(7, dt);
    head.y = 1; head.normalize().lerp(vd, fl * 0.92).normalize(); const belly = hf.clone().multiplyScalar(1 - fl).addScaledVector(UP, -fl); if (Math.abs(vd.y) > 0.7) belly.addScaledVector(hf, fl * Math.sign(vd.y) * 3.6 * (Math.abs(vd.y) - 0.7)); belly.addScaledVector(head, -belly.dot(head)).normalize(); mtx.makeBasis(V().crossVectors(head, belly), head, belly); q0.setFromRotationMatrix(mtx).premultiply(q1.setFromAxisAngle(head, A.bank * fl)); (A.q ||= f.q.clone()).slerp(q0, damp(10, dt)); f.q.copy(A.q); if (A.dg > 0) f.q.premultiply(q1.setFromAxisAngle(fl > 0.4 ? vd : hf, A.roll * 6.283 * smooth(0, 1, 1 - A.dg / 0.45)));
    f.thrust = clamp(0.4 + A.acc.length() / 130 + sp / 300, 0.4, 1.2);
  }
  if (!T || !B.fighting) { A.burst = 0; return; }
  if (A.burst > 0) { A.gapT -= dt; if (A.gapT <= 0) { A.gapT = 0.16; A.burst--; if (A.see) { A.hand = 1 - A.hand; B.botShot(f, A.hand, T, S, L); } } }
  else if (A.see && A.cd <= 0 && L < 260) { A.cd = S.gap * (0.8 + Math.random() * 0.5); A.burst = S.n; A.gapT = 0; }
  if (A.see && A.miss <= 0 && L < 260 && L > 18) { A.miss = S.missile * (0.8 + Math.random() * 0.5); B.botMissile(f, T); }
}
export { cast, collide, surface, inside, SEA, clamp, damp, smooth, lerp };
