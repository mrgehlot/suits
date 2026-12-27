/* City emergencies: while you fly, calls for help come in from around the city. Fly to one and it begins. There are four
   kinds, each written as one function below that sets the scene and returns the call:
     name, ask      what the mark on the screen and the panel say
     at()           where it is; reach, how close you have to come for it to begin
     idle(dt)       every frame while it waits for an answer
     begin()        you are there
     run(dt)        every frame after that; returns { ok, share, text } when it is over (share 0..1 of the full pay)
     task(), bar(), clock()   the panel: what to do now, how it stands 0..1, seconds left or null
     hud(h)         marks of its own
     end()          put everything away                                                                                   */
import { Gear, S, gearMat, helicopter, SHIP, ship, ambulance, engine, bus, Folk, column } from './callkit.js';
import { Rail } from './rail.js';
import { addBox, ny } from './city.js';
import { CITY } from './place.js';
import { drawMap } from './visor.js';
import { Alma } from './alma.js';
import { clamp, damp, lerp, smooth } from './util.js';

const HP = Math.PI / 2, PAY = { heli: 420, train: 460, bridge: 480, fire: 460 }, WAIT = 110, R = () => Math.random() - 0.5, pick = a => a[Math.random() * a.length | 0];
const HELD = 2.5, TOW = 40, LIFT = 36; // the helicopter's middle above the suit's; top speed with it and with people, m/s

export default kit => {
  const { THREE, G, me, suit, scene, camera, war, wreck, people, traffic, city, fx, sfx, save, store, note, touch, calm, V, cast, collide, inside, surface, jolt, SEA } = kit;
  const data = kit.data('calls', { n: 0 }), room = () => G.room, UP = V(0, 1, 0), hot = '#ffb45e', mint = '#8ff5dc', q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), t1 = V(), t2 = V(), N = V();
  const flatTo = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), level = () => Math.min(6, Math.floor(data.n / 4)), clear = (p, n = 12) => !inside(p.x, p.y, p.z, n);

  /* ---------- what is always there: the railway and the rescue ship, where the city has them (place.js) ---------- */
  const rail = CITY.rail ? new Rail(city, fx) : { v: 0, yaw: 0, cars: [], gone: [], reset() {}, update() {}, bump: () => false }, PAD = V(SHIP.x + SHIP.along, SEA + SHIP.pad, SHIP.z); if (CITY.ship) city.add(ship().geometry.rotateY(SHIP.yaw).translate(SHIP.x, SEA, SHIP.z), gearMat());
  if (CITY.ship) { for (const [a, b, w, y] of [[-46, 28, 9.6, 7.3], [28, 40, 7, 7.6], [40, 48, 3.4, 8.6], [-42.5, -16.5, 11.5, 9.2], [-12, 18, 8.25, 11.9], [-5, 15, 7.25, 15.4], [5.5, 14.5, 8, 18.7], [-3.3, 2.3, 2.5, 19.9]]) addBox(SHIP.x + (a + b) / 2, SEA - 6, SHIP.z, (b - a) / 2, SEA + y, w); addBox(SHIP.x + 27, SEA, SHIP.z, 0.8, SEA + 14, 0.8); addBox(SHIP.x + 8, SEA + 18, SHIP.z, 0.3, SEA + 28, 0.3); }
  const show = (o, on) => { o.visible = on; return o; }, mesh = g => { const m = new THREE.Mesh(g, gearMat()); m.receiveShadow = true; scene.add(m); return show(m, false); };
  const heli = helicopter(); scene.add(show(heli, false)); const amb = mesh(ambulance()), eng = mesh(engine()), busG = bus(), buses = [0, 1, 2].map(() => mesh(busG)), folk = new Folk(scene, people, 24), pillar = column(); scene.add(pillar);
  /* the place to bring people to: a broad ring of light on the ground */
  const ring = mesh(new Gear().add(['#ffc178', 0.4, 0, 2], new THREE.RingGeometry(6.6, 7, 64).rotateX(-HP)).add(['#ffc178', 0.4, 0, 2], new THREE.RingGeometry(5.9, 6.05, 64).rotateX(-HP)).geometry());
  /* solid while a call needs it */
  const walls = []; const wall = (x, y0, z, hx, y1, hz) => { let b = walls.find(q => q.free && q.k === `${x.toFixed(1)},${z.toFixed(1)}`); if (!b) walls.push(b = { k: `${x.toFixed(1)},${z.toFixed(1)}`, b: addBox(x, y0, z, hx, y1, hz) }); b.free = false; b.b.y0 = y0; b.b.y1 = y1; return () => { b.free = true; b.b.y0 = b.b.y1 = -1e5; }; };

  /* ---------- sound that goes on: rotor, fire, wheels ---------- */
  const hum = { ac: null, l: {}, set(k, v) { // k: rotor, fire or wheels, v 0..1
    try { if (!this.ac) { if (v < 0.01 || window.__manual) return; const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const ac = this.ac = new A(), b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); let low = 0; for (let i = 0; i < d.length; i++) { low = low * 0.96 + R() * 0.3; d[i] = low + R() * 0.25; } this.out = ac.createGain(); this.out.connect(ac.destination);
      for (const [n, cut, beat, deep] of [['rotor', 420, 13, 1], ['fire', 900, 5.3, 0.35], ['wheels', 1500, 8.5, 0.5]]) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), am = ac.createGain(), o = ac.createOscillator(), og = ac.createGain(); s.buffer = b; s.loop = true; f.frequency.value = cut; am.gain.value = 1 - deep / 2; o.type = 'sawtooth'; o.frequency.value = beat; og.gain.value = deep / 2; o.connect(og).connect(am.gain); g.gain.value = 0; s.connect(f).connect(am).connect(g).connect(this.out); s.start(); o.start(); this.l[n] = g; } }
      const t = this.ac.currentTime; this.out.gain.setTargetAtTime(save.vol ?? 0.7, t, 0.1); this.l[k].gain.setTargetAtTime(v, t, 0.15); } catch { this.ac ||= null; } },
    hush() { for (const k in this.l) this.set(k, 0); } };
  const loud = (p, near = 14) => clamp(near / Math.max(near, p.distanceTo(camera.position))) ** 1.1;

  /* ---------- ALMA on the radio ---------- */
  const alma = new Alma({ save, G, war, note() {}, get t() { return G.t; } }), say = t => alma.say(t, false);

  /* ---------- hands full ---------- */
  const FIRE = [-1, 1].map(s => { const v = (x, y, z) => V(x, y, z).normalize(), m = (a, b) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, a.clone().cross(b))); return m(v(0, -1, -0.14), v(0, -0.14, 1)).multiply(m(v(-s, 0, 0), v(0, -1, 0)).invert()); });
  const E = new THREE.Euler(); let arms = 0, how = 'up';
  /* up: both hands overhead. push: arms straight ahead. hold: an arm round someone on each side. */
  const pose = (dt, on) => {
    if (on) how = on; arms = lerp(arms, on ? 1 : 0, damp(on ? 9 : 6, dt)); if (arms < 0.01) return; const J = suit.J;
    [-1, 1].forEach((s, i) => { const n = s < 0 ? 'L' : 'R', A = how === 'up' ? [-2.95, 0, s * 0.16] : how === 'push' ? [-1.62, 0, s * 0.1] : [-0.25, 0, s * 0.62]; J['sh' + n].quaternion.slerp(q1.setFromEuler(E.set(...A)), arms); J['el' + n].rotation.x = lerp(J['el' + n].rotation.x, how === 'hold' ? -0.75 : -0.16, arms); J['wr' + n].quaternion.slerp(how === 'hold' ? q1.identity() : FIRE[i], arms); });
    if (on) for (const j of suit.jets) if (/^palm/.test(j.userData.id)) j.visible = j.userData.h.visible = false;
  };
  /* With a load he flies upright and slower, and neither shoots nor dives. */
  const laden = () => { const k = G.key, m = G.mouse; k.KeyF = k.KeyX = false; m.l = m.r = false; me.heat = Math.max(me.heat, 0.15); me.bc = me.tc = 0; me.mach = 0; me.fly = Math.min(me.fly, 0.3); if (me.dive || me.dived || me.hero === 1) { me.dive = me.dived = false; me.hero = 0; me.up = 0.6; } };
  /* The camera steps back while he carries something big, as far as the walls allow. */
  let back = 0; const step = (dt, to) => { if (save.view) { back = 0; return; } back = lerp(back, to, damp(to > back ? 2.2 : 3, dt)); if (back < 0.05) return; camera.getWorldDirection(t1).negate(); const h = cast(camera.position, t1, back + 0.6), d = Math.max(0, h ? Math.min(back, h.t - 0.6) : back); camera.position.addScaledVector(t1, d); camera.position.y = Math.max(camera.position.y + back * 0.05, surface(camera.position.x, camera.position.z) + 0.5); };
  const smoke = (p, size = 1, dark = 0.05, a = 0.6, v = null, life = 3) => fx.smoke.emit(p.x + R() * size, p.y + R() * size, p.z + R() * size, 2 + R() * 2 + (v ? v.x * 0.3 : 0), 3 + Math.random() * 3, 1 + R() * 2 + (v ? v.z * 0.3 : 0), life + Math.random(), size, size * 5, dark, dark, dark, a, 0.35, -0.5);
  const flame = (p, size = 1) => fx.glow.emit(p.x + R() * size * 1.6, p.y + R() * size, p.z + R() * size * 1.6, 1 + R() * 2, 3 + Math.random() * 4, R() * 2, 0.4 + Math.random() * 0.4, size * 1.6, size * 0.3, 3, 1 + Math.random() * 0.5, 0.18, 0.7, 1);
  const every = (o, k, dt, gap) => { o[k] = (o[k] || 0) + dt; let n = 0; while (o[k] > gap && n < 4) { o[k] -= gap; n++; } if (o[k] > gap) o[k] = 0; return n; };

  /* ---------- 1. the helicopter ---------- */
  function helicall() {
    const lv = level(), p = heli.position; let st = 'wait', v = V(), yaw = Math.random() * 6, t = 0, off = 0, left = 150 - lv * 6, sink = 4.4 + lv * 0.55, hull = 100, spin = 0, c = null, w = V(), h0 = 1, knock = 0, sway = V(), landed = 0, away = null, from = V();
    for (let i = 0; i < 60; i++) { const a = R() * 2, d = 620 + Math.random() * 420, x = SHIP.x - Math.sin(a) * d, z = SHIP.z - Math.cos(a) * d, y = 400 + Math.random() * 60, dn = cast(t1.set(x, y, z), t2.set(0, -1, 0), 900)?.t ?? 400; c = V(x, y, z); if (dn > 230 && flatTo(c, me.p) > 260 && c.length() > 420) break; }
    p.copy(c); show(heli, true); const { main, tail } = heli.userData; heli.rotation.set(0, yaw, 0);
    const turn = (dt, k) => { main.rotation.y += dt * 26 * k; tail.rotation.x += dt * 34 * k; }, hurtSmoke = dt => { for (let n = every(w, 's', dt, 0.045); n--;) { t1.set(0, 1.1, -2).applyQuaternion(heli.quaternion).add(p); smoke(t1, 0.8, 0.05, 0.6, v, 2.6); if (Math.random() < 0.5) flame(t1, 0.7); } }, far = () => cast(p, t2.set(0, -1, 0), 900)?.t ?? p.y - SEA;
    const gone = () => { fx.boom(p.clone(), 3.2, camera.position); fx.debris(p.clone(), v.clone(), 16, 1.6, collide); sfx.boom(p.distanceTo(camera.position)); jolt(0.6); show(heli, false); if (me.load?.carry === 'up') me.load = null; };
    return {
      id: 'heli', name: 'Helicopter going down', won: 'Helicopter caught', ask: 'Falling helicopter', reach: 330, at: () => p,
      say: `Rescue helicopter in trouble near the ${CITY.water}. The engine is burning.`,
      idle(dt) { t += dt; yaw += dt * 0.35; p.set(c.x + Math.sin(t * 0.25) * 26, c.y + Math.sin(t * 0.8) * 3, c.z + Math.cos(t * 0.25) * 26); heli.rotation.set(Math.sin(t * 1.7) * 0.07, yaw, Math.sin(t * 1.3) * 0.1); turn(dt, 1); if (p.distanceTo(camera.position) < 1500) hurtSmoke(dt); hum.set('rotor', loud(p) * 0.5); },
      begin() { st = 'fall'; h0 = Math.max(30, far()); say('Its tail rotor has gone. Get underneath and catch it!'); sfx.crash?.(p.distanceTo(camera.position)); },
      run(dt) {
        t += dt; knock -= dt; hum.set('rotor', loud(p) * 0.5); if (st !== 'down') { left -= dt; hurtSmoke(dt); }
        if (st === 'fall') {
          spin = lerp(spin, 2.1, damp(0.6, dt)); yaw += spin * dt; turn(dt, 0.55); v.set(Math.sin(t * 0.4) * 5, lerp(v.y, -sink, damp(0.7, dt)), Math.cos(t * 0.4) * 5); p.addScaledVector(v, dt); heli.rotation.set(0.12 + Math.sin(t * 2) * 0.08, yaw, 0.2 * Math.sin(t * 1.6));
          t1.copy(p).y -= HELD; const d = t1.distanceTo(me.p), rel = t2.subVectors(me.v, v).length();
          if (me.alive && d < 26 && d > 0.01 && rel < 60) { const k = 1 - d / 26; me.v.lerp(t2.subVectors(t1, me.p).multiplyScalar(1.6).add(v), damp(2.6 * k, dt)); } // the suit helps to match its fall
          if (me.alive && !room()?.foot && d < 5.5 && rel < 38) { st = 'carry'; off = t1.subVectors(p, me.p).length(); from.subVectors(p, me.p); w.k = 0; me.load = { top: TOW, pull: 2, carry: 'up' }; me.ground = false; me.v.multiplyScalar(0.35).addScaledVector(v, 0.5); jolt(0.5); sfx.land(0.6); sfx.hit(); say('You have it. Bring it to the rescue ship, and land it gently.'); }
          else if (far() < 2.2 || inside(p.x, p.y, p.z, 1.5)) { gone(); return { ok: false, text: 'The helicopter hit the ground.' }; }
        } else if (st === 'carry') {
          laden(); w.k = Math.min(1, w.k + dt * 2); turn(dt, 0.4); spin = lerp(spin, 0, damp(3, dt)); let dy = (me.yaw + 1.25 - yaw) % 6.283; if (dy > Math.PI) dy -= 6.283; if (dy < -Math.PI) dy += 6.283; yaw += spin * dt + dy * damp(1.4, dt);
          p.copy(me.p).add(t1.set(from.x * (1 - smooth(0, 1, w.k)), lerp(from.y, HELD, smooth(0, 1, w.k)), from.z * (1 - smooth(0, 1, w.k)))); v.copy(me.v);
          t1.copy(p).y += 0.8; const y0 = t1.y; if (collide(t1, 3, N)) { const into = -me.v.dot(N); if (N.y < 0.8 || y0 - t1.y < 0) { me.p.add(t1.sub(p)).y -= 0.8; } if (into > 0) me.v.addScaledVector(N, into * 1.2); if (into > 7 && knock <= 0) { knock = 0.7; hull -= into * 1.6; jolt(0.5); sfx.crash(4); fx.spark(p.clone().addScaledVector(N, -2.5), N, '#ffc27a', 26, 12); note(hull > 0 ? 'Careful, it will not take many knocks like that' : 'It broke up', 2); } p.copy(me.p).y += HELD; }
          sway.lerp(t1.copy(me.acc).multiplyScalar(0.012).clampLength(0, 0.35), damp(3, dt)); heli.rotation.set(sway.z * Math.cos(yaw) + sway.x * Math.sin(yaw) + Math.sin(t * 2.1) * 0.02, yaw, -sway.x * Math.cos(yaw) + sway.z * Math.sin(yaw) + Math.sin(t * 1.7) * 0.03);
          if (hull <= 0 || left <= 0) { gone(); return { ok: false, text: left <= 0 ? 'The fire reached the fuel.' : 'The helicopter was knocked apart.' }; }
          if (flatTo(p, PAD) < 9 && p.y - PAD.y < 9 && me.v.length() < 26) { st = 'down'; landed = 0; from.copy(p); me.load = { top: 12, pull: 0, carry: 'up' }; v.set(-me.v.x, 0, -me.v.z); const a = flatTo(me.p, PAD) > 1 ? Math.atan2(me.p.x - PAD.x, me.p.z - PAD.z) : me.yaw + Math.PI; away = V(PAD.x + Math.sin(a) * 6.5, PAD.y + 1.05, PAD.z + Math.cos(a) * 6.5); w.a = me.p.clone(); }
        } else { // the last metres: he sets it on its skids and steps clear
          landed += dt; laden(); turn(dt, Math.max(0, 0.4 - landed * 0.1)); const k = smooth(0, 1.5, landed); p.set(lerp(from.x, PAD.x, k), lerp(from.y, PAD.y + 1.76, k), lerp(from.z, PAD.z, k)); heli.rotation.set(heli.rotation.x * 0.9, yaw, heli.rotation.z * 0.9);
          me.v.set(0, 0, 0); me.p.lerpVectors(w.a, away, smooth(0.1, 1.5, landed)); if (landed > 0.6 && me.load) me.load.carry = null; me.hp = Math.max(me.hp, 1);
          if (landed > 1.5) { me.load = null; me.ground = false; sfx.land(0.5); jolt(0.25); fx.ring(t1.copy(PAD).setY(PAD.y + 0.2).clone(), UP, 12, 0.7, '#b8b0a4', 0.35); for (let i = 0; i < 4; i++) { const f = folk.add(PAD.x + 9 + R(), PAD.y, PAD.z - 5 + i * 3, 0, 0); f.call = 'heli'; f.go = { x: PAD.x + 3.5 + R(), z: PAD.z - 2.5 + i * 1.6 }; f.pace = 3.4; f.then = q => { q.to = i < 2 ? 1 : 0; }; } return { ok: true, share: 0.55 + 0.45 * clamp(left / 90) * clamp(hull / 60, 0.5), text: 'The crew is safe on the ship.' }; }
        }
      },
      get back() { return st === 'carry' || st === 'down' ? 6.5 : 0; },
      get arms() { return st === 'carry' || st === 'down' && landed < 0.6 ? 'up' : null; },
      task: () => st === 'fall' ? 'Get right underneath it to catch it' : st === 'carry' ? flatTo(p, PAD) < 120 ? 'Lower it onto the ring on the ship' : `Carry it to the rescue ship on the ${CITY.water}` : 'Setting it down',
      bar: () => st === 'fall' ? clamp(far() / h0) : clamp(hull / 100), barName: () => st === 'fall' ? 'Height' : 'Helicopter', clock: () => st === 'fall' ? far() / Math.max(sink * 0.9, -v.y) : left,
      hud(h) { if (st === 'fall') { t1.copy(p).y -= HELD; h.mark(t1, 'Catch it here', hot, 1.6); } else if (st === 'carry') h.mark(PAD, 'Set it down', mint, 9); }, goal: () => st === 'fall' ? p : PAD,
      later: 14, end() { show(heli, false); hum.set('rotor', 0); for (const f of [...folk.list]) if (f.call === 'heli') folk.drop(f); if (/up/.test(me.load?.carry)) me.load = null; },
    };
  }

  /* ---------- 2. the train ---------- */
  function traincall() {
    const lv = level(), TOP = 39 + lv; let st = 'wait', t = 0, on = 0, wide = 1, hold = null, lost = 0, dir = V(), crashed = 0, first = 0, begun = 0, W = {}; rail.reset(); rail.wait = 0; rail.wild = (dt, v) => v + clamp((st === 'wait' ? 30 : TOP) - v, -3 * dt, 2.4 * dt);
    rail.onCrash = p => { if (++crashed > 5) return; fx.boom(p, 2.2, camera.position); sfx.boom(p.distanceTo(camera.position)); fx.debris(p, V(0, 6, 0), 12, 1.6, collide); people.scare(p, 90); traffic.blast(p, 7, 60, 5); };
    const push = dt => { // called by the train itself for its new speed
      const v = rail.v; if (!hold) return v + clamp(TOP - v, 0, 1.6 * dt); const k = G.key, st1 = kit.stick?.y || 0, w = k.KeyW || k.ArrowUp || st1 > 0.3, hard = w && (k.ShiftLeft || k.ShiftRight) && !me.spent && me.en > 0.03; if (hard) me.en = Math.max(0, me.en - 0.17 * dt); if (me.en <= 0.03) me.spent = true; on = lerp(on, w ? hard ? 1.75 : 1 : 0, damp(4, dt)); return v + (w ? -(1.15 + lv * -0.03) * on : 0.9) * dt; };
    return {
      id: 'train', name: 'Runaway train', won: 'Train stopped', ask: 'Runaway train', reach: 260, at: () => rail.nose(),
      say: 'An overhead train is not answering its brakes, and it is picking up speed.',
      idle(dt) { t += dt; hum.set('wheels', loud(rail.nose(), 20) * 0.5); },
      begin() { st = 'run'; const gap = rail.cut(3300 - lv * 220, 4); first = rail.left; rail.wild = push; W.gap = gap; say('The track ahead is broken. Get in front of that train and push!'); },
      run(dt) {
        t += dt; const n = rail.nose(), y = rail.yaw; dir.set(Math.sin(y), 0, Math.cos(y)); hum.set('wheels', loud(n, 20) * clamp(rail.v / 30));
        if (st === 'run') {
          if (rail.left <= 0.5 || rail.left > first + 900) { st = 'over'; begun = 0; if (hold) { hold = null; me.load = null; me.v.set(-dir.x * 6, 14, -dir.z * 6); } }
          else if (!hold) {
            t1.subVectors(me.p, n); const a = t1.dot(dir), b = t1.x * dir.z - t1.z * dir.x, near = Math.hypot(b, t1.y), lead = a > 0 && a < 34 && near < 8 && me.alive && !room()?.foot && !me.dg;
            if (lead && a > 1) { t2.copy(dir).multiplyScalar(rail.v - Math.min(16, a * 1.2)).addScaledVector(UP, -t1.y * 2.4); t2.x -= dir.z * b * 2.4; t2.z += dir.x * b * 2.4; me.v.lerp(t2, damp(3.4 * (1 - near / 9), dt)); }
            if (lead && a < 3.2 && near < 3.4) { hold = { k: 0, p: me.p.clone().sub(n) }; me.load = { top: 60, pull: 0, carry: 'push' }; jolt(0.7); sfx.crash(2); sfx.land(0.8); fx.spark(n.clone(), dir, '#ffc27a', 40, 16); say('Now hold W and push. Boost helps.'); if (touch) say('Now push the stick forward. Boost helps.'); }
          } else {
            laden(); hold.k = Math.min(1, hold.k + dt * 3); const k = G.key; if (k.KeyS || k.KeyQ || k.KeyE || !me.alive || (k.Space && hold.k >= 1 && me.sp > 0.35)) { hold = null; me.load = null; me.v.copy(dir).multiplyScalar(rail.v + 12).addScaledVector(UP, 9); }
            else {
              const shake = on * 0.03 * smooth(0, 20, rail.v); t1.copy(dir).multiplyScalar(1.02).add(n); t1.y += -0.15 + R() * shake; t2.copy(hold.p).multiplyScalar(1 - smooth(0, 1, hold.k)); t1.add(t2); t2.subVectors(t1, me.p); me.p.copy(t1); camera.position.add(t2); me.v.copy(dir).multiplyScalar(rail.v); me.ground = false; me.fall = 0; me.lift = 0.2;
              let d = (y + Math.PI - me.yaw) % 6.283; if (d > Math.PI) d -= 6.283; if (d < -Math.PI) d += 6.283; if (hold.k < 1 || !rail.nq.straight) me.yaw += d * damp(hold.k < 1 ? 9 : 2.5, dt); me.face = y + Math.PI;
              // body leans into it, boots on the sleepers
              const lean = 0.5 + 0.12 * Math.min(1, on); suit.root.quaternion.setFromAxisAngle(UP, me.face).multiply(q2.setFromAxisAngle(t2.set(1, 0, 0), lean)); suit.root.position.copy(me.p).add(t2.set(0, -1, 0).applyQuaternion(suit.root.quaternion)).addScaledVector(dir, 0.42); me.q.copy(suit.root.quaternion); me.w.set(0, 0, 0);
              if (on > 0.1) { fx.shake = Math.max(fx.shake, 0.14 + 0.2 * on * smooth(4, 30, rail.v)); for (let i = every(W, 's', dt, 0.016); i--;) for (const s of [-1, 1]) { t1.copy(n).addScaledVector(dir, 1.7); t1.x += dir.z * s * 0.3; t1.z -= dir.x * s * 0.3; t1.y = n.y - 1.95; if (rail.v > 1) fx.spark(t1, t2.copy(dir).multiplyScalar(0.4).addScaledVector(UP, 0.7), '#ffc27a', 2, 4 + rail.v * 0.3); const L = rail.cars[Math.random() * 4 | 0], side = R() > 0 ? 1 : -1; if (rail.v > 2) { t1.copy(L.p).add(t2.set(Math.cos(L.yaw) * side * 0.8, -0.1, -Math.sin(L.yaw) * side * 0.8)).addScaledVector(dir, R() * 12); fx.spark(t1, t2.copy(dir).multiplyScalar(0.8).addScaledVector(UP, 0.3), '#ff9a4a', 1, 9); } } }
            }
          }
          if (rail.v < 0.35) { rail.v = 0; rail.wild = () => 0; const left = rail.left; if (hold) { hold = null; me.load = null; me.v.copy(dir).multiplyScalar(5).addScaledVector(UP, 5); } st = 'safe'; sfx.settle?.(); sfx.ring(); return { ok: true, share: 0.55 + 0.45 * clamp(left / (first * 0.6)), text: `Stopped ${Math.round(left)} metres from the edge.` }; }
        } else if (st === 'over') { begun += rail.v * dt; for (let i = 0; i < 4; i++) if (begun > i * 15.6 + 6) rail.spill(i); if (begun > 3 * 15.6 + 30 || (lost += dt) > 9) { rail.wild = () => 0; return { ok: false, text: 'The train went over the edge.' }; } }
      },
      get back() { return hold ? 1.6 : 0; },
      get arms() { return hold ? 'push' : null; },
      task: () => st === 'over' ? 'The train is falling' : hold ? touch ? 'Push the stick forward to slow it. Boost pushes harder' : 'Hold W to push. Shift pushes harder' : 'Fly ahead of it and let it come to your hands',
      bar: () => st === 'over' ? 0 : clamp(rail.left / first), barName: () => 'Track left', clock: () => st === 'over' ? 0 : rail.v > 1 ? rail.left / rail.v : 99, more: () => `${Math.round(rail.v * 3.6)} km/h`,
      hud(h) { if (!hold && st === 'run') { t1.copy(rail.nose()).addScaledVector(dir, 7); h.mark(t1, 'Get in front', hot, 1.8); } if (st === 'run' && W.gap) h.mark(W.gap, 'Broken track', h.hot, 6); }, goal: () => rail.nose(),
      later: 16, end() { hum.set('wheels', 0); rail.onCrash = null; if (me.load?.carry === 'push') me.load = null; if (st !== 'wait' || rail.gone.length) rail.reset(me.p); else rail.wild = null; },
    };
  }

  /* ---------- 3. the bridge ---------- */
  function bridgecall() {
    const lv = level(), B = CITY.bridge, sy = Math.sin(B.yaw), cy = Math.cos(B.yaw), far = R() * 160, X = B.x + sy * far, Y = B.y, Z = B.z + cy * far, c = V(X, Y + 1, Z), px = (x, z) => X + x * cy + z * sy, pz = (x, z) => Z - x * sy + z * cy, /* x across the deck, z along it */ mine = [], undo = [], W = {}; let st = 'wait', safe = 100, wave = 0, wait = 0, t = 0, hits = 0;
    const plan = [[['mite', 4 + (lv >> 1)]], [['mite', 3 + (lv >> 1)], ['hornet', 1 + (lv >> 1)]], [['hornet', 2 + (lv >> 1)], ['warden', 1], ['mite', 2]]];
    const spot = [[-6.2, -19, 0.12], [5.4, -2, Math.PI - 0.06], [-5.4, 16, 0.05]].map(([x, z, a], i) => { const b = buses[i], t = a + B.yaw, wx = px(x, z), wz = pz(x, z); b.position.set(wx, Y, wz); b.rotation.set(0, t, 0); show(b, true); undo.push(...[-3.9, 0, 3.9].map(k => wall(wx + Math.sin(t) * k, Y, wz + Math.cos(t) * k, 1.9, Y + 3.3, 1.9))); return { x, z, p: V(wx, Y + 4.4, wz), v: V(), r: 4.8, hurt(d) { hits++; safe = Math.max(0, safe - d * 0.13); fx.spark(t1.set(wx + R() * 4, Y + 1 + Math.random() * 2, wz + R() * 4).clone(), UP, '#ffc27a', 14, 8); if (hits % 4 === 0) sfx.glass(this.p.distanceTo(camera.position)); if (Math.random() < 0.06) sfx.scream(this.p.distanceTo(camera.position)); } }; });
    for (let i = 0; i < 11; i++) { const s = spot[i % 3], u = s.x + (s.x < 0 ? 2.7 : -2.7) + R() * 1.2, w = s.z - 4 + (i / 3 | 0) * 2.3 + R(), f = folk.add(px(u, w), Y, pz(u, w), Math.random() * 6, i % 4 === 3 ? 1 : -1); f.call = 'bridge'; }
    return {
      id: 'bridge', name: 'Drones over the bridge', won: 'Bridge is clear', ask: 'Bridge under attack', reach: 420, at: () => c,
      say: `People are stranded on ${B.name}, and drones are heading for them.`,
      idle(dt) { t += dt; for (let n = every(W, 's', dt, 0.12); n--;) smoke(t1.set(px(spot[1].x, spot[1].z + 5), Y + 3, pz(spot[1].x, spot[1].z + 5)), 0.7, 0.07, 0.5); },
      begin() { st = 'fight'; wait = 0.5; say('Keep the drones off those buses.'); },
      run(dt) {
        t += dt; this.idle(0); for (let n = every(W, 's', dt, 0.1); n--;) { t1.set(px(spot[1].x, spot[1].z + 5), Y + 3, pz(spot[1].x, spot[1].z + 5)); smoke(t1, 0.7, 0.07, 0.5); if (Math.random() < 0.4) flame(t1, 0.6); }
        for (let i = mine.length; i--;) { const d = mine[i]; if (d.dead) { mine.splice(i, 1); continue; } if (d.prey && d.hp < d.max && Math.random() < dt * 0.8) d.prey = null; } // one that is hit turns on you
        wait -= dt; if (wave < plan.length && (wait <= 0 && !mine.length || wait < -28)) { for (const [k, n] of plan[wave]) for (let i = 0; i < n; i++) { const d = war.spawn(k, t1.set(X, 120, Z)); d.prey = Math.random() < 0.8 ? pick(spot) : null; mine.push(d); } wave++; wait = 1.5; sfx.lock(); if (wave > 1) note(wave === plan.length ? 'The last of them, with a warden' : 'More of them coming in', 2.5); }
        if (safe <= 0) return { ok: false, text: 'Too many people were hurt. Other crews are taking over.' };
        if (wave === plan.length && !mine.length && wait < 0.5) { for (const f of folk.list) if (f.call === 'bridge') { f.to = Math.random() < 0.75 ? 1 : 0; f.yaw = Math.atan2(me.p.x - f.p.x, me.p.z - f.p.z); } return { ok: true, share: 0.4 + 0.6 * safe / 100, text: `${Math.round(safe)}% safe. They are waving at you.` }; }
      },
      arms: null, task: () => `Shoot them down before they reach the buses. Group ${Math.max(1, wave)} of ${plan.length}`, bar: () => safe / 100, barName: () => 'People safe', clock: () => null,
      hud(h) { if (me.p.distanceTo(c) > 90) h.mark(c, 'Stranded people', mint, 14); }, goal: () => c,
      later: 16, end() { for (const d of [...war.drones]) if (mine.includes(d)) { d.g.removeFromParent(); war.drones.splice(war.drones.indexOf(d), 1); } buses.forEach(b => show(b, false)); undo.forEach(f => f()); for (const f of [...folk.list]) if (f.call === 'bridge') folk.drop(f); },
    };
  }

  /* ---------- 4. the burning tower ---------- */
  const L = CITY.rail, railAt = (x, z, m) => !!L && x > L.x0 - m && x < L.x1 + m && z > L.z0 - m && z < L.z1 + m && !(x > L.x0 + m && x < L.x1 - m && z > L.z0 + m && z < L.z1 - m);
  function firecall() {
    const lv = level(), W = {}, undo = []; let b = null, spots, zone, side, dx, dz, turn; const loc = (x, z) => V(zone.x + dz * x + dx * z, 0, zone.z - dx * x + dz * z); /* x across the street, z along it */ const list = city.blds.filter(q => !q.state && q.h > 62 + lv * 6 && q.h < 130 && q.hx > 9 && q.hz > 9 && flatTo(q, me.p) < 1500).map(q => ({ q, d: Math.abs(flatTo(q, me.p) - 480) + Math.random() * 260 })).sort((a, c) => a.d - c.d);
    for (const { q } of list.slice(0, 60)) {
      const s = ny.near(q.x, q.z, 80); if (!s || surface(s.x, s.z) !== 0 || railAt(s.x, s.z, 18) || [-16, -8, 0, 8, 16].some(k => inside(s.x + s.dx * k, 4, s.z + s.dz * k, 3))) continue; const got = [];
      for (let i = 0; i < 90 && got.length < 6; i++) { const near = got[0], x = near ? near.x + R() * 13 : q.x + R() * 1.7 * q.hx, y = near ? near.z + R() * 13 : q.z + R() * 1.7 * q.hz, h = cast(t1.set(x, q.top + 14, y), t2.set(0, -1, 0), 30); if (!h) continue; const top = q.top + 14 - h.t; if (Math.abs(top - q.top) > 0.7 || got.some(g => Math.hypot(g.x - x, g.z - y) < 1.5) || inside(x, top + 1.3, y, 0.9) || [[1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]].some(([a, c]) => !inside(x + a, top - 0.4, y + c, 0))) continue; got.push(V(x, top, y)); }
      if (got.length === 6) { b = q; spots = got; zone = V(s.x, 0, s.z); dx = s.dx; dz = s.dz; turn = Math.atan2(dx, dz); side = (q.x - s.x) * dz - (q.z - s.z) * dx < 0 ? -1 : 1; break; }
    }
    if (!b) return null;
    const c = V(b.x, b.top + 2, b.z), was = b.shown, all = 6, burn = [], left0 = 185 - lv * 8; let st = 'wait', left = left0, saved = 0, t = 0; const held = [], roof = spots.map(p => { const f = folk.add(p.x, p.y, p.z, Math.random() * 6, 1); f.call = 'fire'; f.up = true; return f; }); wreck.show(b, Math.max(was, 0.42));
    for (const [u, w] of [[-1, 0], [0, 1], [0, -1], [1, 0]]) for (const k of [0.45, 0.62, 0.8]) { t1.set(b.x + u * (b.hx + 14), b.h * k, b.z + w * (b.hz + 14)); const h = cast(t1, t2.set(-u, 0, -w), 40); if (h?.b?.o === b) burn.push(t1.clone().addScaledVector(t2, h.t - 0.6)); }
    { const far = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, d]) => V(b.x + a * b.hx * 0.75, b.top - 1, b.z + d * b.hz * 0.75)).sort((a, d) => flatTo(d, spots[0]) - flatTo(a, spots[0])); var plume = far.slice(0, 2); }
    amb.position.copy(loc(side * 3.4, 12.5)); amb.rotation.set(0, turn, 0); eng.position.copy(loc(side * 3.2, -13.5)); eng.rotation.set(0, turn + Math.PI, 0); const box = (o, w, y, l) => wall(o.position.x, 0, o.position.z, Math.abs(dz) * w + Math.abs(dx) * l, y, Math.abs(dx) * w + Math.abs(dz) * l); ring.position.copy(zone).setY(0.06); undo.push(box(amb, 1.25, 2.8, 3.1), box(eng, 1.35, 3.4, 4.4)); const nearby = traffic.lanes.map(l => [l, ny.meets(l, zone, 9)]).filter(q => q[1] !== null);
    for (let i = 0; i < 3; i++) { const p = loc(side * (3.2 + i * 0.4), 7.6 - i * 7), f = folk.add(p.x, 0, p.z, turn + side * -HP, 0); f.call = 'fire'; }
    const fires = dt => { const near = c.distanceTo(camera.position); hum.set('fire', loud(c, 40) * 0.5); if (near > 1700) return; for (let n = every(W, 'f', dt, near < 500 ? 0.02 : 0.05); n--;) { const p = pick(burn) || c; if (Math.random() < 0.3) { const e = plume[Math.random() * plume.length | 0], g = 0.09 + Math.random() * 0.05; fx.smoke.emit(e.x + R() * 5, e.y, e.z + R() * 5, 4 + R() * 3, 8 + Math.random() * 5, 2 + R() * 3, 8 + Math.random() * 3, 5, 26, g, g * 0.95, g * 0.9, 0.62, 0.12, -0.3); flame(e, 3); } smoke(p, 2.6, 0.06, 0.55, null, 3.6); if (near < 700) flame(p, 2.4); } };
    const hold = dt => { // the street stays closed around the crews
      if (flatTo(camera.position, zone) > 900) return; for (const [l, at] of nearby) for (const q of l.cars) { if (q.st) continue; const to = at - q.s; if (Math.abs(to) < 19) { q.s += (to > 0 ? to + 20 : 20 - Math.abs(to)); if (q.s > l.b - l.a) q.s -= l.b - l.a; W.sort = true; } else if (to > 0 && to < 34) q.stop = Math.max(q.stop, 0.4); } if (W.sort) { W.sort = false; for (const [l] of nearby) l.cars.sort((a, c) => a.s - c.s); } void dt; };
    [amb, eng, ring].forEach(o => show(o, true)); pillar.position.copy(plume[0]).setY(b.top - 3); show(pillar, true);
    return {
      id: 'fire', name: 'Tower on fire', won: 'Rescue complete', ask: 'Tower on fire', reach: 210, at: () => c,
      say: 'A tower is burning, and there are people on the roof.',
      idle(dt) { t += dt; fires(dt); hold(dt); },
      begin() { st = 'go'; say('Six people on the roof. You can carry two at a time down to the ambulance.'); },
      run(dt) {
        t += dt; left -= dt; fires(dt); hold(dt); if (b.state) { st = 'done'; return { ok: saved > 0, share: saved / all * 0.4, text: 'The tower came down.' }; }
        const slow = me.v.length() < 8, body = suit.root.quaternion;
        for (const f of roof) { if (!f.up || f.held) continue; const d = flatTo(f.p, me.p), dy = me.p.y - 1 - f.p.y; if (d < 11 && Math.abs(dy) < 3 && slow && held.length < 2 && me.alive) { f.yaw = Math.atan2(me.p.x - f.p.x, me.p.z - f.p.z); if (d > 1.7 && !cast(t1.copy(f.p).setY(f.p.y + 1), t2.set(me.p.x - f.p.x, 0, me.p.z - f.p.z).normalize(), d - 0.4)) { f.go = { x: me.p.x, z: me.p.z }; f.pace = 3; f.to = 0; } if (d < 1.9 && !room()?.foot) { f.held = true; f.go = null; f.gait = 0; f.to = 0; f.hang = 0.25; f.q = new THREE.Quaternion(); f.s = held.some(q => q.s === 1) ? -1 : 1; held.push(f); me.load = { top: LIFT + 6, pull: 0, carry: 'hold' }; sfx.click(); if (held.length === 2 || !roof.some(q => q.up && !q.held)) say(pick(['Hold on tight, everyone.', 'Got them. Down to the ambulance.'])); } } else if (f.go) { f.go = null; f.gait = 0; f.to = 1; } }
        if (held.length) {
          laden(); for (const f of held) { t1.set(f.s * 0.62, 0.1, 0.12).applyQuaternion(body); f.p.copy(suit.root.position).add(t1); f.q.copy(body); f.hang = 0.25; }
          if (flatTo(me.p, zone) < 8 && me.p.y < 4.2 && slow && me.alive) { for (const f of held) { f.held = false; f.up = false; f.q = null; f.hang = 0; f.p.set(me.p.x + Math.cos(me.face) * f.s * 1.1, 0, me.p.z - Math.sin(me.face) * f.s * 1.1); f.pace = 2.8; const w = loc(side * 3, 8.3); f.go = { x: w.x + R(), z: w.z }; f.then = q => folk.drop(q); saved++; } held.length = 0; me.load = null; sfx.ring(); note(saved < all ? `${saved} of ${all} safe` : 'Everyone is down', 2); }
        }
        if (saved === all) { st = 'done'; return { ok: true, share: 0.7 + 0.3 * clamp(left / 90), text: 'All six are safe.' }; }
        if (left <= 0) { st = 'done'; return { ok: saved > 0, share: saved / all * 0.7, text: saved ? `${saved} of ${all} by you. The fire crews reached the others.` : 'The fire crews had to go up by themselves.' }; }
      },
      get arms() { return held.length ? 'hold' : null; },
      task: () => held.length === 2 || held.length && !roof.some(f => f.up && !f.held) ? 'Down to the ambulance, and land in the ring' : held.length ? 'Room for one more, or go down now' : 'Land on the roof close to the people', bar: () => saved / all, barName: () => `${saved} of ${all} safe`, clock: () => left,
      hud(h) { if (held.length) h.mark(t1.copy(zone).setY(1.5), 'Ambulance', mint, 5); if (held.length < 2) for (const f of roof) if (f.up && !f.held) { h.mark(t1.copy(f.p).setY(f.p.y + 1), 'Waiting', hot, 0.9); break; } }, goal: () => held.length === 2 ? zone : c,
      later: 14, end() { hum.set('fire', 0); if (!b.state) wreck.show(b, was); [amb, eng, ring, pillar].forEach(o => show(o, false)); undo.forEach(f => f()); for (const f of [...folk.list]) if (f.call === 'fire') folk.drop(f); if (me.load?.carry === 'hold') me.load = null; },
    };
  }

  /* ---------- who calls, and when ---------- */
  const KINDS = { ...(CITY.ship && { heli: helicall }), fire: firecall, ...(CITY.rail && { train: traincall }), ...(CITY.bridge && { bridge: bridgecall }) }; let open = [], cur = null, next = 0, bag = [], over = null, fading = [], count = 0, started = 0;
  const offer = () => { if (!bag.length) bag = Object.keys(KINDS).sort(R); const k = bag.find(q => !open.some(o => o.id === q) && !fading.some(o => o.m.id === q)); if (!k) return; bag.splice(bag.indexOf(k), 1); const m = KINDS[k](); if (!m) return; m.t = 0; open.push(m); sfx.lock(); note(`${m.name}, ${Math.round(m.at().distanceTo(me.p) / 10) * 10} m away`, 3.5); say(m.say); };
  const drop = m => { open = open.filter(o => o !== m); m.end(); };
  const finish = r => {
    const m = cur; cur = null; next = 7; count += r.ok ? 1 : 0; const full = PAY[m.id] + level() * 25, n = r.ok ? Math.round(full * (r.share ?? 1) / 10) * 10 : 0; fading.push({ m, t: m.later });
    if (r.ok) { data.n++; data.best = Math.max(data.best || 0, n); store(); G.earn?.(n); sfx.ring(); } over = { t: 0, ok: r.ok, name: r.ok ? m.won : m.name, text: r.text, n }; say(r.ok ? pick(['Well done.', 'That was good work.', 'They will talk about that one.', 'Everyone is safe. Thank you.']) : pick(['We cannot win them all.', 'You tried. There will be others.']));
  };
  const wipe = () => { cur?.end(); open.forEach(o => o.end()); fading.forEach(f => f.m.end()); cur = null; open = []; fading = []; over = null; back = 0; folk.clear(); rail.reset(); hum.hush(); arms = 0; };

  /* ---------- the panel under the compass ---------- */
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function panel(h) {
    const { c, vw, words, ink } = h, W = Math.min(touch ? 300 : 380, vw * 0.42), x = vw / 2 - W / 2, y = touch ? 48 : save.view === 2 ? 92 : 54; let title, text, bar = null, right = '', alpha = 1, col = ink;
    if (cur) { title = cur.name; text = cur.task(); bar = clamp(cur.bar()); const k = cur.clock(); right = cur.more?.() || (k === null ? '' : mmss(Math.max(0, k))); if (k !== null && k < 20 && Math.floor(G.t * 2) % 2) col = h.hot; }
    else if (over) { title = over.name; text = over.text; right = over.ok ? `+${over.n}` : ''; alpha = clamp((6 - over.t) * 2); col = over.ok ? mint : ink; }
    else if (open.length) { title = open.length > 1 ? 'Two calls for help' : 'A call for help'; text = 'Fly to a mark to answer it'; } else return;
    c.save(); c.globalAlpha = alpha; c.font = '500 13px Saira, sans-serif'; const rows = []; let row = ''; for (const w of text.split(' ')) { const t = row ? `${row} ${w}` : w; if (c.measureText(t).width > W - 26) { rows.push(row); row = w; } else row = t; } rows.push(row); const H = 32 + rows.length * 17 + (bar === null ? 0 : 20);
    c.fillStyle = 'rgba(8,24,28,.6)'; c.beginPath(); c.roundRect ? c.roundRect(x, y, W, H, 5) : c.rect(x, y, W, H); c.fill(); c.textAlign = 'left'; c.font = '600 15px Saira, sans-serif'; c.fillStyle = ink; words(title, x + 13, y + 21); c.textAlign = 'right'; c.fillStyle = col; words(right, x + W - 13, y + 21); c.textAlign = 'left'; c.font = '500 13px Saira, sans-serif'; c.fillStyle = 'rgba(243,239,226,.86)'; rows.forEach((r, i) => words(r, x + 13, y + 40 + i * 17));
    if (bar !== null) { const by = y + H - 13, lab = cur.barName(); c.font = '500 12px Saira, sans-serif'; c.fillStyle = ink; const lw = c.measureText(lab).width + 10; words(lab, x + 13, by + 5); c.fillStyle = 'rgba(243,239,226,.2)'; c.fillRect(x + 13 + lw, by - 2, W - 26 - lw, 6); c.fillStyle = bar < 0.3 && cur.id !== 'fire' ? h.hot : mint; c.fillRect(x + 13 + lw, by - 2, (W - 26 - lw) * bar, 6); } c.restore(); c.font = '600 13px Saira, sans-serif'; c.textAlign = 'left';
  }
  const dots = () => cur ? [{ p: cur.goal(), k: 2 }] : open.map(o => ({ p: o.at(), k: 2 }));

  return {
    id: 'calls',
    mode: { name: 'Emergencies', short: 'Rescues', text: `Calls for help come in from all over the city${CITY.ship && CITY.rail && CITY.bridge ? ': a falling helicopter, a runaway train, drones over the bridge, a tower on fire' : ''}. Fly to one to answer it. The points you earn buy better parts at the workbench in your lab.`, more: () => data.n ? ` ${data.n} answered so far.` : '' },
    start() { wipe(); next = 2.5; started = 0; bag = data.n ? [] : ['fire', 'heli', 'bridge', 'train'].filter(k => KINDS[k]); note(touch ? 'Hold Up to lift off. Calls will show as orange marks' : 'Hold Space to take off. Calls will show as orange marks', 5); },
    stop() { wipe(); },
    update(dt) {
      started += dt; if (over && (over.t += dt) > 6) over = null; for (const f of [...fading]) if ((f.t -= dt) <= 0 || f.t < f.m.later - 4 && f.m.goal().distanceTo(me.p) > 700) { f.m.end(); fading.splice(fading.indexOf(f), 1); }
      if (cur) { const r = me.alive ? cur.run(dt) : { ok: false, text: 'Your suit was lost. Other crews are taking over.' }; if (r) finish(r); pose(dt, cur?.arms || null); step(dt, cur?.back || 0); return; }
      pose(dt, null); step(dt, 0); for (const m of [...open]) { m.t += dt; m.idle(dt); if (m.t > WAIT && m.at().distanceTo(me.p) > m.reach + 150) { drop(m); if (!open.length) note(`${m.name}: another crew is there now`, 3); next = Math.min(next, 3); } }
      if (open.length < 2 && (next -= dt) <= 0) { offer(); next = open.length < 2 ? 4 : 8; }
      if (!room()?.foot && me.alive) for (const m of open) if (m.at().distanceTo(me.p) < m.reach) { for (const o of [...open]) if (o !== m) drop(o); open = []; over = null; cur = m; sfx.lock(); m.begin(); break; }
    },
    always(dt) {
      rail.update(dt, camera.position); folk.update(dt);
      if (me.load?.carry !== 'push' && rail.bump(me.p, 1, N)) { const k = me.v.dot(N) - rail.v * (N.x * Math.sin(rail.yaw) + N.z * Math.cos(rail.yaw)); if (k < 0) { me.v.addScaledVector(N, -k * 1.1); if (k < -14) { me.damage(Math.min(30, -k * 0.12)); sfx.hit(); jolt(0.4); fx.spark(me.p.clone(), N, '#ffc27a', 16, 10); } } }
    },
    hud(h) {
      if (cur) cur.hud(h); else for (const o of open) h.mark(o.at(), o.ask, hot, 7); panel(h);
      if (!touch && save.view !== 2) { const r = 56, x = 24 + r, y = 122 + r, cy = Math.cos(me.yaw), sy = Math.sin(me.yaw), range = 1400, at = (p, k) => { const a = p.x - me.p.x, b = p.z - me.p.z; return [(-a * cy + b * sy) / range, (a * sy + b * cy) / range, k]; }; drawMap(h.c, x, y, r, [at(kit.HOME, 1), ...dots().map(d => at(d.p, d.k)), ...(cur?.id === 'bridge' ? war.drones.filter(d => !d.hidden).map(d => at(d.p, 0)) : [])], h.glow); h.c.font = '600 13px Saira, sans-serif'; }
    },
    goal: () => `${count ? `${count} answered   ` : ''}${(save.bank || 0).toLocaleString('en-US')} points to spend`,
    dots,
    key: e => !!me.load?.carry && ['KeyC', 'KeyR', 'KeyQ', 'KeyE'].includes(e.code) && cur?.id !== 'train',
    actors: () => [heli, amb, eng, ring, pillar, ...buses, folk.m, ...rail.cars.map(c => c.o)],
    test: window.__calls = { KINDS, rail, folk, heli, PAD, get cur() { return cur; }, get open() { return open; }, force(k) { wipe(); const m = KINDS[k](); if (m) { m.t = 0; open = [m]; next = 1e9; } return !!m; } },
  };
};
