import * as THREE from 'three';
import { clamp, damp, lerp, smooth, D } from './util.js';
import { Sky, TIMES, U, MIRROR } from './sky.js';
import { makeSurfaces } from './surface.js';
import { City, ny, DECK, SEA, cast as castC, collide as collideC, inside, surface as surfaceC, touched, buried as buriedC } from './city.js';
import { Interior } from './interior.js';
import { makeTouch, GUIDE, FLYING, icon } from './touch.js';
import { WEAK } from './weak.js';
import { makeEditor } from './padedit.js';
import { Suit, SUITS, FINISH, SCHEMES, WEAR, loadSheets, hasSheet } from './suit.js';
import { FX } from './fx.js';
import { Post } from './post.js';
import { Combat } from './combat.js';
import { drawVisor, drawMap } from './visor.js';
import { Wreck } from './wreck.js';
import { People, LIGHT } from './people.js';
import { Traffic } from './traffic.js';
import * as audio from './audio.js';
import { plug } from './plug.js';
import { CITIES, CITY, MAP } from './place.js';

const $ = id => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), sfx = audio.sfx;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const touch = matchMedia('(pointer:coarse)').matches, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ---------- saved choices ---------- */
const save = { suit: 'heron', time: 'dusk', mode: 'patrol', custom: {}, sens: 1, vol: 0.7, quality: 'auto', invert: false, shake: true, blur: true, hints: false, taught: false, best: 0, gate: 0, wreck: 0 };
try { const old = JSON.parse(localStorage.getItem('stormglass') || '{}'); Object.assign(save, old); if (!save.taught) save.mode = 'school'; } catch { save.mode = 'school'; }
if (!(save.line >= 2)) { save.line = 2; save.custom = {}; } // the second suit line-up starts from its own paint
if (save.line < 3) { save.line = 3; if (save.custom) { delete save.custom.heron; delete save.custom.manta; } } // Heron and Manta were redesigned: new colours, other suits keep theirs
if (save.line < 4) { save.line = 4; if (save.custom) { delete save.custom.heron; delete save.custom.tracer; } } // Heron and Tracer again, now as Blender models
if (!save.clean) { save.clean = 1; save.hints = false; } // the list of keys is hidden unless the player switches it on
if (touch && !save.phone) { save.phone = 1; save.quality = 'auto'; } // phones used to be held at the low picture
if (!SUITS[save.suit]) save.suit = 'heron'; if (!TIMES[save.time]) save.time = 'dusk';
const store = () => { try { localStorage.setItem('stormglass', JSON.stringify(save)); } catch {} };
const cfg = id => plug.tune({ ...SUITS[id], id, ...(save.custom[id] || {}) }, id);

/* Inside the tower the walk and the camera feel the room instead of the city. */
let room = null; const cast = (...a) => room?.on ? room.cast(...a) : castC(...a), collide = (...a) => room?.on ? room.collide(...a) : collideC(...a), surface = (...a) => room?.on ? room.surface(...a) : surfaceC(...a), buried = (...a) => room?.on ? null : buriedC(...a);
const G = window.G = { state: 'menu', t: 0, save };
const step = async (p, s) => { $('bar').style.width = p + '%'; BOOT.mark(s); if (!window.__manual) await new Promise(r => setTimeout(r, 30)); };

/* ---------- renderer ---------- */
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); }
catch (e) { $('loadmsg').textContent = 'This browser could not start 3D graphics. Turn on hardware acceleration, or try the latest Chrome, Edge, Firefox or Safari.'; throw e; }
$('stage').append(renderer.domElement);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.3, 16000);
const post = new Post(renderer), lens = { uniforms: post.u }; if (touch) post.u.uSharp.value = 0.8;
/* Picture levels: size of the drawing, edge smoothing samples, contact shadows, reflections in the bay. Automatic starts from what the
   graphics card looks like and then moves up or down to hold a steady 60 frames a second. */
const gpu = (() => { const g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return String(x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)); })();
const soft = /swiftshader|llvmpipe|software|basic render/i.test(gpu), LEVELS = WEAK ? [[0.7, 1, 0, 0], [0.85, 1, 0, 0], [1, 1, 0, 0], [1.25, 0.82, 0, 0], [1.5, 0.76, 0, 0], [1.75, 0.74, 0, 0]] : touch ? [[1, 1, 0, 0], [1.5, 0.75, 0, 0], [1.75, 0.74, 1, 0], [2, 0.72, 1, 1], [2.25, 0.72, 1, 1], [2.5, 0.74, 1, 1], [3, 0.72, 1, 1]] : [[0.5, 1, 0, 0], [0.75, 0.85, 0, 0], [1, 0.8, 1, 0], [1.25, 0.76, 1, 1], [1.5, 0.75, 1, 1], [1.75, 0.72, 1, 1], [2, 0.7, 1, 1], [2, 0.8, 1, 1], [2, 1, 1, 1]], QUAL = { low: 1, medium: 3, high: touch ? 5 : 7 }; // size of the finished picture, how much of it is drawn each frame (post.js puts the rest together over several frames), contact shadows, reflections
BOOT.gpu = gpu; if (BOOT.careful) save.quality = 'auto';
const GL = renderer.getContext(), LIMIT = window.__limit || (soft ? 6000 : 1500), later = ms => new Promise(r => setTimeout(r, ms));
/* Waits until the graphics card has really finished, without blocking the page, and gives up if that takes too long. */
async function finished(what) {
  if (window.__manual) return 0; const f = GL.fenceSync(GL.SYNC_GPU_COMMANDS_COMPLETE, 0), t = performance.now(); GL.flush(); let ms = 0;
  for (;;) { await later(2); ms = performance.now() - t; const q = GL.clientWaitSync(f, 0, 0); if (q === GL.ALREADY_SIGNALED || q === GL.CONDITION_SATISFIED) break; if (GL.isContextLost()) halt(`graphics card gave up during ${what}`); if (ms > 8000) halt(`no answer for 8 s during ${what}`); }
  GL.deleteSync(f); return ms;
}
function halt(why) { if (!BOOT.stopped) { BOOT.stop(why); try { audio.hush(); renderer.forceContextLoss(); } catch {} } throw new Error(why); }
let level = 0, vw = 1, vh = 1, mirrorOn = false, mirAge = 9, strAge = 9;
const mirRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), BAY = new THREE.Box3(new THREE.Vector3(CITY.box[0] - 1000, SEA - 1, CITY.box[2] - 1000), new THREE.Vector3(CITY.box[1] + 1000, SEA + 1, CITY.box[3] + 8600)), eye = new THREE.Frustum(), eyeM = new THREE.Matrix4();
/* The bay's reflection is a small second picture, renewed every other frame, and only while the bay is close enough and in view. */
const nyAt = { x: 1e9, z: 0, d: 0 }, nyShore = c => { if (Math.hypot(c.x - nyAt.x, c.z - nyAt.z) > 30) { nyAt.x = c.x; nyAt.z = c.z; nyAt.d = ny.shoreAt(c.x, c.z, 800); } return nyAt.d; }; // how far the rivers are
const wetPart = () => plug.part('weather');
function reflect() {
  camera.updateMatrixWorld();
  { // low over wet streets the small second picture shows what the road reflects instead
    const c = camera.position, k = mirrorOn && U.uWet.value > 0.04 && c.y > 0.1 ? 1 - smooth(120, 190, c.y) : 0;
    if (k > 0.01) { U.uMirrorK.value = 0; if (++strAge > 1) { strAge = 0; mirAge = 9; wetPart()?.street(); sky.mirror(camera, 0, mirRT, true); } U.uStreetK.value = k; return; } U.uStreetK.value = 0; strAge = 9; }
  const c = camera.position, want = mirrorOn && nyShore(c) < 700 && c.y < 700 && eye.setFromProjectionMatrix(eyeM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsBox(BAY), k = want ? (1 - smooth(450, 700, c.y)) * (1 - smooth(300, 650, nyShore(c))) : 0;
  if (k > 0.01) { U.uMirrorK.value = k; if (++mirAge > 1) { mirAge = 0; sky.mirror(camera, SEA, mirRT); } } else { U.uMirrorK.value = 0; mirAge = 9; }
}
/* A phone is always played sideways. When it is held upright, or its own turning is locked, the whole game is drawn a quarter turned. */
let rot = false, tp = null, told0 = false;
function frame() {
  const W = innerWidth, H = innerHeight, small = touch && Math.min(W, H) < 620, B = document.body, was = rot; rot = small && H > W; vw = rot ? H : W; vh = rot ? W : H; if (!touch) return;
  B.classList.toggle('phone', small); B.classList.toggle('rot', rot); Object.assign(B.style, { width: vw + 'px', height: vh + 'px', transform: rot ? `translateX(${W}px) rotate(90deg)` : '' });
  if (rot && !was && !told0 && !window.__manual) { told0 = true; $('turn').classList.add('on'); setTimeout(() => $('turn').classList.remove('on'), 3200); } if (!rot) $('turn').classList.remove('on');
  // room for the notch and the bar at the bottom, as the screen reports them
  const q = $('safe'), c = getComputedStyle(q); let [t, r, b, l] = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map(k => parseFloat(c[k]) || 0); if (rot) [t, r, b, l] = [r, b, l, t];
  if (small && !l && !r && /iPhone/.test(navigator.userAgent) && Math.max(screen.width, screen.height) / Math.min(screen.width, screen.height) > 2 && vw >= Math.max(screen.width, screen.height) - 2) { l = r = 50; b = Math.max(b, 16); } // inside an app's frame the phone may not say; a full-width picture on a phone with a notch needs it all the same
  l = Math.max(l, 10); r = Math.max(r, 10); const S = B.style; S.setProperty('--vh', vh + 'px'); S.setProperty('--sl', l + 'px'); S.setProperty('--sr', r + 'px'); S.setProperty('--sb', b + 'px'); S.setProperty('--st', t + 'px'); safe = [t, r, b, l]; tp?.layout(vw, vh, rot, safe);
}
let safe = [0, 0, 0, 0];
function resize() {
  frame(); const lv = save.quality === 'auto' ? level : QUAL[save.quality] ?? 3, [pr, part, ao, mir] = LEVELS[lv], r = Math.min(pr, Math.max(1, devicePixelRatio || 1)), drawn = Math.min(1, pr * part / r); U.uGlassK.value = !WEAK && lv > (touch ? 2 : 0) ? 1 : 0; // on a plain screen the same work goes into drawing every dot
  renderer.setPixelRatio(r); renderer.setSize(vw, vh); post.size(renderer.domElement.width, renderer.domElement.height, 0, !!ao, drawn, WEAK ? part < 1 : lv > 0); mirrorOn = !!mir; mirRT.setSize(Math.max(1, renderer.domElement.width * 0.36 | 0), Math.max(1, renderer.domElement.height * 0.36 | 0)); mirAge = 9; if (city) city.near = WEAK ? 0.45 : (touch ? [0.65, 0.8] : [0.6, 0.7, 0.8, 0.9])[lv] ?? 1;
  camera.aspect = vw / vh; camera.updateProjectionMatrix();
  const h = $('hud'), q = Math.min(touch && !WEAK ? 2 : 1.5, devicePixelRatio || 1); h.width = vw * q; h.height = vh * q; h.getContext('2d').setTransform(q, 0, 0, q, 0, 0);
}
const resized = () => { resize(); if (G.ready && G.state === 'pause') G.render(); }; addEventListener('resize', resized); if (touch) addEventListener('orientationchange', () => setTimeout(resized, 350));

/* ---------- world ---------- */
await step(12, 'Raising the city');
const sky = new Sky(renderer, scene); if (touch) sky.thin = 0.7; sky.set(save.time);
await step(14, 'Weathering the walls'); await makeSurfaces(renderer, () => window.__manual ? 0 : new Promise(r => setTimeout(r)));
const city = new City(scene, touch);
sky.before = () => city.sight.whole(); const setTime = t => { save.time = t; sky.set(t); if (touch) renderer.toneMappingExposure *= 1.08; city.update(HOME); sky.bake(G.actors ? G.actors() : []); };
await step(60, 'Fitting the suit');
await loadSheets(window.__manual ? undefined : [save.suit]).catch(e => { console.warn(e); save.suit = 'heron'; return loadSheets(['heron']); }); await step(66, 'Building the suit'); const suit = new Suit(cfg(save.suit)); scene.add(suit.root); suit.assembleT = 9; audio.setBody(suit.cfg.bulk);
const fx = new FX(scene), war = new Combat(scene, fx), wreck = new Wreck(scene, city, sky, fx), people = new People(scene, fx), traffic = new Traffic(scene, city, fx);
scene.traverse(o => { if (o === sky.dome || o.isLight) o.layers.enable(MIRROR); });

/* ---------- player ---------- */
const HOME = V(0, DECK.y, DECK.z0 + 13);
const TOUGH = 0.35; // how much of a hit gets through the armour; battles have their own numbers, HURT in battle.js
const me = { p: HOME.clone().setY(HOME.y + 1), v: V(), yaw: 0, pitch: 0, face: 0, ground: true, hp: 100, en: 1, ammo: 6, reload: 0, alive: true, roll: 0, rollV: 0, bank: 0, T: V(), acc: V(), sway: V(), ctl: V(), push: V(0, -1, 0), lag: V(), w: V(), q: new THREE.Quaternion(), g: 1, charge: 0, lift: 0, fall: 0, squat: 0, crouch: 0, below: 0, beam: 0, heat: 0, side: 0, fly: 0, peekY: 0, peekP: 0, boost: false, down: 0,
  spin(dir, k) { me.w.add(V(dir.z, (Math.random() - 0.5) * 0.4, -dir.x).normalize().multiplyScalar(Math.min(9, k * 0.5))); if (me.ground && k > 6) { me.ground = false; me.lift = 0.1; } },
  damage(n, dir, share = TOUGH) { if (!me.alive || me.dg || G.mode === 'free' || G.mode === 'school') return; me.hp -= n * share; me.sinceHit = 0; G.hurt = Math.max(G.hurt || 0, clamp(n * share / 7, 0.25, 1)); jolt(n * 0.03); sfx.hit(); if (me.hp <= 0) { me.hp = 0; me.alive = false; me.down = 0; fx.boom(me.p, 1.6, camera.position); note('Suit offline. Emergency systems are taking you home.', 4); } } };
const key = {}, mouse = { x: 0, y: 0, l: false, r: false, free: false }, stick = { x: 0, y: 0 };
const aimDir = V(0, 0, 1), aimPt = V(), camPos = V();
let camDist = 6.2, lockSet = [], lockT = 0, orbit = 0.5, orbitP = 0.06, zoom = 1;

const jolt = k => { fx.shake = Math.min(1, fx.shake + k); };
function reset() {
  me.load = null; me.p.copy(HOME).setY(HOME.y + 1); me.v.set(0, 0, 0); me.yaw = me.face = 0; me.pitch = -0.05; me.ground = true; me.alive = true; me.hp = suit.cfg.armour; me.en = 1; me.ammo = suit.cfg.missiles; me.roll = me.rollV = me.beam = me.fly = 0; me.sinceHit = 99; me.T.set(0, 0, 0); me.acc.set(0, 0, 0); me.w.set(0, 0, 0); me.q.identity(); me.charge = me.squat = me.crouch = me.fall = me.lift = 0; me.dive = me.dived = false; me.lp = me.pull = me.jp = me.pace = 0; me.kick = me.kv = me.vent = 0; me.slide = false; me.tk = me.up = me.bk = me.hero = me.ht = me.free = me.knee = me.cin = me.cinV = 0; me.mach = me.hop = me.hopK = me.sp = me.bc = me.tc = me.tp = me.to = me.lean = me.roll = 0; me.dg = null; me.idle = null; me.still = 0; me.sonic = false; me.mk = 0; me.brk = 0; sfx.spinStop?.(); me.pk = [0, 0]; fx.trails.forEach(t => t.clear());
}
let pending = null;
function wear(id, flash = true) {
  if (!hasSheet(id)) { // the picture of this suit is on its way: keep the present one until it is here
    pending = id; if (G.state === 'play') note(`${SUITS[id].name} is coming`, 1.5); else drawMenu();
    return loadSheets([id]).then(() => { if (pending !== id) return; wear(id, flash); if (G.state === 'menu') drawMenu(); }, e => { console.warn(e); if (pending !== id) return; pending = null; note(`${SUITS[id].name} could not be fetched. Check the connection and pick it again.`, 4); if (G.state === 'menu') drawMenu(); });
  }
  pending = null; const other = save.suit !== id;
  save.suit = id; const k = me.hp / (suit.cfg?.armour || 100); suit.build(cfg(id), id); audio.setBody(suit.cfg.bulk); me.hp = clamp(k) * suit.cfg.armour; me.ammo = Math.min(me.ammo, suit.cfg.missiles);
  if (!flash || calm) { suit.assembleT = 1.59; suit.assemble(0.1); } else for (let i = 0; i < 9; i++) setTimeout(sfx.plate, 80 + i * 130 + Math.random() * 60); store(); if (other) plug.tell('wear', id);
}

/* ---------- what the city feels ---------- */
const far0 = p => p.distanceTo(camera.position), pops = [];
const scoring = () => (G.mode === 'rampage' || plug.mode?.mode.scores) && !G.over;
const points = (n, text) => { if (scoring()) war.score += n; plug.tell('points', n, text); if (scoring() || G.mode === 'free') { const o = pops.find(q => q.text === text && q.t < 1.2); if (o) { o.n += n; o.k++; o.t = 0; } else { pops.push({ text, n, k: 1, t: 0 }); if (pops.length > 5) pops.shift(); } } };
const world = war.world = {
  touch(o, d, max, pad) { const a = people.ray(o, d, max, pad), b = traffic.ray(o, d, max, pad); return a && (!b || a.t < b.t) ? { ...a, man: true } : b; },
  shot(t, dmg, dir) { G.hitT = 0.12; const push = dir.clone().multiplyScalar(7).setY(3); if (t.man) people.hurt(t.x, dmg * 4.5, push); else traffic.hurt(t.x, dmg * 2.2, push); people.scare(t.x.p, 45); },
  strike(h, p, dmg, dir) { const b = h.b?.o; if (p.y < 60) people.scare(p, 24); if (!b) return; wreck.cam = camera.position; wreck.hurt(b, dmg, p, dir); if (dmg > 20) { fx.debris(p, h.n.clone().multiplyScalar(6), dmg > 100 ? 10 : 2, dmg > 100 ? 1.5 : 0.5, collide, ['#8d8a83', '#77756f', '#a09a8e']); wreck.glass(p, dir, dmg > 100 ? 26 : 5); sfx.glass(far0(p)); if (dmg > 100) sfx.rubble(far0(p)); } },
  boom(p, r) { people.blast(p, r * 1.15, 150, 15); traffic.blast(p, r * 0.8, 130); },
};
wreck.cam = people.cam = traffic.cam = camera.position;
wreck.onFall = b => { fx.unmark(b); points(Math.round((200 + b.h * 8) / 10) * 10, 'Building down'); people.scare(V(b.x, 0, b.z), 150, 1.6); traffic.scare(V(b.x, 0, b.z), 130); };
wreck.onCrush = (p, r) => { people.blast(p, r, 130, 11); traffic.blast(p, r * 0.9, 90, 9); };
traffic.onBlow = (c, p) => { points(100, 'Car wrecked'); war.thump(p, camera.position); const run = me.ground && Math.hypot(me.v.x, me.v.z) > 22; if (run) me.fixed = true; war.shove(p, 9, 9); if (run) me.fixed = false; people.blast(p, 7, 120, 11); };
let warned = 0; people.onHurt = (o, dead) => { if (G.mode === 'patrol' || G.mode === 'gates') { war.score = Math.max(0, war.score - 50); if (G.t - warned > 6) { warned = G.t; note('Careful, people are down there. Hurting them costs points.', 3); } } else points(dead ? 50 : 20, dead ? 'Person down' : 'Person hurt'); };
/* Rampage: three minutes, with security drones that come faster the more is broken. */
const alertLevel = () => clamp(Math.floor(war.score / 2500) + 1, 1, 5);
function rampage(dt) {
  if (G.over) return; G.left -= dt; G.call -= dt; const a = alertLevel(); if (G.left <= 0 || !me.alive) { G.over = true; const best = war.score > save.wreck; if (best) save.wreck = war.score; store(); plug.tell('end', 'rampage', { score: war.score, best }); note(`${me.alive ? 'Time is up' : 'Suit lost'}. ${war.score} points, ${wreck.count} building${wreck.count === 1 ? '' : 's'} down${best ? ', your best yet' : `, best ${save.wreck}`}. ${touch ? 'Tap Again' : 'Press Enter'} to go again.`, 9); sfx.ring(); return; }
  if (G.call <= 0 && war.score > 0) { G.call = 13 - a * 1.8; if (war.drones.length < 1 + a * 2) { war.spawn(a > 3 && !war.drones.some(d => d.type === 'warden') ? 'warden' : a > 1 && Math.random() < 0.45 ? 'hornet' : 'mite', me.p); if (a !== G.alarm) { G.alarm = a; note(a === 1 ? 'Security drones are on their way.' : `Alert level ${a} of 5.`, 2.4); } } }
}
function streets(dt) {
  LIGHT.t = G.t; const play = G.state === 'play', c = camera.position; me.look = play ? aimDir : null; if (play) people.update(dt, c, me); else if (people.list.length) people.clear(); else people.b = 0;
  traffic.update(dt, c, me, people); people.done(); wreck.update(dt, c); for (let i = pops.length; i--;) if ((pops[i].t += dt) > 2.6) pops.splice(i, 1);
  if (play) audio.crowd(1 - smooth(8, 130, c.y), people.fear, G.mode === 'rampage' && !G.over ? clamp((alertLevel() - 1) / 2) : 0);
}

/* ---------- gate run ---------- */
const gates = [], gateMat = [new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.6, 2.1) }), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.1, 0.6) })];
{ const path = CITY.gates?.path || [];
  path.forEach(([x, y, z], i) => { while (inside(x, y, z, 17) && y < 600) y += 8; const n = path[Math.min(i + 1, path.length - 1)], q = path[Math.max(0, i - 1)], m = new THREE.Mesh(new THREE.TorusGeometry(13, 0.55, 8, 6), gateMat[0]); m.position.set(x, y, z); m.lookAt(x + n[0] - q[0], y + (n[1] - q[1]) * 0.6, z + n[2] - q[2]); m.visible = false; scene.add(m); gates.push(m); }); }

room = G.room = new Interior({ renderer, scene, camera, post, sky, city, suit, me, G, war, save, sfx, note: (...a) => note(...a), wear, setTime, store, DECK, SUITS, cfg, Suit, needSheet: id => loadSheets([id]), level: () => save.quality === 'auto' ? level : QUAL[save.quality] ?? 3 });

/* ---------- modes ---------- */
const MODES = {
  patrol: { name: 'Patrol', text: 'Waves of rogue drones come for the tower. Shoot them down.' },
  ...(CITY.gates && { gates: { name: 'Gate run', text: CITY.gates.text } }),
  rampage: { name: 'Rampage', text: 'Three minutes to bring down as much of the city as you can. Security drones will try to stop you.' },
  school: { name: 'Flight school', text: 'Start here. Learn each control one step at a time, with no enemies until the end.' },
  free: { name: 'Free flight', text: 'No enemies, no damage, no clock. The whole city is yours to fly through or to break.' },
};
let noteT = 0; const note = (s, t = 3) => { $('note').textContent = s; $('note').classList.add('on'); noteT = t; };
function launch() {
  room.leave('end');
  try { audio.start(); audio.setVolume(save.vol); } catch (e) { console.error(e); } tp?.reset(); if (touch) full(); G.mode = save.mode; war.clear(); reset(); G.state = 'play'; G.gate = 0; G.time = 0; G.running = false; wreck.restore(); people.clear(); traffic.reset(); pops.length = 0; G.over = false; G.left = 180; G.call = 4; G.alarm = 0; document.body.dataset.state = 'play';
  gates.forEach(g => g.visible = G.mode === 'gates'); lock(); resize();
  G.step = G.stepT = 0; coach(); hints(); plug.begin(G.mode);
  if (G.mode !== 'school' && !plug.mode) note(touch ? 'Hold Up to lift off. Tap it to jump' : `Hold Space to take off. Tap it to jump${save.hints ? '' : '. Press K for all keys'}`, 5);
}
/* Android can hide the browser's bars and hold the screen sideways. An iPhone does not offer this to web pages. */
function full() { if (document.fullscreenElement) return; try { const el = document.documentElement, p = (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' }); p?.then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); } catch {} }
function pause() { if (G.state !== 'play') return; G.state = 'pause'; document.body.dataset.state = 'pause'; mouse.l = mouse.r = false; for (const k in key) key[k] = false; tp?.reset(); audio.hush(); document.exitPointerLock?.(); $('resume').focus(); }
function resume() { if (touch) full(); G.state = 'play'; document.body.dataset.state = 'play'; audio.start(); lock(); }
function menu() { room.leave('end'); plug.end(); G.state = 'menu'; document.body.dataset.state = 'menu'; war.clear(); reset(); gates.forEach(g => g.visible = false); fx.beam(V(), V(), suit.glowCol, 0); audio.hush(); store(); drawMenu(); }
function lock() { if (touch || window.__manual) return; const el = renderer.domElement; try { const r = el.requestPointerLock?.(); r?.catch?.(() => { mouse.free = true; }); if (!el.requestPointerLock) mouse.free = true; } catch { mouse.free = true; } }
document.addEventListener('pointerlockerror', () => { mouse.free = true; });
let held = 0; document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) { mouse.free = false; held = performance.now(); } else if (G.state === 'play' && !mouse.free) { if (performance.now() - held < 1500) mouse.free = true; else pause(); } }); // let go straight away means the browser refused, not that the player pressed Esc

/* ---------- flight school ---------- */
const K = (...k) => k.map(x => `<kbd>${x}</kbd>`).join('');
const STEPS = [
  { k: ['Mouse'], tk: ['Drag the right side'], s: 'Look around. Standing still, you circle the suit. Moving, it goes where you look.', need: 1.2, on: dt => { const d = Math.abs(me.yaw - (G.ly ?? me.yaw)) + Math.abs(me.pitch - (G.lp ?? me.pitch)); G.ly = me.yaw; G.lp = me.pitch; return d; } },
  { k: ['Space'], tk: [icon('jump') + 'Up'], s: 'Hold it down to take off. A quick tap only jumps. Climb above 360 m, then let go to hover.', need: 1, on: dt => me.p.y > 355 ? 1 : 0 },
  { k: ['W'], tk: ['Left stick up'], s: 'Hold to fly forward. Keep going for three seconds.', need: 3, on: dt => me.v.length() > 45 ? dt : 0 },
  { k: ['Shift', 'W'], tk: [icon('boost') + 'Boost'], s: 'Boost past 600 km/h. Boost uses energy, the arc on the left.', need: 1, on: () => me.v.length() * 3.6 > 600 ? 1 : 0 },
  { k: ['S'], tk: ['Left stick down'], s: 'Brake. The suit swings upright and slows below 100 km/h.', need: 1, on: () => me.v.length() * 3.6 < 100 ? 1 : 0 },
  { k: ['Left click'], tk: [icon('blast') + 'The big button'], s: 'Fire ten palm blasts.', need: 10, on: () => { const n = (G.shots || 0) - (G.shot0 ?? (G.shot0 = G.shots || 0)); G.shot0 = G.shots || 0; return n; } },
  { k: ['Right click', 'F'], tk: [icon('beam') + 'Beam'], s: 'Hold to fire the chest beam for two seconds.', need: 2, on: dt => me.beam > 0.5 ? dt : 0 },
  { k: ['R'], tk: [icon('missile') + 'Missile'], s: 'Three practice drones are out there. Face them and send missiles. Clear all three any way you like.', need: 3, start: () => { for (let i = 0; i < 3; i++) war.spawn('mite', me.p).cd = 1e9; G.k0 = war.kills; }, on: () => { const n = war.kills - G.k0; G.k0 = war.kills; return n; } },
  { k: ['Shift', 'C'], tk: [icon('hero') + 'Land'], ts: 'Go above a roof or street and tap it. The thrusters cut out and you land on one knee.', s: 'Go above a roof or street and press both together. The thrusters cut out and you land on one knee.', need: 1, on: () => me.hero === 2 ? 1 : 0 },
  { k: ['C'], tk: [icon('down') + 'Dive'], ts: 'Fly back over the city if you are above water. Then tap once to dive. He lands by himself. Tap again on the way to pull out.', s: 'Fly back over the city if you are above water. Then press once to dive. He lands by himself. Press again on the way to pull out.', need: 1, on: () => me.ground && !me.hero ? 1 : 0 },
];
function coach() { const q = STEPS[G.step], on = G.mode === 'school' && !!q; $('coach').classList.toggle('on', on); if (!on) return; $('coachkeys').innerHTML = K(...(touch ? q.tk : q.k)); $('coachtext').textContent = touch && q.ts || q.s; $('coachbar').style.width = '0'; G.stepT = 0; q.start?.(); }
function teach(dt) {
  const q = STEPS[G.step]; if (!q) return; G.stepT += q.on(dt); $('coachbar').style.width = clamp(G.stepT / q.need) * 100 + '%';
  if (G.stepT < q.need) return; sfx.ring(); G.step++; coach();
  if (G.step === STEPS.length) { save.taught = true; save.mode = 'patrol'; store(); note('Flight school finished. Fly as long as you like, or pause and choose Patrol from the hangar.', 7); }
}

/* ---------- controls screen ---------- */
const KEYS = [['Flying', [[['W', 'A', 'S', 'D'], 'Forward, left, brake, right. Keep W held and the speed keeps building. On the ground, walk. Add Shift to run, and keep running to build up to a sprint'], [['Space'], 'On the ground: tap to jump, hold to take off with the sparks. In the air: climb'], [['Shift', 'Space'], 'Leap take-off: hold both on the ground. He crouches, jumps and lights the thrusters in the air'], [['C'], 'Dive at the ground. Press again to pull out. Leave it and he lands on one knee'], [['Z'], 'Go down slowly and land'], [['Shift', 'C'], 'Hero landing: cut the thrusters in the air and drop onto one knee. Space relights them'], [['Shift'], 'Boost, while holding W. Top speed comes twice as fast'], [['Q', 'E'], 'Dodge: a barrel roll in flight, a quick side-step when hovering. Nothing can hurt you during it'], [['G'], 'On the ground outside: step out of the suit. On foot: step back in, or call it to you'], [['Mouse'], 'Standing or hovering: circle all the way around the suit. Moving: steer'], [['Alt', 'Mouse'], 'While moving: hold and look around the suit without changing course. It is the Option key on a Mac']]],
  ['Weapons', [[['Left click'], 'Palm blasts, hold for rapid fire'], [['Right click', 'F'], 'Chest beam, hold. It winds up first, then fires. On a trackpad use F'], [['X'], 'Lotus beam, hold. Both hands gather one big beam. It needs a third of your energy to start'], [['R'], 'Homing missiles at every marked drone. With none marked, one missile goes where you point']]],
  ['View and suit', [[Object.keys(SUITS).map((_, i) => String(i + 1)), 'Change suit in the air'], [['V'], 'View: behind the suit, first person, inside the helmet'], [['B'], 'Camera near, normal or far'], [['T'], 'Time of day'], [['G'], 'Inside the tower: use what is in front of you'], [['Shift', 'H'], 'Open or shut the helmet, to show your face'], [['H'], 'Hide the display'], [['K'], 'Open this screen'], [['P', 'Esc'], 'Pause']]]];
const codeOf = k => ({ Space: ['Space'], Shift: ['ShiftLeft', 'ShiftRight'], Alt: ['AltLeft', 'AltRight'], Esc: ['Escape'] }[k] || (/^\d$/.test(k) ? ['Digit' + k] : /^\w$/.test(k) ? ['Key' + k] : [k]));
$('board').innerHTML = touch ? GUIDE.map(([h, l]) => `<h3>${h}</h3>` + l.map(([ic, n, t]) => `<div class="g"><span>${ic ? `<b class="tb">${icon(ic)}</b>` : '<b class="tb thumb"></b>'}</span><span><strong>${n}</strong>${t}</span></div>`).join('')).join('') : KEYS.map(([h, l]) => `<h3>${h}</h3>` + l.map(([k, t]) => `<div><span>${k.map(x => `<kbd data-c="${codeOf(x).join(' ')}">${x}</kbd>`).join('')}</span><span>${t}</span></div>`).join('')).join('');
$('guide').innerHTML = (touch ? FLYING : [['Lift off', 'Hold Space. A tap only jumps. He crouches, the palms spark and catch, and he jumps into the air on his thrusters. Keep holding to climb. Let go and the suit hovers by itself.'], ['Fly', 'Hold W and look where you want to go. Below about 60 km/h you hover upright. Faster than that the suit tips forward and flies like a wing. Keep holding W and it goes on getting faster, through the sound barrier and up to about 2,300 km/h.'], ['Turn', 'Swing the mouse and hold A or D the same way for the hardest turns. The faster you go, the more room a turn takes.'], ['Boost', 'Add Shift. Watch the Energy bar. It refills when you stop boosting or firing.'], ['Steer with your body', 'Each hand and foot pushes the opposite way to where you go. Tap A or D to slide sideways, and watch which side fires harder.'], ['Stop', 'Hold S to swing the feet forward and brake hard.'], ['Fight', 'Put the crosshair near a drone. It turns red when your shots will reach. A spinning box means missiles are locked: press R.'], ['Break things', 'Everything in the city except your own tower can come down. Three to six missiles or a few seconds of beam bring a building down, and a tall one breaks where you hit it. Its top can fall on its neighbours. Flying into a wall at full speed and hero landings do damage too.'], ['People and cars', 'People walk, stop to film you, run when there is trouble and get knocked down. Shots, explosions and falling buildings hurt them. In Patrol and Gate run that costs points. The city is whole again each time you launch.'], ['Leap', 'On the ground, hold Shift and Space for the quick take-off: crouch, jump, thrusters.'], ['Dive', 'Press C in the air. He shoots at the ground and lands on one knee by himself. Press C again on the way down to pull out and fly on.'], ['Land gently', 'Hold Z. The suit slows itself near the ground. Hitting something above about 120 km/h hurts.'], ['Hero landing', 'In the air, hold Shift and press C. The thrusters cut out, you fall, and the suit lands on one knee and one palm. It works from any height above solid ground and never hurts. Press Space on the way down to call it off.'], ['Out of the suit', 'Stand on the ground, a roof or the hangar deck and press G. The suit opens at the back and you step out. Press G next to it to get back in. Far away from it, G calls it to you.'], ['The lab', 'Walk to the door at the back of the hangar and it opens. Inside, press G when a line on the screen offers something. The lift goes to the theatre, the gym and pool, the penthouse and the observatory.']]).map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join('');
function hints() { document.body.classList.toggle('keys', save.hints && !touch); $('hints').style.display = save.hints && !touch ? '' : 'none'; $('hints').innerHTML = [['W', 'Fly'], ['Shift', 'Boost'], ['Space', 'Up'], ['C', 'Dive on and off'], ['Z', 'Down slowly'], ['Shift + Space', 'Leap take-off'], ['Shift + C', 'Hero landing'], ['S', 'Brake'], ['Click', 'Blast'], ['F', 'Beam'], ['R', 'Missiles'], ['X', 'Lotus beam'], ['Q / E', 'Dodge'], ['G', 'Out of the suit'], ['Shift + H', 'Helmet'], ['V', 'View'], ['Alt', 'Look around'], ['K', 'All controls']].map(([a, b]) => `<kbd data-c="${a === 'Click' ? '' : codeOf(a).join(' ')}">${a}</kbd><span>${b}</span>`).join(''); $('fps').style.display = save.fps ? '' : 'none'; }
let helpFrom = null;
function help(tab = 'keys') { helpFrom ||= document.activeElement; if (G.state === 'play') pause(); $('help').classList.add('on'); for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === tab); for (const q of document.querySelectorAll('[data-pane]')) q.classList.toggle('on', q.dataset.pane === tab); document.querySelector(`[data-tab=${tab}]`).focus(); }
function closeHelp() { $('help').classList.remove('on'); (G.state === 'pause' ? $('resume') : helpFrom)?.focus?.(); helpFrom = null; }
document.addEventListener('click', e => { const b = e.target.closest('[data-open],[data-tab]'); if (b) help(b.dataset.open || b.dataset.tab); });
$('helpx').onclick = closeHelp; $('school').onclick = () => { closeHelp(); save.mode = 'school'; launch(); };
const press = (code, on) => { for (const k of document.querySelectorAll('kbd[data-c]')) if (k.dataset.c.split(' ').includes(code)) { k.classList.toggle('on', on); if (on && k.closest('#board')) $('keytip').textContent = `${k.textContent}: ${{ W: 'fly forward', A: 'slide left', S: 'brake, then fly backward', D: 'slide right', Q: 'dodge left', E: 'dodge right', ...Object.fromEntries(Object.values(SUITS).map((s, i) => [i + 1, s.name + ' suit'])) }[k.textContent] || k.parentNode.nextSibling.textContent}`; } };

/* ---------- input ---------- */
addEventListener('keydown', e => {
  if (e.target.closest?.('input,select')) return;
  if (!e.repeat) press(e.code, true);
  if ($('help').classList.contains('on')) { if (e.code === 'Escape') closeHelp(); else if (e.code === 'Space' && !e.target.closest?.('button')) e.preventDefault(); return; }
  if (G.state === 'play' && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'AltLeft', 'AltRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return; key[e.code] = true;
  if (G.state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) return resume();
  if (e.code === 'KeyK') return help();
  if (G.state !== 'play' || !room.on && !room.foot && !room.busy && (e.code === 'KeyG' && using() || plug.key(e)) || room.key(e)) return;
  const ids = Object.keys(SUITS), n = /^Digit\d$/.test(e.code) ? +e.code[5] - 1 : -1;
  if (ids[n]) pickSuit(ids[n]);
  if (e.code === 'Enter' && G.over) return launch();
  if (e.code === 'KeyR') salvo(); if (e.code === 'KeyQ') dodge(-1); if (e.code === 'KeyE') dodge(1);
  if (e.code === 'KeyV') nextView(); if (e.code === 'KeyC' && !key.ShiftLeft && !key.ShiftRight) dive();
  if (e.code === 'KeyB') nextCam();
  if (e.code === 'KeyT') { nextTime(); note(TIMES[save.time].label, 1.5); }
  if (e.code === 'KeyH') document.body.classList.toggle('nohud');
  if (e.code === 'KeyP' || (e.code === 'Escape' && mouse.free)) pause();
});
addEventListener('keyup', e => { key[e.code] = false; press(e.code, false); });
addEventListener('blur', () => { for (const k in key) key[k] = false; mouse.l = mouse.r = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
const stage = $('stage');
stage.addEventListener('contextmenu', e => e.preventDefault());
const steer = (dx, dy) => look(dx, dy); // flying has a `look` of its own
const peeking = () => key.AltLeft || key.AltRight;
const look = (dx, dy) => { const s = 0.0021 * save.sens, inv = save.invert ? -1 : 1; if (peeking() && G.state === 'play' && !save.view && !room.on && !room.foot) { me.peekY -= dx * s; me.peekP = clamp(me.peekP - dy * s * inv, -1.45 - me.pitch, 1.45 - me.pitch); return; } me.yaw -= dx * s; me.pitch = clamp(me.pitch - dy * s * inv, -1.45, 1.45); };
addEventListener('mousemove', e => {
  if (touch) return;
  if (G.state === 'play') { if (document.pointerLockElement) look(clamp(e.movementX, -250, 250), clamp(e.movementY, -250, 250)); else { mouse.x = e.clientX / vw * 2 - 1; mouse.y = e.clientY / vh * 2 - 1; } }
});
stage.addEventListener('mousedown', e => { if (G.state !== 'play' || touch) return; if (!document.pointerLockElement && !mouse.free) lock(); if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true; if (e.button === 1) { e.preventDefault(); salvo(); } });
addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
// drag to turn the suit around on the deck
let drag = null; const spot = e => rot ? [e.clientY, vh - e.clientX] : [e.clientX, e.clientY];
stage.addEventListener('pointerdown', e => { if (G.state === 'menu') { drag = spot(e); stage.setPointerCapture(e.pointerId); } });
stage.addEventListener('pointermove', e => { if (drag && G.state === 'menu') { const q = spot(e); orbit -= (q[0] - drag[0]) * 0.007; orbitP = clamp(orbitP + (q[1] - drag[1]) * 0.004, -0.12, 0.7); drag = q; G.idle = 0; } });
addEventListener('pointerup', () => { drag = null; });
stage.addEventListener('wheel', e => { if (G.state === 'menu') zoom = clamp(zoom + e.deltaY * 0.001, 0.45, 1.6); }, { passive: true });
if (touch) document.body.classList.add('touch');

/* ---------- weapons ---------- */
const palm = i => suit.J[i ? 'palmR' : 'palmL'].getWorldPosition(V());
/* A shot pushes the suit away from it. On a roof it stops at the edge. */
function footing() { const h = cast(me.p.clone().addScaledVector(V(Math.sin(me.yaw), 0, Math.cos(me.yaw)), -1.1), V(0, -1, 0), 6); return !!h && h.t < 3.2; } // the ray finds bare ground in steps of a metre and a half
const ZONE = 42000; // open sea all round the city, room enough for Mach 10
function shove(v) { if (!me.ground) me.v.addScaledVector(aimDir, -v * 2.2); else if (footing()) { me.v.x -= Math.sin(me.yaw) * v; me.v.z -= Math.cos(me.yaw) * v; } }
function palmFire() {
  const i = me.side = 1 - me.side; suit.fire[i] = 1; me['f' + i] = 0.55; me.heat = suit.cfg.blast / 95; me.en -= 0.012; me.shot = i + 1; // the arm comes up first, then the shot leaves the palm
}
function shotOut(i) {
  const o = palm(i), dir = V().subVectors(aimPt, o).normalize(), c = suit.cfg;
  war.shoot(o, dir, 420, c.blast, suit.glowCol, false); war.bolts.at(-1).v.addScaledVector(me.v, 0.3); me.v.addScaledVector(dir, me.ground ? -0.9 : -1.4); me.kv += 5.5;
  /* no ring from the palm: its lens lights up instead */ fx.light(o, suit.glowCol, save.view ? 8 : 26); fx.spark(o, dir, suit.glowCol, 5, 6); sfx.blast(); G.shots = (G.shots || 0) + 1;
}
function salvo() {
  if (G.state !== 'play' || !me.alive || me.ammo < 1) { if (me.ammo < 1) note('Missiles reloading', 1.2); return; }
  const n = Math.min(Math.floor(me.ammo), Math.max(1, Math.min(lockSet.length * (suit.cfg.missiles > 8 ? 2 : 1), 6))), list = [...lockSet], up = V(0, 1, 0).applyQuaternion(suit.root.quaternion);
  me.ammo -= n; me.reload = 0;
  for (let k = 0; k < n; k++) setTimeout(() => { if (G.state !== 'play') return; const s = k % 2 ? 1 : -1, o = suit.J[s > 0 ? 'shR' : 'shL'].getWorldPosition(V()).addScaledVector(up, 0.2), side = V(Math.cos(me.yaw), 0, -Math.sin(me.yaw)); war.missile(o, aimDir.clone().multiplyScalar(0.7).addScaledVector(V(0, 1, 0), 0.6).addScaledVector(side, -s * 0.45).normalize(), list.length ? list[k % list.length] : null, aimPt); war.missiles.at(-1).v.add(me.v); sfx.missile(); fx.light(o, '#ffb070', 30); }, window.__manual ? 0 : k * 95);
}
/* A soft spring for the camera move: it starts gently as well as ending gently. */
function damp2(o, to, dt) { const w = to > o.cin ? 5.5 : 3.2; let v = o.cinV; for (let i = 0; i < 2; i++) { v += (w * w * (to - o.cin) - 2 * w * v) * dt / 2; o.cin += v * dt / 2; } if (!to && o.cin < 0.0005) { o.cin = 0; v = 0; } return v; }
/* The hero landing: engines off, fall, then one knee and one palm on the ground. */
function drop() {
  if (!me.alive || me.ground || me.hero || G.state !== 'play') return; me.dive = false; const h = cast(me.p, V(0, -1, 0), 1500); if (!h || h.t < 4) return;
  if (surface(me.p.x, me.p.z) <= SEA + 0.01 && me.p.y - h.t < SEA + 1) return note('You need solid ground below for a drop landing.', 2);
  me.hero = 1; me.ht = 0; me.up = me.lift = 0; me.roll = me.rollV = 0; me.v.y = Math.min(me.v.y, 1); sfx.cut(); for (const k of ['soleL', 'soleR', 'palmL', 'palmR']) { const o = suit.J[k].getWorldPosition(V()); fx.spark(o, V(0, -1, 0), suit.glowCol, 6, 4); fx.smoke.emit(o.x, o.y, o.z, me.v.x * 0.6, me.v.y * 0.5, me.v.z * 0.6, 0.9, 0.15, 0.9, 0.5, 0.5, 0.52, 0.22, 1.5); }
}
function impact(into, n) {
  const q = clamp(into / 45, 0.3, 1), at = me.p.clone().setY(me.p.y - 0.95); me.hero = 2; me.ht = 0; me.squat = 0; me.dive = false; sfx.hero(q); jolt(0.45 + q * 0.5); const roof = touched.box?.o; fx.decal(at.clone().setY(at.y - 0.05), n, 3.4 + 2.6 * q, -1, roof); if (roof) wreck.hurt(roof, 260 * q, at, V(Math.random() - 0.5, 0, Math.random() - 0.5)); else { people.blast(at, 5 + 5 * q, 70 * q, 10); traffic.blast(at, 3.5 + 4 * q, 110 * q, 9); } fx.ring(at, n, 5 + 9 * q, 0.7, '#cfc6b6', 0.5); fx.ring(at, n, 2.5 + 3 * q, 0.4, suit.glowCol, 0.7); fx.debris(at, V(), 6 + 9 * q | 0, 0.42, collide); fx.light(at.clone().setY(at.y + 0.6), '#ffc890', 22 * q); fx.spark(at, n, '#ffc27a', 22, 9);
  for (let i = 0; i < 34; i++) { const a = i / 34 * 6.283 + Math.random() * 0.2, s = (5 + Math.random() * 7) * (0.5 + q), c = Math.cos(a), d = Math.sin(a); fx.smoke.emit(at.x + c * 0.7, at.y + 0.15, at.z + d * 0.7, c * s, 0.5 + Math.random() * 1.4, d * s, 1.3 + Math.random() * 0.9, 0.4, 2.6, 0.52, 0.49, 0.45, 0.26, 2.4); }
}
/* Q and E: in fast flight a full barrel roll that carries the suit sideways, in a hover a leaning side-step that ends upright. */
function dodge(s) { if (!me.alive || me.ground || me.dive || me.hero || me.hop || me.dg || me.en < 0.06) return; me.dg = { s, t: 0, f: me.fly > 0.4 }; me.en -= 0.05; sfx.roll(); }
/* C: straight at the ground, engines pushing. C again pulls out into normal flight. Left alone, he turns feet first at the
   last moment and lands on one knee, like the hero landing. */
function dive() {
  if (!me.alive || me.ground || G.state !== 'play' || G.room?.on) return;
  if (me.dive || me.hero === 1) { if (me.hero === 1 && me.below < 14) return; const d = me.dive || me.dived; me.dive = false; me.hero = 0; me.free = 0; me.pull = d || me.v.y < -20 ? 1 : 0; if (!me.pull) me.up = 0.6; else me.dived = true; sfx.ignite(); jolt(0.2); return; }
  if (me.hero || surface(me.p.x, me.p.z) <= SEA + 0.01 && me.p.y < SEA + 95) { if (!me.hero) note('Too low over the water to dive.', 1.6); return; }
  me.dive = me.dived = true; me.dt = 0; me.pull = me.hop = me.up = me.lift = me.lp = 0; me.dg = null; sfx.boost(); jolt(0.3); fx.ring(me.p.clone(), V(0, 1, 0), 9, 0.5, suit.glowCol, 0.55);
}
function diving(dt, alive) {
  if (!alive || me.ground && me.hero !== 2) { me.dive = me.dived = false; me.pull = 0; return; }
  const ease = (to, k) => { me.pitch += (to - me.pitch) * damp(k, dt); };
  if (me.dive) {
    me.dt += dt; if (me.dt < 1.1) ease(-0.95, 4.5); // the camera tips down with him, then it is yours again
    const wet = surface(me.p.x, me.p.z) <= SEA + 0.01, h = cast(me.p, V(0, -1, 0), 700)?.t ?? 700; if (wet && me.p.y - h < SEA + 2 && me.p.y < SEA + 85) { dive(); note('Water below. Pulling out.', 2); return; }
    const v = Math.max(20, -me.v.y); if (h - 1 < v * 0.3 + 3) { me.dive = false; me.hero = 1; me.ht = 0; me.up = me.lift = 0; me.roll = me.rollV = 0; sfx.cut(); }
  } else if (me.hero === 1 && me.dived) ease(-0.12, 9); else if (me.hero === 2 && me.dived) { ease(-0.12, 5); if (me.ht > 0.6) me.dived = false; }
  if (me.pull > 0) { // swing out of the dive: the fall turns into forward speed, hard enough to miss whatever is below
    me.pull = Math.max(0, me.pull - dt / 1.1); ease(-0.03, 6); const v = -me.v.y; if (v > 0) { const h = Math.min(me.p.y - SEA, cast(me.p, V(0, -1, 0), 400)?.t ?? 400), a = clamp(v * v / (2 * Math.max(1, h - 5)), 210, 1500), d = Math.min(v, a * dt); me.v.y += d; me.v.x += Math.sin(me.yaw) * d * 0.45; me.v.z += Math.cos(me.yaw) * d * 0.45; }
    if (stick.y > 0.3 || key.KeyW || key.ArrowUp) me.mach = Math.max(me.mach, 0.32); if (!me.pull) me.dived = false; else if (me.pull < 0.55) me.dived = false;
  }
}
/* The second take-off: down on his knees, a hard jump, and the thrusters light at the top of it. No sparks, no waiting. */
function leap() { if (!me.alive || !me.ground || me.tk || me.lp || G.room?.on || G.room?.foot || G.state !== 'play' || me.hero === 2 && me.ht < 1) return; me.hero = 0; me.lp = 1e-4; sfx.settle(); }
function leaping(dt, alive) {
  if (!me.lp || me.hop) return; if (!alive || !me.ground) { me.lp = 0; return; } me.lp += dt; me.squat = Math.max(me.squat, 1.7 * smooth(0, 0.22, me.lp));
  if (me.lp < 0.34) return; const at = me.p.clone().setY(me.p.y - 0.95); me.ground = false; me.hop = 1e-4; me.squat = 0; me.v.y = 17; me.p.y += 0.05; me.T.set(0, 0, 0); sfx.hop(); sfx.land(0.35); jolt(0.3);
  fx.ring(at, V(0, 1, 0), 3.6, 0.45, '#cfc6b6', 0.4); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, s = 3 + Math.random() * 4; fx.smoke.emit(at.x + Math.cos(a) * 0.4, at.y + 0.1, at.z + Math.sin(a) * 0.4, Math.cos(a) * s, 0.5 + Math.random(), Math.sin(a) * s, 0.9, 0.3, 1.7, 0.52, 0.49, 0.45, 0.24, 2.4); }
}
/* V: behind the suit, through the pilot's eyes, or inside the helmet with its display. */
const VIEWS = ['Behind the suit', 'First person', 'Inside the helmet'];
function nextView() { save.view = ((save.view || 0) + 1) % 3; store(); G.boot = 0; note(VIEWS[save.view], 1.3); sfx.click(); document.body.dataset.view = save.view; }
war.onKill = d => { G.hitT = 0.3; plug.tell('kill', d); if (G.mode === 'patrol' && war.score > save.best) { save.best = war.score; store(); } if (G.mode === 'patrol' && !war.drones.length) { note(`Wave ${war.wave} cleared. Armour repaired.`, 3); me.hp = suit.cfg.armour; me.ammo = suit.cfg.missiles; } };
war.onHit = () => { G.hitT = 0.12; }; war.onWave = w => note(w % 4 ? `Wave ${w}` : `Wave ${w}. A Warden is with them.`, 2.6);

document.body.dataset.view = save.view || 0;
const nextCam = () => { camDist = camDist > 8 ? 3.6 : camDist > 5 ? 10 : 6.2; }, nextTime = () => { const k = Object.keys(TIMES); setTime(k[(k.indexOf(save.time) + 1) % 4]); store(); };
const camWord = () => camDist > 8 ? 'far' : camDist > 5 ? 'normal' : 'near';
const pickSuit = id => { if (id === suit.id) return; note(SUITS[id].name + ' suit', 1.5); wear(id); };
if (touch) {
  tp = makeTouch({ key, mouse, stick, me, G, save, look, cfg: () => suit.cfg, near: () => plug.use(), act: { helmet: () => G.helmet?.toggle(), salvo, dodge, drop, dive, leap, view: nextView, pause, wear: pickSuit, again: launch, cam: () => { nextCam(); note(`Camera ${camWord()}`, 1.2); }, time: () => { nextTime(); note(TIMES[save.time].label, 1.5); }, hud: () => document.body.classList.toggle('nohud') } }); G.touch = tp; tp.layout(vw, vh, rot, safe);
  tp.suits(Object.entries(SUITS).map(([id, s]) => `<button data-wear="${id}"><i style="background:linear-gradient(135deg,${s.main} 0 48%,${s.second} 52%);--g:${s.glow}"></i>${s.name}</button>`).join(''));
  $('keytip').textContent = 'The game is played sideways. These are the buttons on the screen.';
  const row = $('quick'); row.hidden = false; const word = () => { $('q-cam').textContent = `Camera: ${camWord()}`; $('q-time').textContent = `Time: ${TIMES[save.time].label}`; $('q-hud').textContent = document.body.classList.contains('nohud') ? 'Show display' : 'Hide display'; };
  $('q-cam').onclick = () => { nextCam(); word(); }; $('q-time').onclick = () => { nextTime(); word(); G.render(); }; $('q-hud').onclick = () => { document.body.classList.toggle('nohud'); word(); }; word(); G.words = word;
  for (const l of document.querySelectorAll('.t-only')) l.hidden = false; $('btnsize').value = save.btn || 1; $('btnsize').oninput = e => { save.btn = +e.target.value; store(); tp.layout(vw, vh, rot, safe); }; const see = () => $('touch').style.setProperty('--see', save.see ?? 1); $('btnsee').value = save.see ?? 1; $('btnsee').oninput = e => { save.see = +e.target.value; store(); see(); }; see();
  const editor = makeEditor({ T: tp, save, store, icon, close: closeHelp }); for (const b of document.querySelectorAll('[data-edit]')) { b.hidden = false; b.onclick = () => editor.open(); }
  if (navigator.vibrate) { $('buzz').checked = save.buzz !== false; $('buzz').onchange = e => { save.buzz = e.target.checked; store(); }; } else $('buzz').closest('label').hidden = true;
}
/* Running speed after `t` seconds: a jog, a run after one second, and from there the suit's motors take him to 150 km/h about six seconds later. */
const dash = t => { const u = clamp((t - 1.1) / ((me.sprint || 0) > 20 ? 6.6 : 5)); return lerp(4, 7.2, smooth(0.15, 1.1, t)) + ((me.sprint || 7.2) - 7.2) * u * (2 - u); };
const alive0 = () => me.alive && G.state === 'play';
/* ---------- simulation ---------- */
const nrm = V(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), mtx = new THREE.Matrix4();
function fly(dt) {
  if (room.on || room.foot || room.frozen) room.guard(key, mouse);
  const c = suit.cfg;
  if (mouse.free && !document.pointerLockElement && !touch && !window.__manual) { const f = x => Math.sign(x) * Math.max(0, Math.abs(x) - 0.12) ** 1.5; steer(f(mouse.x) * 1500 * dt, f(mouse.y) * 1100 * dt); }
  { const s = key.Space ? me.sp + dt : 0; if (s > 0.2 && me.sp <= 0.2 && (key.ShiftLeft || key.ShiftRight)) leap(); if (!s && me.sp && me.sp < 0.2 && me.ground && !me.tk && !me.lp && alive0() && (me.hero !== 2 || me.ht > 1)) { me.hero = 0; me.jp = 1e-4; } me.sp = s; }
  if (me.jp) { me.jp += dt; const run = Math.hypot(me.v.x, me.v.z) > 2.6; me.squat = Math.max(me.squat, run ? 0.35 : 1.15); if (!me.ground || !alive0()) me.jp = 0; else if (me.jp > (run ? 0.04 : 0.13)) { me.jp = 0; me.ground = false; me.hop = 1e-4; me.v.y = 6.9; me.p.y += 0.04; me.T.set(0, 0, 0); me.squat = 0; sfx.hop(); } } // a short dip of the knees, then up
  const ax = clamp((key.KeyD || key.ArrowRight ? 1 : 0) - (key.KeyA || key.ArrowLeft ? 1 : 0) + stick.x, -1, 1), az = clamp((key.KeyW || key.ArrowUp ? 1 : 0) - (key.KeyS || key.ArrowDown ? 1 : 0) + stick.y, -1, 1), up = (key.Space && (me.sp > 0.2 && !me.lp || !me.ground && !me.hop) ? 1 : 0) - (key.KeyZ || key.ControlLeft ? 1 : 0);
  const cp = Math.cos(me.pitch); aimDir.set(Math.sin(me.yaw) * cp, Math.sin(me.pitch), Math.cos(me.yaw) * cp); const right = V(-Math.cos(me.yaw), 0, Math.sin(me.yaw)), flat = V(Math.sin(me.yaw), 0, Math.cos(me.yaw));
  const alive = me.alive, shift = key.ShiftLeft || key.ShiftRight, boost = alive && shift && az > 0.1 && !me.ground && !me.dive && !me.hero && !me.hop && !(me.up && me.up < 1.1) && me.en > 0.02 && !me.spent;
  if (boost && !me.boost) { sfx.boost(); fx.ring(me.p, me.v.lengthSq() > 9 ? me.v : aimDir, 9, 0.55, suit.glowCol, 0.5); jolt(0.25); }
  me.boost = boost;
  /* Speed builds for as long as W is held: about a quarter of a minute to the top, half that with boost. */
  { const push = alive && az > 0.5 && !me.ground && !me.hero && !me.hop && !me.dive && !(me.up && me.up < 1.1), hard = me.v.lengthSq() > 900 ? 1 - me.v.clone().normalize().dot(aimDir) : 0; me.mach = clamp(me.mach + dt * (push ? (boost ? 1 / 8 : 1 / 15) * (1 - 2.2 * hard) : az < 0 ? -0.8 : -0.3)); if (me.ground || me.hero || !alive) me.mach = 0; }
  const TOP = Math.min(c.top || 640 * Math.sqrt(c.speed / 235), me.load?.top || 1e9), WIDE = Math.min(TOP, 760), cruise = lerp(78, TOP, me.mach ** (c.top ? 2 : 1.5)), go = Math.min(boost ? Math.max(c.speed, cruise) : cruise, me.load?.top || 1e9);
  if (me.hop) { me.hop += dt; if (me.ground || me.hero || !alive) me.hop = 0; else if (me.lp ? me.hop > 0.42 : me.sp > 0.24 || me.hop > 2.4) { if (me.lp) { me.up = 1.2; me.lift = 1.2; me.v.y = Math.max(me.v.y, 9); sfx.boost(); fx.ring(me.p.clone().setY(me.p.y - 0.95), V(0, 1, 0), 4.2, 0.5, suit.glowCol, 0.5); jolt(0.22); } else me.up = 0.6; me.lp = 0; me.hop = 0; sfx.ignite(); jolt(0.12); } }
  leaping(dt, alive); me.pace = (me.ground || me.hop) && (az || ax) ? (shift !== me.paced ? 0 : me.pace + dt) : 0; me.paced = shift; // a stroll becomes a brisk walk, a jog becomes a run, and a run kept up becomes a sprint
  me.sprint = room.on ? 7.2 : room.foot ? 9.6 : 55.6; const calmRun = mouse.l || mouse.r || key.KeyF || key.KeyX || me.f0 > 0 || me.f1 > 0; if (calmRun) me.pace = Math.min(me.pace, 1.1);
  if (shift && me.pace > 1.1) { const v = Math.hypot(me.v.x, me.v.z), go = V().addScaledVector(flat, az).addScaledVector(right, ax).normalize(), d = v > 3 ? (go.x * me.v.x + go.z * me.v.z) / v : 1; me.pace = Math.max(1.1, me.pace - dt * 9 * clamp(0.9 - d)); if (v < 0.55 * dash(me.pace)) me.pace = Math.max(1.1, me.pace - dt * 20); } // sharp turns and walls cost speed
  const rush10 = c.top && az > 0 ? 900 * me.mach ** 2 : 0; // Tracer keeps pulling long after the others level off
  const v0 = me.v.clone(), below = me.ground ? 0 : (cast(me.p, V(0, -1, 0), 60)?.t ?? 60); me.below = below;

  if (!alive) { me.down += dt; if (Math.random() < 0.6) fx.smoke.emit(me.p.x, me.p.y, me.p.z, 0, 1, 0, 1.4, 0.4, 2.2, 0.1, 0.1, 0.1, 0.6); if (me.down > 3.2) { const pts = war.score; reset(); if (G.mode === 'patrol') { note(`Back at the tower. You reached wave ${war.wave} with ${pts} points.`, 5); war.clear(); } } }
  const combo = key.KeyC && shift; if (combo && !me.combo) drop(); me.combo = combo;
  if ((me.hero === 1 || me.dive) && up > 0) { if (me.dive || me.dived) dive(); else { me.hero = 0; me.up = 0.6; sfx.ignite(); jolt(0.15); } } // Space lights the engines again
  if (me.hero === 1 && alive && me.p.y < SEA + 24 && surface(me.p.x, me.p.z) <= SEA + 0.01) { me.hero = 0; sfx.ignite(); note('Water below. Engines back on.', 2); }
  diving(dt, alive);
  if (me.hero === 2 && !me.ground && me.ht > 0.1 && me.below > 1.5) me.hero = 1; // the roof gave way or he clipped an edge: fall on and land below
  if (me.hero === 2) { me.ht += dt * (me.ht > 0.75 && (az || ax || up > 0) ? 1.8 : 1); if (me.ht > 1.95) me.hero = 0; }
  /* Take-off with the sparks: he drops into a crouch at once while the palms spark, the gas catches, and he jumps with the
     thrusters lighting under him. About half a second, so it reads as the engines starting and not as a fault. */
  if (me.ground && alive) {
    if (up > 0 && !me.tk && !me.lp && (me.hero !== 2 || me.ht > 1.3)) { me.tk = 0.4; sfx.gear(); }
    if (up < 0 && me.tk && me.tk < 0.9) { me.tk = 0; sfx.uncharge(); }
    if (me.tk) {
      const a = me.tk; me.tk += dt * 1.15; me.squat = Math.max(me.squat, 1.6 * smooth(0.4, 0.66, me.tk)); const at = x => a < x && me.tk >= x, wake = (i, k) => { const o = palm(i), D = V(0, -1, 0); me.pk[i] = k; sfx.spark(i ? 1 : -1); fx.spark(o, D, '#ffd9a0', 9, 3.2); fx.spark(o, D, suit.glowCol, 5, 2.2); fx.light(o, suit.glowCol, 9 * k); };
      if (at(0.44)) wake(1, 0.3); if (at(0.56)) wake(0, 0.34); if (at(0.68)) wake(1, 0.42); if (at(0.77)) wake(0, 0.46); if (at(0.85)) { wake(0, 0.3); wake(1, 0.3); }
      if (at(0.92)) { sfx.catch(); sfx.ignite(); jolt(0.16); fx.ring(me.p.clone().setY(me.p.y - 0.95), V(0, 1, 0), 3.4, 0.6, suit.glowCol, 0.35); for (const i of [0, 1]) { const o = palm(i); fx.ring(o, V(0, 1, 0), 0.6, 0.28, suit.glowCol, 1.6); fx.spark(o, V(0, -1, 0), suit.glowCol, 12, 5); } }
      if (me.tk > 0.92) for (const i of [0, 1]) me.pk[i] = lerp(me.pk[i], 0.62 + 0.12 * Math.sin(G.t * 31 + i * 2), damp(7, dt)); if (me.tk > 0.92) me.bk = lerp(me.bk, 1, damp(16, dt));
      if (me.tk >= 0.98) { me.ground = false; me.up = 1; me.lift = 1.6; me.v.y = 10; me.p.y += 0.04; me.T.set(0, 20, 0); me.squat = 0; sfx.hop(); }
    }
  }
  if (!me.ground || !alive) me.tk = 0; if (!me.tk && me.ground || me.hero === 1) me.bk = lerp(me.bk, 0, damp(9, dt)); if (!me.tk || me.tk < 0.92) for (const i of [0, 1]) me.pk[i] *= Math.exp(-(me.tk ? 13 : 7) * dt);
  me.charge = me.ground ? me.bk : 0; if (me.up) { me.up += dt * 2.2; if (me.up > 2.6 || me.ground) me.up = 0; } const rise = me.up ? smooth(0, 2.4, me.up) ** 1.5 : 1;
  if (me.ground && me.bk > 0.05) { const f = cast(me.p, V(0, -1, 0), 3); if (f) for (let i = 0; i < 2; i++) { const q = Math.random() * 6.28; fx.smoke.emit(me.p.x + Math.cos(q) * 0.6, me.p.y - 0.9, me.p.z + Math.sin(q) * 0.6, Math.cos(q) * 7 * me.bk, 0.4, Math.sin(q) * 7 * me.bk, 1.1, 0.3, 1.7, 0.55, 0.53, 0.5, 0.16, 2.2); } }
  me.lift = up < 0 ? 0 : Math.max(0, me.lift - dt); me.fall = Math.max(0, me.fall - dt);

  /* Forces, stepped at 120 Hz or finer: engine thrust with spool-up, gravity, drag that depends on
     body attitude and air density, lift from the fins and body, ground effect, wind and gusts. */
  const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, hit = V(); let floor = false;
  const p0 = me.p.clone(), idle = !az && !ax && !up, T = V(), lift = V(), acc = V(), air = V(), wind = V(), want = V();
  for (let i = 0; i < n; i++) {
    const tt = G.t + i * h, sp = me.v.length();
    if (me.ground) {
      want.set(0, 0, 0).addScaledVector(flat, az).addScaledVector(right, ax); if (want.lengthSq() > 1) want.normalize(); want.multiplyScalar(alive && me.hero !== 2 ? (shift ? dash(me.pace) : lerp(1.45, 2.25, smooth(0.9, 2.2, me.pace))) * (1 - 0.8 * smooth(0, 0.95, me.tk)) : 0); if (me.slide && (me.beam > 0.35 || me.big > 0.3) && footing()) want.addScaledVector(flat, me.big > 0.3 ? -0.55 : -0.25);
      acc.set(want.x - me.v.x, 0, want.z - me.v.z).multiplyScalar(6).clampLength(0, 11 + Math.min(36, Math.max(0, sp - 7) * 1.4)); me.v.addScaledVector(acc, h); me.v.y = -2; me.T.multiplyScalar(Math.exp(-6 * h));
    } else {
      const rho = Math.exp(-Math.max(0, me.p.y) / 8500), gust = 0.35 + 0.65 * smooth(20, 500, me.p.y);
      wind.set(4 + Math.sin(tt * 0.31) * 2 + Math.sin(tt * 1.7) * 1.1, Math.sin(tt * 0.83) * 0.9 + Math.sin(tt * 2.3 + 1) * 0.5, 1.5 + Math.cos(tt * 0.43) * 1.8).multiplyScalar(gust);
      air.subVectors(me.v, wind); const va = air.length() || 1e-6;
      const kd = lerp(0.0062, 46 / Math.max(c.speed, go, va * 0.72) ** 2, me.fly) * rho * (az < 0 ? 1.7 : 1), drag = air.clone().multiplyScalar(-kd * va).clampLength(0, 150);
      // lift turns the flight path towards the nose, limited by speed and by what the frame can take
      lift.set(0, 0, 0);
      if (alive && az > 0 && sp > 8) { const vh = me.v.clone().divideScalar(sp), nose = aimDir.clone().addScaledVector(right, ax * 0.5).normalize(); lift.copy(nose).addScaledVector(vh, -nose.dot(vh)); const s = nose.dot(vh) < 0 ? 1 : lift.length(), L = Math.min(0.032 * rho * va * va, Math.max(130, va * 2.1)) * Math.sqrt(c.turn) * me.fly; if (s > 1e-4) { lift.normalize().multiplyScalar(L * Math.min(1, s * 2.6)); lift.addScaledVector(vh, -lift.length() * 0.05); } }
      want.set(0, 0, 0);
      if (me.hero) { T.set(0, 0, 0); me.T.multiplyScalar(Math.exp(-18 * h)); me.v.x *= Math.exp(-0.9 * h); me.v.z *= Math.exp(-0.9 * h); me.v.y = me.v.y < -60 ? Math.min(-60, me.v.y + 330 * h) : Math.max(me.v.y - 5.5 * h, -60); lift.set(0, 0, 0); }
      else if (me.dive) { // the engines push him at the ground; the stick still slides him about
        me.T.set(0, -34, 0); T.copy(me.T); lift.set(0, 0, 0); const k = 1 - Math.exp(-2.6 * h); me.v.x = lerp(me.v.x, flat.x * az * 50 + right.x * ax * 42, k); me.v.z = lerp(me.v.z, flat.z * az * 50 + right.z * ax * 42, k); me.v.y = Math.max(-170, me.v.y - 190 * h); }
      else if (me.hop) { me.T.set(0, 0, 0); T.set(0, 0, 0); { const was = Math.max(4, Math.hypot(me.v.x, me.v.z)); me.v.addScaledVector(flat, az * 7 * h).addScaledVector(right, ax * 7 * h); const now = Math.hypot(me.v.x, me.v.z); if (now > was) { me.v.x *= was / now; me.v.z *= was / now; } } }
      else if (alive && me.fall <= 0) {
        want.addScaledVector(aimDir, az * (az < 0 ? 26 : go)).addScaledVector(right, ax * lerp(36, 110, me.fly)); want.y += up * (up > 0 ? 30 : 34); if (me.up) { want.multiplyScalar(rise); if (up <= 0) want.y += 2.6 * smooth(0, 0.9, me.up) * (1 - smooth(1.6, 2.5, me.up)); }
        if (up < 0 || (az >= 0 && want.y < 0 && sp < 40)) want.y = Math.max(want.y, -(2.2 + below * 0.95)); // flare before touching down
        T.subVectors(want, me.v).multiplyScalar(idle ? 1.15 : boost ? 0.9 : 1.5).clampLength(0, (boost ? 66 : az < 0 ? 58 : 34) + 60 * me.mach + rush10 + 34 * Math.abs(ax) + (az < 0 ? va * 0.9 : 0));
        T.y += 9.81; T.sub(drag).addScaledVector(lift, -Math.min(0.35, 30 / (1 + lift.length()))); T.y -= smooth(3.2, 0.6, below) * 1.6; T.clampLength(0, (boost ? 105 : 50) + 70 * me.mach + rush10 + 30 * Math.abs(ax) + (az < 0 ? va * 0.9 : 0));
      } else T.set(0, 0, 0);
      me.T.lerp(T, damp(boost ? 5 : 7.5, h)); // engines take a moment to answer
      acc.copy(me.T).add(drag).add(lift); acc.y -= 9.81; me.v.addScaledVector(acc, h);
    }
    if (me.dg) { const D = me.dg, L = D.f ? 0.62 : 0.5, u = clamp(D.t / L), w = clamp((D.t + h) / L); D.t += h; me.p.addScaledVector(right, D.s * (D.f ? 15 : 7.5) * (smooth(0, 1, w) - smooth(0, 1, u))); if (D.t >= L) me.dg = null; }
    const parts = Math.max(1, Math.ceil(me.v.length() * h / (Math.max(Math.abs(me.p.x), Math.abs(me.p.z)) > 7500 ? 40 : 1.1))); // small steps only where there is something to hit
    for (let k = 0; k < parts; k++) {
      me.p.addScaledVector(me.v, h / parts); const w = collide(me.p, 1, nrm); if (!w) continue; const into = -me.v.dot(w); if (w.y > 0.5) floor = true;
      if (into > 0) {
        if (w.y > 0.5) { if ((me.hero === 1 || me.dive) && !(surface(me.p.x, me.p.z) <= SEA + 0.01 && me.p.y < SEA + 2)) impact(into, w); else if (!me.ground && into > 3) { const q = clamp(into / 45, 0.08, 1); sfx.land(q); jolt(q * 0.8); me.squat = Math.max(me.squat, clamp(into / 11) * (me.hop && Math.hypot(me.v.x, me.v.z) > 2.6 ? 0.55 : 1)); if (into > 9) { fx.ring(me.p.clone().setY(me.p.y - 0.9), w, 3 + 9 * q, 0.6, '#b8b0a4', 0.35); if (into > 30 && me.p.y > SEA + 3) { fx.decal(me.p.clone().setY(me.p.y - 1), V(0, 1, 0), 6); fx.debris(me.p.clone().setY(me.p.y - 0.8), V(), 8, 0.5, collide); } } if (into > 34) me.damage((into - 34) * 0.5); } me.v.addScaledVector(w, into); if (!me.ground) { me.v.x *= 0.985; me.v.z *= 0.985; } }
        else { me.v.addScaledVector(w, into * 1.18).multiplyScalar(1 - Math.min(0.35, into * 0.004)); if (into > 40 && touched.box?.o) { const at = me.p.clone().addScaledVector(w, -1), dir = w.clone().negate(); world.strike({ b: touched.box, n: w.clone() }, at, Math.min(3000, into * 6), dir); fx.decal(at, w, 5, -1, touched.box.o); } if (into > 14) { me.mach *= 0.3; me.damage(Math.min(38, into * 0.09)); sfx.hit(); fx.spark(me.p.clone().addScaledVector(w, -0.9), w, '#ffc27a', 22, 14); jolt(clamp(into / 60, 0.2, 0.9)); me.spin(w, into * 0.35); } }
      }
    }
  }
  if (me.ground && !me.dg) { const v = Math.hypot(me.v.x, me.v.z), mx = (me.p.x - p0.x) / dt, mz = (me.p.z - p0.z) / dt; if (v > 0.3 && mx * me.v.x + mz * me.v.z < 0.5 * v * v) { me.v.x = mx; me.v.z = mz; } } // a wall in the way stops the legs too
  { const top = buried(me.p); me.stuck = top === null ? 0 : (me.stuck || 0) + dt; if (me.stuck > 0.15) { me.p.y = top + 1.02; me.v.multiplyScalar(0.2); me.stuck = 0; } } // never left inside a wall
  const spd = me.v.length(), wet = surface(me.p.x, me.p.z) <= SEA + 0.01 && me.p.y < SEA + 2;
  me.air = me.ground ? 0 : (me.air ?? 9) + dt; // time since his feet left the ground
  if (me.ground) { if (!floor) { me.p.y -= 0.3; const w = collide(me.p, 1, hit); if (!w || w.y < 0.5) { me.ground = false; me.p.y += 0.3; me.v.y = -0.5; me.fall = 0.45; me.T.set(0, 0, 0); } } }
  else if (floor && wet && up < 0 && noteT <= 0) note('You cannot land on water. Fly to the shore first.', 2);
  else if (floor && alive && !wet && me.hero === 2) { me.ground = true; me.v.set(0, 0, 0); }
  else if (floor && alive && !wet && me.lift <= 0 && up <= 0 && (spd < 30 || (me.hop || me.air < 0.8) && spd < 62)) { me.ground = true; me.charge = 0; }
  const far = Math.hypot(me.p.x, me.p.z); if (far > ZONE) { me.v.addScaledVector(V(-me.p.x, 0, -me.p.z).normalize(), Math.min(az > 0 ? 60 : 400, (far - ZONE) * 2) * dt); if (me.v.x * me.p.x + me.v.z * me.p.z > -0.5 * far * me.v.length()) { let d = (Math.atan2(-me.p.x, -me.p.z) - me.yaw) % 6.283; if (d > Math.PI) d -= 6.283; if (d < -Math.PI) d += 6.283; me.yaw += clamp(d, -1, 1) * 1.1 * dt; } // the suit steers itself back towards the city
    if (noteT <= 0) note('Edge of the flight zone. Turning you back.', 1.5); } if (me.p.y > 1500) me.v.y -= (me.p.y - 1500) * dt * 1.5;
  // what the body feels: change of speed plus gravity, smoothed a little for the g meter and the loose limbs
  acc.subVectors(me.v, v0).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 160); if (me.ground) acc.y = 0; me.acc.lerp(acc, damp(7, dt)); me.g = lerp(me.g, V(0, 9.81, 0).add(me.acc).length() / 9.81, damp(6, dt));
  // energy, armour and ammunition
  me.sinceHit = (me.sinceHit ?? 9) + dt; { const e = boost ? -0.085 : me.big > 0.1 ? -0.3 : me.beam > 0.1 ? -0.24 : me.tc ? 0 : 0.17; me.en = clamp(me.en + dt * (e < 0 ? e * (suit.cfg.drain || 1) : e)); } if (me.en <= 0.02) me.spent = true; if (me.en > 0.25) me.spent = false;
  if (me.sinceHit > 5 && alive) me.hp = Math.min(c.armour, me.hp + dt * 7); if (me.ammo < c.missiles) { me.reload += dt; if (me.reload > 1.6) { me.reload = 0.6; me.ammo++; } }

  /* Attitude: the body points its engines where the thrust has to go. A damped spring with limited
     strength turns it there, so it has weight, leans into turns and can be knocked about. */
  let quiet = false;
  const fwd = V(me.v.x, 0, me.v.z).length(), wantFly = me.ground || !alive || me.hero ? 0 : me.dive ? 1 : smooth(16, 60, spd) * (az > 0 || idle ? 1 : 0.12); me.fly = lerp(me.fly, wantFly, damp(me.dived ? 11 : me.hero ? 7 : 3.2, dt)); const f = me.fly;
  const firing = mouse.l || mouse.r || key.KeyF || me.tp > 0.05 || me.f0 > 0 || me.f1 > 0, 
    /* Left alone, standing or hovering, the suit keeps facing where it faced and the mouse only carries the camera around it. Moving or firing turns it to the view. */
    loose = !save.view && alive && !room.on && !room.foot && !room.frozen && !me.load?.carry && !me.hero && !me.dive && !me.tk && !me.dg && !firing && !me.bc && !me.tc && !az && !ax && (me.ground ? fwd < 0.6 : spd < 9), tf = loose ? me.face : me.ground && fwd > 0.6 && !firing ? Math.atan2(me.v.x, me.v.z) : me.yaw; let df = (tf - me.face) % 6.283; if (df > Math.PI) df -= 6.283; if (df < -Math.PI) df += 6.283; me.face += df * damp(loose || !firing ? 9 : 16, dt); me.off = Math.abs(df);
  const vd = spd > 4 ? me.v.clone().divideScalar(spd) : aimDir.clone(), hf = V(Math.sin(me.face), 0, Math.cos(me.face)), sideAcc = me.acc.dot(right);
  me.bank = lerp(me.bank, me.ground ? 0 : clamp(Math.atan2(sideAcc, 12) * lerp(0.25, 1, f) + ax * lerp(0.18, 0.75, f), -1.45, 1.45), damp(8, dt));
  { const D = me.dg, u = D ? clamp(D.t / (D.f ? 0.62 : 0.5)) : 0; me.roll = D?.f ? D.s * 6.283 * smooth(0, 1, u) : 0; me.lean = lerp(me.lean, D && !D.f ? D.s * 0.95 * Math.cos(u * 2.6) : 0, damp(D ? 16 : 7, dt)); me.arc = D?.f ? Math.sin(u * Math.PI) * 1.3 : 0; }
  const head = V(0, me.ground ? 1 : 0, 0); if (!me.ground) { head.set(me.T.x, 0, me.T.z).multiplyScalar(0.024).clampLength(0, 0.6); head.y = 1; if (!alive) head.set(0, 1, 0); head.normalize().lerp(vd, f * 0.95); } else head.addScaledVector(me.acc, 0.004); if (me.hero) head.set(0, 1, 0); head.normalize();
  const belly = hf.clone().multiplyScalar(1 - f).addScaledVector(V(0, -1, 0), f); if (Math.abs(vd.y) > 0.75) belly.addScaledVector(flat, f * Math.sign(vd.y) * 0.9 * (Math.abs(vd.y) - 0.75) * 4);
  belly.addScaledVector(head, -belly.dot(head)).normalize(); mtx.makeBasis(V().crossVectors(head, belly), head, belly); q0.setFromRotationMatrix(mtx).premultiply(q1.setFromAxisAngle(head, me.bank * f)); q0.premultiply(q1.setFromAxisAngle(hf, me.bank * (1 - f) * 0.5));
  { const kp = me.ground ? 160 : me.dived ? 260 : alive ? 62 + 90 * f : 0, kd = me.ground ? 24 : me.dived ? 26 : alive ? 12 + 8 * f : 0.4, axis = V();
    for (let i = 0; i < n; i++) { q1.copy(me.q).invert().premultiply(q0); if (q1.w < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w); const ang = 2 * Math.acos(clamp(q1.w, -1, 1)), m = Math.sqrt(1 - q1.w * q1.w); axis.set(q1.x, q1.y, q1.z); if (m > 1e-5) axis.multiplyScalar(ang / m); else axis.set(0, 0, 0); me.w.addScaledVector(axis.multiplyScalar(kp).clampLength(0, me.dived ? 700 : 130 + 190 * f), h).multiplyScalar(Math.exp(-kd * h)); const w = me.w.length(); if (w > 1e-5) me.q.premultiply(q1.setFromAxisAngle(axis.copy(me.w).divideScalar(w), w * h)).normalize(); } }
  suit.root.quaternion.copy(me.q); if (me.roll) suit.root.quaternion.premultiply(q1.setFromAxisAngle(vd, me.roll)); if (Math.abs(me.lean) > 0.002) suit.root.quaternion.premultiply(q1.setFromAxisAngle(flat, me.lean));
  me.squat = Math.max(0, me.squat - dt * 2.6); me.crouch = lerp(me.crouch, me.squat, damp(16, dt));
  suit.root.position.copy(me.p).addScaledVector(V(0, 1, 0).applyQuaternion(me.q), -1 - 0.15 * f); if (me.arc) suit.root.position.y += me.arc;
  me.sway.copy(me.acc).applyQuaternion(q1.copy(me.q).invert());
  me.thrust = me.dive ? 1.3 : !alive || me.hero === 1 || me.hop ? 0 : me.ground ? Math.max(me.bk * 0.7, Math.max(...me.pk) * 0.4) : clamp(me.T.length() / 42 + (boost ? 0.35 : 0) + me.mach * 0.4, 0, 1.35);
  // aim, locks and firing
  const peek = Math.abs(me.peekY) + Math.abs(me.peekP) > 0.02; if (peek) nrm.copy(aimDir); else camera.getWorldDirection(nrm); const o = peek ? me.p.clone().addScaledVector(V(0, 1, 0), 1.2).addScaledVector(nrm, 0.7) : camera.position.clone().addScaledVector(nrm, save.view ? 0.7 : camDist + 0.5), dr = war.ray(o, nrm, 900, 1.6), wl = cast(o, nrm, 900); aimPt.copy(dr && (!wl || dr.t < wl.t + 4) ? dr.d.p : o.clone().addScaledVector(nrm, wl ? wl.t : 700)); G.seen = wl; G.what = null; G.hot = !!(dr && (!wl || dr.t < wl.t)); if (!G.hot) { const t = world.touch(o, nrm, wl ? wl.t : 700, 0.35); if (t) { G.hot = true; G.what = t; aimPt.set(t.x.p.x, t.x.p.y + (t.man && t.x.st !== 'down' ? 1.1 : 0.5), t.x.p.z); } }
  // gentle aim assist: shots lead a drone that is close to the crosshair
  { let best = touch ? 0.12 : 0.075; for (const d of war.drones) { const to = V().subVectors(d.p, o), L = to.length(), a = to.angleTo(nrm); if (L < 500 && a < best) { const c = cast(o, to.divideScalar(L), L - d.r); if (!c) { best = a; G.hot = true; aimPt.copy(d.p).addScaledVector(d.v, mouse.r || key.KeyF ? 0 : L / 420); } } } }
  lockT -= dt; if (lockT <= 0) { lockT = 0.2; const old = lockSet.length; lockSet = war.drones.filter(d => !d.hidden).map(d => ({ d, a: V().subVectors(d.p, camera.position).normalize().dot(nrm), L: d.p.distanceTo(me.p) })).filter(x => x.a > 0.86 && x.L < 750).sort((a, b) => b.a - a.a).slice(0, 6).map(x => x.d); if (lockSet.length > old) sfx.lock(); }
  lockSet = lockSet.filter(d => !d.dead); me.heat -= dt; me.f0 = Math.max(0, (me.f0 || 0) - dt); me.f1 = Math.max(0, (me.f1 || 0) - dt);
  /* Both beams wind up before they fire. Letting go during the wind-up calls it off. */
  const lotus = alive && key.KeyX && !me.hero && !me.tk && (me.tc > 0 ? me.en > 0.02 : me.en > 0.33), want1 = alive && (mouse.r || key.KeyF) && !me.spent && !lotus;
  if (alive && key.KeyX && !lotus && !me.tc && !me.xNo) { me.xNo = true; note('The lotus beam needs a third of your energy.', 1.6); } if (!key.KeyX) me.xNo = false;
  { const was = me.bc; me.bc = want1 ? Math.min(1, me.bc + dt / 1.12) : 0; if (want1 && !was) sfx.spin(false, 1.12); if (me.bc >= 1 && was < 1) { sfx.fire(false); jolt(0.4); me.kv += 13; shove(1.5); const o = suit.J.core.getWorldPosition(V()); fx.ring(o, aimDir, save.view ? 0.6 : 1.1, 0.26, suit.glowCol, save.view ? 0.5 : 2); fx.spark(o, aimDir, suit.glowCol, 14, 9); fx.light(o, suit.glowCol, save.view ? 12 : 40); } if (!me.bc && was) { sfx.spinStop(); if (was >= 1) { sfx.fireEnd(false); me.vent = 1.1; } } }
  { const was = me.tc; me.tc = lotus ? Math.min(1, me.tc + dt / 1.54) : 0; if (lotus && !was) sfx.spin(true, 1.54); if (me.tc >= 1 && was < 1) { sfx.fire(true); jolt(0.7); me.kv += 19; shove(3.2); fx.ring(me.p.clone().addScaledVector(aimDir, 1.2), aimDir, 5, 0.45, suit.glowCol, save.view ? 0.25 : 0.7); } if (!me.tc && was) { sfx.spinStop(); if (was >= 1) sfx.fireEnd(true); } }
  me.tp = lerp(me.tp, lotus ? 1 : 0, damp(lotus ? 9 : 6, dt)); me.to = me.tp;
  { // the body as a spring: shots throw it back, a steady beam keeps it pressed back and trembling
    const hold = me.big > 0.3 ? 0.42 + 0.05 * Math.sin(G.t * 53) + 0.04 * Math.sin(G.t * 37) : me.beam > 0.3 ? 0.3 + 0.03 * Math.sin(G.t * 53) : 0, m = Math.max(1, Math.ceil(dt * 120)); for (let i = 0; i < m; i++) { me.kv += ((hold - me.kick) * 190 - me.kv * 17) * dt / m; me.kick += me.kv * dt / m; } me.kick = clamp(me.kick, -0.4, 1.3);
    me.slide = me.ground && !az && !ax && !me.hero && !me.tk && (mouse.l || me.bc > 0 || me.tc > 0 || Math.abs(me.kick) > 0.03); const sv = Math.hypot(me.v.x, me.v.z); // boots scrape over the ground
    if (me.slide && sv > 0.3) for (const k of ['L', 'R']) if (Math.random() < 0.7) { const o = suit.J['an' + k].getWorldPosition(V()); fx.smoke.emit(o.x, me.p.y - 0.95, o.z, me.v.x * 0.4 + (Math.random() - 0.5) * 0.8, 0.5, me.v.z * 0.4 + (Math.random() - 0.5) * 0.8, 0.8, 0.12, 0.6, 0.62, 0.6, 0.57, 0.22, 1.5); if (sv > 1.2) fx.spark(o.setY(me.p.y - 0.97), V(-me.v.x, 1, -me.v.z).normalize(), '#ffc27a', 1, 3); }
  } me.big = lerp(me.big || 0, me.tc >= 1 ? 1 : 0, damp(me.tc >= 1 ? 9 : 12, dt));
  const beam = me.bc >= 1; if (alive && mouse.l && !want1 && !lotus && me.heat <= 0 && me.en > 0.03 && me.off < 1) palmFire(); me.beam = lerp(me.beam, beam ? 1 : 0, damp(beam ? 5 : 14, dt));
  // intent and felt acceleration, turned into the body's axes, drive the hands and feet
  { const want = V().addScaledVector(aimDir, az).addScaledVector(right, ax + (me.dg ? me.dg.s * 1.5 : 0)); want.y += up; want.multiplyScalar(0.8).addScaledVector(me.acc, 0.012).clampLength(0, 1); if (me.ground) want.set(0, 0, 0);
    me.ctl.copy(want).applyQuaternion(q1.copy(me.q).invert()); me.push.lerp(V().copy(me.T).addScaledVector(want, 11).add(V(0, me.ground ? 9 : 2, 0)).normalize().negate(), damp(12, dt)).normalize(); }
  { // the drop: limbs thrown out in the fall, gathered into the kneel just before the ground, then a slow rise
    const tti = me.hero === 1 ? Math.max(0, below - 1) / Math.max(4, -me.v.y) : 9; me.free = lerp(me.free, me.hero === 1 && tti > 0.3 ? 1 : 0, damp(me.hero === 1 ? 7 : 16, dt));
    const to = me.hero === 1 ? (below < 59 ? 1 - smooth(0.05, 0.34, tti) : 0) : me.hero === 2 ? 1 - smooth(1.0, 1.9, me.ht) : 0; me.knee = me.hero ? Math.max(to, me.hero === 2 && me.ht < 0.5 ? 1 : 0) : me.knee < 0.002 ? 0 : me.knee * Math.exp(-9 * dt); }
  const way = V(me.v.x, 0, me.v.z); if (fwd > 0.05) way.divideScalar(fwd).applyQuaternion(q1.copy(me.q).invert()); else way.set(0, 0, 1);
  const yawRate = me.ground || loose ? 0 : (me.yaw - (me.py ?? me.yaw)) / Math.max(dt, 1e-3); me.py = me.yaw;
  { // left standing for a while, he looks over his own armour; any key or shot ends it
    quiet = alive && !room.foot && !room.frozen && me.ground && !az && !ax && !up && !key.Space && !me.jp && !me.lp && !me.tk && !me.hero && me.crouch < 0.08 && spd < 0.3 && !firing && !me.bc && !me.tc; me.still = quiet ? (me.still || 0) + dt : 0; if (!quiet) me.idle = null;
    const W = [7, 6.2, 5.2]; if (quiet && !me.idle && me.still > 7) { me.im = ((me.im ?? -1) + 1) % 3; me.idle = { m: me.im, t: 0 }; if (me.im < 2) sfx.settle(); }
    if (me.idle) { const I = me.idle, a = I.t; I.t += dt; I.view = save.view; I.info = { name: suit.cfg.name, energy: me.en, armour: clamp(me.hp / suit.cfg.armour), height: Math.max(0, me.p.y), missiles: me.ammo, max: suit.cfg.missiles }; const at = x => a < x && I.t >= x;
      if (I.m === 0) { if (at(1)) sfx.plate(); if (at(1.45)) sfx.settle(); for (const x of [2.75, 3.45, 4.2, 4.85]) if (at(x)) sfx.lock(); if (at(6)) sfx.plate(); }
      if (I.m === 1) { // one soft rise and fall of the palm light
        const e = 0.16 * smooth(0.9, 2.1, I.t) * (0.85 + 0.15 * Math.sin(I.t * 3.2)) + 0.2 * smooth(3.0, 4.2, I.t); me.pk[1] = 0.6 * e * (1 - smooth(4.5, 5.6, I.t)); if (at(1)) sfx.spark(1); if (at(3.1)) sfx.catch(); if (at(4.6)) sfx.uncharge(); if (I.t > 0.9 && I.t < 5.7) fx.light(palm(1).addScaledVector(hf, 0.3), suit.glowCol, 0.8 * me.pk[1]); }
      if (I.t > W[I.m]) { me.idle = null; me.still = 1.5; } }
  }
  suit.pose(dt, { t: G.t, fly: me.fly, ground: me.ground && alive, run: fwd, thrust: me.thrust, bank: me.bank, aim: aimPt, arms: [me.f0 > 0 ? 1 : 0, me.f1 > 0 ? 1 : 0], beam: me.beam, brake: az < 0, ctl: me.ctl, push: me.push, yaw: clamp(yawRate * 0.35, -1, 1), roll: me.w.dot(hf), vel: me.v, crouch: me.crouch, sway: me.ground || me.hero ? null : me.sway, takeoff: me.tk ? me.tk * smooth(0.4, 0.55, me.tk) : me.up ? 1.42 : 0, rise: me.up, palms: me.pk, boots: me.bk, spin: me.bc, lotus: me.tp, open: me.to, drop: me.free, hop: me.hop, prep: me.jp || me.lp && !me.hop, see: quiet && save.view && !room.on && !me.idle ? smooth(0.55, 0.95, -me.pitch) : 0, idle: me.idle && me.idle.t < [6.4, 5.7, 4.7][me.idle.m] ? me.idle : null, rest: quiet, face: me.face, kick: me.kick, slide: me.slide, brace: me.ground && !az && !ax ? (me.tc || me.bc ? 1 : mouse.l || me.f0 > 0 || me.f1 > 0 ? 0.4 : 0) : 0, recoil: [me.f0, me.f1].map(f => { const t = 0.55 - (f || 0); return f > 0 ? (t < 0.04 ? t / 0.04 : Math.exp(-(t - 0.04) * 10)) : 0; }), kneel: me.knee, since: me.hero === 2 ? me.ht : 0, dir: way, drive: me.ground && me.pace > 0 && shift && me.sprint > 7.2 && !calmRun ? smooth(me.sprint > 20 ? 26 : me.sprint * 0.92, 5, fwd) : 0, pull: me.acc.dot(hf), carry: me.load?.carry }); suit.root.updateMatrixWorld(true);
  if (me.shot) { const i = me.shot - 1; me.shot = 0; shotOut(i); }
  const src = suit.J.core.getWorldPosition(V());
  const power = suit.cfg.beamK || 1;
  if (me.bc && me.bc < 1) { /* the chest beam loads: power runs in along the arms and legs, then the reactor swells and burns white */
    const u = me.bc, out = src.clone().addScaledVector(aimDir, 0.05), run = smooth(0.02, 0.25, u) * (1 - smooth(0.82, 0.95, u));
    if (!save.view) for (const [a, b] of [['wrL', 'elL'], ['wrR', 'elR'], ['elL', 'shL'], ['elR', 'shR'], ['shL', 'core'], ['shR', 'core'], ['knL', 'hips'], ['knR', 'hips'], ['hips', 'core']]) if (Math.random() < run * dt * 42) fx.flow(suit.J[a].getWorldPosition(V()).addScaledVector(hf, 0.07), suit.J[b].getWorldPosition(V()).addScaledVector(hf, 0.07), suit.glowCol, me.v);
    if (Math.random() < dt * 90 * smooth(0.3, 0.9, u)) fx.gather(out, 0.5 - 0.22 * u, suit.glowCol, 1); fx.light(out, suit.glowCol, 9 * u ** 3); fx.shake = Math.max(fx.shake, 0.06 * u * u);
  }
  if (me.vent > 0) { me.vent -= dt; if (!save.view && Math.random() < dt * 26 * me.vent) fx.smoke.emit(src.x, src.y, src.z, me.v.x + hf.x * 0.5 + (Math.random() - 0.5) * 0.3, me.v.y + 0.7, me.v.z + hf.z * 0.5 + (Math.random() - 0.5) * 0.3, 0.9, 0.05, 0.32, 0.6, 0.6, 0.62, 0.2, 1.2); } // it cools afterwards
  { // the lotus beam: the ball grows between the palms, then goes out as one wide beam
    const a = palm(0), b = palm(1), mid = a.lerp(b, 0.5), ball = me.tc ? (me.tc < 1 ? 0.03 + 0.12 * me.tc : 0.2 * (1 + 0.1 * Math.sin(G.t * 50))) * me.tp : 0; if (me.tc) mid.addScaledVector(V().subVectors(aimPt, mid).normalize(), 0.05 + 0.1 * me.to); fx.ball(mid, ball, suit.glowCol, (0.4 + 0.6 * me.tc) * (save.view ? 0.35 : 0.7)); if (!me.tc && !save.view && (me.bc || me.beam > 0.05)) { const u = me.bc, b = Math.max(u < 1 ? smooth(0.25, 1, u) ** 1.6 : 0, me.beam); fx.ball(src.clone().addScaledVector(aimDir, 0.03), (0.02 + 0.055 * b) * (1 + 0.06 * Math.sin(G.t * 44) * b), suit.glowCol, 0.25 + 0.75 * b); }
    if (me.tc && me.tc < 1) { fx.gather(mid, 1.1, suit.glowCol, 1 + me.tc * 5 | 0); fx.light(mid, suit.glowCol, 5 * me.tc * me.tc); fx.shake = Math.max(fx.shake, 0.09 * me.tc); }
    if (me.big > 0.03) {
      const dir = V().subVectors(aimPt, mid).normalize(), h = cast(mid, dir, 900), L = h ? h.t : 900, end = mid.clone().addScaledVector(dir, L); fx.beam(mid, end, suit.glowCol, me.big, fx.big, save.view ? 0.3 : 0.62);
      for (const d of [...war.drones]) { const t = clamp(V().subVectors(d.p, mid).dot(dir), 0, L), q = mid.clone().addScaledVector(dir, t); if (q.distanceTo(d.p) < d.r + 2.4) { war.hurt(d, 520 * power * dt, camera.position, 'lotus'); G.hitT = 0.1; } }
      const s0 = world.touch(mid, dir, L, 2); if (s0) { if (s0.man) world.shot(s0, 60, dir); else { traffic.hurt(s0.x, 400 * power * dt, dir.clone().multiplyScalar(4)); G.hitT = 0.1; } }
      G.blow = (G.blow || 0) - dt; if (h && end.y > SEA + 0.5) { if (h.b?.o) wreck.hurt(h.b.o, 1300 * power * dt, end, dir); if (G.blow <= 0) { G.blow = 0.16; fx.boom(end, 1.5, camera.position); world.boom(end, 8); fx.decal(end, h.n, 9, 1, h.b?.o); fx.debris(end, h.n.clone().multiplyScalar(12), 5, 1.4, collide, ['#8d8a83', '#77756f', '#a09a8e']); if (h.b?.o) { wreck.glass(end, dir, 12); sfx.rubble(far0(end)); } } }
      fx.lights[0].position.copy(end); fx.lights[0].color.copy(suit.glowCol); fx.lights[0].intensity = 420; fx.lights[1].position.copy(mid); fx.lights[1].color.copy(suit.glowCol); fx.lights[1].intensity = 5; fx.shake = Math.max(fx.shake, 0.3); if (!me.ground) me.v.addScaledVector(dir, -9 * dt);
    } else fx.beam(mid, mid, suit.glowCol, 0, fx.big);
  }
  if (me.beam > 0.35) {
    const dir = V().subVectors(aimPt, src).normalize(), h = cast(src, dir, 700), e = war.ray(src, dir, h ? h.t : 700, 1), s0 = e ? null : world.touch(src, dir, h ? h.t : 700, 0.3), L = e ? e.t : s0 ? s0.t : h ? h.t : 700, end = src.clone().addScaledVector(dir, L); fx.beam(src, end, suit.glowCol, me.beam);
    if (e) { war.hurt(e.d, 150 * power * dt, camera.position, 'beam'); G.hitT = 0.1; } if (s0) { if (s0.man) world.shot(s0, 40, dir); else { G.hitT = 0.1; traffic.hurt(s0.x, 130 * power * dt, V()); } } else if (!e && h?.b?.o) { wreck.hurt(h.b.o, 420 * power * dt, end, dir); if (Math.random() < dt * 16) { fx.debris(end, h.n.clone().multiplyScalar(5), 1, 0.9, collide, ['#8d8a83', '#77756f']); wreck.glass(end, dir, 3); } if (end.y < 60) people.scare(end, 24); } if (e || h || s0) { fx.spark(end, h && !e ? h.n : dir.clone().negate(), suit.glowCol, 3, 15); if (!e && !s0 && Math.random() < dt * 14 && end.y > SEA + 1) fx.decal(end, h.n, 2.2 + Math.random() * 2, 1, h.b?.o); fx.lights[0].position.copy(end); fx.lights[0].color.copy(suit.glowCol); fx.lights[0].intensity = 130; } fx.shake = Math.max(fx.shake, 0.07); me.v.addScaledVector(dir, -3 * dt);
  } else fx.beam(src, src, suit.glowCol, 0);
  const ta = smooth(60, 170, spd) * (me.ground ? 0 : 1); ['tipL', 'tipR'].forEach((k, i) => fx.trails[i].push(suit.J[k].getWorldPosition(V()), ta, camera.position, suit.glowCol));
  const alt = me.p.y - surface(me.p.x, me.p.z); if (alt < 12 && spd > 35 && surface(me.p.x, me.p.z) <= SEA + 0.01) for (let i = 0; i < 4; i++) fx.smoke.emit(me.p.x + (Math.random() - 0.5) * 3, SEA + 0.3, me.p.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 8 + me.v.x * 0.2, 4 + Math.random() * 7, (Math.random() - 0.5) * 8 + me.v.z * 0.2, 0.9, 0.5, 2.6, 0.85, 0.9, 0.95, 0.5 * (1 - alt / 12), 1, 12);
  if (alive && me.thrust > 0.15 && !G.cold) {
    const over = me.ground ? 1 : below, wetHere = surface(me.p.x, me.p.z) <= SEA + 0.01 && me.p.y - over < SEA + 2, k = me.thrust * (1 - over / 13);
    me.puff = (me.puff || 0) + dt * (k > 0 ? 34 * k : 0) + dt * 9 * me.thrust * (1 - me.fly * 0.7);
    while (me.puff > 1) { me.puff--; const a = Math.random() * 6.28, c1 = Math.cos(a), s1 = Math.sin(a), y = me.p.y - over;
      if (k > 0) wetHere ? fx.smoke.emit(me.p.x + c1, SEA + 0.2, me.p.z + s1, c1 * 9 * k, 2.5 + Math.random() * 3 * k, s1 * 9 * k, 0.8, 0.3, 1.8, 0.85, 0.9, 0.95, 0.3 * k, 1.5, 9) : fx.smoke.emit(me.p.x + c1 * 0.7, y + 0.15, me.p.z + s1 * 0.7, c1 * 11 * k, 0.35, s1 * 11 * k, 1.2, 0.35, 2.1, 0.55, 0.52, 0.48, 0.17 * k, 2);
      else { const o = suit.J[Math.random() < 0.5 ? 'soleL' : 'soleR'].getWorldPosition(V()).addScaledVector(me.push, 1.0); fx.smoke.emit(o.x, o.y, o.z, me.v.x * 0.5 + me.push.x * 14, me.v.y * 0.5 + me.push.y * 14, me.v.z * 0.5 + me.push.z * 14, 0.7, 0.12, 0.75, 0.75, 0.78, 0.82, 0.07, 2.5); } }
  }
  audio.flight(me.ground ? spd * 0.2 : spd, me.thrust, me.big > 0.2 ? 2 : me.beam > 0.3 ? 1 : 0, me.ground ? 1 : 1 - smooth(4, 55, below), me.fly);
  { /* the sound barrier: the air piles up in a white cone, he shakes, then it breaks */
    const M = me.ground ? 0 : spd / 343, near = save.view ? 0.35 : 1; me.brk = me.brk * Math.exp(-4.5 * dt); if (!me.ground) fx.shake = Math.max(fx.shake, 0.55 * smooth(0.82, 0.99, M) * (1 - smooth(1, 1.04, M)) + 0.16 * smooth(5, 10, M));
    if (M > 1.005 && !me.sonic) {
      me.sonic = true; me.mk = 1; me.brk = 1; G.slow = calm ? 0 : 0.7; sfx.sonic(); jolt(0.9); fx.crack(1); if (G.mode !== 'school') note('Sound barrier broken', 1.6);
      if (me.p.y < 420) { people.scare(V(me.p.x, 0, me.p.z), 170); for (const s of [-1, 1]) { const d = right.clone().multiplyScalar(s), w = cast(me.p, d, 70); if (w?.b?.o) wreck.glass(me.p.clone().addScaledVector(d, w.t), d, 6); } } // windows on both sides feel it
    } else if (spd < 300) { me.sonic = false; me.mk = 0; }
    const k = Math.floor(M + 0.02); if (me.sonic && k > me.mk && k >= 2) { me.mk = k; if (G.mode !== 'school') note(`Mach ${k}`, k >= 10 ? 3 : 1.1); if (k >= 10) { me.brk = 1; G.slow = calm ? 0 : 0.4; sfx.sonic(); jolt(0.9); fx.crack(1.25); } else { jolt(0.3); sfx.boom(420); fx.crack(0.45); } }
    fx.soundwave(dt, suit.J.chest.getWorldPosition(V()).lerp(suit.J.hips.getWorldPosition(V()), 0.6), vd, M, near, suit.glowCol);
  }
  if (spd > 250 && below < 30) { me.wake = (me.wake || 0) - dt; if (me.wake <= 0) { me.wake = 0.12; const y = me.p.y - below; if (y > SEA + 1) { people.scare(V(me.p.x, y, me.p.z), 50); for (let i = 0; i < 5; i++) fx.smoke.emit(me.p.x + (Math.random() - 0.5) * 8, y + 0.5, me.p.z + (Math.random() - 0.5) * 8, me.v.x * 0.12 + (Math.random() - 0.5) * 14, 3 + Math.random() * 5, me.v.z * 0.12 + (Math.random() - 0.5) * 14, 1.6, 1.5, 6, 0.6, 0.57, 0.52, 0.3, 1.6); } } }
  // each footfall lands with its own step, and the leg motors settle when you stop
  const foot = Math.floor(suit.stride / Math.PI + 1e-6), walking = me.ground && spd > 0.6; if (foot !== me.foot) { if (walking && me.foot !== undefined) { sfx.step(foot & 1 ? 1 : -1, clamp(spd / 8)); if (spd > 9 && !room.on) { if (spd > 24) { jolt(0.05 * smooth(24, 42, spd)); fx.ring(me.p.clone().setY(me.p.y - 0.94), V(0, 1, 0), 1.6, 0.3, '#b8b0a4', 0.22); } const k = smooth(9, 17, spd), y = me.p.y - 0.95, s = foot & 1 ? 0.1 : -0.1, vx = me.v.x / spd, vz = me.v.z / spd; for (let i = 0; i < 3; i++) fx.smoke.emit(me.p.x - vz * s - vx * 0.3, y, me.p.z + vx * s - vz * 0.3, me.v.x * 0.12 + (Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 0.7, me.v.z * 0.12 + (Math.random() - 0.5) * 1.6, 0.6, 0.1, 0.55 + 0.3 * k, 0.6, 0.57, 0.53, 0.2 * k, 1.8); } } me.foot = foot; } if (me.walked && !walking && me.ground) sfx.settle(); me.walked = walking;
  // camera: hangs back under acceleration, clears walls smoothly, and shakes in slow waves rather than frame by frame
  // the camera moves in and swings a little to the side for the take-off and the kneel, then eases back behind
  const close = me.hero === 2 && me.ht < 1.35 ? 1 : me.tk ? 0.6 : me.up && me.up < 1 ? 0.45 : 0; me.cinV = damp2(me, close, dt); const look = aimDir.clone(); if (me.cin > 0.001) { look.applyAxisAngle(V(0, 1, 0), calm ? 0 : me.cin * -0.95); look.y = lerp(look.y, -0.16, me.cin * 0.7); look.normalize(); }
  { const far = Math.abs(me.peekY) + Math.abs(me.peekP) > 1e-4; if (!peeking() || save.view) { me.peekY = far ? Math.atan2(Math.sin(me.peekY), Math.cos(me.peekY)) * (1 - damp(7, dt)) : 0; me.peekP = far ? me.peekP * (1 - damp(7, dt)) : 0; } if (far) { const p = clamp(Math.asin(clamp(look.y, -1, 1)) + me.peekP, -1.5, 1.5), y = Math.atan2(look.x, look.z) + me.peekY; look.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)); } } // Alt: a look around in full flight; it swings back when let go
  { const M = me.ground || calm ? 0 : spd / 343; me.push1 = lerp(me.push1 ?? 0, me.sonic ? 0 : smooth(0.8, 0.97, M), damp(me.sonic ? 2.6 : 4, dt)); } // it moves in as the barrier nears, and is thrown back when it breaks
  { const to = 1 - smooth(18, 75, spd); me.snug = lerp(me.snug ?? to, to, damp(to > (me.snug ?? to) ? 1.3 : 2.4, dt)); } // close when slow, back when fast
  const rush = calm ? 0 : smooth(240, WIDE, spd), fast = smooth(60, c.speed, spd), dist = Math.min(lerp(camDist, camDist * (camDist > 5 && camDist < 8 ? 0.74 : 0.82), me.snug), camDist * (1 - 0.42 * me.cin * smooth(3.4, 6, camDist))) * (1 + me.fly * 0.1 + fast * 0.06) * (1 - 0.36 * me.push1), lagTo = me.acc.clone().multiplyScalar(-0.016).clampLength(0, 1.1); me.lag.lerp(lagTo, damp(4, dt));
  const tgt = me.p.clone().addScaledVector(V(0, 1, 0), (camDist < 5 ? 0.95 : 1.2) + me.fly * 0.3 - me.knee * 0.35), side = camDist < 5 ? 0.8 : 0, // in the middle of the picture, with the crosshair just over his head
     beside = side > 0.05 ? cast(tgt, right, side + 0.4) : null; me.sway2 = lerp(me.sway2 ?? side, beside ? Math.max(0, beside.t - 0.4) : side, damp(beside ? 24 : 4, dt)); if (beside) me.sway2 = Math.min(me.sway2, Math.max(0, beside.t - 0.15)); // the shoulder view never reaches into a wall
  tgt.addScaledVector(right, me.sway2); if (!beside) tgt.add(me.lag); const back = look.clone().negate(), blk = cast(tgt, back, dist + 0.6);
  const need = blk ? Math.max(0.9, blk.t - 0.5) : dist; G.cd = lerp(G.cd ?? dist, need, damp(need < G.cd ? 22 : 3, dt)); if (blk) G.cd = Math.min(G.cd, Math.max(0.9, blk.t - 0.15)); camera.position.copy(tgt).addScaledVector(back, G.cd); camera.position.y = Math.max(camera.position.y, surface(camera.position.x, camera.position.z) + 0.4);
  const sh = calm || !save.shake ? 0 : fx.shake * 0.11, tq = G.t; camera.up.set(0, 1, 0); camera.lookAt(camera.position.clone().add(look)); if (sh > 0.001) { camera.position.addScaledVector(right, Math.sin(tq * 37) * sh).addScaledVector(V(0, 1, 0), Math.sin(tq * 43 + 1) * sh); camera.rotateZ(Math.sin(tq * 31) * sh * 0.12); } camera.rotateZ(calm ? 0 : -me.bank * 0.12 * me.fly);
  const fov = 60 + (me.ground && !room.on && !calm ? 9 * smooth(8, 17, spd) + 11 * smooth(17, 42, spd) : 0) + fast * (calm ? 6 : 20) + rush * 24 + me.brk * 16, nr = clamp(G.cd * 0.35, 0.3, 2.2); camera.fov = lerp(camera.fov, fov, damp(3, dt)); camera.near = lerp(camera.near, nr, nr < camera.near ? 1 : damp(4, dt)); camera.updateProjectionMatrix(); lens.uniforms.uBlur.value = calm || !save.blur ? 0 : lerp(lens.uniforms.uBlur.value, (fast * (boost ? 0.45 : 0.15) + rush * 0.7) * (touch ? 0.25 : 1), damp(3, dt)); lens.uniforms.uWarp.value = save.blur ? rush : 0; fx.streak(camera.position, me.v, me.ground ? 0 : calm ? 0 : smooth(130, WIDE, spd) ** 1.3, suit.glowCol);
  eyes(dt, right, f, fov);
  if (G.mode === 'gates') { const g = gates[G.gate]; if (G.running) G.time += dt; gates.forEach((m, i) => { m.visible = i >= G.gate; m.material = gateMat[i === G.gate ? 1 : 0]; });
    if (g && me.p.distanceTo(g.position) < 13.5) { G.running = true; sfx.ring(); fx.ring(g.position.clone(), me.v.lengthSq() > 1 ? me.v : aimDir, 26, 0.6, '#ffb48a', 1.2); G.gate++; me.en = Math.min(1, me.en + 0.3); if (G.gate === gates.length) { G.running = false; const best = !save.gate || G.time < save.gate; plug.tell('end', 'gates', { time: G.time, best }); if (best) save.gate = G.time; store(); note(`Finished in ${G.time.toFixed(1)} s${best ? ', your best yet' : ` (best ${save.gate.toFixed(1)} s)`}. Fly through the first gate to go again.`, 7); G.gate = 0; G.time = 0; } } }
}
/* Through the pilot's eyes. The head is hidden so that it never fills the picture. Looking down, the
   eyes come forward over the chest, so hands, body and legs are all in view. */
function eyes(dt, right, f, fov) {
  const on = !!save.view && me.alive; suit.J.head.visible = !on; G.boot = Math.min(1, (G.boot ?? 1) + dt / 1.1); if (!on) { me.eye = null; return; }
  const down = smooth(0.2, 1.05, -me.pitch) * (1 - f), hx = Math.sin(me.face), hz = Math.cos(me.face), head = suit.J.head.getWorldPosition(V()).sub(me.p).addScaledVector(aimDir, (0.17 + 0.1 * f) * (1 - down)); head.y += 0.09 + 0.12 * down;
  head.x += hx * 0.32 * down; head.z += hz * 0.32 * down; if (!me.eye) me.eye = head.clone(); else me.eye.lerp(head, damp(24, dt));
  camera.position.copy(me.p).add(me.eye); camera.up.set(0, 1, 0); camera.lookAt(camera.position.clone().add(aimDir)); const D = me.dg, u = D ? clamp(D.t / (D.f ? 0.62 : 0.5)) : 0; me.tilt = lerp(me.tilt || 0, D ? D.s * Math.sin(u * Math.PI) * (D.f ? 0.8 : 0.3) : 0, damp(14, dt)); if (!calm) camera.rotateZ(-me.bank * 0.42 * me.fly - me.tilt);
  const sh = calm || !save.shake ? 0 : fx.shake * 0.05; if (sh > 0.001) { camera.rotateX(Math.sin(G.t * 43) * sh * 0.1); camera.rotateY(Math.sin(G.t * 37) * sh * 0.1); }
  camera.fov = lerp(camera.fov, fov + 12 + 32 * down, damp(7, dt)); camera.near = 0.07; camera.updateProjectionMatrix(); void right;
}
/* The readings for the helmet display, all of them real. */
const sway = [0, 0], fv = V();
/* What the small map shows: cars, the tower and drones around the suit, its nose pointing up. */
const RANGE = () => me.p.y > 120 ? 600 : 200;
function around(range) { const cy = Math.cos(me.yaw), sy = Math.sin(me.yaw), at = (p, k) => { const x = p.x - me.p.x, z = p.z - me.p.z; return [(-x * cy + z * sy) / range, (x * sy + z * cy) / range, k]; }; return [...(traffic.seen || []).map(q => at(q.p, 0)), at(HOME, 1), ...war.drones.filter(d => !d.hidden).map(d => at(d.p, 2)), ...plug.dots().map(q => at(q.p, q.k ?? 0))]; }
function visor(c) {
  const e = camera.rotation, tx = clamp((me.yaw - (me.vy ?? me.yaw)) * 260, -26, 26), ty = clamp((me.pitch - (me.vp ?? me.pitch)) * 260, -20, 20); me.vy = me.yaw; me.vp = me.pitch; sway[0] = lerp(sway[0], tx, 0.14); sway[1] = lerp(sway[1], ty + Math.sin(G.t * 1.3) * 1.2, 0.14); void e;
  const spd = me.ground ? Math.hypot(me.v.x, me.v.z) : me.v.length(); let path = null; if (spd > 12) { fv.copy(me.v).normalize().multiplyScalar(200).add(camera.position).project(camera); if (fv.z < 1 && Math.abs(fv.x) < 0.8 && Math.abs(fv.y) < 0.75) path = [(fv.x * 0.5 + 0.5) * vw, (-fv.y * 0.5 + 0.5) * vh]; }
  const range = RANGE(), map = touch ? null : around(range); let target = null; const s = G.seen, w = G.what;
  const dist = p => `${Math.round(p.distanceTo(camera.position))} m`; if (w) target = w.man ? { name: 'Person', more: `${w.x.st === 'down' ? 'Down' : w.x.st === 'walk' ? 'Calm' : 'Frightened'}, ${dist(w.x.p)}` } : { name: 'Car', more: `${w.x.st === 2 ? 'Wrecked' : `${Math.max(0, Math.round(w.x.hp / 0.6))}% intact`}, ${dist(w.x.p)}` };
  else { const d = war.drones.find(d => d.p.distanceTo(aimPt) < d.r * 2 + 4); if (d) target = { hot: true, name: d.name, more: `${Math.max(1, Math.round(d.hp / d.max * 100))}% armour, ${dist(d.p)}` }; else if (s?.b?.o) target = { hot: s.b.o.hp < s.b.o.max * 0.4, name: `Building, ${Math.round(s.b.o.h)} m tall`, more: `${Math.max(0, Math.round(s.b.o.hp / s.b.o.max * 100))}% intact, ${Math.round(s.t)} m` }; }
  drawVisor(c, vw, vh, { t: G.t, boot: G.boot ?? 1, main: suit.cfg.main, glow: suit.cfg.glow, sway, roll: (me.bank * 0.42 * me.fly + (me.tilt || 0)) * (calm ? 0 : -1), pitch: me.pitch, fov: camera.fov, path, speed: spd * 3.6, mach: spd / 343, alt: Math.max(0, me.p.y - 1 - SEA), above: me.ground ? 0 : Math.max(0, me.p.y - 1 - Math.max(SEA, surface(me.p.x, me.p.z))), energy: me.en, spent: me.spent, armour: me.hp / suit.cfg.armour, palm: clamp(1 - me.heat / (suit.cfg.blast / 95)), beam: me.bc, twin: me.tc, miss: Math.floor(me.ammo), missMax: suit.cfg.missiles, range, map, target });
}
function showroom(dt) {
  const phone = touch && document.body.classList.contains('phone');
  suit.J.head.visible = true; fx.air.visible = false; fx.ball(HOME, 0, suit.glowCol); fx.beam(HOME, HOME, suit.glowCol, 0, fx.big); lens.uniforms.uWarp.value = 0;
  G.idle = (G.idle ?? 0) + dt; if (!drag && G.idle > 2.5 && !calm) orbit += dt * 0.12;
  const wide = phone || vw > 820, R = (wide ? 3.7 : 4.9) * zoom, up = 1.02 + (wide ? 0 : -0.42 * zoom); suit.root.position.copy(HOME); suit.root.quaternion.identity();
  suit.pose(dt, { t: G.t, fly: 0, ground: true, run: 0, thrust: 0, bank: 0, aim: null, arms: [0, 0], beam: 0 });
  camera.position.set(HOME.x + Math.sin(orbit) * R * Math.cos(orbitP), HOME.y + Math.max(0.15, up + 0.1 + Math.sin(orbitP) * R), HOME.z + Math.cos(orbit) * R * Math.cos(orbitP)); if (camera.fov !== 38) camera.fov = 38; camera.near = 0.3;
  camera.lookAt(HOME.x, HOME.y + up, HOME.z); camera.setViewOffset(vw, vh, phone ? 0 : wide ? -vw * 0.19 : 0, wide ? 0 : 0, vw, vh); lens.uniforms.uBlur.value = 0;
}
G.update = dt => {
  if (G.state === 'pause') return; G.t += dt; U.uTime.value = G.t; suit.assemble(dt); if (tp && G.state === 'play') tp.tick(dt);
  if (G.state === 'menu') showroom(dt); else { if (camera.view) camera.clearViewOffset(); if (!room.busy) fly(dt); if (room.on) room.update(dt); else { war.update(dt, me, camera.position, G.t, G.mode === 'patrol' || !!plug.mode?.mode.waves); if (G.mode === 'school') teach(dt); if (G.mode === 'rampage') rampage(dt); if (me.load?.pull && !me.ground) me.v.y -= me.load.pull * dt; plug.update(dt); room.near(); } } room.door(dt); if (!room.on) streets(dt); plug.frame(dt);
  G.hurt = Math.max(0, (G.hurt || 0) - dt * 2.5); lens.uniforms.uHurt.value = G.hurt; G.hitT = (G.hitT || 0) - dt; noteT -= dt; if (noteT <= 0) $('note').classList.remove('on');
  // the full copy up close, from further away on a computer that has speed to spare; the half metre between in and out stops it flipping
  const full = (save.quality === 'auto' ? level : QUAL[save.quality] ?? 3) >= 4 ? 4.9 : WEAK ? 1.6 : 3.1; suit.detail(G.state === 'menu' || camera.position.distanceTo(suit.root.position) < full + (suit.near ? 0.5 : 0)); fx.update(dt, vh * renderer.getPixelRatio() / 2); if (!WEAK || (G.odd = !G.odd)) hud(); /* a slow phone writes its numbers every other time */
};
const sunV = V(), mid = V(), waveV = V();
const seenAt = V(), gone = V();
G.render = () => {
  if (room.on || room.busy) return room.render();
  const play = G.state !== 'menu'; sky.follow(mid.copy(suit.root.position).setY(suit.root.position.y + (play ? 0.9 : 1)), play ? aimDir : null, play ? 260 : 45); camera.updateMatrixWorld(); city.update(camera.position, camera);
  { // the eye opens up in a shaded street and closes again above the roofs
    const c = camera.position, low = play && surface(c.x, c.z) === 0 ? 1 - smooth(25, 170, c.y) : 0; G.eyeT = (G.eyeT || 0) + 1; if (low > 0 && G.eyeT % 12 === 0) G.shadeV = cast(suit.root.position.clone().add(V(0, 1.2, 0)), U.uSunDir.value, 600) ? 1 : 0; const want = 1 + low * (0.12 + 0.5 * (G.shadeV || 0)) * (1 - 0.6 * U.uNight.value); G.eye = lerp(G.eye ?? 1, want, 0.03); renderer.toneMappingExposure = sky.exp * G.eye; }
  reflect(); post.begin(camera, gone.copy(suit.root.position).sub(seenAt), play ? camera.position.distanceTo(suit.root.position) + 2.6 : 0); seenAt.copy(suit.root.position); renderer.setRenderTarget(post.scene); renderer.render(scene, camera);
  sunV.copy(U.uSunDir.value).transformDirection(camera.matrixWorldInverse); const front = smooth(0.1, 0.5, -sunV.z); sunV.copy(U.uSunDir.value).multiplyScalar(5000).add(camera.position).project(camera);
  { const l = fx.lens, w = lens.uniforms.uWave.value; let k = 0; if (play && l?.on && !calm) { waveV.copy(l.p).project(camera); if (waveV.z < 1) { k = l.k; w.set(waveV.x * 0.5 + 0.5, waveV.y * 0.5 + 0.5, l.r, k); } else if (save.view) { k = l.k; w.set(0.5, 0.5, l.r, k); } } if (!k) w.w = 0; }
  post.render(camera, sunV.set(sunV.x * 0.5 + 0.5, sunV.y * 0.5 + 0.5, front));
};
Object.assign(G, { quality: () => save.quality === 'auto' ? level : QUAL[save.quality] ?? 3, me, war, wreck, people, traffic, world, cast, collide, buried, fx, sky, suit, city, key, mouse, camera, renderer, launch, pause, menu, wear, salvo, gates, scene, post, gpu, view: (o, z = 1) => { orbit = o; zoom = z; } });

/* ---------- head-up display ---------- */
const shown = {}, put = (id, t) => { t = String(t); if (shown[id] !== t) $(id).textContent = shown[id] = t; }; // touching the page only when a number changes
const hctx = $('hud').getContext('2d'), pr = V();
function using() { const u = plug.use(); u?.act(); return !!u; }
function hud() {
  const c = hctx; c.clearRect(0, 0, vw, vh); if (G.state !== 'play' || document.body.classList.contains('nohud')) return;
  const ink = '#f3efe2', hot = '#ff7d5c', glow = suit.cfg.glow, cx = vw / 2, cy = vh / 2; c.lineCap = 'round';
  const line = (...p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); const st = c.strokeStyle, lw = c.lineWidth; c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = lw + 2; c.stroke(); c.strokeStyle = st; c.lineWidth = lw; c.stroke(); };
  const words = (t, x, y) => { const f = c.fillStyle; c.fillStyle = 'rgba(0,0,0,.55)'; c.fillText(t, x + 1, y + 1); c.fillStyle = f; c.fillText(t, x, y); }; // a plain dark edge instead of a soft shadow, which is slow to draw
  // crosshair: four ticks that close in on a target
  c.strokeStyle = G.hot ? hot : ink; c.lineWidth = 2; const g = G.hot ? 7 : 11; if (Math.abs(me.peekY) + Math.abs(me.peekP) < 0.05) for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) line(cx + x * g, cy + y * g, cx + x * (g + 7), cy + y * (g + 7)); if (G.hitT > 0) { c.strokeStyle = hot; for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) line(cx + x * 5, cy + y * 5, cx + x * 11, cy + y * 11); }
  const glass = save.view === 2 && me.alive && !G.bare; // no display while the helmet is open
  /* Energy and armour: two bars in the bottom left corner. On a phone the thumb is there, so they sit under the speed. */
  if (!glass) {
    const hp = clamp(me.hp / suit.cfg.armour), u = touch ? tp.u : 1, w = touch ? 118 * u : Math.min(260, vw * 0.24), x = touch ? safe[3] + 24 + 76 * u : 24, y = touch ? safe[0] + 48 + 52 : vh - 64, step = touch ? 21 : 34;
    c.font = `600 ${touch ? 12 : 14}px Saira, sans-serif`; [[me.spent ? 'Recharging' : 'Energy', me.en, me.spent ? hot : '#7df2d6'], ['Armour', hp, hp < 0.35 ? hot : ink]].forEach(([name, v, col], i) => {
      const Y = y + i * step; c.fillStyle = ink; c.textAlign = 'left'; words(name, x, Y); c.textAlign = 'right'; words(`${Math.ceil(v * 100 - 0.01)}%`, x + w, Y); c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(x - 1, Y + 5, w + 2, touch ? 5 : 8); c.fillStyle = 'rgba(243,239,226,.22)'; c.fillRect(x, Y + 6, w, touch ? 3 : 6); c.fillStyle = col; c.fillRect(x, Y + 6, w * clamp(v), touch ? 3 : 6); });
  }
  c.font = '600 13px Saira, sans-serif';
  // targets
  const mark = (p, label, col, box, locked) => {
    pr.copy(p).project(camera); const behind = pr.z > 1, x = (pr.x * 0.5 + 0.5) * vw, y = (-pr.y * 0.5 + 0.5) * vh, m = 34; c.strokeStyle = c.fillStyle = col; c.lineWidth = 2;
    if (behind || x < m || x > vw - m || y < m || y > vh - m) { let dx = (x - cx) * (behind ? -1 : 1), dy = (y - cy) * (behind ? -1 : 1); const s = Math.min((cx - m) / Math.max(1, Math.abs(dx)), (cy - m - 30) / Math.max(1, Math.abs(dy))), a = Math.atan2(dy, dx); c.save(); c.translate(cx + dx * s, cy + dy * s); c.rotate(a); c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, 7); c.lineTo(-6, -7); c.fill(); c.restore(); return; }
    const L = p.distanceTo(camera.position), s = clamp(box * vh / L, 9, 70), k = s * 0.45; for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) line(x + a * s, y + b * (s - k), x + a * s, y + b * s, x + a * (s - k), y + b * s); if (locked) { c.save(); c.translate(x, y); c.rotate(G.t * 2); c.strokeRect(-s * 0.95, -s * 0.95, s * 1.9, s * 1.9); c.restore(); }
    c.textAlign = 'center'; words(`${label} ${Math.round(L)} m`, x, y + s + 17); return [x, y, s];
  };
  for (const d of war.drones) { if (d.hidden || d.quiet) continue; const L = lockSet.includes(d), q = mark(d.p, d.name, L ? hot : 'rgba(255,190,170,.85)', d.r * 0.9, L); if (q) { c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(q[0] - 20, q[1] - q[2] - 10, 40, 4); c.fillStyle = hot; c.fillRect(q[0] - 20, q[1] - q[2] - 10, 40 * d.hp / d.max, 4); } }
  if (G.mode === 'gates' && gates[G.gate]) mark(gates[G.gate].position, `Gate ${G.gate + 1} of ${gates.length}`, '#ffb48a', 9);
  plug.hud({ c, mark, words, line, ink, hot, glow, vw, vh, touch });
  if (me.p.distanceTo(HOME) > 500 && G.mode !== 'battle') mark(V(0, 432, 0), 'Lodestar Tower', 'rgba(243,239,226,.7)', 6);
  // what was just hit
  const px0 = touch ? safe[3] + 86 * tp.u : cx + 144; c.textAlign = 'left'; pops.forEach((q, i) => { c.globalAlpha = clamp((2.6 - q.t) * 2) * clamp(q.t * 9); c.font = '600 16px Saira, sans-serif'; c.fillStyle = ink; words(`${q.text}${q.k > 1 ? ` x${q.k}` : ''}`, px0, cy - 34 + i * 22); if (scoring()) { const w = c.measureText(`${q.text}${q.k > 1 ? ` x${q.k}` : ''}`).width; c.fillStyle = hot; words(`+${q.n}`, px0 + 8 + w, cy - 34 + i * 22); } }); c.globalAlpha = 1; c.font = '600 13px Saira, sans-serif';
  if (glass) visor(c); if (touch) drawMap(c, safe[3] + 14 + 38 * tp.u, safe[0] + 12 + 38 * tp.u, 38 * tp.u, around(RANGE()), glow); c.font = '600 13px Saira, sans-serif'; c.lineCap = 'round';
  // compass
  const w = Math.min(420, vw * (touch ? 0.3 : 0.55)), deg = ((180 - me.yaw / D) % 360 + 360) % 360; c.save(); if (glass) c.translate(0, vh * 0.05); c.beginPath(); c.rect(cx - w / 2, 0, w, 60); c.clip(); c.textAlign = 'center';
  for (let a = -90; a <= 90; a += 1) { const h = Math.round(deg) + a; if (((h % 15) + 15) % 15) continue; const x = cx + (h - deg) / 90 * w * 0.62, H = ((h % 360) + 360) % 360, nm = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[H]; c.globalAlpha = clamp(1.25 - Math.abs(x - cx) / (w / 2)); c.strokeStyle = c.fillStyle = ink; c.lineWidth = nm ? 2 : 1; line(x, 16, x, nm ? 26 : 22); if (nm) words(nm, x, 42); } c.fillStyle = hot; c.globalAlpha = 1; c.beginPath(); c.moveTo(cx, 14); c.lineTo(cx - 5, 6); c.lineTo(cx + 5, 6); c.fill(); c.restore();
  put('spd', Math.round(me.v.length() * (me.ground ? (Math.hypot(me.v.x, me.v.z) / (me.v.length() || 1)) : 1) * 3.6)); put('alt', Math.max(0, Math.round(me.p.y - 1 - SEA))); put('gee', me.g.toFixed(1)); put('spu', me.ground || me.v.length() < 290 ? 'km/h' : `km/h, Mach ${(me.v.length() / 343).toFixed(1)}`); put('msl', `${Math.floor(me.ammo)} / ${suit.cfg.missiles}`);
  put('goal', plug.mode ? plug.mode.goal?.() ?? '' : G.mode === 'rampage' ? `${Math.floor(Math.max(0, G.left) / 60)}:${String(Math.floor(Math.max(0, G.left) % 60)).padStart(2, '0')}   ${war.score} points   Alert ${alertLevel()} of 5` : G.mode === 'patrol' ? `Wave ${Math.max(1, war.wave)}   ${war.score} points` : G.mode === 'school' ? (STEPS[G.step] ? `Flight school   ${G.step + 1} of ${STEPS.length}` : 'Free flight') : G.mode === 'gates' ? `${G.time.toFixed(1)} s${save.gate ? `   best ${save.gate.toFixed(1)} s` : ''}` : 'Free flight');
}

/* ---------- menu ---------- */
const SWATCH = ['#e4e1d6', '#f2f3f1', '#a9b4c9', '#59614f', '#17505a', '#0f7f86', '#2c5fa8', '#2a2d52', '#5d3a78', '#c96f8c', '#d98a2b', '#8a5a35', '#2b2f31', '#121416'], GLOWS = ['#8ff5dc', '#ffb45e', '#c39bff', '#ff7fa8', '#b6f56a', '#7fb8ff', '#ffffff'];
const stat = (n, v) => `<div class="stat"><span>${n}</span><i style="--v:${Math.round(v * 100)}%"></i></div>`;
function drawMenu() {
  const c = cfg(save.suit);
  $('suits').innerHTML = Object.entries(SUITS).map(([id, s]) => { const q = cfg(id); return `<button role="radio" aria-checked="${id === save.suit}"${id === pending ? ' aria-busy="true"' : ''} data-suit="${id}"><b style="background:linear-gradient(135deg,${esc(q.main)} 0 48%,${esc(q.second)} 52%)"><i style="background:${esc(q.glow)}"></i></b><span>${s.name}<small>${s.role}</small></span></button>`; }).join('');
  $('about').textContent = c.text; $('stats').innerHTML = stat('Speed', c.speed / 300) + stat('Armour', c.armour / 170) + stat('Blast power', c.blast / 18) + stat('Agility', c.turn / 1.25);
  const sw = (k, l) => `<fieldset><legend>${l}</legend><div class="sw">${(k === 'glow' ? GLOWS : SWATCH).map(h => `<button data-k="${k}" data-v="${h}" aria-label="${l} ${h}" aria-pressed="${c[k] === h}" style="background:${h}"></button>`).join('')}<label class="any" title="Any colour"><input type="color" id="pick-${k}" data-k="${k}" value="${esc(c[k])}" aria-label="${l}: any colour"></label></div></fieldset>`;
  const seg = (k, l, o) => `<fieldset><legend>${l}</legend><div class="seg">${Object.entries(o).map(([v, n]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${(c[k] ?? 1) == v}">${n.label || n}</button>`).join('')}</div></fieldset>`;
  const same = v => v[0] === c.main && v[1] === c.second && v[2] === c.glow && v[3] === c.finish;
  $('custom').innerHTML = `<fieldset><legend>Paint scheme</legend><div class="schemes">${Object.entries(SCHEMES[save.suit]).map(([n, v]) => `<button data-scheme="${n}" aria-pressed="${same(v)}"${plug.locked(save.suit, n) ? ` disabled title="${esc(plug.locked(save.suit, n))}"` : ''}><i style="background:linear-gradient(90deg,${v[0]} 0 50%,${v[1]} 50% 82%,${v[2]} 82%)"></i>${n}${plug.locked(save.suit, n) ? `<small>${esc(plug.locked(save.suit, n))}</small>` : ''}</button>`).join('')}</div></fieldset>` + sw('main', 'Main plates') + sw('second', 'Second plates') + sw('glow', 'Core and thruster light') + seg('finish', 'Finish', FINISH) + seg('wear', 'Paint condition', WEAR) + '<button class="plain" data-reset>Reset this suit</button>';
  $('modes').innerHTML = Object.entries(MODES).map(([id, m]) => `<button role="radio" aria-checked="${id === save.mode}" data-mode="${id}">${touch && m.short || m.name}</button>`).join(''); $('modes').dataset.n = Object.keys(MODES).length === 4 ? 'four' : Object.keys(MODES).length > 6 ? 'many' : Object.keys(MODES).length > 5 ? 'six' : 'few'; $('modetext').textContent = MODES[save.mode].text + (MODES[save.mode].more?.() || '') + (save.mode === 'rampage' && save.wreck ? ` Best score ${save.wreck}.` : save.mode === 'patrol' && save.best ? ` Best score ${save.best}.` : save.mode === 'gates' && save.gate ? ` Best time ${save.gate.toFixed(1)} s.` : '');
  $('mapseg').hidden = Object.keys(CITIES).length < 2; $('mapseg').innerHTML = Object.entries(CITIES).map(([id, c]) => `<button role="radio" aria-checked="${id === MAP}" data-map="${id}">${c.short}</button>`).join('');
  $('times').innerHTML = Object.entries(TIMES).map(([id, t]) => `<button role="radio" aria-checked="${id === save.time}" data-time="${id}">${t.label}</button>`).join('');
}
$('panel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; audio.start(); audio.setVolume(save.vol); sfx.click(); const d = b.dataset, focus = Object.entries(d).map(([k, v]) => `[data-${k}="${v}"]`).join('');
  if (d.suit && d.suit !== save.suit) wear(d.suit); if (d.mode) save.mode = d.mode; if (d.map) { if (d.map === MAP) return; save.map = d.map; store(); $('modetext').textContent = 'Loading the other map. Press Start when the page is back.'; setTimeout(() => location.reload(), 60); return; } if (d.time) setTime(d.time);
  if (d.k) custom(d.k, d.k === 'wear' ? +d.v : d.v); if (d.scheme) SCHEMES[save.suit][d.scheme].forEach((v, i) => custom(['main', 'second', 'glow', 'finish'][i], v)); if ('reset' in d) { delete save.custom[save.suit]; wear(save.suit); }
  if (focus) { store(); drawMenu(); $('panel').querySelector(focus)?.focus(); }
});
function custom(k, v) { (save.custom[save.suit] ||= {})[k] = v; Object.assign(suit.cfg, { [k]: v }); suit.paint(suit.cfg); }
$('custom').addEventListener('input', e => { if (e.target.type === 'color') custom(e.target.dataset.k, e.target.value); });
$('custom').addEventListener('change', e => { if (e.target.type === 'color') { store(); drawMenu(); } });
$('go').onclick = launch; $('resume').onclick = resume; $('quit').onclick = menu; $('pausebtn').onclick = pause;
$('restart').onclick = launch; $('turn').onclick = () => $('turn').classList.remove('on');
for (const [id, k] of [['sens', 'sens'], ['vol', 'vol']]) { $(id).value = save[k]; $(id).oninput = e => { save[k] = +e.target.value; if (k === 'vol') audio.setVolume(save.vol); store(); }; }
for (const [id, k] of [['shake', 'shake'], ['blur', 'blur'], ['hintsw', 'hints'], ['showfps', 'fps']]) { $(id).checked = !!save[k]; $(id).onchange = e => { save[k] = e.target.checked; store(); hints(); }; }
$('invert').checked = save.invert; $('invert').onchange = e => { save.invert = e.target.checked; store(); }; if (!touch) $('quality').querySelector('[value=light]').remove(); $('quality').value = save.light === 1 && save.quality === 'auto' ? 'light' : save.quality; $('quality').onchange = e => { const v = e.target.value, was = save.light === 1; save.quality = v === 'light' ? 'auto' : v; if (v === 'light') save.light = 1; else if (v === 'auto') save.light = was ? 0 : save.light; store(); $('qualitynote').hidden = (v === 'light') === WEAK || !touch; resize(); if (G.state === 'pause') G.render(); };

/* ---------- loop ---------- */
/* What an add-on part gets to work with. data(id) is its own corner of the saved game; retune() puts changed suit numbers to use at once. */
const kit = G.kit = {
  THREE, G, me, stick, suit, scene, camera, war, wreck, people, traffic, world, city, sky, fx, sfx, audio, save, store, note, points, SUITS, SCHEMES, TIMES, HOME, DECK, SEA, touch, calm, V, cast, collide, inside, surface, jolt, launch, menu, cfg, plug, aim: aimPt,
  data: (id, start = {}) => (save.parts ||= {})[id] ||= start,
  retune() { const c = cfg(save.suit), full = me.hp >= suit.cfg.armour; for (const k of ['speed', 'top', 'armour', 'missiles', 'blast', 'turn', 'beamK', 'drain']) if (c[k] === undefined) delete suit.cfg[k]; else suit.cfg[k] = c[k]; me.hp = full ? c.armour : Math.min(me.hp, c.armour); if (G.state === 'menu') drawMenu(); },
  finish(text, result = {}) { if (G.over) return; G.over = true; plug.tell('end', G.mode, result); note(`${text} ${touch ? 'Tap Again' : 'Press Enter'} to go again.`, 9); },
  trouble: e => trouble(e),
  rebake() { city.update(HOME); sky.bake(G.actors(), false); }, // the sky has changed: renew what surfaces reflect
};
await plug.load(kit, MODES); if (!MODES[save.mode]) save.mode = 'free'; kit.retune();
resize(); reset(); menu(); await step(80, 'Loading the sounds'); if (!window.__manual) await audio.prepare(k => step(80 + k * 10, 'Loading the sounds')); await step(92, 'Warming up the shaders');
fx.makeAir(); // so that breaking the barrier for the first time never has to wait for its shaders
G.actors = () => [...plug.actors(), suit.root, traffic.m, traffic.far, people.blob, ...people.sets.map(s => s.m), fx.dm, war.bm, war.mm, ...gates, ...war.drones.map(d => d.g), fx.smoke.mesh, fx.glow.mesh].filter(Boolean);
showroom(0.016);
/* Get every material ready one at a time, each drawn once into a tiny picture, and let the card finish before the next.
   Doing them all at once can hold up a whole computer. */
const warm = async () => {
  const extra = war.geo.map((g, i) => new THREE.Mesh(g, war.mat[i])); extra.forEach(m => scene.add(m)); scene.updateMatrixWorld(true);
  const kinds = new Map(); scene.traverse(o => { if (o.isMesh || o.isPoints || o.isSprite) { const k = [o.material.uuid, !!o.isInstancedMesh, !!o.instanceColor, !!o.receiveShadow].join(); if (!kinds.has(k)) kinds.set(k, o); } if (o.isLight) o.layers.enable(5); });
  const cam = camera.clone(), auto = renderer.shadowMap.autoUpdate; cam.layers.set(5); let n = 0; renderer.shadowMap.autoUpdate = false; post.size(64, 36, 0, true);
  for (const o of kinds.values()) {
    const up = []; for (let q = o; q; q = q.parent) { up.push([q, q.visible]); q.visible = true; } const f = o.frustumCulled, mask = o.layers.mask; const none = o.isInstancedMesh && !o.count; if (none) o.count = 1; o.frustumCulled = false; o.layers.mask = 32;
    const name = `Preparing surface ${++n} of ${kinds.size} (${o.material.type}${o.material.customProgramCacheKey().length < 20 ? ' ' + o.material.customProgramCacheKey() : ''})`; if (!window.__manual) { $('bar').style.width = 70 + 14 * n / kinds.size + '%'; BOOT.mark(name); await later(4); }
    renderer.setRenderTarget(post.scene); renderer.render(scene, cam); await finished(name); if (none) o.count = 0; o.frustumCulled = f; o.layers.mask = mask; up.forEach(([q, v]) => { q.visible = v; });
  }
  extra.forEach(m => scene.remove(m)); renderer.shadowMap.autoUpdate = auto; await step(85, 'Drawing the city shadows'); setTime(save.time); await finished('city shadows');
  await step(88, 'Drawing the first small picture'); setLevel(0, 0); G.render(); await finished('the first picture'); if (window.__manual) { level = 3; resize(); G.render(); return; }
  /* Measure, then grow the picture only while the card stays well inside its time. Waiting for the card has a delay of its own, several
     milliseconds, so one picture is timed and then seven in a row: the difference is what six really cost. */
  const shots = async (n, what) => { const t = performance.now(); for (let i = 0; i < n; i++) G.render(); await finished(what); return performance.now() - t; };
  G.bench = []; let first = 0; for (let at = 0; ; at++) {
    const what = `Measuring picture size ${at + 1}`; await step(90 + at, what); level = at; resize(); await shots(1, what); let one = await shots(1, what), cost = one; if (!at) first = one; if (at === 0 && one > LIMIT) halt(`the smallest picture took ${Math.round(one)} ms`);
    if (touch) break; if (one < 40) { one = Math.min(one, await shots(1, what)); cost = Math.max(0.1, (await shots(7, what) - one) / 6); } G.bench.push(Math.round(cost * 10) / 10);
    if (cost > 9 && at) { level = at - 1; break; } if (cost > 5.5 || at === LEVELS.length - 1 || at > 2 && LEVELS[at][0] >= (devicePixelRatio || 1)) break;
  }
  /* A phone's card runs slowly until there is steady work, so what is measured here says little. It starts with a clear picture and
     tune() makes it smaller within seconds if frames come late. */
  if (touch) { G.bench.push(Math.round(first * 10) / 10); level = WEAK ? 2 : first < 25 ? 4 : first < 45 ? 3 : 2; resize(); await shots(1, 'the first full picture'); wait = 4; return; }
  top = Math.min(top, level + 1); resize(); wait = 6;
};
if (window.__manual) level = 3;
let last = performance.now(), frames = 0, since = last, slow = 0, easy = 0, top = LEVELS.length - 1, tried = -1, wait = 6, from = null, fixed = false, pace = 0, hard = 0; const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
/* How often this screen can show a new picture (60, 90 or 120 times a second), taken from its own beat. A quick screen is kept fed first and
   the picture grows after that; but it is not made smaller than MID for the last frames above 60. */
let hz = 60, tick = 0, beats = 0; const beat = new Float32Array(40), MID = touch ? 2 : 4, aim = () => level > MID ? hz : 60;
function setLevel(n, w = 4) { level = clamp(n, 0, top); slow = easy = 0; wait = w; resize(); }
/* Still below 40 with a small picture: too much for this phone. It gets the lighter game (weak.js) from the next start.
   An iPhone that saves power stays at 30 whatever is drawn, so it is left out. */
function lighter() { if (!touch || apple || WEAK || soft || save.light !== undefined) return; save.light = 1; store(); note('This phone is working hard. Load the game again for a lighter, smoother picture.', 9); }
/* Twice a second, and only in flight: a smaller picture when frames come late, a larger one after a long smooth stretch. */
function tune(now) {
  if (room.busy) { frames = 0; since = now; return; }
  frames++; const span = now - since; if (span < 500) return;
  const fps = G.fps = frames * 1000 / span; frames = 0; since = now; if (save.fps) put('fps', `${Math.round(fps)} fps`);
  if (fixed && touch && !apple && now - fixed > 30000) fixed = false; // a phone that has grown warm needs another look
  if (save.quality !== 'auto' || document.hidden || G.state !== 'play' || fixed) return; if (wait > 0) { wait--; return; }
  if (pace) { const was = pace; pace = 0; if (fps < was * 0.8) { top = level - 1; setLevel(top); return; } } // on a fast screen a larger picture can cost speed and still pass 57
  if (from && level <= from.level - 2) { if (fps < from.fps * 1.12) { if (fps < 40) lighter(); fixed = now; setLevel(WEAK ? Math.min(from.level, 2) : from.level); return; } from = null; } // a smaller picture did not help, so something else sets the pace (battery saving, for example)
  hard = fps < 40 && level < 2 ? hard + 1 : 0; if (hard > 7) lighter();
  const goal = aim(); if (fps < goal * 0.9 && level > 0) { easy = 0; if (++slow >= 3) { from ||= { level, fps }; if (level === tried) { top = level - 1; from = null; } setLevel(level - (touch && fps < 40 ? 2 : 1)); } } // a level that proved too heavy is not tried again
  else { slow = 0; if (fps > goal * 0.95) { from = null; if (level < top && ++easy >= (touch ? 6 : 12)) { if (touch) pace = fps; tried = level + 1; setLevel(level + 1); } } }
}
/* If anything goes wrong, say so on the screen instead of standing still. */
var told = 0; function trouble(e) { console.error(e); if (told++ || BOOT.stopped) return; const m = $('slow'); m.textContent = `Something went wrong, please send this line to whoever shared the game with you: ${e?.message || e} (${String(e?.stack || '').match(/\w+\.js[^)\s]*/)?.[0] || 'no place given'}; ${gpu})`; m.hidden = false; m.classList.add('always'); }
const ours = e => { if (/\/js\/\w+\.js|three/.test(e?.stack || '')) trouble(e); }; addEventListener('error', e => ours(e.error)); addEventListener('unhandledrejection', e => ours(e.reason));
renderer.domElement.addEventListener('webglcontextlost', () => trouble(new Error('the graphics card stopped answering; reload the page')));
let fences = [], brisk = false, sent = 0, late = 0, odd = 0, away = false, skip = false;
/* Time spent in another tab or window says nothing about the graphics card. */
for (const [t, n] of [[window, 'blur'], [window, 'focus'], [document, 'visibilitychange']]) t.addEventListener(n, () => { away = true; });
/* While pictures are quick, one may be finished by the card while the next is being prepared; so both can use the whole time between two
   refreshes of the screen. As soon as one takes long it is one at a time again, so work can never pile up. */
function free(now) {
  if (away) { away = false; sent = now; from = null; since = now; frames = 0; if (fences.length) skip = true; }
  let ms = 0, n = 0; while (fences.length) { const [f, t] = fences[0]; ms = now - t; if (GL.clientWaitSync(f, 0, 0) === GL.TIMEOUT_EXPIRED) { if (ms > 8000) halt('no picture for 8 s'); if (ms > (WEAK ? 90 : 40)) brisk = false; return brisk && fences.length < 2; } GL.deleteSync(f); fences.shift(); n++; brisk = ms < (WEAK ? 70 : 30); }
  if (!n) return true; if (skip) { skip = false; return true; } if (ms > 250 && !soft) { if (level > 0 && save.quality === 'auto') setLevel(level - 2); else if (++late === 4) lighter(); else if (late > 12) halt(`pictures take ${Math.round(ms)} ms`); } else late = 0; return true;
}
/* The barrier breaking plays in a short breath of slow motion (G.slow). */
function loop(now) {
  if (BOOT.stopped) return; requestAnimationFrame(loop); const gap = now - tick; tick = now; if (gap > 4 && gap < 40) { beat[beats++ % 40] = gap; if (beats % 40 === 0) { const g = [...beat].sort((a, b) => a - b)[14]; hz = G.hz = g < 9.6 ? 120 : g < 12.5 ? 90 : 60; } }
  try { if (!free(now)) return; if (G.state === 'menu' && ++odd % (document.hasFocus() ? 2 : 10)) return; // the hangar needs fewer pictures, fewer still when it is in the background
    const raw = (now - last) / 1000; last = now; if (G.state === 'pause') { since = now; frames = 0; return; }
    tune(now); let step = clamp(raw, 0, 0.05); if (G.slow > 0) { G.slow -= step; step *= lerp(1, 0.3, smooth(0, 0.25, G.slow)); } G.update(step); G.render(); fences.push([GL.fenceSync(GL.SYNC_GPU_COMMANDS_COMPLETE, 0), now]); sent = now; GL.flush(); } catch (e) { if (!BOOT.stopped) trouble(e); }
}
await warm();
if (soft && !window.__manual) $('slow').hidden = false;
await step(100, 'Ready'); $('load').remove(); BOOT.done(); G.ready = true;
last = since = performance.now(); if (!window.__manual) requestAnimationFrame(loop);
