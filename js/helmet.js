import * as THREE from 'three';
import { haze } from './sky.js';
import { soup, split, solid } from './shell.js';
import { clamp, lerp, smooth } from './util.js';

/* Shift + H: the helmet alone opens, in layers, and shows the face of the person inside.
   The Blender helmets are made of loose plates. The first time a suit's helmet opens, its plates are sorted into ears, jaw,
   visor and crown, the crown is cut into three bands, and each group gets its own turn about the ears: the ears unlock, the jaw
   parts, the visor goes up and over, and the bands fold back one behind the other. Shut, the suit's own meshes are shown again,
   so a closed helmet costs nothing. */
const RAD = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0), FAST = 90; // m/s: above this it shuts by itself
const INNER = haze(new THREE.MeshStandardMaterial({ color: '#2b3134', roughness: 0.55, metalness: 0.45, side: THREE.BackSide }), 'plain');
const BANDS = [62, 100], NECK = 0.045; // where the crown is cut, in degrees up from straight ahead; where the neck bellows part

/* When each layer starts, how long it takes, how far it turns about the ears, and its size at the end (each fits over the one before). */
const PLAN = {
  jaw: { at: 0.4, d: 1.15, turn: 205, size: 0.78 }, visor: { at: 0.8, d: 1.0, turn: 176, size: 1.03 },
  a: { at: 1.4, d: 0.8, turn: 132, size: 1.0 }, b: { at: 1.68, d: 0.7, turn: 90, size: 0.97 }, c: { at: 1.95, d: 0.6, turn: 22, size: 0.94 }, ear: { at: 0, d: 0.4 },
};
const END = 2.75, CUES = [[0.02, 'lock'], [0.12, 'gear'], [0.42, 'lock'], [0.5, 'plate'], [0.86, 'plate'], [1.4, 'gear'], [1.46, 'plate'], [1.72, 'plate'], [1.98, 'plate'], [2.6, 'lock']];

export default kit => {
  const { G, me, suit, camera: cam, fx, sfx, save, stick, note, cast } = kit, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  let H = null, T = 0, way = 0, job = null, ready = false, wait = false, look = 0, face = false, yaw0 = 0, pitch0 = 0, round = 0, rise = 0, stay = 0, speed = 1, last = null; const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion();
  const css = document.createElement('style'); css.textContent = 'body.facing :is(#hud,#read,#hints,#room){visibility:hidden!important}'; document.head.append(css);

  /* ---------- sorting the plates ---------- */
  function* loose(geo) { // the separate plates of one mesh: [triangle corners, lowest corner, highest corner]
    const P = geo.attributes.position.array, I = geo.index.array, n = P.length / 3, up = Uint32Array.from({ length: n }, (_, i) => i), f = x => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; }, seen = new Map();
    for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] * 5e3 + 2e3) + Math.round(P[i * 3 + 1] * 5e3 + 2e3) * 4096 + Math.round(P[i * 3 + 2] * 5e3 + 2e3) * 16777216, o = seen.get(k); o === undefined ? seen.set(k, i) : up[f(i)] = f(o); if (i % 3000 === 0) yield; }
    for (let i = 0; i < I.length; i += 3) { up[f(I[i])] = f(I[i + 1]); up[f(I[i + 1])] = f(I[i + 2]); } yield;
    const all = new Map(); for (let i = 0; i < I.length; i++) { const r = f(I[i]); let c = all.get(r); if (!c) all.set(r, c = { i: [], lo: [9, 9, 9], hi: [-9, -9, -9] }); c.i.push(I[i]); for (let a = 0; a < 3; a++) { const v = P[I[i] * 3 + a]; if (v < c.lo[a]) c.lo[a] = v; if (v > c.hi[a]) c.hi[a] = v; } } yield; return [...all.values()];
  }
  const some = (geo, i) => { const g = new THREE.BufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]); g.setIndex(i); return g; };
  const plane = (deg, y, z) => { const s = Math.sin(deg * RAD), c = Math.cos(deg * RAD); return { x: 0, y: c, z: -s, w: -(c * y - s * z) }; }; // everything further round than this angle

  function* build(h) {
    const { J, mats } = suit, heads = suit.lods.filter(([m]) => m.parent === J.head), necks = suit.lods.filter(([m]) => m.parent === J.neck && (m.material === mats.under || m.material === mats.metal)); h.hide = [...heads, ...necks].map(q => q[0]);
    const lots = []; let ring = null; for (const [m, geo] of heads) for (const c of yield* loose(geo)) { c.m = m; c.geo = geo; lots.push(c); if (m.material === mats.metal && c.lo[0] > 0 && (!ring || c.i.length > ring.i.length)) ring = c; }
    const py = ring ? (ring.lo[1] + ring.hi[1]) / 2 : 0.07, pz = ring ? (ring.lo[2] + ring.hi[2]) / 2 : -0.01, liner = lots.filter(c => c.m.material === mats.under && c.lo[0] < 0 && c.hi[0] > 0).sort((a, b) => b.i.length - a.i.length)[0];
    h.g.position.set(0, py, pz);
    const put = (kind, side, s, m) => {
      if (!s.d.length) return; const id = kind + side, p = h.parts[id] ||= { kind, side, g: new THREE.Group() }; if (!p.g.parent) h.g.add(p.g); const geo = solid(s); h.geos.push(geo);
      for (const mat of kind === 'ear' || m.material === mats.glow || m.material === mats.metal ? [m.material] : [m.material, INNER]) { const q = new THREE.Mesh(geo, mat); q.position.set(0, -py, -pz); q.castShadow = mat !== INNER; q.receiveShadow = true; q.renderOrder = -1; p.g.add(q); }
    };
    const halves = function* (kind, s, m) { const [r, l] = yield* split(s, { x: 1, y: 0, z: 0, w: 0 }); put(kind, 1, r, m); put(kind, -1, l, m); };
    const bands = function* (s, m, from = 0) { const [bc, a] = yield* split(s, plane(BANDS[0], py, pz)); const [c, b] = yield* split(bc, plane(BANDS[1], py, pz)); if (from < 1) put('a', 0, a, m); put('b', 0, b, m); put('c', 0, c, m); };
    for (const c of lots) {
      const { m, lo, hi } = c, one = lo[0] > 0 ? 1 : hi[0] < 0 ? -1 : 0, near = one > 0 ? lo[0] : -hi[0], s = yield* soup(some(c.geo, c.i)); yield;
      if (one && near > 0.058 && hi[0] - lo[0] < 0.017 && lo[1] > 0) put('ear', one, s, m);
      else if (c === liner) { // the dark inner cap: chin with the jaw, eyes with the visor, the rest with the bands
        const [back, front] = yield* split(s, { x: 0, y: 0, z: -1, w: pz + 0.004 }); const [hi2, low] = yield* split(front, plane(-12, py, pz)); yield* halves('jaw', low, m); const [top, eyes] = yield* split(hi2, plane(BANDS[0], py, pz)); put('visor', 0, eyes, m); yield* bands(top, m, 1); put('c', 0, back, m);
      } else if (m.material === mats.visor || m.material === mats.glow && !one) { const [top, low] = yield* split(s, plane(BANDS[0], py, pz)); put('visor', 0, low, m); if (top.d.length) yield* bands(top, m, 1); }
      else if (m.material === mats.glow || lo[1] < 0 && hi[2] > 0.045) { if (one) put('jaw', one, s, m); else yield* halves('jaw', s, m); }
      else if (hi[1] > py + 0.05) yield* bands(s, m); else put('c', 0, s, m);
    }
    // the bellows of the neck part, and the upper ones sink into the collar
    h.low = new THREE.Group(); h.top = new THREE.Group(); J.neck.add(h.low, h.top); for (const [m, geo] of necks) { const [t, l] = yield* split(yield* soup(geo), { x: 0, y: 1, z: 0, w: -NECK }); for (const [s, g] of [[t, h.top], [l, h.low]]) { const k = solid(s), q = new THREE.Mesh(k, m.material); h.geos.push(k); q.castShadow = q.receiveShadow = true; q.renderOrder = -1; g.add(q); } }
    // two arms carry the layers round, from the ears to the back
    for (const s of [1, -1]) { const g = new THREE.BoxGeometry(0.004, 0.012, 0.098).translate(0, 0, -0.052), a = new THREE.Mesh(g, mats.metal); a.position.x = s * 0.079; a.castShadow = true; h.geos.push(g); h.g.add(a); (h.arms ||= []).push(a); }
  }
  /* His skin seen this close, in warm light, would come out orange: a cooler copy of the same surface. */
  const skin = m => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.color.setRGB(0.8, 0.98, 1.12); H.skin = c; return c; };
  /* The person's own head, with the materials he has outside the suit, held still in the helmet. */
  function man(h) {
    const p = G.room.pilot.p, g = h.face = new THREE.Group(); g.position.z = 0.016; g.scale.setScalar(0.83); suit.J.head.add(g);
    p.root.traverse(o => { if (!o.isSkinnedMesh || !['face', 'hair', 'brow', 'lash', 'eye'].includes(o.name)) return; const q = new THREE.Mesh(o.geometry, o.name === 'face' ? skin(o.material) : o.material), sk = o.skeleton; q.matrixAutoUpdate = false; q.matrix.copy(sk.boneInverses[sk.bones.indexOf(p.J.head)]); q.castShadow = o.castShadow; q.receiveShadow = true; q.frustumCulled = false; q.renderOrder = o.renderOrder; g.add(q); });
  }
  function drop() { if (!H) return; for (const g of [H.g, H.low, H.top, H.face]) g?.removeFromParent(); H.geos.forEach(g => g.dispose()); H.skin?.dispose(); show(false); H = null; ready = false; job = null; wait = false; }
  /* Swaps the suit's own helmet for the one in layers, and back. */
  function show(on) { if (!H || H.on === on) return; H.on = on; for (const m of H.hide) m.visible = !on; for (const g of [H.g, H.low, H.top, H.face]) if (g) g.visible = on; }
  function prepare() {
    if (H && H.J === suit.J) return; drop(); const h = H = { J: suit.J, g: new THREE.Group(), parts: {}, geos: [], hide: [], on: false }; h.g.visible = false; suit.J.head.add(h.g); job = build(h); wait = true;
    G.room.pilot.ready().then(async () => { if (H !== h) return; man(h); h.face.visible = false; while (H === h && job) await new Promise(r => setTimeout(r, 15)); if (H !== h) return;
      if (!window.__manual) { const all = [h.g, h.low, h.top, h.face], r = G.renderer, old = r.getRenderTarget(), was = all.map(g => g.visible); all.forEach(g => { g.visible = true; }); r.setRenderTarget(G.post.scene); const c = r.compileAsync(suit.root, cam, G.room.on ? G.room.space : kit.scene); r.setRenderTarget(old); all.forEach((g, i) => { g.visible = was[i]; }); await c.catch(() => {}); }
      if (H === h) wait = false; }, () => { if (H !== h) return; drop(); way = 0; T = 0; face = false; note('The helmet did not open. Try once more.', 2.5); });
  }

  /* ---------- moving ---------- */
  const busy = () => { const P = G.room?.pilot; return !P || G.room.foot || G.room.busy || P.shell.on || !!G.room.life?.station?.mode; };
  function toggle() {
    if (G.state !== 'play' || !me.alive) return; if (G.room?.foot) { note('Put the suit on first.', 1.8); return; } if (busy() || me.hero || !suit.made) return;
    if (way > 0 || !way && T > 0) { way = -1; speed = 1.25; if (calmly()) turn(); return; }
    if (me.v.length() > FAST) { note('Too fast to open the helmet. Slow down first.', 2.2); return; } way = 1; speed = 0.85; prepare(); if (calmly()) turn();
  }
  const calmly = () => me.v.length() < 9, turn = () => { if (!face) { yaw0 = me.yaw; pitch0 = me.pitch; round = rise = 0; } face = true; stay = 0.5; };
  function pose() {
    const u = (p, t) => clamp((t - p.at) / p.d), set = smooth(2.25, END, T);
    H.g.rotation.x = -0.24 * set;
    for (const p of Object.values(H.parts)) {
      const P = PLAN[p.kind], k = u(P, T), g = p.g, s = p.side; g.scale.setScalar(1); g.rotation.set(0, 0, 0); g.position.set(0, 0, 0);
      if (p.kind === 'ear') { const e = smooth(0, 1, k), spin = smooth(0.1, 1.2, T) + smooth(1.3, 2.6, T); g.position.x = s * 0.007 * e; g.rotation.x = -spin * Math.PI / 2 + 0.24 * set; continue; }
      const a = smooth(0, 0.24, k), b = smooth(0.2, 1, k), arc = Math.sin(Math.PI * clamp((k - 0.15) / 0.85)); // first it unlocks and stands off, then it turns
      if (p.kind === 'jaw') { g.position.set(s * (0.01 * a + 0.05 * arc), -0.008 * a * (1 - b), 0.02 * a * (1 - b)); g.rotation.set(-P.turn * RAD * b, s * 0.5 * arc, 0, 'YXZ'); }
      else { g.position.set(0, 0.006 * a * (1 - b), (p.kind === 'visor' ? 0.018 : 0) * a * (1 - b)); g.rotation.x = -P.turn * RAD * b; }
      g.position.y -= 0.022 * set; g.position.z -= 0.006 * set; g.scale.setScalar(lerp(1 + 0.05 * a * (1 - b) + 0.05 * arc, P.size, b));
    }
    const arm = smooth(0.8, 1.8, T); H.arms.forEach(a => { a.rotation.x = lerp(-Math.PI, -0.35, arm); a.visible = T > 0.8; });
    if (H.face) H.face.position.z = lerp(0, 0.016, smooth(0.95, 1.35, T)); // the nose keeps clear of the glass
    const n = smooth(0.35, 0.95, T); H.top.position.y = -0.075 * n; H.top.scale.set(1 - 0.04 * n, 1, 1 - 0.04 * n); H.top.visible = n < 1;
  }
  function hiss() { // air let out at both sides of the jaw
    const o = V(), R = V(1, 0, 0).applyQuaternion(suit.J.head.getWorldQuaternion(q4)); suit.J.head.getWorldPosition(o); for (const s of [1, -1]) for (let i = 0; i < 9; i++) { const v = 0.5 + Math.random() * 0.9; fx.smoke.emit(o.x + R.x * s * 0.09, o.y, o.z + R.z * s * 0.09, me.v.x + R.x * s * v + (Math.random() - 0.5) * 0.3, me.v.y - 0.1 + Math.random() * 0.3, me.v.z + R.z * s * v + (Math.random() - 0.5) * 0.3, 0.55, 0.02, 0.2, 0.8, 0.82, 0.85, 0.16, 3.5); }
  }
  function frame(dt) {
    const far = last && last.distanceTo(me.p) > 20; (last ||= V()).copy(me.p); if (far) face = false; // a new start somewhere else
    if (T || way) {
      const B = busy(), rush = B && G.room?.pilot?.shell.state === 'brace';
      if (H && H.J !== suit.J && !G.room?.foot || G.state !== 'play' || !me.alive || far || B && !rush) { T = 0; way = 0; if (H) { H.J === suit.J || G.room?.foot ? show(false) : drop(); } }
      else {
        if (rush) { way = -1; speed = 6; face = false; } else if (way >= 0 && me.v.length() > FAST) { way = -1; speed = 2; note('The helmet shuts at this speed.', 1.8); }
        const old = T; let next = clamp(T + way * speed * dt, 0, END); if (job) { const end = performance.now() + (window.__manual ? 1e4 : 4); while (job && performance.now() < end) if (job.next().done) job = null; } if (wait || way > 0 && !T && face && look < 0.6) next = Math.min(next, 0); // it starts when everything is ready and the camera is nearly there
        T = next; if (!wait && H) { if (way > 0 && old === 0 && T > 0) hiss(); for (const [t, s] of CUES) if (way > 0 ? old < t && T >= t : old >= t && T < t) sfx[s]?.(); if (T > 0) { show(true); pose(); } else if (way < 0) { show(false); sfx.settle?.(); G.boot = 0; } }
        if (way > 0 && T >= END || way < 0 && T <= 0) way = 0;
      }
    }
    G.bare = T > 1.2; seen(dt);
  }

  /* ---------- the camera comes round to the face, and stays until he moves ---------- */
  function seen(dt) {
    const k = G.key, m = G.mouse; stay = T || way ? 0.5 : stay - dt;
    if (face && (G.state !== 'play' || !me.alive || busy() || stay < 0 || me.v.length() > 9 || m.l || m.r || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'KeyF', 'KeyX', 'KeyZ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some(c => k[c]) || Math.hypot(stick.x, stick.y) > 0.2)) face = false;
    if (face) { round += me.yaw - yaw0; rise = clamp(rise - (me.pitch - pitch0) * 0.8, -0.35, 0.8); me.yaw = yaw0; me.pitch = pitch0; } // the mouse circles his head; his own heading stays as it was
    look = clamp(look + (face && !wait ? dt / 0.8 : -dt / 0.7)); if (G.state !== 'play') look = 0; document.body.classList.toggle('facing', look > 0.3); if (!look) return;
    const e = smooth(0, 1, look), c = suit.J.head.getWorldPosition(V()); c.y += 0.045; const off = cam.position.clone().sub(c), a0 = Math.atan2(off.x, off.z), r0 = Math.hypot(off.x, off.z), side = 0.38; let da = me.face + side + round - a0; da = Math.atan2(Math.sin(da), Math.cos(da)); const a = a0 + da * e, r = lerp(r0, 1.02, e), p = c.clone().add(V(Math.sin(a) * r * lerp(1, Math.cos(rise), e), lerp(off.y, 0.05 + Math.sin(rise) * r, e), Math.cos(a) * r * lerp(1, Math.cos(rise), e))), dir = p.clone().sub(c), L = dir.length(), w = cast(c, dir.divideScalar(L), L + 0.2); if (w) p.copy(c).addScaledVector(dir, Math.max(0.45, Math.min(L, w.t - 0.15)));
    const aim = c.clone(); aim.y -= 0.05 * e; cam.position.copy(p); cam.up.copy(UP); cam.quaternion.slerp(q4.setFromRotationMatrix(m4.lookAt(p, aim, UP)), smooth(0, 0.6, look)); cam.fov = lerp(cam.fov, 34, e); cam.near = Math.min(cam.near, 0.1); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); if (e > 0.3) suit.J.head.visible = true;
    if (!G.room?.on && T > 0.5) { const s = Math.sin(me.face - 0.5), z = Math.cos(me.face - 0.5); /* a soft light on his face */ fx.light(c.clone().add(V(s * 0.8, 0.3, z * 0.8)), '#fff4ea', 0.3 * e); }
  }
  addEventListener('keydown', e => { if (e.code !== 'KeyH' || !e.shiftKey || G.state !== 'play' || e.target.closest?.('input,select') || document.getElementById('help')?.classList.contains('on')) return; e.stopImmediatePropagation(); if (!e.repeat) toggle(); }, true);
  G.helmet = { toggle, get t() { return T; }, get wait() { return wait; }, get can() { return !busy() && me.alive && !!suit.made; }, get open() { return way > 0 || T > 0 && !way; } };
  return { id: 'helmet', frame };
};
