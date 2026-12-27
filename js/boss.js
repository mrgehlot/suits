/* Boss fights, a part of the game that plugs in through plug.js. This file runs a fight from start to finish: getting the boss ready, its bar at the top of the screen, what it
   throws at the player, broken-off pieces, losing and winning. The two bosses are in rival.js and giant.js.
   Everything the player can hit is a target in war.drones, so every weapon, lock and marker works on it. */
import * as THREE from 'three';
import { haze, moving } from './sky.js';
import { clamp, damp, smooth } from './util.js';
import { cast, collide, surface, SEA } from './city.js';
import { CITY } from './place.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const R = () => Math.random() - 0.5;
export const BOSSES = {
  goshawk: { name: 'Goshawk', kind: 'Rival suit', text: 'A rival suit that dodges your shots and chases you at any speed. Slip past its rush and it hangs open for a moment.', pay: 700, load: () => import('./rival.js').then(m => m.Rival) },
  ...(CITY.giant && { breakwater: { name: 'Breakwater', kind: 'Giant machine', text: 'A walking machine as tall as a tower. Break two legs to bring it down, tear off its armour and hit the core.', pay: 900, load: () => import('./giant.js').then(m => m.Giant) } }),
};
const T0 = V(), T1 = V(), T2 = V(), Q0 = new THREE.Quaternion(), AMBER = new THREE.Color('#ffae4a');

class BossFight {
  constructor(kit) {
    this.kit = kit; this.G = kit.G; for (const k of ['sfx', 'note', 'calm', 'touch', 'SUITS']) this[k] = kit[k]; this.data = kit.data('boss', { pick: 'goshawk', best: {} });
    this.made = {}; this.on = false; this.b = null; this.darts = []; this.shells = []; this.falls = []; this.warnT = 0; this.warnText = ''; this.time = 0;
    const cone = new THREE.CapsuleGeometry(0.2, 1.7, 4, 10).rotateX(Math.PI / 2), hot = moving(new THREE.MeshBasicMaterial({ toneMapped: false }));
    this.dm = new THREE.InstancedMesh(cone, haze(new THREE.MeshStandardMaterial({ color: '#c8ccc8', roughness: 0.4, metalness: 0.5 }), 'mover'), 24); this.sm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), hot, 24);
    this.sm.setColorAt(0, AMBER); for (const m of [this.dm, this.sm]) { m.count = 0; m.frustumCulled = false; kit.scene.add(m); }
    /* A boss can be solid between the places that can be hit: shots stop there and do nothing. */
    const ray = kit.war.ray.bind(kit.war), wall = { name: 'Armour', dead: false, hp: 1, max: 1, r: 0, p: V(), v: V(), hidden: true, guard: () => { this.b?.clang?.(wall.p); return 0; } };
    kit.war.ray = (o, d, max, pad) => { const a = ray(o, d, max, pad), t = this.ready ? this.b.solid?.(o, d, a ? a.t : max) : null; if (t == null) return a; wall.p.copy(o).addScaledVector(d, t); return { t, d: wall }; };
  }
  get pick() { return BOSSES[this.data.pick] ? this.data.pick : 'goshawk'; }
  /* ---------- start and end ---------- */
  async start(id = this.pick) {
    this.stop(); const run = this.run, info = this.info = BOSSES[id]; this.id = id; this.on = true; this.time = 0; this.won = false; this.wasAlive = true; this.shownK = undefined;
    this.note(`${info.name} is on its way. ${this.touch ? 'Hold Up' : 'Hold Space'} to take off`, 6);
    try {
      this.made[id] ||= (async () => { const Kind = await info.load(), b = new Kind(this); await b.build(); await this.compile(b.root); return b; })(); const b = await this.made[id]; if (this.run !== run || !this.on) return; this.b = b;
    } catch (e) { delete this.made[id]; console.error(e); if (this.run === run) { this.on = false; this.note('This boss could not be loaded. Check the connection and try again.', 6); } return; }
    this.ready = true; this.b.begin();
  }
  /* Its surfaces are prepared off to the side, so the game does not stand still when it first comes into view. */
  async compile(root) {
    const { renderer, post, camera, scene } = this.G, old = renderer.getRenderTarget(), was = root.visible; root.visible = true; if (!root.parent) scene.add(root); renderer.setRenderTarget(post.scene);
    const p = window.__manual ? renderer.compile(root, camera, scene) : renderer.compileAsync(root, camera, scene); renderer.setRenderTarget(old); root.visible = was; await p;
  }
  stop() {
    this.run = (this.run || 0) + 1; this.b?.end(); this.on = this.ready = false; this.b = null; this.darts.length = this.shells.length = 0; this.dm.count = this.sm.count = 0; this.warnT = 0;
    for (const f of this.falls) f.o.removeFromParent(); this.falls = []; const w = this.G.war; w.drones = w.drones.filter(d => !d.boss);
  }
  /* something the weapons can hit; o.guard gives the share of the damage that gets through */
  target(name, r, hp, o = {}) {
    const w = this.G.war, d = w.add({ g: new THREE.Group(), p: V(), v: V(), fixed: true, think() {}, ...o, boss: true, name, r, hp, guard: n => { if (!this.on || this.won) return 0; n *= o.guard ? o.guard(n) : 1; if (n) o.hurt?.(n); return n; }, die: () => { d.hp = 0; o.gone?.(); return true; } }); return d;
  }
  earn(n, text) { this.G.progress?.earn?.(n, text); }
  win() {
    if (this.won) return; this.won = true; this.darts.length = this.shells.length = 0; const B = this.data.best, t = Math.round(this.time * 10) / 10, was = B[this.id], best = !was || t < was; if (best) B[this.id] = t; this.kit.store(); this.earn(this.info.pay, `${this.info.name} beaten`); this.sfx.ring();
    this.kit.finish(`${this.info.name} beaten in ${clock(t)}${best ? ', your best yet' : `, best ${clock(was)}`}.`, { boss: this.id, time: t, best });
  }
  warn(t, s = 0.25) { this.warnText = t; this.warnT = s; }

  update(dt) {
    this.pieces(dt); if (!this.on || !this.ready) return; const me = this.G.me; this.warnT -= dt; if (!this.won && !this.b.intro) this.time += dt;
    if (this.wasAlive && !me.alive && !this.won) { this.darts.length = this.shells.length = 0; this.b.calm?.(); }
    if (!this.wasAlive && me.alive && !this.won) { this.b.again(); this.note(`Suit repaired. ${this.info.name} has recovered a little too. Go again.`, 4.5); }
    this.wasAlive = me.alive; this.b.update(dt); this.fly(dt);
  }
  /* ---------- homing darts and shells ---------- */
  /* Darts follow the player with a limited turn. A dodge shakes them off, and so does shooting them. */
  dart(p, v, dmg = 9) { if (this.darts.length < 24) this.darts.push({ p: p.clone(), v: v.clone(), t: 0, dmg, lost: false, d: dmg }); }
  shell(p, v, o = {}) { if (this.shells.length < 24) this.shells.push({ p: p.clone(), v: v.clone(), t: 0, r: 1.1, blast: 9, dmg: 14, col: AMBER, ...o }); }
  hit(dmg, dir, push = 0) { const me = this.G.me; if (!me.alive || me.dg) return false; me.damage(dmg); if (push) { me.v.addScaledVector(dir, push); me.spin(dir, push * 0.4); } return true; }
  fly(dt) {
    const { me, war, fx, camera, world } = this.G, cam = camera.position, bolts = war.bolts;
    for (let i = this.darts.length; i--;) {
      const m = this.darts[i]; m.t += dt; T0.subVectors(me.p, m.p); const L = T0.length(); T0.divideScalar(L || 1); if (me.dg && L < 90) m.lost = true; if (!m.lost && L < 130) this.warn('Dodge');
      const sp = Math.min(70 + m.t * 120, Math.max(190, me.v.length() * 1.12 + 40)); T1.copy(m.v).normalize(); if (!m.lost && m.t > 0.3) T1.lerp(T0, damp(L < 50 ? 2.6 : 3.6, dt)).normalize(); m.v.copy(T1).multiplyScalar(sp); const step = sp * dt, h = cast(m.p, T1, step);
      const near = clamp(T2.subVectors(me.p, m.p).dot(T1), 0, step), miss = T2.copy(m.p).addScaledVector(T1, near).distanceTo(me.p); let shot = false; for (const b of bolts) if (!b.foe && b.p.distanceToSquared(m.p) < 9) { shot = true; b.t = 0; break; }
      if (shot || h || miss < 2 || m.t > 7) { if (miss < 2 && !shot) { m.p.copy(T2); this.hit(m.dmg, T1, 7); } else if (h) { m.p.addScaledVector(T1, Math.max(0, h.t - 0.4)); world.strike(h, m.p, 60, T1); } fx.boom(m.p, 1.5 * clamp(m.p.distanceTo(cam) / 14, 0.4, 1), cam); war.thump(m.p, cam); this.darts.splice(i, 1); continue; }
      const n = Math.min(12, Math.ceil(step / 1.6)); for (let j = 0; j < n; j++) { const u = j / n * dt; fx.smoke.emit(m.p.x + m.v.x * u, m.p.y + m.v.y * u, m.p.z + m.v.z * u, R(), R(), R(), 1 + Math.random() * 0.5, 0.25, 1.4, 0.42, 0.36, 0.36, 0.42, 1); } fx.glow.emit(m.p.x, m.p.y, m.p.z, 0, 0, 0, 0.08, 1.4, 0.5, 4, 1, 0.5, 1); m.p.addScaledVector(m.v, dt);
    }
    for (let i = this.shells.length; i--;) {
      const s = this.shells[i], sp = s.v.length(); s.t += dt; T1.copy(s.v).divideScalar(sp); const step = sp * dt, h = cast(s.p, T1, step), near = clamp(T2.subVectors(me.p, s.p).dot(T1), 0, step), miss = T2.copy(s.p).addScaledVector(T1, near).distanceTo(me.p);
      if (miss < 30) this.warn('Dodge', 0.12);
      if (h || miss < s.blast * 0.5 || s.t > 7) { if (miss < s.blast * 0.5) s.p.copy(T2); else if (h) s.p.addScaledVector(T1, Math.max(0, h.t - 0.5)); fx.boom(s.p, 3 * clamp(s.p.distanceTo(cam) / 22, 0.35, 1), cam); war.thump(s.p, cam); const L = T2.subVectors(me.p, s.p).length(); if (L < s.blast) this.hit(s.dmg * (1 - 0.5 * L / s.blast), T2.divideScalar(L || 1), 16); if (h) { fx.decal(s.p, h.n, 11, 1, h.b?.o); world.strike(h, s.p, 260, T1); } world.boom(s.p, 9); this.shells.splice(i, 1); continue; }
      s.p.addScaledVector(s.v, dt); fx.glow.emit(s.p.x, s.p.y, s.p.z, R() * 2, R() * 2, R() * 2, 0.35, s.r * 1.9, 0.3, 2.6, 1.1, 0.35, 0.7, 1);
    }
    const o = this.o3 ||= new THREE.Object3D(); this.dm.count = this.darts.length; this.darts.forEach((m, i) => { o.position.copy(m.p); o.scale.setScalar(1); o.lookAt(T0.copy(m.p).add(m.v)); o.updateMatrix(); this.dm.setMatrixAt(i, o.matrix); }); this.dm.instanceMatrix.needsUpdate = true;
    this.sm.count = this.shells.length; this.shells.forEach((m, i) => { o.position.copy(m.p); o.scale.setScalar(m.r * 0.7); o.quaternion.identity(); o.updateMatrix(); this.sm.setMatrixAt(i, o.matrix); this.sm.setColorAt(i, T3.copy(m.col).multiplyScalar(4)); }); this.sm.instanceMatrix.needsUpdate = true; this.sm.instanceColor.needsUpdate = true;
  }
  /* ---------- pieces that have come off ---------- */
  /* `o` leaves whatever it hung on and falls. r: how far its middle stops above the ground. `big` pieces shake the street and break what they land on. */
  drop(o, v, w, r, big = 0) { this.G.scene.attach(o); this.falls.push({ o, v: v.clone(), w: w.clone(), r, big, t: 0, still: false }); }
  pieces(dt) {
    const { fx, camera, wreck, people, traffic, city } = this.G;
    for (const f of this.falls) {
      f.t += dt; const p = f.o.position;
      if (f.t < 9 && Math.random() < dt * (f.still ? 3 : 14)) fx.smoke.emit(p.x + R() * f.r, p.y + R() * f.r, p.z + R() * f.r, R(), 1.5 + Math.random() * 2, R(), 2.4, f.r * 0.25, f.r * 1.1, 0.12, 0.11, 0.11, 0.45, 0.6, -0.4);
      if (f.still) continue; f.v.y -= 14 * dt; p.addScaledVector(f.v, dt); const w = f.w.length(); if (w > 0.01) f.o.quaternion.premultiply(Q0.setFromAxisAngle(T0.copy(f.w).divideScalar(w), w * dt));
      const g = surface(p.x, p.z), wet = g <= SEA + 0.01, floor = (wet ? SEA - f.r * 1.6 : g + f.r); if (wet && p.y < SEA + f.r && !f.wet) { f.wet = true; this.splash(p, f.r * 1.6); }
      if (p.y < floor) { const into = -f.v.y; p.y = floor; if (wet) { f.still = true; continue; } if (into > 5) { this.dust(p, f.r, into); wreck.cam = camera.position; if (f.big) { for (const b of city.blds) if (!b.state && Math.abs(b.x - p.x) < b.hx + f.r && Math.abs(b.z - p.z) < b.hz + f.r) wreck.hurt(b, f.big * into, p, f.v); people.blast(p, f.r + 6, 130, 11); traffic.blast(p, f.r + 5, 100); this.sfx.collapse(p.distanceTo(camera.position), 0.4); } else this.sfx.rubble(p.distanceTo(camera.position)); }
        f.v.y = into * 0.22; f.v.x *= 0.5; f.v.z *= 0.5; f.w.multiplyScalar(0.4); if (into < 4) { f.still = true; } }
    }
  }
  dust(p, r, into = 20) { const { fx, camera } = this.G, n = Math.min(26, 8 + r * 1.6 | 0), y = surface(p.x, p.z) + 1; for (let i = 0; i < n; i++) { const a = i / n * 6.283, k = 0.55 + Math.random() * 0.15, s = (5 + Math.random() * 9) * clamp(into / 25, 0.5, 1.6); fx.smoke.emit(p.x + Math.cos(a) * r * 0.6, y, p.z + Math.sin(a) * r * 0.6, Math.cos(a) * s, 1 + Math.random() * 4, Math.sin(a) * s, 2.4 + Math.random() * 1.8, r * 0.5, r * 1.8 + 4, k, k * 0.95, k * 0.87, 0.6, 1, -0.2); } fx.shake = Math.min(1.1, fx.shake + 24 * clamp(r / 8, 0.2, 1.4) / (30 + p.distanceTo(camera.position))); }
  splash(p, r) { const { fx } = this.G, n = Math.min(40, 14 + r * 2 | 0); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 3 + Math.random() * 10; fx.smoke.emit(p.x + Math.cos(a) * r * 0.6, SEA + 0.5, p.z + Math.sin(a) * r * 0.6, Math.cos(a) * s, 7 + Math.random() * 17, Math.sin(a) * s, 1.8 + Math.random(), r * 0.25, r * 0.9 + 2, 0.86, 0.91, 0.95, 0.6, 0.7, 13); } }

  /* ---------- the screen ---------- */
  goal() { return this.on ? `Boss fight   ${clock(this.time)}` : 'Boss fight'; }
  hud(h) {
    if (!this.on || !this.ready || this.won) return; const { c, vw, vh, touch, words } = h, b = this.b, w = Math.min(440, vw * (touch ? 0.32 : 0.44)), cx = vw / 2, x = cx - w / 2, y = (this.G.save.view === 2 ? vh * 0.05 : 0) + (touch ? 62 : 72), hot = h.hot, k = clamp(b.health());
    this.shownK = this.shownK === undefined || k > this.shownK ? k : this.shownK + (k - this.shownK) * 0.08; c.save(); c.globalAlpha = 1; c.lineCap = 'butt'; c.fillStyle = 'rgba(8,24,28,.55)'; c.fillRect(x - 2, y + 6, w + 4, 11);
    c.fillStyle = 'rgba(243,239,226,.6)'; c.fillRect(x, y + 8, w * this.shownK, 7); c.fillStyle = b.open?.() ? '#ffd27a' : hot; c.fillRect(x, y + 8, w * k, 7); c.fillStyle = '#10292e'; for (const m of b.marks) c.fillRect(x + w * m - 1, y + 6, 2, 11);
    c.fillStyle = h.ink; c.textAlign = 'left'; c.font = '700 22px "Saira Extra Condensed", Saira, sans-serif'; words(this.info.name, x, y); c.textAlign = 'right'; c.font = `600 ${touch ? 12 : 14}px Saira, sans-serif`; words(b.tell(), x + w, y - 1);
    b.hud?.(h, y + 36);
    if (this.warnT > 0 && this.G.me.alive) { c.textAlign = 'center'; c.font = `700 ${touch ? 26 : 34}px "Saira Extra Condensed", Saira, sans-serif`; c.fillStyle = hot; c.globalAlpha = this.calm ? 1 : 0.8 + 0.2 * Math.sin(this.G.t * 20); words(this.warnText, cx, vh / 2 - (touch ? 58 : 96)); }
    c.restore();
  }
}
const T3 = new THREE.Color();
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export { cast, collide, surface, SEA, clamp, damp, smooth };

export default kit => {
  const F = new BossFight(kit); let row = null; kit.G.boss = F;
  /* Under the modes: which boss to fight. It shows only while Boss fights is chosen. */
  const picker = () => {
    if (!row) { const st = document.createElement('style'); st.textContent = '#bosspick{display:none}#foot:has([data-mode=boss][aria-checked=true]) #bosspick{display:grid;grid-template-columns:1fr 1fr;gap:6px}#bosspick button{text-align:left;line-height:1.2;padding:6px 12px}@media(max-width:760px),(max-height:400px){#bosspick button{padding:5px 8px;font-size:15px}}#bosspick small{display:block;color:var(--dim);font-size:13px;font-weight:500}'; document.head.append(st);
      row = document.createElement('div'); row.id = 'bosspick'; row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-label', 'Boss'); document.getElementById('modetext').before(row); row.addEventListener('click', e => { const b = e.target.closest('[data-boss]'); if (!b) return; e.stopPropagation(); kit.sfx.click(); F.data.pick = b.dataset.boss; kit.store(); document.getElementById('modetext').textContent = MODE.text + picker(); row.querySelector('[aria-checked=true]').focus(); }); }
    row.innerHTML = Object.entries(BOSSES).map(([id, b]) => `<button role="radio" aria-checked="${id === F.pick}" data-boss="${id}">${b.name}<small>${b.kind}</small></button>`).join(''); const b = BOSSES[F.pick], t = F.data.best[F.pick]; return b.text + (t ? ` Best time ${clock(t)}.` : '');
  };
  const MODE = { name: 'Boss fights', short: 'Bosses', text: '', more: picker };
  return { id: 'boss', mode: MODE, start: () => { F.start(); }, stop: () => F.stop(), update: dt => F.update(dt), hud: h => F.hud(h), goal: () => F.goal(), actors: () => [F.dm, F.sm, ...Object.values(F.made).map(p => p.root), F.b?.root, ...F.falls.map(f => f.o)].filter(Boolean) };
};
