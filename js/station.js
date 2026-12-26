import { plug } from './plug.js';
import * as THREE from 'three';
import { M, glow, paint } from './kit.js';
import { PAD } from './rooms.js';
import { haze } from './sky.js';
import { Suit } from './suit.js';
import { makePerson } from './person.js';
import { Shell } from './shell.js';
import { clamp, damp, lerp, smooth } from './util.js';

/* Out of the suit. Pilot keeps track of who is on screen, the suit or the person inside it, for the whole game.
   Station is the gantry in the lab: six arms take the suit apart on the player and put it together on a frame. */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), HP = Math.PI / 2, SIDES = [['R', 1], ['L', -1]], FRAME = V(0, 0.122, -1.4);
export const STREET = { x: 4.25, z: 32.6 }; // the tower's entrance, down in the plaza
const css = 'body.onfoot :is(#hud,#read,#hints){visibility:hidden!important}';
/* Standing still, for the station: the same numbers every time, so that suit, pieces and person line up. */
const STILL = { t: 1, fly: 0, ground: true, run: 0, thrust: 0, bank: 0, aim: null, arms: [0, 0], beam: 0 };
const tq = new THREE.Quaternion(), te = new THREE.Euler();
/* Arms held out from the body, so that nothing touches while it is taken off. */
function stance(J, k) { if (k < 0.001) return; const to = (n, x, y, z) => J[n].quaternion.slerp(tq.setFromEuler(te.set(x, y, z)), k); for (const [n, s] of SIDES) { to('sh' + n, 0, 0, s * 0.52); to('el' + n, -0.1, 0, 0); to('wr' + n, 0, 0, 0); } to('neck', 0, 0, 0); to('head', 0, 0, 0); to('chest', 0, 0, 0); }

export class Pilot {
  constructor(I) { this.I = I; this.on = false; this.lift = 0; this.hold = 0; this.air = 0; this.shell = new Shell(this); const s = document.createElement('style'); s.textContent = css; document.head.append(s); }
  /* The person is fetched and built the first time the lab opens. */
  ready() {
    return this.job ||= makePerson().then(async p => { const I = this.I, r = I.renderer; this.p = p; const loose = p.loose; p.loose = () => { this.cover = null; p.star.visible = true; loose(); }; p.root.visible = false; const old = r.getRenderTarget(); r.setRenderTarget(I.post.scene); p.root.visible = true; const c = I.quick ? null : r.compileAsync(p.root, I.camera, I.space || I.scene); p.root.visible = false; r.setRenderTarget(old); await c; return p; }).catch(e => { this.job = null; throw e; });
  }
  /* From here the game moves the person: the suit object stays, but its joints, its pose and its light are the person's. */
  out() {
    if (this.on) return; const { suit, sfx } = this.I, p = this.p; this.end(); this.on = true; this.air = 0; p.tint(suit.glowCol); suit.root.add(p.root); p.root.visible = true; suit.body.visible = false; p.stride = suit.stride; this.swap();
    suit.pose = (dt, s) => { if (suit.J !== p.J) this.swap(); this.show(dt, s); suit.stride = p.stride; };
    // soft shoes in place of metal boots
    this.kept = { step: sfx.step, settle: sfx.settle, hop: sfx.hop, land: sfx.land }; const step = sfx.step; sfx.step = (side, v) => step(side, v * 0.2 - 0.4); sfx.settle = () => {}; sfx.hop = () => step(1, -0.35); sfx.land = v => step(-1, v - 0.35);
    document.body.classList.add('onfoot');
  }
  swap() { const s = this.I.suit, p = this.p; this.suitJ = s.J; s.J = p.J; p.J.chest.add(s.core); s.core.position.copy(p.J.core.position).z += 0.12; s.body.visible = false; p.tint(s.glowCol); }
  show(dt, s) { const p = this.p; this.last = s; p.step(dt, this.hold > 0.5 ? { ...STILL, t: s.t } : s); if (s.drop) p.falling(Math.min(0.2, s.drop), s.t); stance(p.J, this.hold); if (this.cover) p.fit(this.suitJ, this.cover); if (this.hold > 0.5) p.J.head.rotation.y += this.glance || 0; p.root.position.y = this.lift; }
  /* Back to the suit. */
  in() {
    if (!this.on) return; const { suit, sfx } = this.I, p = this.p; if (suit.J !== p.J) this.swap(); this.on = false; delete suit.pose; suit.J = this.suitJ; suit.J.chest.add(suit.core); suit.core.position.copy(suit.J.core.position).z += 0.12; suit.body.visible = true; p.root.visible = false; suit.stride = p.stride; p.J.head.visible = true;
    Object.assign(sfx, this.kept); document.body.classList.remove('onfoot'); this.I.tip(''); this.lift = this.hold = 0;
  }
  /* A new game, or the menu: always in the suit. */
  reset() { this.shell.dismiss(); this.p?.loose(); this.I.life?.station?.stop(); this.end(); this.in(); }

  /* ---------- outside the tower ---------- */
  /* Calls the empty suit; see shell.js. */
  call() { if (this.on && !this.shell.on) this.shell.start(); }
  stance(J, k) { stance(J, k); }
  /* Clothes pressed flat, 0 to 1, while armour closes over them. */
  press(k) { this.snug(() => k); for (const [n] of SIDES) for (const [j, v] of [['sh', 0.03], ['el', 0.03], ['an', 0.045], ['wr', 0.014], ['fing', 0.007], ['hp', 0.022], ['kn', 0.022]]) this.p.thin(j + n, v * k); this.p.thin('chest', this.deep * k); this.p.thin('hips', this.deep * k); }
  /* Suits from Blender are close to the body: he is moved into the middle of them, and pressed flatter at the waist. */
  get deep() { return this.I.suit.made ? 0.05 : 0.022; }
  snug(k) { this.cover = this.I.suit.made ? k : null; if (this.p) this.p.star.visible = !this.cover || k('chest') < 0.5; }
  /* The arms come down once the suit has closed. */
  settle() { const s = this.I.suit; this.ease = 1; s.pose = (dt, q) => { this.ease = Math.max(0, this.ease - dt / 0.6); Suit.prototype.pose.call(s, dt, q); stance(s.J, smooth(0, 1, this.ease)); if (!this.ease) delete s.pose; }; }
  end() { if (!this.ease) return; this.ease = 0; delete this.I.suit.pose; }
  /* Every frame outdoors. */
  street(dt) {
    const I = this.I, m = I.me, S = this.shell; if (this.on) {
      if (m.hop && m.v.y > 4.4) m.v.y = 4.4; this.air = m.ground ? 0 : this.air + dt; if (!m.alive) { S.dismiss(); this.in(); return; } if (S.state !== 'enter' && S.state !== 'leave' && !m.ground && (m.below > (m.hop ? 7 : 3) && this.air > 0.3 || this.air > 1.6)) S.save(); if (!S.on) S.ready(2); S.tick(dt);
    } S.look(dt); if (!this.on) { if (S.state === 'brace') S.brace(dt); this.wait = m.still || 0; I.tip(plug.use()?.tip || (!S.on && this.wait > 1 && this.wait < 9 ? 'Step out of the suit' : '')); return; }
    this.home = Math.hypot(m.p.x - STREET.x, m.p.z - STREET.z) < 3.4 && m.p.y < 12 && !S.near && S.state !== 'enter'; I.tip(this.home ? 'Take the lift up' : S.on ? S.tip : 'Call the suit');
  }
  use() { const I = this.I; if (I.busy) return false; if (!this.on) { this.shell.exit(); return true; } I.sfx.click?.(); this.home ? I.go('lab', 'lift') : this.shell.on ? this.shell.use() : this.call(); return true; }
  key(e) { if (e.code === 'KeyG') { this.use(); return true; } if (!this.on && !this.shell.on) return false; return /^(Digit|Numpad)[1-9]$|^Key[RQEFXCZ]$/.test(e.code); }
}

/* ---------- the arms ---------- */
const X = V(1, 0, 0), Y = V(0, 1, 0), basis = new THREE.Matrix4();
/* Turns `o` so that its -y axis runs along d, with its z axis as near to `f` as possible. */
const point = (o, d, f) => { const y = d.clone().negate().normalize(), x = V().crossVectors(y, f); if (x.lengthSq() < 1e-5) x.crossVectors(y, X); x.normalize(); o.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, V().crossVectors(x, y))); };
function limb({ make, node }, root, at, side, size) {
  const c = paint('#e0662a'), base = node(...at, root), up = node(0, 0, 0, root), low = node(0, 0, 0, root), rod = node(0, 0, 0, root), hand = node(0, 0, 0, root), a = 0.95 * size, b = 0.95 * size, w = 0.85 + size * 0.15, tines = [];
  make(k => { k.ball(M.dark, 0.13 * w, 0, 0, 0, { n: 24 }); k.ring(M.gold, 0.132 * w, 0.01, 0, 0, 0, { n: 36, k: 6 }); }, base);
  make(k => { k.cyl(c, 0.095 * w, 0.095 * w, 0.2, 0, -0.1, 0, { rz: HP, n: 26 }); for (const s of [-1, 1]) k.cyl(M.steel, 0.06, 0.06, 0.015, s * 0.108, -0.008, 0, { rz: HP, n: 20 }); k.box(c, 0.13 * w, a - 0.12, 0.15 * w, 0, -a + 0.06, 0, { r: 0.045, seg: 3 }); k.box(M.dark, 0.138 * w, a * 0.42, 0.06, 0, -a * 0.72, 0, { r: 0.015 }); k.bar(M.chrome, [0, -0.12, 0.1 * w], [0, -a * 0.62, 0.1 * w], 0.013, 10); k.bar(M.dark, [0, -a * 0.5, 0.1 * w], [0, -a * 0.9, 0.095 * w], 0.024, 12); k.tube(M.rubber, [[0.075 * w, -0.02, -0.05], [0.12 * w, -a * 0.4, -0.09], [0.1 * w, -a * 0.8, -0.08], [0.06, -a, -0.04]], 0.013, 6, 16); k.cyl(M.dark, 0.078 * w, 0.078 * w, 0.2, 0, -a - 0.1, 0, { rz: HP, n: 24 }); k.cyl(M.gold, 0.042, 0.042, 0.212, 0, -a - 0.106, 0, { rz: HP, n: 20 }); }, up);
  make(k => { k.box(c, 0.1 * w, 0.52 * size, 0.115 * w, 0, -0.56 * size, 0, { r: 0.035, seg: 3 }); k.box(M.dark, 0.108 * w, 0.2 * size, 0.045, 0, -0.42 * size, 0, { r: 0.012 }); k.cyl(M.steel, 0.052 * w, 0.046 * w, 0.06, 0, -0.62 * size, 0, { n: 24 }); k.ring(glow('#ffc890', 0.5), 0.05 * w, 0.006, 0, -0.6 * size, 0, { n: 28, k: 6 }); }, low);
  make(k => { k.cyl(M.chrome, 0.03, 0.03, 0.62 * size, 0, 0.02, 0, { n: 18 }); k.ball(M.dark, 0.052, 0, 0, 0, { n: 20 }); }, rod);
  make(k => { k.cyl(M.dark, 0.05, 0.058, 0.05, 0, -0.075, 0, { n: 24 }); k.ring(M.gold, 0.056, 0.006, 0, -0.05, 0, { n: 28, k: 6 }); k.cyl(glow('#9ff0df', 0.6), 0.022, 0.022, 0.006, 0, -0.082, 0, { n: 16 }); }, hand);
  for (let i = 0; i < 3; i++) { const q = node(0, 0, 0, hand); q.rotation.y = i * 2.0944 + HP; const t = node(0, -0.07, 0.045, q); make(k => { k.bar(M.steel, [0, 0, 0], [0, -0.055, 0.025], 0.0095, 10, 0.008); k.ball(M.dark, 0.012, 0, -0.055, 0.025, { n: 10 }); k.bar(M.steel, [0, -0.055, 0.025], [0, -0.12, 0.004], 0.008, 10, 0.006); k.box(M.rubber, 0.02, 0.03, 0.012, 0, -0.132, 0.002, { r: 0.004 }); }, t); tines.push(t); }
  /* at: where the finger tips are; n: which way the hand backs off from there; open 0..1 */
  return (p, n, pole, open) => {
    const S = base.position, W = p.clone().addScaledVector(n, 0.15), D = W.clone().sub(S), L = Math.max(0.25, D.length()), b2 = Math.max(b, L - a * 0.97), d = D.divideScalar(L), ca = clamp((a * a + L * L - b2 * b2) / (2 * a * L), -1, 1), q = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), E = S.clone().addScaledVector(d, a * ca).addScaledVector(q, a * Math.sqrt(1 - ca * ca));
    up.position.copy(S); point(up, E.clone().sub(S), q); low.position.copy(E); const f = W.clone().sub(E); point(low, f, q); rod.position.copy(W); rod.quaternion.copy(low.quaternion); hand.position.copy(W); point(hand, n.clone().negate(), V(side, 0.2, 0.3)); base.rotation.y = Math.atan2(d.x, d.z); for (const t of tines) t.rotation.x = 0.12 - open * 0.62;
  };
}

/* ---------- the suit in pieces ---------- */
const WHOLE = { head: 'helmet', neck: 'helmet', capR: 'capR', capL: 'capL', wrR: 'handR', fingR: 'handR', wrL: 'handL', fingL: 'handL' }, MAIN = { helmet: 'head', handR: 'wrR', handL: 'wrL' };
/* Which arm takes what, and when: [piece, start, seconds]. The times are the ones for taking the suit off. */
const PLAN = {};
for (const [n] of SIDES) { PLAN['U' + n] = [['helmet', 0.1, 1.35], ['cap' + n, 1.75, 1.0], ['chestB', 3.05, 1.1], ['chestF', 4.45, 1.35]]; PLAN['M' + n] = [['hand' + n, 0.3, 1.05], ['el' + n + 'B', 1.6, 0.95], ['el' + n + 'F', 2.8, 1.05], ['sh' + n + 'B', 4.1, 0.95], ['sh' + n + 'F', 5.3, 1.05], ...(n === 'R' ? [['hipsF', 6.6, 1.2]] : [['hipsB', 6.35, 1.0]])]; PLAN['L' + n] = [['kn' + n + 'B', 0.5, 0.95], ['kn' + n + 'F', 1.7, 1.05], ['hp' + n + 'B', 3.0, 0.95], ['hp' + n + 'F', 4.2, 1.05], ['an' + n + 'B', 5.6, 0.9], ['an' + n + 'F', 6.75, 1.05]]; }
const START = 1.5, LAST = START + 7.95, TOTAL = LAST + 1.1, BARE = START + 7.6, CHEST = START + 4.45;
const INNER = haze(new THREE.MeshStandardMaterial({ color: '#0d0f10', roughness: 0.7, metalness: 0.3, side: THREE.BackSide }), 'plain');

export class Station {
  /* X: the room's kit; suits: the row of chambers, see roomlife.js */
  constructor(X, suits) {
    Object.assign(this, { X, I: X.I, suits, mode: 0, t: 0, cam: 0, speed: 1 }); const { make, node, air } = X, root = this.root = node(PAD[0], 0, PAD[1]); this.at = V(PAD[0], 0, PAD[1]);
    this.arms = []; for (const [n, s] of SIDES) for (const [k, at, home, pole, size] of [['U', [s * 0.95, 3.38, -0.5], [s * 1.1, 2.62, 0.0], [s, 0.4, 0.5], 1], ['M', [s * 1.62, 2.3, -0.42], [s * 1.52, 1.62, 0.16], [s * 0.6, 0.6, 0.9], 1], ['L', [s * 1.62, 0.52, -0.42], [s * 1.5, 0.62, 0.36], [s * 0.7, 1, 0.3], 0.92]]) this.arms.push({ id: k + n, s, go: limb(X, root, at, s, size), home: V(...home), n: V(s * 0.4, k === 'L' ? 0.5 : 0.75, 0.2).normalize(), pole: V(...pole), plan: PLAN[k + n] });
    this.scan = make(k => { k.ring(glow('#9ff0df', 0.7), 0.74, 0.012, 0, 0, 0, { n: 72, k: 6 }); k.ring(M.gold, 0.765, 0.012, 0, 0, 0, { n: 72, k: 6 }); }, root); this.scan.position.y = 3.3;
    this.sp = new Float32Array(72); this.sc = new Float32Array(72); this.sparks = air('l', this.sp, this.sc, root); this.sparks.frustumCulled = false; this.hot = [];
    X.L.spots.push({ x: PAD[0], z: PAD[1], r: 1.25, tip: () => this.mode ? 'Hurry up' : this.I.pilot.on ? 'Put the suit back on' : 'Step out of the suit', act: () => this.press() }); this.draw(0, 0);
  }
  press() { if (this.mode) { this.speed = 5; return; } this.begin(); }
  async begin() {
    const I = this.I, P = I.pilot; if (this.mode || this.wait) return; this.wait = true;
    try { await P.ready(); } catch { this.wait = false; I.alma.say('The arms are not answering. Try again in a moment.'); return; }
    this.wait = false; if (!I.on || I.busy || I.floor.id !== 'lab') return; this.cut(); this.mode = P.on ? -1 : 1; this.t = P.on ? TOTAL : 0; this.speed = 1; this.said = 0; I.frozen = true; this.from = I.me.p.clone(); this.move = 0; this.yaw = I.me.yaw; I.sfx.gear?.(); I.alma.say(P.on ? 'Welcome back. Arms out, please.' : 'Arms out, and hold still.');
  }
  /* Cuts the worn suit into pieces, once for each suit: every piece shares the suit's own surfaces, only the lists of triangles are new. */
  cut() {
    const s = this.I.suit, P = this.I.pilot, J = P.on ? P.suitJ : s.J; if (this.of === J) return; this.clear(); this.of = J; const G = this.group = new THREE.Group(); G.visible = false; this.root.add(G); this.pieces = {}; const name = new Map(Object.entries(J).map(([k, o]) => [o, k])), v = V();
    // where every joint is in the station's stance (a) and on the frame (b)
    const keep = [s.J, s.k, s.stride], read = k => { s.J = J; s.k = {}; s.stride = 0; for (let i = 0; i < 3; i++) { Suit.prototype.pose.call(s, 0.5, STILL); stance(J, k); } s.root.updateMatrixWorld(true); const inv = s.root.matrixWorld.clone().invert(), out = {}; for (const [n, o] of Object.entries(J)) out[n] = inv.clone().multiply(o.matrixWorld); return out; }, b = read(0), a = read(1); [s.J, s.k, s.stride] = keep;
    for (const [m, geo] of s.lods) {
      let o = m.parent, rel = m.matrix.clone().identity(); while (o && !(name.has(o) && (WHOLE[name.get(o)] || /^(chest|hips|(sh|el|hp|kn|an)[RL])$/.test(name.get(o))))) { o.updateMatrix(); rel.premultiply(o.matrix); o = o.parent; } if (!o) continue;
      const j = name.get(o), whole = WHOLE[j], put = (id, index) => { const main = MAIN[id] || j, q = this.pieces[id] ||= { id, joint: main, g: new THREE.Group(), box: new THREE.Box3(), a: a[main], b: b[main].clone().premultiply(new THREE.Matrix4().makeTranslation(FRAME.x, FRAME.y, FRAME.z)) }; if (!q.g.parent) { q.g.matrixAutoUpdate = false; G.add(q.g); }
        const h = new THREE.BufferGeometry(); for (const n in geo.attributes) h.setAttribute(n, geo.attributes[n]); h.setIndex(index); h.boundingSphere = geo.boundingSphere; const L = main === j ? rel : a[main].clone().invert().multiply(a[j]).multiply(rel); for (const mat of m.material === s.mats.under || m.material === s.mats.armour ? [m.material, INNER] : [m.material]) { const e = new THREE.Mesh(h, mat); e.matrixAutoUpdate = false; e.matrix.copy(L); e.castShadow = mat !== INNER; e.receiveShadow = true; e.frustumCulled = false; q.g.add(e); } q.box.union(new THREE.Box3().copy(geo.boundingBox || (geo.computeBoundingBox(), geo.boundingBox)).applyMatrix4(L)); };
      const I = geo.index?.array, n = I ? I.length : geo.attributes.position.count, p = geo.attributes.position; if (whole) { put(whole, geo.index || new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1)); continue; }
      const F = [], B = []; for (let i = 0; i < n; i += 3) { let z = 0; for (let e = 0; e < 3; e++) z += v.fromBufferAttribute(p, I ? I[i + e] : i + e).applyMatrix4(rel).z; const T = z > (j.startsWith('an') ? 0.12 : 0) ? F : B; for (let e = 0; e < 3; e++) T.push(I ? I[i + e] : i + e); }
      if (F.length) put(j + 'F', new THREE.BufferAttribute(new Uint32Array(F), 1)); if (B.length) put(j + 'B', new THREE.BufferAttribute(new Uint32Array(B), 1));
    }
    for (const q of Object.values(this.pieces)) this.route(q);
  }
  clear() { if (!this.group) return; this.group.traverse(o => { if (o.isMesh && o.material !== INNER) o.geometry.dispose(); }); this.group.removeFromParent(); this.group = null; this.of = null; }
  /* The way a piece takes from the body to the frame, and where a hand can hold it. */
  route(q) {
    const c = q.c = q.box.getCenter(V()), A = c.clone().applyMatrix4(q.a), B = c.clone().applyMatrix4(q.b), id = q.id, side = q.side = /R[FB]?$/.test(id) && id !== 'helmet' ? 1 : /L[FB]?$/.test(id) ? -1 : 1, front = id.endsWith('F'), back = id.endsWith('B'), low = id.startsWith('an'); q.qa = new THREE.Quaternion().setFromRotationMatrix(q.a); q.qb = new THREE.Quaternion().setFromRotationMatrix(q.b); const pts = [A], add = (x, y, z) => pts.push(V(x, y, z)), y = lerp(A.y, B.y, 0.5) + (low ? 0.22 : 0.05);
    if (front) { add(A.x + side * 0.02, A.y + (low ? 0.02 : 0), A.z + 0.2); add(side * 0.98, y, 0.34); add(side * 1.06, y, -0.75); add(B.x + side * 0.3, B.y + 0.05, B.z + 0.42); add(B.x, B.y, B.z + 0.12); } else if (back) { add(A.x, A.y, A.z - 0.16); add(lerp(A.x, B.x, 0.5) + side * 0.06, y, lerp(A.z, B.z, 0.5)); add(B.x, B.y, B.z + 0.16); }
    else if (id === 'helmet') { add(0, A.y + 0.3, A.z); add(0, A.y + 0.5, -0.6); add(0, B.y + 0.32, B.z); } else if (id.startsWith('hand')) { const d = V(0, -1, 0).transformDirection(q.a); add(A.x + d.x * 0.26, A.y + d.y * 0.26, A.z + d.z * 0.26); add(side * 1.05, y, -0.5); add(B.x + side * 0.3, B.y, B.z + 0.1); } else { add(A.x + side * 0.16, A.y + 0.1, A.z); add(side * 0.72, A.y + 0.22, -0.6); add(B.x + side * 0.2, B.y + 0.12, B.z); }
    pts.push(B); q.path = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); const s = q.box.getSize(V()); q.r = front || back ? s.z * 0.5 : s.x * 0.5; q.front = front; q.back = back;
  }
  /* Where the piece is after the part k of its way. */
  place(q, k) { const e = k * k * k * (k * (6 * k - 15) + 10), p = q.path.getPoint(e), r = tq.slerpQuaternions(q.qa, q.qb, e); if (q.front) r.premultiply(new THREE.Quaternion().setFromAxisAngle(Y, q.side * Math.sin(e * Math.PI) * 0.7)); q.g.matrix.compose(q.c.clone().negate().applyQuaternion(r).add(p), r, V(1, 1, 1)); q.g.matrixWorldNeedsUpdate = true; return p; }
  /* The point to hold and the direction of the hand; both arms take the big pieces, one from each side. */
  grip(q, k, s) { const p = this.place(q, k), e = smooth(0, 1, k), n = q.front ? V(s * lerp(0.35, 0.8, e), 0.12, lerp(0.95, 0.6, e)) : q.back ? V(s * lerp(0.95, 0.6, e), 0.12, lerp(-0.35, 0.4, e)) : V(s, 0.25, 0.1); n.normalize(); const w = q.box.max.x - q.box.min.x, big = /^(chest|hips|helmet)/.test(q.id); return [p.clone().add(V(big ? s * w * 0.36 : 0, 0, 0)).addScaledVector(n, big && !q.g.userData.x ? 0.05 : Math.max(0.03, q.r * 0.8)), n]; }

  /* One picture of the whole thing at time t: pieces, arms, ring. Nothing here depends on what came before, so it also runs backwards. */
  draw(t, clock) {
    const T = t - START, up = smooth(0.2, 1.3, t) * (1 - smooth(LAST, TOTAL, t)); if (this.group) for (const q of Object.values(this.pieces)) q.k = 0;
    for (const A of this.arms) {
      const idle = V(Math.sin(clock * 0.7 + A.s) * 0.015, Math.sin(clock * 0.9 + A.home.y) * 0.02, 0), home = A.home.clone().add(idle); let p = home, n = A.n.clone(), open = 0.35;
      if (this.group && t > 0) {
        let prev = [home, A.n, -0.9], next = null, held = null; for (const [id, a, d] of A.plan) { const q = this.pieces[id]; if (!q) continue; if (T >= a + d) prev = [...this.grip(q, 1, A.s), a + d]; else if (T >= a) { held = this.grip(q, (T - a) / d, A.s); open = 0; break; } else { next = [...this.grip(q, 0, A.s), a]; break; } }
        if (held) [p, n] = held; else { const end = next || [home, A.n, Math.min(LAST - START + 0.7, prev[2] + 0.9)], k = clamp((T - prev[2]) / Math.max(0.05, end[2] - prev[2])), e = smooth(0, 1, k); p = prev[0].clone().lerp(end[0], e); n = prev[1].clone().lerp(end[1], e); if (n.lengthSq() < 0.02) n.set(A.s, 0, 0); n.normalize(); p.addScaledVector(n, Math.sin(k * Math.PI) * 0.2); open = Math.sin(clamp(k * 1.04) * Math.PI) ** 0.4; if (!next) open = lerp(open, 0.35, e); }
      }
      A.p = p; A.go(p, n, A.pole, open);
    }
    if (this.group) for (const A of this.arms) for (const [id, a, d] of A.plan) { const q = this.pieces[id]; if (q) this.place(q, clamp((T - a) / d)); }
    const s = clamp((t - 0.25) / 1.25); this.scan.position.y = t > 0 && t < START + 0.1 ? 3.3 - 3.1 * Math.sin(s * Math.PI) : 3.3; void up;
  }
  spark(p) { this.hot.push({ p: p.clone(), t: 0.22 }); }
  tick(dt, me, clock) {
    const I = this.I, P = I.pilot, cam = I.camera; if (P.on && !this.mode && me.hop && me.v.y > 4.4) me.v.y = 4.4;
    if (this.mode) {
      const old = this.t, off = this.mode > 0; this.move = Math.min(1, this.move + dt / 0.6); const e = smooth(0, 1, this.move);
      if (off || this.move >= 1) this.t = clamp(this.t + this.mode * dt * this.speed * (off ? 1 : 1.3), 0, TOTAL); const t = this.t, cross = x => (old < x) !== (t < x);
      // the player is walked to the middle of the plate and turned to the front
      me.p.set(lerp(this.from.x, PAD[0], e), I.floor.y + 1, lerp(this.from.z, PAD[1], e)); me.v.set(0, 0, 0); me.ground = true; const y = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)); me.yaw = lerp(y, 0, e); me.pitch = lerp(me.pitch, -0.06, damp(4, dt)); if (e === 1) { me.face = 0; }
      P.hold = off ? smooth(0, 0.9, t) * (1 - smooth(LAST, TOTAL, t)) : Math.min(e, 1 - smooth(LAST, TOTAL, t) * (1 - e)) * smooth(0, 0.8, t); P.lift = this.rise * (1 - smooth(BARE, BARE + 0.5, t));
      if (cross(START)) { if (off) P.out(); else P.in(); } const suited = t < START; this.group.visible = t >= START && t < LAST; if (cross(LAST) || cross(START)) this.suits.show(t >= START && t < LAST);
      if (suited) this.suitPose(P.hold); this.draw(t, clock); if (P.p) this.flatten(t); P.glance = smooth(START + 1.3, START + 2.2, t) * (0.42 * Math.sin(t * 1.15 - 1.2)) * (1 - smooth(LAST - 0.5, LAST, t));
      for (const A of this.arms) for (const [id, a, d] of A.plan) { if (cross(START + a + 0.04)) { off ? I.sfx.plate() : I.sfx.lock(); this.spark(A.p); } if (cross(START + a + d) && id !== 'helmet') { off ? I.sfx.lock() : I.sfx.plate(); if (!off) this.spark(A.p); } }
      if (P.on) { const x = off ? t - CHEST : 9, f = x > 0 ? Math.exp(-x * 1.4) * 5 : 0; P.p.lit.emissiveIntensity += f * 1.6; P.p.soft.emissiveIntensity += f * 0.5; if (cross(BARE) && off) I.sfx.settle(); }
      if (off ? t >= TOTAL : t <= 0) this.finish();
    } else this.draw(0, clock);
    this.flash(dt); this.look(dt, cam);
  }
  suitPose(k) { const s = this.I.suit; if (!Object.hasOwn(s, 'pose')) s.pose = (dt, q) => { Suit.prototype.pose.call(s, dt, this.mode ? STILL : q); stance(s.J, this.k || 0); }; this.k = k; }
  /* The clothes stay flat for as long as armour covers them. */
  flatten(t) { const T = t - START, k = this.pieces, left = {}, on = j => j.startsWith('an') ? 1 - smooth(BARE, BARE + 0.5, t) : left[j] ?? 0;
    for (const A of this.arms) for (const [id, a, d] of A.plan) { const j = k[id]?.joint; if (j && !k[id].back) left[j] = 1 - smooth(0.05, 0.4, (T - a) / d); } left.neck = left.head; this.I.pilot.snug(on);
    for (const A of this.arms) for (const [id, a, d] of A.plan) { const q = k[id]; if (!q || q.back || q.id === 'helmet') continue; const j = q.joint, v = (/^(sh|el)/.test(j) ? 0.03 : /^an/.test(j) ? 0.045 : /^wr/.test(j) ? 0.014 : /^(chest|hips)/.test(j) ? this.I.pilot.deep : 0.022) * (1 - smooth(0.05, 0.5, (T - a) / d)); this.I.pilot.p.thin(j, v); if (/^wr/.test(j)) this.I.pilot.p.thin('fing' + j[2], v * 0.5); } }
  /* How much taller the boots make him. */
  get rise() { const s = this.I.suit; return s.hipY - (this.I.pilot.p?.hipY ?? 1); }
  finish() {
    const I = this.I, P = I.pilot, off = this.mode > 0; this.mode = 0; this.k = 0; I.frozen = false; if (!P.on) delete I.suit.pose; P.hold = P.lift = 0; P.p.loose(); if (off) { I.me.yaw = Math.PI; I.me.pitch = -0.08; I.sfx.settle(); I.alma.say(this.told ? 'Go on, stretch your legs. The suit will wait.' : 'There you are. The lift goes down to the street, if you want some air.'); this.told = true; } else { I.me.yaw = Math.PI; I.sfx.ring?.(); I.alma.say('All seals are good.'); } I.store?.();
  }
  /* Something else needs the player: jump to the end at once. */
  stop() { if (!this.mode) return; this.mode = 0; this.k = 0; this.cam = 0; this.I.frozen = false; if (this.group) this.group.visible = false; if (!this.I.pilot.on) delete this.I.suit.pose; }
  flash(dt) {
    this.hot = this.hot.filter(h => (h.t -= dt) > 0).slice(-6); this.sp.fill(-99); this.sc.fill(0); this.hot.forEach((h, i) => { for (let j = 0; j < 2; j++) { const d = V(Math.random() - 0.5, Math.random() * 0.7 - 0.45, Math.random() - 0.5), o = (i * 2 + j) * 6; for (let e = 0; e < 3; e++) { this.sp[o + e] = h.p.getComponent(e) + d.getComponent(e) * 0.06; this.sp[o + 3 + e] = h.p.getComponent(e) + d.getComponent(e) * 0.34; } this.sc.set([6, 3.6, 1.6, 1.2, 0.4, 0.08], o); } });
    const g = this.sparks.geometry.attributes; g.position.array.set(this.sp); g.color.array.set(this.sc); g.position.needsUpdate = g.color.needsUpdate = true; this.sparks.visible = this.hot.length > 0;
  }
  /* A camera of its own, in front of the plate, that drifts slowly round while the arms work. */
  look(dt, cam) {
    this.cam = clamp(this.cam + (this.mode ? dt / 1.1 : -dt / 1.0)); if (this.cam <= 0) return; const e = smooth(0, 1, this.cam), u = clamp(this.t / TOTAL), a = lerp(0.62, -0.5, smooth(0, 1, u)), tall = cam.aspect < 1.2 ? 1.5 : 1, R = (3.75 - 0.75 * Math.sin(u * Math.PI)) * tall, p = V(PAD[0] + Math.sin(a) * R, this.I.floor.y + 1.62 - 0.25 * Math.sin(u * Math.PI), PAD[1] + Math.cos(a) * R), m = new THREE.Matrix4().lookAt(p, V(PAD[0], this.I.floor.y + 1.14, PAD[1] - 0.2), Y);
    cam.position.lerp(p, e); cam.quaternion.slerp(tq.setFromRotationMatrix(m), e); cam.fov = lerp(this.I.save.view ? 72 : 60, 44, e); cam.near = 0.1; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); if (e > 0.25) this.I.suit.J.head.visible = true;
  }
}
