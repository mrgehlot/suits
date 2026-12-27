import * as THREE from 'three';
import { U } from './sky.js';
import { clamp, damp, smooth } from './util.js';
import { Kit, build } from './kit.js';
import { FLOORS, LIFT } from './rooms.js';
import { R, roomMaterial, glassMaterial, viewMaterial, airMaterial } from './roomshader.js';
import { atlas } from './screens.js';
import { LIFE } from './roomlife.js';
import { DOOR } from './tower.js';
import { Pilot, STREET } from './station.js';

/* The inside of Lodestar Tower. It has a scene of its own, and while the player is in it the city is not drawn at all.
   Nothing is prepared until the hangar door is used for the first time. Work is cut into jobs, one per picture. */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), HALF = V(0.5, 0.5, 0.5), LAMPS = 3;
const css = `#room{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);width:min(560px,calc(100vw - 28px));z-index:3;pointer-events:none;font-weight:600;text-shadow:0 1px 5px rgba(0,0,0,.65)}
#room .tip{display:none;margin:0 auto;width:max-content;max-width:100%;background:rgba(14,38,43,.86);padding:9px 16px;border-radius:4px;font-size:18px;pointer-events:auto;min-height:0}#room.tipon .tip{display:block}
body:not(.indoors,.touch,.keys) #room:not(.cardon){left:auto;right:18px;bottom:18px;transform:none;width:auto}body:not(.indoors,.touch,.keys) #room .tip{font-size:15px;padding:7px 12px}
#room .card{display:none;background:rgba(12,32,37,.94);border-radius:6px;padding:16px 18px;pointer-events:auto;text-shadow:none;font-weight:500}#room.cardon .card{display:grid;gap:10px}#room.cardon .tip{display:none}
#room h3{margin:0;font:700 26px/1 "Saira Extra Condensed",Saira,sans-serif;color:#9ff0df}#room p{font-size:17px;min-height:25px}#room .list{display:grid;gap:4px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}
#room .list button{display:flex;gap:10px;align-items:center;text-align:left;min-height:40px;padding:4px 10px;line-height:1.2;font-size:15px}#room .list small{display:block;color:var(--dim);font-size:13px}#room .list button[aria-current=true]{box-shadow:inset 0 0 0 2px #9ff0df}#room .list kbd{margin:0;box-shadow:none;height:26px;min-width:26px}
#room form{display:grid;grid-template-columns:1fr auto;gap:8px}#room input{font:inherit;color:inherit;background:var(--field);border:0;border-radius:4px;min-height:42px;padding:0 12px}
#veil{position:fixed;inset:0;z-index:2;background:#0b1d21;opacity:0;transition:opacity .28s;pointer-events:none;display:grid;place-content:center;justify-items:center;gap:14px;font-weight:600;font-size:19px}#veil.on{opacity:1}#veil i{width:min(300px,70vw);height:4px;background:var(--field)}#veil b{display:block;height:100%;width:0;background:#9ff0df;transition:width .2s}
#room form[hidden]{display:none}body.indoors.bare #hud{visibility:hidden}body.indoors :is(#read,#hints,#goal){visibility:hidden!important}body:not([data-state=play]) #room{display:none}@media (pointer:coarse){#room .tip,#room kbd{display:none!important}}`;

export class Interior {
  /* c: renderer, scene, camera, post, sky, city, suit, me, G, save, sfx, note, wear, setTime, level(), DECK, SUITS, cfg, Suit */
  constructor(c) {
    Object.assign(this, c); this.on = this.busy = false; this.floor = null; this.jobs = []; this.made = {}; this.views = {}; this.boxes = []; this.t = 0; this.age = 9; this.ready = false;
    this.pilot = new Pilot(this); const s = document.createElement('style'); s.textContent = css; document.head.append(s);
    document.body.insertAdjacentHTML('beforeend', '<div id="veil"><span></span><i><b></b></i></div><div id="room"><button class="tip"></button><div class="card" role="dialog"><h3></h3><p aria-live="polite"></p><div class="list"></div><form hidden><input aria-label="Ask ALMA anything" placeholder="Type a question for ALMA" autocomplete="off" maxlength="120"><button>Ask</button></form></div></div>');
    this.el = document.getElementById('room'); this.veil = document.getElementById('veil'); const q = x => this.el.querySelector(x); this.ui = { tip: q('.tip'), h: q('h3'), p: q('p'), list: q('.list'), form: q('form'), input: q('input') };
    this.ui.tip.onclick = () => this.use(); this.ui.list.onclick = e => { const b = e.target.closest('button'); if (b) this.pick(+b.dataset.i); }; this.ui.form.onsubmit = e => { e.preventDefault(); const t = this.ui.input.value.trim(); this.ui.input.value = ''; if (t) this.asked?.(t); };
    this.ui.input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') { this.ui.input.blur(); this.close(); } };
  }

  /* True while the player walks about without the suit, inside or outside. */
  get foot() { return this.pilot.on; }

  /* ---------- while the player is still outside ---------- */
  near() {
    if (this.on || this.busy) return; const now = this.G.t, dt = clamp(now - (this.was ?? now), 0, 0.1); this.was = now; this.pilot.street(dt); const p = this.me.p, D = this.DECK, d = this.city.door, here = this.me.ground && Math.abs(p.x) < 5 && p.z > DOOR.back && p.z < DOOR.z + 9 && Math.abs(p.y - 1 - D.y) < 2;
    d.to = here ? 1 : 0; if (here && p.z < DOOR.z - 1.1) this.go('lab', 'door');
  }
  door(dt) { const d = this.city.door, k = d.k; d.update(dt); if (d.k !== k && !this.wasMoving) this.sfx.latch?.(); this.wasMoving = d.k !== k; }

  /* ---------- moving between floors ---------- */
  prepare() {
    if (this.ready) return; this.ready = true; const S = this.space = new THREE.Scene(); S.matrixWorldAutoUpdate = true;
    // the same number and kind of lamps as in the city, so the suit's surfaces need no new preparation
    let n = 0; this.scene.traverse(o => { if (o.isPointLight) { let q = o; while (q && q !== this.suit.root) q = q.parent; if (!q) n++; } }); this.pts = Array.from({ length: n }, () => { const l = new THREE.PointLight('#fff', 0, 12, 2); S.add(l); return l; });
    const L = this.top = new THREE.DirectionalLight('#fff4e6', 1.5); L.castShadow = true; L.shadow.mapSize.set(1024, 1024); Object.assign(L.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 14 }); L.shadow.camera.updateProjectionMatrix(); L.shadow.bias = -0.0004; L.shadow.normalBias = 0.008; L.shadow.radius = 2; S.add(L, L.target);
    const D = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); D.compareFunction = THREE.LessEqualCompare; this.noShadow = new THREE.WebGLRenderTarget(1, 1, { depthTexture: D }); R.uShadow.value = D; const r = this.renderer, old = r.getRenderTarget(); r.setRenderTarget(this.noShadow); r.clear(); r.setRenderTarget(old);
    this.env = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.envCam = new THREE.CubeCamera(0.15, 120, this.env); R.uEnv.value = this.env.texture;
    this.flat = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); R.uFlat.value = this.flat.texture; R.uAtlas.value = atlas(this.renderer, Object.values(this.SUITS).filter(s => !s.spare).slice(0, 7).map(s => [s.name, s.role]));
    this.mats = { still: roomMaterial(true), live: roomMaterial(false), glass: glassMaterial(), air: airMaterial() }; this.viewMat = viewMaterial(null); this.mir = new THREE.PerspectiveCamera(); this.tmp = V();
  }
  say(t, k) { this.veil.firstChild.textContent = t; this.veil.querySelector('b').style.width = Math.round(k * 100) + '%'; }
  go(id, how) {
    if (this.busy) return; const F = FLOORS.find(f => f.id === id), first = !this.on; this.busy = true; this.close(); this.tip(''); this.veil.classList.add('on'); this.say(how === 'door' ? this.foot ? 'ALMA is opening the door' : 'ALMA is checking your suit' : F.name, 0.05); const t0 = performance.now(), J = this.jobs = [];
    J.push(() => new Promise(r => setTimeout(r, this.quick ? 0 : 300))); J.push(() => this.prepare()); if (first) J.push(() => this.swapIn());
    J.push(() => { if (this.floor) this.space.remove(this.made[this.floor.id].g); }, () => this.make(F));
    const key = F.id + this.save.time; if (!this.views[key]) { J.push(() => this.viewStart(key)); for (let i = 0; i < 6; i++) J.push(() => { this.say(this.veil.firstChild.textContent, 0.45 + i * 0.06); this.viewFace(key, F, i); }); }
    J.push(() => this.settle(F, key), () => this.compile(), () => this.shine(F, 0), () => this.shine(F, 1), () => { this.say(this.veil.firstChild.textContent, 1); this.place(F, how); });
    J.push(() => new Promise(r => setTimeout(r, this.quick ? 0 : Math.max(0, (how === 'door' ? 900 : 1500) - (performance.now() - t0)))), () => { this.busy = false; this.veil.classList.remove('on'); if (how !== 'door') this.sfx.ring?.(); this.life.arrive?.(how); });
  }
  leave(how = 'door') { // back to the hangar, or straight out when a game mode ends
    if (how === 'end') this.pilot.reset(); if (!this.on) return; this.life?.station?.stop(); this.jobs = []; this.busy = false; this.close(); this.tip(''); this.veil.classList.remove('on'); this.on = false; document.body.classList.remove('indoors'); this.scene.add(this.suit.root); this.life?.leave?.();
    U.uCityM.value.copy(this.kept[0]); U.uMidM.value.copy(this.kept[1]); this.sky.mid.at.set(1e9, 0, 0); U.uFog.value = this.kept[2]; this.renderer.toneMappingExposure = this.kept[3]; R.uShadowK.value = 0;
    if (how === 'street') { const m = this.me; m.p.set(STREET.x, 1.6, STREET.z); m.v.set(0, 0, 0); m.yaw = m.face = 0; m.pitch = -0.02; m.ground = true; }
    if (how === 'door') { const m = this.me; m.p.set(0, this.DECK.y + 1, DOOR.z + 2.2); m.v.set(0, 0, 0); m.yaw = m.face = 0; m.pitch = -0.04; this.city.door.k = 0.99; this.city.door.to = 1; this.city.door.update(0.05); } if (this.kept[4] !== this.save.time) this.setTime(this.save.time);
  }
  swapIn() { this.pilot.shell.dismiss(); this.on = true; document.body.classList.add('indoors'); this.kept = [U.uCityM.value.clone(), U.uMidM.value.clone(), U.uFog.value, this.renderer.toneMappingExposure, this.save.time]; this.space.add(this.suit.root); }
  outside(fn) { // draws the city for the view from the windows, then goes back in
    const out = this.city.scene, s = this.suit.root, hid = []; if (this.on) { U.uCityM.value.copy(this.kept[0]); U.uMidM.value.copy(this.kept[1]); U.uFog.value = this.kept[2]; } out.traverse(o => { if (o.userData.tower && o.visible) { hid.push(o); o.visible = false; } }); void s; const r = this.renderer, auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; fn(); r.shadowMap.autoUpdate = auto; hid.forEach(o => { o.visible = true; });
  }
  viewStart(key) { if (this.kept[4] !== this.save.time) { this.setTime(this.save.time); this.kept[0].copy(U.uCityM.value); this.kept[1].copy(U.uMidM.value); this.kept[2] = U.uFog.value; this.kept[3] = this.renderer.toneMappingExposure; this.kept[4] = this.save.time; } for (const k of Object.keys(this.views).slice(0, -1)) { this.views[k].dispose(); delete this.views[k]; } this.views[key] = new THREE.WebGLCubeRenderTarget(this.level() > 1 ? 1024 : 640, { type: THREE.HalfFloatType }); }
  viewFace(key, F, i) {
    const rt = this.views[key], c = this.viewCam ||= new THREE.CubeCamera(1, 16000, rt); c.position.set(0, F.y + 2, 0); if (c.coordinateSystem !== this.renderer.coordinateSystem) { c.coordinateSystem = this.renderer.coordinateSystem; c.updateCoordinateSystem(); } c.updateMatrixWorld(true);
    this.outside(() => { const r = this.renderer, old = r.getRenderTarget(), mk = U.uMirrorK.value; U.uMirrorK.value = 0; this.city.update(c.position); if (!i) this.sky.drawMap(this.sky.midRT, U.uMidM.value, c.position, 420, 1600), this.kept[1].copy(U.uMidM.value); r.setRenderTarget(rt, i); r.clear(); r.render(this.scene, c.children[i]); r.setRenderTarget(old); U.uMirrorK.value = mk; });
  }
  async make(F) {
    this.say(this.veil.firstChild.textContent, 0.12); let q = this.made[F.id];
    if (!q) {
      const [k, light] = await Promise.all([build(F.build, new Kit(), 9), import(`./light/${F.id}.js`).then(m => m.default, () => null)]); this.say(this.veil.firstChild.textContent, 0.34); const geo = k.geometry(), n = geo.attributes.position.count, L = new Uint8Array(n * 4).fill(90);
      if (light?.n === n) { const s = atob(light.d); for (let i = 0; i < L.length; i++) L[i] = s.charCodeAt(i); } else console.warn('No stored light for', F.id, light?.n, n); geo.setAttribute('aL', new THREE.BufferAttribute(L, 4, true)); geo.boundingSphere = new THREE.Sphere(V(0, 4, 0), 60);
      const g = new THREE.Group(); g.position.y = F.y; g.add(new THREE.Mesh(geo, this.mats.still)); if (k.panes.length) { const P = [], N = [], C = [], I = []; for (const p of k.panes) { const a = p.g.applyMatrix4(p.m), b = P.length / 3; P.push(...a.attributes.position.array); N.push(...a.attributes.normal.array); for (let i = 0; i < a.attributes.position.count; i++) C.push(p.c.r, p.c.g, p.c.b, p.a); I.push(...Array.from(a.index.array, i => i + b)); } const a = new THREE.BufferGeometry(); a.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); a.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); a.setAttribute('aG', new THREE.Float32BufferAttribute(C, 4)); a.setIndex(I); const m = new THREE.Mesh(a, this.mats.glass); m.renderOrder = 4; m.userData.glass = true; g.add(m); }
      const view = new THREE.Mesh(new THREE.BoxGeometry(F.x1 - F.x0 + 30, 60, F.z1 - F.z0 + 30).translate((F.x0 + F.x1) / 2, 4, (F.z0 + F.z1) / 2), this.viewMat); view.renderOrder = 3; g.add(view);
      q = this.made[F.id] = { g, boxes: k.boxes.map(b => ({ ...b, y0: b.y0 + F.y, y1: b.y1 + F.y })), tris: geo.index.count / 3 }; await new Promise(r => setTimeout(r, 0)); q.life = await LIFE(this, F, g);
    }
    this.space.add(q.g); this.boxes = q.boxes; this.life = q.life; this.floor = F;
  }
  settle(F, key) {
    U.uCityM.value.makeTranslation(9, 9, 9); U.uMidM.value.makeTranslation(9, 9, 9); U.uFog.value = 0; this.viewMat.uniforms.t.value = this.views[key].texture; this.viewMat.uniforms.uAt.value.set(0, F.y + 2, 0);
    R.uFloorY.value = F.y; const cx = (F.x0 + F.x1) / 2; void cx; R.uB0.value.set(F.x0, F.y, F.z0); R.uB1.value.set(F.x1, F.y + F.H, F.z1); R.uEnvP.value.set(F.eye[0], F.y + F.eye[1], F.eye[2]); this.envCam.position.copy(R.uEnvP.value);
    const N = U.uNight.value, h = U.uHorizon.value, z = U.uZenith.value; R.uDay.value.setRGB((h.r * 0.8 + z.r * 0.5), (h.g * 0.8 + z.g * 0.5), (h.b * 0.8 + z.b * 0.5)).multiplyScalar(F.day * (1.9 - 1.1 * N)); this.mood(); this.renderer.toneMappingExposure = 0.95;
  }
  mood(k = this.dim ?? 1) { this.dim = k; R.uMood.value.setRGB(1, 1, 1).multiplyScalar(k * (this.floor?.mood ?? 1)); }
  compile() { const r = this.renderer, old = r.getRenderTarget(); r.setRenderTarget(this.post.scene); const p = this.quick ? null : r.compileAsync(this.space, this.camera); r.setRenderTarget(old); return p; }
  /* A small picture of the room in all directions gives every surface its shine; the second round includes the first. */
  shine(F, k) {
    const r = this.renderer, auto = r.shadowMap.autoUpdate, s = this.suit.root, v = s.visible; r.shadowMap.autoUpdate = false; s.visible = false; const was = R.uEnvK.value, f = R.uFlatK.value; R.uFlatK.value = 0; R.uEnvK.value = 0; const gl = []; this.space.traverse(o => { if (o.userData.glass) { gl.push(o); o.visible = false; } }); void was;
    if (k) { this.envB ||= this.env.clone(); R.uEnvK.value = 1; const a = this.env; R.uEnv.value = a.texture; this.envCam.renderTarget = this.envB; this.envCam.update(r, this.space); this.env = this.envB; this.envB = a; R.uEnv.value = this.env.texture; } else { this.envCam.renderTarget = this.env; this.envB && (R.uEnv.value = this.envB.texture); this.envB ||= this.env.clone(); R.uEnv.value = this.envB.texture; this.envCam.update(r, this.space); R.uEnv.value = this.env.texture; }
    R.uEnvK.value = 1; R.uFlatK.value = f; if (k) { const n = this.sky.pmrem.fromScene(this.space, 0, 0.15, 120, { size: 256, position: R.uEnvP.value }); this.space.environment = n.texture; this.space.environmentIntensity = F.env ?? 1; this.lit?.dispose(); this.lit = n; } gl.forEach(o => { o.visible = true; }); s.visible = v; r.shadowMap.autoUpdate = auto;
  }
  place(F, how) { const m = this.me; m.v.set(0, 0, 0); m.ground = true; m.T.set(0, 0, 0); m.hop = m.tk = 0; m.pitch = -0.06; if (how === 'door') { m.p.set(0, F.y + 1, F.z1 - 2.2); m.yaw = m.face = Math.PI; } else { m.p.set(0, F.y + 1, F.z0 - 1.5); m.yaw = m.face = 0; } this.lk = how === 'door' ? 0 : 0.01; this.inLift = how !== 'door'; this.gate = 0; }

  /* ---------- the world the walk and the camera feel ---------- */
  surface(x, z) { const F = this.floor, P = F.pool; if (!P || x === undefined) return F.y; const d = Math.min(x - P.x0, P.x1 - x, z - P.z0, P.z1 - z); return F.y - P.deep * smooth(0, 1.3, d); }
  collide(p, r, out) {
    let hit = null; const F = this.floor, w = Math.min(r, 0.42);
    for (const b of this.boxes) { const ax = Math.min(p.x + w - b.x0, b.x1 + w - p.x), ay = Math.min(p.y + r - b.y0, b.y1 + r - p.y), az = Math.min(p.z + w - b.z0, b.z1 + w - p.z); if (ax <= 0.0001 || ay <= 0.0001 || az <= 0.0001) continue; hit = out;
      if (ay < 0.25 && ay <= ax && ay <= az) { const s = p.y > (b.y0 + b.y1) / 2 ? 1 : -1; p.y += s * ay; out.set(0, s, 0); } else if (ax < az) { const s = p.x > (b.x0 + b.x1) / 2 ? 1 : -1; p.x += s * ax; out.set(s, 0, 0); } else { const s = p.z > (b.z0 + b.z1) / 2 ? 1 : -1; p.z += s * az; out.set(0, 0, s); } }
    const top = F.y + F.H - 0.1; if (p.y + r > top) { p.y = top - r; out.set(0, -1, 0); hit = out; } const low = this.surface(p.x, p.z); if (p.y - r < low) { p.y = low + r; out.set(0, 1, 0); hit = out; } return hit;
  }
  cast(o, d, max) {
    let bt = max, n = null; const F = this.floor, A = ['x', 'y', 'z']; const plane = (y, s) => { if (d.y * s < -1e-6) { const t = (y - o.y) / d.y; if (t >= 0 && t < bt) { bt = t; n = V(0, s, 0); } } }; plane(this.surface(o.x, o.z), 1); plane(F.y + F.H, -1);
    for (const b of this.boxes) { let a = 0, c = bt, e = -1; for (let i = 0; i < 3; i++) { const p = o[A[i]], v = d[A[i]], lo = b[A[i] + '0'], hi = b[A[i] + '1']; if (Math.abs(v) < 1e-7) { if (p < lo || p > hi) { a = 1; c = 0; break; } continue; } let q = (lo - p) / v, w = (hi - p) / v; if (q > w) [q, w] = [w, q]; if (q > a) { a = q; e = i; } if (w < c) c = w; if (a > c) break; } if (a <= c && e >= 0 && a < bt) { bt = a; n = V().setComponent(e, -Math.sign(d[A[e]])); } }
    return n ? { t: bt, n } : null;
  }

  /* ---------- every frame inside ---------- */
  update(dt) {
    if (this.busy || !this.on) return; const m = this.me, F = this.floor; this.t += dt; const x = m.p.x, z = m.p.z;
    // the lift doors open for you and the cabin offers its floors
    const atLift = Math.abs(x) < 2.6 && z < F.z0 + 3.2, inside = z < F.z0 - 0.75; this.lk = clamp((this.lk ?? 0) + (atLift && !this.riding ? 1 : -1) * dt * 1.3); this.life.lift?.(smooth(0, 1, this.lk)); this.shut = this.lk < 0.7; if (inside && !this.inLift) { this.inLift = true; this.liftCard(); } if (!inside && this.inLift && z > F.z0 + 0.2) { this.inLift = false; if (this.card?.lift) this.close(); }
    if (this.shut && z > F.z0 - 0.5 && z < F.z0 + 0.45 && Math.abs(x) < LIFT.w / 2 + 0.3) m.p.z = F.z0 + 0.45;
    if (F.id === 'lab') { const atDoor = Math.abs(x) < 4 && z > 4.2; this.gate = clamp(this.gate + (atDoor && (z > 6.2 || this.out) ? 1 : -1) * dt * 1.2); if (z < 5) this.out = true; this.life.gate?.(smooth(0, 1, this.gate)); if (Math.abs(x) < 3.6 && z > 7.3 && this.gate > 0.55) { this.out = false; return this.leave('door'); } }
    // whatever is closest and can be used
    let best = null, bd = 1e9; if (inside) best = { tip: 'Choose a floor', act: () => this.liftCard() }; else for (const s of this.life.spots || []) { const d = Math.hypot(s.x - x, s.z - z); if (d < s.r && d < bd) { bd = d; best = s; } } this.spot = best; if (this.card?.spot && this.card.spot !== best && !this.card.lift) this.close(); this.tip(best ? (typeof best.tip === 'function' ? best.tip() : best.tip) : '');
    this.life.update(dt, m, this.t); document.body.classList.toggle('bare', !this.save.view);
    // light that belongs to the suit
    const s = this.suit, c = s.J.core.getWorldPosition(this.tmp); R.uSuit.value.copy(c); R.uSuitCol.value.copy(s.glowCol).multiplyScalar(0.05); R.uTalk.value = this.talk || 0;
    this.top.target.position.copy(m.p); this.top.position.set(m.p.x + 0.9, m.p.y + 8, m.p.z + 1.4); this.pts[0].position.set(m.p.x - 2.5, m.p.y + 2.2, m.p.z + 2); this.pts[0].color.set('#cfe6ff'); this.pts[0].intensity = 5; R.uShadowK.value = 1;
  }
  tip(t) { if (t === this.tipped) return; this.tipped = t; this.el.classList.toggle('tipon', !!t); this.ui.tip.innerHTML = t ? `<kbd>G</kbd>${t}` : ''; }
  use() { if (!this.on) return this.pilot.use(); if (this.busy) return false; if (this.card) { this.close(); return true; } if (this.spot) { this.sfx.click?.(); this.spot.act(this.spot); return true; } return false; }
  /* What the use button would do now, for an on-screen button; null when there is nothing. */
  get prompt() { return this.busy ? null : !this.on ? this.foot && this.tipped || null : this.card ? 'Close' : this.tipped || null; }
  /* A card with numbered choices. Choices are [label, action, small text, current]. */
  open({ title, text = '', list = [], ask = null, lift = false, extra = null }) { this.card = { list, lift, spot: this.spot }; this.asked = ask; this.ui.h.textContent = title; this.line(text); this.ui.list.innerHTML = list.map(([a, , b, cur], i) => `<button data-i="${i}" ${cur ? 'aria-current="true"' : ''}><kbd>${i + 1}</kbd><span>${a}${b ? `<small>${b}</small>` : ''}</span></button>`).join(''); this.ui.form.hidden = !ask; this.ui.extra?.remove(); if (this.ui.extra = extra) this.ui.p.after(extra); this.el.classList.add('cardon'); }
  line(t) { this.ui.p.textContent = t; }
  close() { if (!this.card) return; this.card = null; this.asked = null; this.ui.extra?.remove(); this.ui.extra = null; this.el.classList.remove('cardon'); this.ui.input.blur(); this.life?.closed?.(); }
  pick(i) { const q = this.card?.list[i]; if (!q) return; this.sfx.click?.(); q[1](); }
  liftCard() { this.open({ title: 'Lift', text: 'Where to?', lift: true, list: [...FLOORS.map(f => [f.name, () => { if (f === this.floor) return this.close(); this.go(f.id, 'lift'); }, f.text, f === this.floor]), ...(this.foot ? [['Street', () => this.leave('street'), 'Out of the front door, on foot']] : [])] }); }
  /* Returns true when the key was meant for the room. */
  key(e) { if (this.busy) return true; if (!this.on) return this.pilot.key(e); if (e.code === 'KeyG') { this.use(); return true; } const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); if (this.card && n) { this.pick(n[1] - 1); return true; } if (this.card && e.code === 'Enter' && this.asked) { this.ui.input.focus(); e.preventDefault(); return true; } return /^(Digit|Numpad)[1-9]$|^Key[RQEFXTC]$/.test(e.code); }
  /* No thrusters and no weapons indoors; a tap on Space still jumps. */
  guard(key, mouse) { key.KeyC = key.KeyZ = key.ControlLeft = key.KeyF = key.KeyX = false; mouse.l = mouse.r = false; if (this.frozen) for (const k in key) key[k] = false; this.me.sp = Math.min(this.me.sp || 0, 0.12); this.me.en = 1; }

  render() {
    if (this.jobs.length) { if (!this.wait) { const j = this.jobs.shift(); const p = j(); if (p?.then) { this.wait = true; p.then(() => { this.wait = false; }, e => { this.wait = false; console.error(e); this.jobs = []; this.leave('door'); this.note('The lab could not be opened. The rest of the game still works.', 5); }); } } return; }
    if (this.busy || !this.on) return; const r = this.renderer, cam = this.camera, lv = this.level(); cam.updateMatrixWorld(); this.mats.air.uniforms.uSize.value = r.domElement.height * 0.012;
    const want = lv >= 2 && this.floor.flat !== false; if (want) { if (++this.age > 1 || lv >= 4) { this.age = 0; this.mirror(cam); } R.uFlatK.value = 1; } else R.uFlatK.value = 0;
    this.post.begin(cam); r.setRenderTarget(this.post.scene); r.render(this.space, cam); R.uShadow.value = this.top.shadow.map?.depthTexture || this.noShadow.depthTexture; R.uShadowM.value.copy(this.top.shadow.matrix); this.post.render(cam, this.tmp.set(0.5, 0.5, 0));
  }
  mirror(camera) {
    const r = this.renderer, cam = this.mir, e = camera.matrixWorld.elements, y = this.floor.y, w = Math.max(2, r.domElement.width * 0.42 | 0), h = Math.max(2, r.domElement.height * 0.42 | 0); if (this.flat.width !== w || this.flat.height !== h) this.flat.setSize(w, h);
    const p = V(e[12], 2 * y - e[13], e[14]), look = V(e[12] - e[8], 2 * y - e[13] + e[9], e[14] - e[10]); cam.up.set(e[4], -e[5], e[6]); cam.position.copy(p); cam.lookAt(look); cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix); R.uFlatM.value.makeTranslation(0.5, 0.5, 0.5).scale(HALF).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const pl = new THREE.Plane(V(0, 1, 0), -(y + 0.015)).applyMatrix4(cam.matrixWorldInverse), c = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), m = cam.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(c.x) + m[8]) / m[0], (Math.sign(c.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]); c.multiplyScalar(2 / c.dot(q)); m[2] = c.x; m[6] = c.y; m[10] = c.z + 1; m[14] = c.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const auto = r.shadowMap.autoUpdate, k = R.uFlatK.value, sk = R.uShadowK.value; r.shadowMap.autoUpdate = false; R.uFlatK.value = 0; R.uFlat.value = null; R.uShadowK.value = 0; r.setRenderTarget(this.flat); r.clear(); r.render(this.space, cam); R.uFlat.value = this.flat.texture; R.uFlatK.value = k; R.uShadowK.value = sk; r.shadowMap.autoUpdate = auto;
  }
}
void damp; void LAMPS;
