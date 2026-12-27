/* Team battle, a part of the game that plugs in through plug.js: 1 v 1 up to 3 v 3 anywhere in the city, on either map, against
   friends or computer pilots. This file runs the match and draws its display. fighter.js has the pilots, link.js the connection.

   With friends there is no server. Every device flies its own suit and tells the others about it 20 times a second.
   - Who was hit is decided on the device that fired, on the picture its player sees. It keeps a running total of the damage
     it has done to each pilot's present life; the device of the pilot who was hit takes off whatever is new in that total.
   - A pilot's own device counts that pilot's losses. The score is worked out from those.
   - Supplies: whoever flies through one takes it and says how often it has taken each; the others then see it empty.
   - One device, the host, looks after the clock, the sides and the computer pilots. When it leaves, the next one takes over.

   Friends meet with everyone who has the game, or in a room with a name: one creates it, the others type the same name. No list of
   rooms exists anywhere. Everyone in a room says for how long it has been open (o, or -1 when they have met nobody who opened it), so
   whoever creates a room that is already open hears it from those inside, and is offered to join it instead. */
import * as THREE from 'three';
import { Fighter, Body, SKILL, pilot, look, cleanName, V, cast, collide, surface, inside, SEA, clamp, damp, smooth } from './fighter.js';
import { MAP, CITIES } from './place.js';
import { Link, clock, roomKey, roomName } from './link.js';
import { Arena, KINDS } from './arena.js';

const HURT = { palm: 0.08, bot: 0.055, missile: 0.07, beam: 0.08, lotus: 0.04 }, FAST = 120, RUSH = 300, LONG = 300, GOAL = { 1: 3, 2: 5, 3: 6 }, MOST = 6; // HURT: what a weapon does to a suit, against what it does to a drone; bot is the palm shot of a computer pilot. FAST: top speed in m/s in a fight, RUSH: with nobody near
/* the parts of town where matches begin: name, x, z */
const HIGH = { newyork: 260, mumbai: 230, ahmedabad: 120, home: 190 }, ZONES = { mumbai: [['Haji Ali', -900, 100], ['Lower Parel', 733, -1900], ['Worli', -150, -2500], ['Shivaji Park', 1980, -4600], ['Bandra', 700, -7400], ['Dharavi', 3770, -6276], ['Bandra Kurla Complex', 4700, -8700], ['Malabar Hill', -1700, 2900], ['Marine Drive', 500, 4300], ['Fort', 1500, 5700], ['Gateway of India', 1450, 6700], ['Colaba', 900, 8700]],
  ahmedabad: [['Ellis Bridge', -900, -150], ['Old city', 842, -287], ['Kankaria Lake', 1700, 1700], ['Railway station', 2100, -619], ['Law Garden', -1874, -569], ['Gujarat University', -3300, -1900], ['Paldi', -1391, 1100], ['Sabarmati Ashram', 200, -4200], ['Shahibaug', 900, -3000]],
  newyork: [['Midtown', 779, -1117], ['Times Square', 192, -1046], ['Financial District', 1000, 4700], ['SoHo', 979, 2898], ['Greenwich Village', 362, 1958], ['East Village', 2050, 1850], ['Gramercy', 1305, 876], ['Central Park South', 428, -2447], ['Upper East Side', 1307, -3645], ['Upper West Side', -500, -4276], ['Harlem', 216, -7788], ['Washington Heights', -650, -10912]],
  home: [['Harbour side', -385, 880], ['Lodestar Tower', 60, 260], ['West centre', -1750, -2350], ['North centre', 900, -3250], ['Upper north', -900, -3900], ['East bank', 2700, -1700], ['Lake park', 330, -2250], ['West end', -2350, -350]] }[MAP] || Array.from({ length: 12 }, (_, i) => { const a = i * 2.4, r = 260 * Math.sqrt(i * 8); return [CITIES[MAP]?.name || 'The city', Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)]; }).filter(([, x, z], i) => !i || surface(x, z) > SEA); // a city without a list of its own: places round the tower, on land. HIGH: how high computer pilots fly over its roofs
const NUMBERS = ['speed', 'top', 'armour', 'missiles', 'blast', 'turn', 'beamK', 'drain'], NAMES = ['Kestrel', 'Merlin', 'Osprey', 'Harrier', 'Swift', 'Falcon'], OURS = '#7df2d6', THEIRS = '#ff7d5c';
const R = () => Math.random() - 0.5, mmss = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`, t0 = V(), t1 = V();

class Battle {
  constructor(kit) {
    this.kit = kit; this.G = kit.G; for (const k of ['sfx', 'note', 'touch', 'SUITS', 'calm']) this[k] = kit[k]; this.high = HIGH[MAP] || 220; this.on = false; this.all = new Map(); this.bodies = new Map(); this.spare = []; this.feed = []; this.hits = []; this.m = null;
    this.data = kit.data('battle', { against: 'pc', size: 1, skill: 'hard', name: '', tough: 1 }); if (!this.data.tough) { this.data.tough = 1; this.data.skill = 'hard'; } /* Hard is where it starts since 27 December 2026; games saved before that move to it once, and a choice made after that stays */ this.data.meet = ['make', 'join'].includes(this.data.meet) ? this.data.meet : 'all'; this.data.room = roomName(this.data.room); if (this.data.hint) { this.said = this.data.hint; delete this.data.hint; } this.made = new Set(); if (!SKILL[this.data.skill]) this.data.skill = 'hard'; if (this.data.size !== 3) this.data.size = 1; if (!this.data.name) try { const p = JSON.parse(localStorage.getItem('stormglass-race') || '{}').pilot; if (p) this.data.name = cleanName(p[0].toUpperCase() + p.slice(1)); } catch {}
    const me = kit.me, hurt = me.damage; this.raw = n => hurt.call(me, n, null, 1); me.damage = (n, d) => { if (!this.on) return hurt.call(me, n, d); if (this.fighting && this.me && !(this.me.safe > 0)) hurt.call(me, n, d); }; // knocks against walls come this way; shots come through take()
    /* The city holds still during a battle: a building that fell on one screen and stood on another would be cover for only one of them. */
    const { wreck, world, people } = kit, wh = wreck.hurt.bind(wreck), tc = world.touch, pu = people.update.bind(people); wreck.hurt = (...a) => this.on ? false : wh(...a); world.touch = (...a) => this.on ? null : tc(...a); people.update = (...a) => { if (!this.on) pu(...a); };
    this.field = new Arena(this); this.calls = []; this.run = {}; this.quick = {};
  }
  /* Where this match begins. Every match drops the pilots over another part of town, the same on every device because it follows from the match's own number. After that they may go anywhere. */
  get zone() {
    const id = this.m?.id || ''; if (this.drop?.id === id) return this.drop; let n = 2166136261; for (const c of id) n = Math.imul(n ^ c.charCodeAt(0), 16777619); n ^= n >>> 13; n = Math.imul(n, 1540483477); n = (n ^ n >>> 15) >>> 0;
    const [name, x, z] = ZONES[id ? n % ZONES.length : 0], c = V(x + (n >>> 8 & 255) - 128, 0, z + (n >>> 16 & 255) - 128); let y = 0; for (let i = 0; i < 24; i++) { const a = i * 2.4, r = 12 * i, h = cast(t0.set(c.x + Math.cos(a) * r, 640, c.z + Math.sin(a) * r), t1.set(0, -1, 0), 660); if (h) y += (640 - h.t) / 24; } return this.drop = { id, name, c, y: clamp(y, 0, 200) };
  }
  /* metres to the nearest enemy */
  get gap() { let L = 1e9; if (this.me) for (const o of this.enemies(this.me)) L = Math.min(L, o.p.distanceTo(this.me.p)); return L; }
  /* the top speed: held down in a fight, and much more while nobody is near, so that the city is not too large */
  get fast() { return this.fighting && this.gap < 1e8 ? FAST + (RUSH - FAST) * smooth(350, 1100, this.gap) : FAST; }
  /* A suit's surfaces are prepared off to the side, so the game does not stand still when it first comes into view. */
  async compile(root) { const { renderer, post, camera, scene } = this.G, old = renderer.getRenderTarget(), was = root.visible; root.visible = true; renderer.setRenderTarget(post.scene); const p = window.__manual ? renderer.compile(root, camera, scene) : renderer.compileAsync(root, camera, scene); renderer.setRenderTarget(old); root.visible = was; await p; }

  /* ---------- start and end ---------- */
  start() {
    this.stop(); const { me, retune } = this.kit; this.on = true; this.solo = this.data.against !== 'pc' ? false : true; this.problem = ''; this.m = null; this.host = false; this.seat = 0; this.round = ''; this.stage = ''; this.fighting = false; this.feed = []; this.hits = []; this.dead = 0; this.paid = ''; this.calls = []; this.field.reset(clock(), 0); this.field.root.visible = true;
    retune(); me.hp = this.kit.suit.cfg.armour; me.ammo = this.kit.suit.cfg.missiles; document.body.dataset.battle = this.solo ? 'pc' : 'friends';
    this.me = new Fighter('me', cleanName(this.data.name) || 'You', { mine: true, look: this.kit.suit.cfg }); this.shotsWas = this.G.shots || 0; if (this.solo) { this.add(this.me); this.seat = this.me.seat = 1; this.host = true; this.spawn(this.me); } else { this.spawn(this.me); this.connect(); }
  }
  async connect() {
    const D = this.data, key = D.meet === 'all' ? '' : roomKey(D.room); this.room = key ? roomName(D.room).trim() : ''; this.making = !!key && D.meet === 'make'; this.fresh = this.making && !this.made.has(key); this.born = this.making ? clock() : 0; this.since = clock(); if (this.making) this.made.add(key); if (D.meet !== 'all' && key.length < 3) { this.problem = 'The name of the room needs at least three letters or numbers. Go back to the menu and type one.'; return; }
    const L = this.link = new Link(key); const why = await L.open(); if (this.link !== L) return; if (why) { this.problem = why; L.close(); return; }
    this.me.id = L.self(); this.add(this.me); this.last = clock(); this.wait = 1.6; this.timer = setInterval(() => { try { const n = clock(), dt = Math.min(1.2, n - this.last); this.last = n; this.beat(dt); if (this.G.state !== 'play') this.motion(Math.min(dt, 0.1)); } catch (e) { this.kit.trouble(e); } }, 50);
  }
  stop() {
    const was = this.on; this.on = this.fighting = false; clearInterval(this.timer); this.link?.close(); this.link = null; for (const f of [...this.all.values()]) this.remove(f); this.all.clear(); this.field.root.visible = false; for (const s of this.field.shells) s.visible = false; delete document.body.dataset.battle; this.kit.me.load = null; if (was) { const w = this.kit.war; w.missiles = w.missiles.filter(m => !m.mild); w.bolts = w.bolts.filter(b => !b.mild); this.kit.retune(); }
  }
  add(f) { this.all.set(f.id, f); f.far = Math.random() * 9; return f; }
  remove(f) { this.target(f, false); const b = this.bodies.get(f.id); if (b) { this.bodies.delete(f.id); b.root.visible = false; for (const m of [...(b.b1 || []), ...(b.b2 || [])]) m.visible = false; if (this.spare.length < 5) this.spare.push(b); else b.drop(); } this.all.delete(f.id); }
  enemies(f) { return f.team === null ? [] : [...this.all.values()].filter(o => o.team !== null && o.team !== f.team && o.alive); }
  mates(f) { return [...this.all.values()].filter(o => o !== f && o.team !== null && o.team === f.team); }
  people() { return [...this.all.values()].filter(f => !f.bot && f.seat > 0 && (f === this.me || f.map === MAP)).sort((a, b) => a.seat - b.seat || (a.id < b.id ? -1 : 1)); }

  /* ---------- places ---------- */
  spawn(f) {
    /* The first time over the zone of the match. After a loss close to the enemy who is nearest to where it happened, but out of sight, so that nobody has to search the city. */
    const foes = this.enemies(f), Z = this.zone, o = this.m?.st === 'play' && f.life > 0 && f.seenPlay === this.m.id && foes.length ? foes.reduce((a, b) => a.p.distanceToSquared(f.p) < b.p.distanceToSquared(f.p) ? a : b) : null, c = o ? o.p : Z.c; f.seenPlay = this.m?.id; let best = null, score = -1e9;
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, r = o ? 230 + 190 * Math.random() : 110 + 110 * Math.random(), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y = Math.max(surface(x, z), 0) + 34 + Math.random() * 60; if (inside(x, y, z, 7)) continue; const p = V(x, y, z); let k = Math.random() * 30 - (cast(p, t1.set(c.x - x, 0, c.z - z).normalize(), 70) ? 70 : 0); for (const e of foes) { const L = e.p.distanceTo(p); k += Math.min(L, 260) - (L < 260 && !cast(p, t0.subVectors(e.p, p).divideScalar(L || 1), L) ? 90 : 0); } for (const e of this.mates(f)) k -= Math.min(140, e.p.distanceTo(p)) * 0.4; if (k > score) { score = k; best = p; } }
    const to = V(c.x, 0, c.z); f.p.copy(best || to.clone().setY((o ? o.p.y : Z.y) + 150)); f.v.set(0, 0, 0); f.life++; f.alive = true; f.hp = f.max; f.safe = 2.5; f.felt = {}; f.hurt = {}; f.guard = f.power = 0; f.last = null; f.back = 0; f.since = 9; const yaw = Math.atan2(to.x - f.p.x, to.z - f.p.z); f.q.setFromAxisAngle(t0.set(0, 1, 0), yaw); if (f.ai) f.ai = null; f.aim.copy(to).setY(f.p.y);
    if (f !== this.me) return; const { me, suit, camera, fx } = this.kit; me.p.copy(f.p); me.v.set(0, 0, 0); me.yaw = me.face = me.py = yaw; me.pitch = -0.08; me.ground = false; me.T.set(0, 9.8, 0); me.lift = me.fall = me.hop = me.jp = me.tk = me.lp = me.hero = 0; me.dive = false; me.alive = true; me.hp = suit.cfg.armour; me.ammo = suit.cfg.missiles; me.en = 1; me.load = { top: FAST }; this.dead = 0;
    suit.root.position.copy(me.p).setY(me.p.y - 1); t0.set(Math.sin(yaw), 0, Math.cos(yaw)); camera.position.copy(me.p).addScaledVector(t0, -5).y += 1.6; camera.lookAt(t1.copy(me.p).addScaledVector(t0, 20)); fx.trails?.forEach(t => t.clear()); // so that no picture is drawn from the tower in between
  }

  /* ---------- damage ---------- */
  /* n: what the weapon says it does. `by` is always a pilot this device speaks for. */
  hit(by, f, n, how) { if (!this.fighting || !f.alive || by.team === null || by.team === f.team || f.safe > 0 || f.dodging) return; if (by === this.me) this.landed = 0.2; n *= (HURT[how] || HURT.palm) * (by.power > 0 ? 1.5 : 1); by.dealt += n; if (f.mine) return this.take(f, n, by.id); const e = by.led[f.id]; if (e && e[0] === f.life) e[1] = Math.round((e[1] + n) * 100) / 100; else by.led[f.id] = [f.life, Math.round(n * 100) / 100]; }
  take(f, n, from) {
    if (!this.fighting || !f.alive || f.safe > 0 || f.dodging) return; if (f.guard > 0) n *= 0.4; f.hurt[from] = (f.hurt[from] || 0) + n; f.last = { from, t: clock() }; const by = this.all.get(from);
    if (f === this.me) { this.raw(n); if (by) { const h = this.hits.find(q => q.f === by); if (h) h.t = 0; else this.hits.push({ f: by, t: 0 }); } this.fallen(); } else { f.hp -= n; f.since = 0; if (Math.random() < n * 0.12) this.kit.fx.spark(f.p, t0.set(R(), 0.4, R()).normalize(), '#ffc27a', 5, 8); if (f.hp <= 0) this.fell(f); }
  }
  fallen() { const f = this.me; if (f?.alive && !this.kit.me.alive) this.fell(f); }
  fell(f) { f.alive = false; f.hp = 0; f.deaths++; const by = f.last && clock() - f.last.t < 6 && this.all.has(f.last.from) ? f.last.from : ''; f.by[by] = (f.by[by] || 0) + 1; for (const [id, n] of Object.entries(f.hurt)) if (id !== by && n > f.max * 0.2 && this.all.has(id)) f.help[id] = (f.help[id] || 0) + 1; f.back = 3; if (f === this.me) { this.killer = this.all.get(by) || null; this.view = null; this.note('', 0); } }

  /* ---------- the match: runs on every device, 20 times a second with friends ---------- */
  beat(dt) {
    if (!this.on) return; const me = this.me; this.fallen(); if (this.link) { this.listen(dt); if (!this.on) return; } if (!this.solo && !this.seat) return this.tell();
    this.elect(); if (this.host) this.drive(dt); else if (this.m && this.m.st !== 'warm') this.m.left -= dt; this.follow();
    for (const v of this.all.values()) if (v.mine) for (const a of this.all.values()) { if (a.mine || a.team === null || a.team === v.team) continue; const e = a.led[v.id]; if (!e || e[0] !== v.life) continue; const d = e[1] - (v.felt[a.id] || 0); v.felt[a.id] = e[1]; if (d > 0) this.take(v, Math.min(d, 260), a.id); }
    for (const f of this.all.values()) for (const [k, n] of Object.entries(f.by)) { const d = n - (f.shownBy[k] || 0); f.shownBy[k] = n; if (d > 0 && f.round === this.round && this.round) { const by = this.all.get(k); this.feed.push({ a: by, b: f, an: by?.name || '', bn: f.name, t: 0 }); if (this.feed.length > 4) this.feed.shift(); this.tellOf(by, f); }
      for (const [k, n] of Object.entries(f.help)) { const d = n - (f.shownHelp[k] || 0); f.shownHelp[k] = n; if (d > 0 && k === me.id && f.round === this.round && this.round) this.call(`You helped against ${f.name}`, 'Assist', OURS); } }
    this.supplies();
    if (this.link) this.tell(); void me;
  }
  /* ---------- news ---------- */
  call(text, sub = '', col = '#f3efe2') { if (this.calls.length > 2) this.calls.splice(1, 1); this.calls.push({ text, sub, col, t: 0 }); }
  /* by got f, seen on every device alike */
  tellOf(by, f) {
    const me = this.me, now = clock(), was = this.run[f.id] || 0; this.run[f.id] = 0; if (!by) return; const n = this.run[by.id] = (this.run[by.id] || 0) + 1; by.best = Math.max(by.best || 0, n); const first = !this.blood; this.blood = true; const back = this.grudge === f.id;
    const q = this.quick[by.id], k = q && now - q.t < 6 ? q.n + 1 : 1; this.quick[by.id] = { t: now, n: k }; if (f === me) { this.grudge = by.id; return; }
    if (by === me) { if (back) this.grudge = ''; this.sfx.ring(); this.call(`You got ${f.name}`, k === 2 ? 'Double takedown' : k > 2 ? `${k} takedowns in a flash` : first ? 'First takedown of the match' : back ? 'Payback' : was > 2 ? `You ended a run of ${was}` : n > 2 ? `${n} in a row without a loss` : '', OURS); }
    else if (first) this.call(`${by.name} got ${f.name}`, 'First takedown of the match', by.team === me.team ? OURS : THEIRS); else if (n === 3 || n === 5) this.call(`${by.name} is on a run`, `${n} in a row without a loss`, by.team === me.team ? OURS : THEIRS);
  }
  /* what the score and the clock have to say */
  watch(m) {
    const T = this.me.team; if (T === null || m.st !== 'play') return; const a = m.sc[T], b = m.sc[1 - T], lead = Math.sign(a - b), L = this.lead;
    if (L.ot !== !!m.ot) { L.ot = !!m.ot; if (m.ot) { this.sfx.ring(); this.call('Overtime', 'The next takedown wins', '#ffc27a'); } }
    if (L.sum !== a + b) { L.sum = a + b; if (!m.ot && a === m.goal - 1 && !L.a) { L.a = true; this.call('One more to win', '', OURS); } else if (!m.ot && b === m.goal - 1 && !L.b) { L.b = true; this.call('They need one more', '', THEIRS); } else if (lead && lead !== L.side && a + b > 1 && m.goal > 3) this.call(lead > 0 ? 'You take the lead' : 'They take the lead', `${a} to ${b}`, lead > 0 ? OURS : THEIRS); if (lead) L.side = lead; }
    const s = Math.ceil(m.left); if (s !== L.sec) { L.sec = s; if (s === 60 && !m.ot) this.call('One minute left', a === b ? 'The score is level' : ''); if (s <= 5 && s > 0) this.sfx.lock(); }
  }
  /* ---------- supplies ---------- */
  supplies() {
    const now = clock(), F = this.field; for (const f of this.all.values()) { const seen = f.uSeen ??= f.u.at(-1)?.[0] || 0; for (const [n, key] of f.u) if (n > seen && f.round === this.round) {
      F.take(key, now); f.uSeen = Math.max(f.uSeen, n); const s = F.spot(key); if (f === this.me) continue; if (s) { this.kit.fx.ring(s.p, V(0, 1, 0), 5, 0.6, KINDS[s.kind].col, 1.4); this.sfx.far('latch', s.p.distanceTo(this.kit.camera.position), { v: 0.6, reach: 200 }); } if (key.endsWith(',6') && f.p.distanceTo(this.me.p) < 900) this.call(`${f.name} has the power`, 'Their shots hit harder for 12 seconds', f.team === this.me.team ? OURS : THEIRS); } }
  }
  /* f flies through a supply it can use */
  fetch(f) {
    if (!this.fighting || !f.alive || f.team === null) return; const F = this.field, now = clock(), mine = f === this.me, me = this.kit.me;
    for (const s of F.about(f.p)) {
      if (F.back(s) > now || f.p.distanceToSquared(s.p) > (this.touch && mine ? 36 : 23)) continue; const full = this.kit.suit.cfg.missiles; if (s.kind === 'fix' && f.hp > f.max * 0.97 || s.kind === 'ammo' && mine && me.ammo >= full) continue;
      f.u = [...f.u.slice(-4), [++f.uN, s.key]]; F.take(s.key, now); if (s.kind === 'fix') { f.hp = Math.min(f.max, f.hp + f.max * 0.45); if (mine) me.hp = f.hp; } if (s.kind === 'ammo') { if (mine) me.ammo = full; else if (f.ai) f.ai.miss = 0; } if (s.kind === 'guard') f.guard = 10; if (s.kind === 'power') f.power = 12;
      if (mine) { this.sfx.ring(); this.sfx.boost(); this.note(KINDS[s.kind].got, 2); f.uSeen = f.uN; this.kit.fx.ring(s.p, V(0, 1, 0), 5, 0.6, KINDS[s.kind].col, 1.4); }
    }
  }
  /* where a computer pilot would like to go */
  supply(f) { if (!this.fighting) return null; const now = clock(); return f.hp < f.max * 0.45 ? this.field.near(f.p, ['fix', 'guard'], 170, now) : this.field.near(f.p, ['power'], 110, now) || (f.guard > 0 ? null : this.field.near(f.p, ['guard'], 45, now)); }
  /* damage that can be seen */
  wear(f, dt) {
    if (!f.alive) return; const h = f.hp / f.max, { fx } = this.kit; if (h > 0.45) return; f.puff -= dt; if (f.puff > 0) return; f.puff = h < 0.2 ? 0.045 : 0.09; const { p, v } = f, k = 1 - h / 0.45; if (p.distanceToSquared(this.kit.camera.position) > 90000) return;
    const n = Math.min(5, 1 + Math.floor(v.length() * f.puff / 0.6)); for (let i = 0; i < n; i++) { const u = f.puff * i / n; fx.smoke.emit(p.x - v.x * u + R() * 0.3, p.y - v.y * u + 0.2 + R() * 0.4, p.z - v.z * u + R() * 0.3, v.x * 0.15 + R() * 0.6, v.y * 0.15 + 0.8, v.z * 0.15 + R() * 0.6, 1.1 + k * 0.9, 0.7, 1.8 + k * 1.9, 0.03, 0.028, 0.027, (0.7 + k * 0.3) * (f === this.me ? 0.45 : 1), 1.6, -0.7); }
    if (h < 0.2 && Math.random() < 0.3) fx.spark(p, t0.set(R(), 0.6, R()).normalize(), '#ffb45e', 4, 6);
  }
  listen(dt) {
    const L = this.link, here = L.read((peer, s, sent) => {
      let f = this.all.get(peer); if (!f) { f = this.add(new Fighter(peer, 'Player')); f.owner = peer; } const seat = Number.isFinite(s.j) ? clamp(s.j | 0, 0, 1e6) : 0; f.seat = seat; f.away = !!s.a; f.size = s.z === 3 ? 3 : 1; f.maker = s.c === 1; f.map = typeof s.y === 'string' && /^[a-z]{2,16}$/.test(s.y) ? s.y : 'newyork'; f.open = Number.isFinite(s.o) ? clamp(s.o, -1, 1e7) : -1; f.skill = SKILL[s.k] ? s.k : 'normal'; if (s.m) f.match = this.readMatch(s.m);
      const F = Array.isArray(s.f) ? s.f.slice(0, 1 + MOST) : []; f.hear(F[0], sent); if (f.id === this.hostId) for (const o of F.slice(1)) { const b = this.all.get(typeof o?.i === 'string' ? o.i : ''); if (b?.bot && !b.mine) { if (b.owner !== peer) { b.owner = peer; b.snaps = []; } b.hear(o, sent); } }
    });
    for (const f of [...this.all.values()]) if (!f.bot && f !== this.me) { f.gone = here.has(f.id) ? 0 : (f.gone || 0) + dt; if (f.gone > 2.5 && !L.off) { if (f.team !== null && this.round) this.note(`${f.name} left`, 2); if (this.m?.past && f.team !== null && f.round === this.m.id) this.m.past[1 - f.team] += f.deaths; this.remove(f); } }
    if (this.room && this.meet() || this.moved()) return;
    if (!this.seat && (this.wait -= dt) <= 0) this.me.seat = this.seat = Math.max(0, ...[...this.all.values()].filter(f => !f.bot).map(f => f.seat || 0)) + 1;
  }
  /* The room's age. True when somebody else had opened a room by this name before: then this player goes back to the menu, one press away from joining it. */
  get open() { return this.born ? clock() - this.born : -1; }
  meet() {
    const o = [...this.all.values()].filter(f => !f.bot && f !== this.me && f.gone < 1), old = Math.max(-1, ...o.map(f => f.open ?? -1));
    if (this.fresh && (!this.m || this.m.st === 'warm') && (old > this.open + 3 || o.some(f => f.maker && Math.abs(f.open - this.open) <= 3 && f.id < this.me.id))) { const D = this.data; this.made.delete(roomKey(D.room)); D.meet = 'join'; this.said = `There is already a room called ${this.room}. Press Launch to join it, or press Create and type another name.`; document.exitPointerLock?.(); this.kit.menu(); return true; }
    if (old > this.open) this.born = clock() - old; return false;
  }
  /* Everyone in a room plays in the same city: that of whoever created it, or was there first. True when this player has to change city, which loads the page again. */
  moved() {
    const o = [...this.all.values()].filter(f => !f.bot && f !== this.me && f.gone < 1 && f.seat > 0), f = o.sort((a, b) => !!b.maker - !!a.maker || a.seat - b.seat || (a.id < b.id ? -1 : 1))[0]; if (!f || f.map === MAP) return false;
    if (this.making && !f.maker || this.making === f.maker && this.seat && (this.seat < f.seat || this.seat === f.seat && this.me.id < f.id)) return false; const D = this.data, name = CITIES[f.map]?.name; clearInterval(this.timer); this.link.close(); this.link = null;
    if (!name) { this.problem = 'The others play in a city that this page does not have yet. Reload the page to get the newest version.'; return true; }
    if (D.meet === 'make') D.meet = 'join'; D.hint = `${this.room ? `The room ${this.room}` : 'Your friend'} plays in ${name}. Press Launch to join.`; this.kit.save.map = f.map; this.kit.save.mode = 'battle'; this.kit.store(); this.problem = `The others are in ${name}. Loading that city. Press Start when the page is back.`; if (/room=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); setTimeout(() => location.reload(), 2200); return true;
  }
  tell() { if (!this.link) return; const mine = [this.me, ...[...this.all.values()].filter(f => f.bot && f.mine)]; this.me.away = document.hidden; this.link.send({ ...(this.room ? { o: Math.round(this.open * 10) / 10, c: this.making ? 1 : 0 } : {}), y: MAP, j: this.seat, a: this.me.away ? 1 : 0, z: this.data.size, k: this.data.skill, f: mine.map(f => f.pack()), m: this.host ? this.m : null }); }
  elect() { if (this.solo) return; this.me.away = document.hidden; const l = this.people().sort((a, b) => !!a.away - !!b.away || a.seat - b.seat || (a.id < b.id ? -1 : 1)), h = l[0]; this.hostId = h?.id; this.host = h === this.me; if (!this.host && h?.match) { if (h.match !== this.heardMatch) { this.heardMatch = h.match; this.m = { ...h.match, past: [...h.match.past], teams: { ...h.match.teams }, bots: h.match.bots.map(b => [...b]) }; } } }
  readMatch(m) {
    const n = (v, a, b) => Number.isFinite(v) ? clamp(v, a, b) : a, pair = p => Array.isArray(p) ? [n(p[0], 0, 9999), n(p[1], 0, 9999)] : [0, 0]; if (typeof m !== 'object' || !['warm', 'count', 'play', 'over'].includes(m.st)) return null; const teams = {}; for (const [k, v] of Object.entries(m.teams || {}).slice(0, MOST)) if (k.length < 65) teams[k] = v === 1 ? 1 : 0;
    return { id: String(m.id ?? '').slice(0, 24), st: m.st, left: n(m.left, 0, 999), teams, bots: (Array.isArray(m.bots) ? m.bots : []).filter(b => Array.isArray(b) && /^bot[0-9]$/.test(b[0])).slice(0, MOST).map(b => [b[0], b[1] === 1 ? 1 : 0, this.SUITS[b[2]] ? b[2] : 'heron']), sc: pair(m.sc), past: pair(m.past), goal: n(m.goal, 1, 99), ot: m.ot === 1 ? 1 : 0, win: [0, 1].includes(m.win) ? m.win : -1, skill: SKILL[m.skill] ? m.skill : 'normal' };
  }
  /* only the host */
  drive(dt) {
    const m = this.m ||= { id: '', st: 'warm', left: 0, teams: {}, bots: [], sc: [0, 0], past: [0, 0], goal: 5, win: -1, skill: 'normal' }, H = this.people().slice(0, MOST), enough = this.solo || H.length > 1;
    if (m.st === 'warm') { if (enough) this.arrange(m, H); return; }
    if (!enough) { Object.assign(m, { st: 'warm', id: '', teams: {}, bots: [], sc: [0, 0], past: [0, 0] }); return; }
    const count = t => H.filter(f => m.teams[f.id] === t).length + m.bots.filter(b => b[1] === t).length, people = t => H.filter(f => m.teams[f.id] === t).length;
    for (const id of Object.keys(m.teams)) if (!H.some(f => f.id === id)) delete m.teams[id];
    if (m.st !== 'over') { // someone came in late, or left
      for (const f of H) if (m.teams[f.id] === undefined) { const t = people(0) <= people(1) ? 0 : 1, b = m.bots.findIndex(b => b[1] === t); if (b >= 0) { const old = this.all.get(m.bots[b][0]); if (old && old.round === m.id) m.past[1 - t] += old.deaths; m.bots.splice(b, 1); } m.teams[f.id] = t; }
      for (let i = 0; i < 6 && count(0) !== count(1); i++) this.bot(m, count(0) < count(1) ? 0 : 1);
    }
    if (m.st === 'play') { const sc = [...m.past]; for (const f of this.all.values()) if (f.team !== null && f.round === m.id) sc[1 - f.team] += f.deaths; m.sc = sc; }
    m.left -= dt; if (m.st === 'count' && m.left <= 0) { m.st = 'play'; m.left = LONG; } else if (m.st === 'play' && m.left <= 0 && !m.ot && m.sc[0] === m.sc[1]) { m.ot = 1; m.left = 60; } else if (m.st === 'play' && (m.left <= 0 || Math.max(...m.sc) >= m.goal || m.ot && m.sc[0] !== m.sc[1])) { m.st = 'over'; m.left = 11; m.win = m.sc[0] === m.sc[1] ? -1 : m.sc[0] > m.sc[1] ? 0 : 1; } else if (m.st === 'over' && m.left <= 0 && !this.solo) m.st = 'warm';
  }
  arrange(m, H) {
    const flip = Math.random() < 0.5 ? 1 : 0, mix = [...H]; if (H.length > 2) for (let i = mix.length; --i;) { const j = Math.random() * (i + 1) | 0; [mix[i], mix[j]] = [mix[j], mix[i]]; } const lead = this.making ? null : H.find(f => f.maker), n = Math.max((lead || this.data).size, Math.ceil(H.length / 2)); m.id = Math.random().toString(36).slice(2, 10); m.teams = {}; m.bots = []; m.past = [0, 0]; m.sc = [0, 0]; m.win = -1; m.ot = 0; m.skill = (lead || this.data).skill; m.goal = GOAL[n] || 12; m.st = 'count'; m.left = 6;
    mix.forEach((f, i) => { m.teams[f.id] = (i + flip) % 2; }); for (const t of [0, 1]) while (Object.values(m.teams).filter(x => x === t).length + m.bots.filter(b => b[1] === t).length < n) this.bot(m, t);
  }
  bot(m, t) { let i = 0; while (m.bots.some(b => b[0] === 'bot' + i)) i++; const S = Object.keys(this.SUITS).filter(s => s !== this.kit.suit.id && !m.bots.some(b => b[2] === s)); m.bots.push(['bot' + i, t, S[Math.random() * S.length | 0] || Object.keys(this.SUITS)[Math.random() * Object.keys(this.SUITS).length | 0]]); }
  /* brings this device in line with the match */
  follow() {
    const m = this.m; if (!m) return; for (const [id, t, s] of m.bots) { let f = this.all.get(id); if (!f) { f = this.add(new Fighter(id, NAMES[+id.slice(3) % 6], { bot: true, look: { id: s } })); f.life = 1 + (Math.random() * 1e5 | 0); f.p.copy(this.zone.c).setY(this.zone.y + 150); f.fresh = true; } if (this.host && !f.mine) { f.mine = true; f.owner = null; f.snaps = []; f.heard = false; f.back = f.alive ? 0 : 1; if (f.fresh) { f.team = t; f.round = m.id; this.spawn(f); } f.fresh = false; } else if (!this.host && f.mine) { f.mine = false; f.heard = false; f.snaps = []; } f.team = t; }
    for (const f of [...this.all.values()]) if (f.bot) { if (!m.bots.some(b => b[0] === f.id)) this.remove(f); } else f.team = m.teams[f.id] ?? null;
    if (m.id !== this.round) { this.round = m.id; this.feed = []; this.calls = []; this.run = {}; this.quick = {}; this.blood = false; this.grudge = ''; this.lead = { sum: 0, side: 0, ot: false }; this.field.reset(clock(), m.st === 'count' ? m.left : 0); for (const f of this.all.values()) { if (f.mine) { f.clear(m.id); if (m.id) this.spawn(f); } f.shownBy = f.round === m.id ? { ...f.by } : {}; f.shownHelp = f.round === m.id ? { ...f.help } : {}; f.uSeen = f.round === m.id ? f.u.at(-1)?.[0] || 0 : 0; f.best = 0; } }
    if (this.lead) this.watch(m); this.fighting = m.st === 'play' && !(this.link?.off); if (m.st === this.stage) return; const was = this.stage; this.stage = m.st;
    if (m.st === 'play' && was === 'count') { this.note('Fight', 1.6); this.sfx.ring(); } if (m.st === 'over' && was) this.finish(m);
    if (m.st === 'warm' && was && was !== 'over') this.note('Not enough players left. Waiting for another one.', 4);
  }
  finish(m) {
    const t = this.me.team, won = m.win === t && t !== null, text = t === null ? 'The match is over.' : m.win < 0 ? 'A draw.' : won ? 'You won the match.' : 'You lost the match.'; this.sfx.ring(); if (t !== null && this.paid !== m.id) { this.paid = m.id; this.G.progress?.earn?.(won ? 250 : 100, won ? 'Battle won' : 'Battle fought'); }
    if (this.solo) this.kit.finish(text, { win: won }); else this.note(`${text} The next one starts by itself.`, 5);
  }

  /* ---------- every frame ---------- */
  update(dt) {
    const { me, suit, war, camera, fx } = this.kit, f = this.me, G = this.G; if (!this.on || !f) return; if (this.solo) this.beat(dt); else this.fallen(); if (!this.on) return;
    if (me.alive && !f.alive) this.spawn(f); if (!f.alive) this.dead += dt; me.load ||= {}; me.load.top = this.fast; // the game repairs him at the tower; from there straight back into the fight
    f.p.copy(me.p); f.v.copy(me.v); f.q.copy(suit.root.quaternion); f.hp = me.hp; f.max = suit.cfg.armour; f.fly = me.fly; f.ground = !!me.ground; f.thrust = me.thrust || 0; f.brake = false; f.beam = me.beam; f.big = me.big || 0; f.bc = me.bc || 0; f.tc = me.tc || 0; f.dodging = !!me.dg; f.look = look({ ...suit.cfg, id: suit.id }); f.aim.copy(this.kit.aim || t0.copy(me.p).addScaledVector(me.look || t1.set(0, 0, 1), 200));
    const n = G.shots || 0; if (n !== this.shotsWas) { f.shots[me.side ? 1 : 0] += n - this.shotsWas; this.shotsWas = n; f.safe = Math.min(f.safe, 0.2); } if (f.beam > 0.3 || f.big > 0.3) f.safe = Math.min(f.safe, 0.2);
    for (const b of war.bolts) if (!b.foe && b.team === undefined) b.team = f.team;
    for (const q of war.missiles) { if (!q.mild && !q.counted) { q.counted = true; f.shots[2]++; f.safe = Math.min(f.safe, 0.2); q.foeOf = q.target?.f || null; } const o = q.foeOf; if (o && q.target && o.dodging && q.p.distanceTo(o.p) < 70) { q.point.copy(o.p).addScaledVector(q.v, 0.4); q.target = null; } } // a dodge shakes a missile off
    f.guard = Math.max(0, f.guard - dt); f.power = Math.max(0, f.power - dt); this.fetch(f); this.motion(dt); void fx; const q = this.calls[0]; if (q && (q.t += dt) > (this.calls.length > 1 ? 1.5 : 2.4)) this.calls.shift(); this.scene(dt); this.follows(dt, camera);
    for (const q of this.feed) q.t += dt; this.feed = this.feed.filter(q => q.t < 6); for (const q of this.hits) q.t += dt; this.hits = this.hits.filter(q => q.t < 1.3); this.landed = Math.max(0, (this.landed || 0) - dt);
  }
  /* what the arena files draw, and the shields and smoke of everyone in it */
  scene(dt) {
    const m = this.m, F = this.field, { camera } = this.kit; F.show(clock(), this.G.t, camera.position); let i = 0; for (const f of this.all.values()) { this.wear(f, dt); const on = f.alive && !(f === this.me && this.G.save.view === 2), a = !on ? 0 : f.guard > 0 ? 1 : f.power > 0 ? 0.55 : f.safe > 0 ? 0.6 : 0; F.shell(i++, f.p, f.guard > 0 ? KINDS.guard.col : f.power > 0 ? KINDS.power.col : '#cfeee8', f === this.me ? a * 0.5 : a); } for (; i < 6; i++) F.shell(i, null, '', 0);
    if (m && m.st !== 'warm') { const T = this.me.team ?? 0; F.score({ a: m.sc[T], b: m.sc[1 - T], us: this.side(T), them: this.side(1 - T), clock: m.st === 'over' ? 'END' : m.st === 'count' ? 'READY' : mmss(m.left), line: m.st === 'over' ? (m.win < 0 ? 'A draw' : `${this.side(m.win)} won`) : m.ot ? 'Next takedown wins' : `First to ${m.goal}` }); } else F.score({ a: 0, b: 0, us: '', them: '', clock: 'SUITS', line: 'Waiting for players' });
  }
  side(t) { const l = [...this.all.values()].filter(f => f.team === t); return l.length === 1 ? l[0].name : t === (this.me.team ?? 0) ? 'Your team' : 'Rivals'; }
  /* After a loss the camera goes to whoever did it, until the suit is ready again. */
  follows(dt, camera) {
    const k = this.killer; if (this.me.alive || !k?.alive || !this.all.has(k.id) || this.dead < 0.9 || k === this.me) { this.view = null; return; } const d = t0.subVectors(k.aim, k.p).setY(0); if (d.lengthSq() < 1) d.set(0, 0, 1); d.normalize(); const at = V().copy(k.p).addScaledVector(d, -7.5); at.y += 2.4; const w = t1.subVectors(at, k.p), L = w.length(), h = cast(k.p, w.divideScalar(L), L); if (h) at.copy(k.p).addScaledVector(w, Math.max(1.4, h.t - 0.5));
    const v = this.view ||= { p: camera.position.clone(), look: V().copy(this.me.p), t: 0 }; v.t += dt; if (v.t > 0.5) { v.p.addScaledVector(k.v, dt); v.look.addScaledVector(k.v, dt); } v.p.lerp(at, damp(v.t < 0.7 ? 6 : 14, dt)); v.look.lerp(k.p, damp(9, dt)); if (v.t > 0.5) { const s = V().subVectors(v.p, k.p), D = s.length(), c = cast(k.p, s.divideScalar(D || 1), D); if (c) v.p.copy(k.p).addScaledVector(s, Math.max(1.4, c.t - 0.4)); } camera.position.copy(v.p); camera.up.set(0, 1, 0); camera.lookAt(v.look);
  }
  motion(dt) {
    const { war, camera } = this.kit; this.me.safe = Math.max(0, this.me.safe - dt); this.eye = (this.eye || 0) - dt; const look = this.eye <= 0; if (look) this.eye = 0.16;
    for (const f of this.all.values()) {
      if (f === this.me) continue; const was = f.alive0 ?? f.alive;
      if (f.mine) { f.safe = Math.max(0, f.safe - dt); f.since = (f.since ?? 9) + dt; if (f.alive) { pilot(this, f, SKILL[this.m?.skill] || SKILL.normal, dt); if (f.since > 5) f.hp = Math.min(f.max, f.hp + 7 * dt); } else if ((f.back -= dt) <= 0) this.spawn(f); f.guard = Math.max(0, f.guard - dt); f.power = Math.max(0, f.power - dt); this.fetch(f); }
      else { f.replay(this.link?.when(f.owner || f.id) || 0, dt); if (f.news) this.echo(f); }
      if (was && !f.alive) { this.kit.fx.boom(f.p, 2, camera.position); this.kit.fx.debris(f.p, f.v, 12, 0.7, collide, [f.look.main, f.look.second, '#1a1b1d']); this.sfx.boom(f.p.distanceTo(camera.position)); } f.alive0 = f.alive;
      let b = this.bodies.get(f.id); if (!b) this.bodies.set(f.id, b = this.spare.pop() || new Body(this)); b.show(f, dt); this.target(f, f.alive && f.team !== null && this.me.team !== null && f.team !== this.me.team);
      if (look) { const L = f.p.distanceTo(camera.position), h = L < 700 && cast(camera.position, t0.subVectors(f.p, camera.position).divideScalar(L || 1), L); f.seen = f.alive && L < 700 && (!h || h.t > L - 2.5); } f.unseen = f.seen ? 0 : f.unseen + dt; if (f.tgt) { f.tgt.hp = Math.max(1, f.hp); f.tgt.max = f.max; f.tgt.name = f.name; f.tgt.hidden = f.unseen > 0.7; }
    }
    void war;
  }
  /* what the player's weapons can hit; the display marks these pilots itself */
  target(f, on) { const w = this.kit.war; if (on && !f.tgt) f.tgt = w.add({ name: f.name, hp: f.max, r: 1.5, p: f.p, v: f.v, fixed: true, quiet: true, hidden: true, think() {}, f, guard: (n, how) => { this.hit(this.me, f, n, how); return 0; } }); else if (!on && f.tgt) { f.tgt.dead = true; w.drones = w.drones.filter(d => d !== f.tgt); f.tgt = null; } }

  /* ---------- shots of the others ---------- */
  /* A picture of a shot that was judged on another device: it lights up and hits walls, and does nothing else. */
  bolt(f, hand, dir, speed, dmg) { const w = this.kit.war, b = this.bodies.get(f.id); f.fire[hand] = 0.55; if (!b?.key || w.bolts.length >= w.N) return null; const o = b.palm(hand); w.shoot(o, dir || t1.subVectors(f.aim, o).normalize(), speed, dmg, b.s.glowCol, true); const s = w.bolts.at(-1); s.mild = true; s.from = f; s.team = f.team; this.kit.fx.ring(o, s.v, 0.5, 0.2, b.s.glowCol, 1.6); this.sfx.enemy(o.distanceTo(this.kit.camera.position)); return s; }
  missile(f, T) { const w = this.kit.war, b = this.bodies.get(f.id); if (!b?.key) return null; const o = b.s.J.shR.getWorldPosition(V()), d = t1.subVectors(T ? T.p : f.aim, o).normalize().multiplyScalar(0.7); d.y += 0.6; const t = T === this.me ? this.meT ||= (q => ({ p: q.p, v: q.v, get dead() { return !q.alive; } }))(this.kit.me) : T && { p: T.p, v: T.v, get dead() { return !T.alive; } }; w.missile(o, d.normalize(), t, f.aim); const m = w.missiles.at(-1); m.v.add(f.v); m.mild = true; m.foeOf = T; this.sfx.far('missile', o.distanceTo(this.kit.camera.position), { v: 0.8 }); return m; }
  echo(f) { const s = f.news; f.news = null; for (const i of [0, 1]) for (let k = Math.min(2, s[i] - f.shots[i]); k-- > 0;) this.bolt(f, i, null, f.bot ? 300 : 420, 8); for (let k = Math.min(6, s[2] - f.shots[2]); k-- > 0;) { let T = null, best = 25; for (const o of this.enemies(f)) { const L = o.p.distanceTo(f.aim); if (L < best) { best = L; T = o; } } this.missile(f, T); } f.shots = s; }
  /* and those of computer pilots, which this device judges */
  botShot(f, hand, T, S, L) { const b = this.bodies.get(f.id); f.shots[hand]++; if (!b?.key) return; const o = b.palm(hand), at = V().copy(T.p).addScaledVector(T.v, L / 300 * S.lead).add(t0.set(R(), R(), R()).multiplyScalar(S.miss * (0.7 + L * 0.02))), s = this.bolt(f, hand, at.sub(o).normalize(), 300, this.SUITS[f.look.id].blast); if (s) { s.prey = { p: T.p, r: 1.5, hurt: d => this.hit(f, T, d, 'bot') }; s.dmg = this.SUITS[f.look.id].blast; } }
  botMissile(f, T) { f.shots[2]++; const m = this.missile(f, T); if (m) m.land = q => { for (const o of this.enemies(f)) { const L = o.p.distanceTo(q); if (L < 14.5) this.hit(f, o, 85 * (1 - 0.6 * Math.min(1, L / 14.5)), 'missile'); } }; }

  /* ---------- the screen ---------- */
  goal() { const m = this.m; return this.problem ? 'Not connected' : !this.solo && !this.seat ? 'Connecting' : !m || m.st === 'warm' ? 'Waiting for players' : `${m.ot ? 'Next takedown wins' : `First to ${m.goal}`}${this.room && !this.solo && !this.touch ? `   Room: ${this.room}` : ''}`; }
  hud(h) {
    const { c, vw, vh, touch, words, mark } = h, m = this.m, me = this.me; if (!me) return; const cx = vw / 2, big = (n, w = 700) => { c.font = `${w} ${n}px "Saira Extra Condensed", Saira, sans-serif`; }, txt = (n, w = 600) => { c.font = `${w} ${n}px Saira, sans-serif`; }, top = (this.G.save.view === 2 ? vh * 0.05 : 0) + (touch ? 50 : 56); c.save(); c.globalAlpha = 1;
    for (const f of this.all.values()) { // the others
      if (f === me || !f.alive || m?.st === 'over' || f.team === null || me.team === null || m?.st === 'count') continue; txt(13); const mate = f.team === me.team; if (mate) { mark(f.p, f.name, 'rgba(125,242,214,.8)', 1); continue; } const gap = f.p.distanceTo(me.p), far = f.unseen > 5 || f.unseen > 0.7 && gap > 450; if (f.unseen > 0.7 && !far) continue; const q = mark(f.p, far ? (gap > 450 ? f.name : 'Out of sight,') : f.name, far ? 'rgba(255,170,145,.85)' : f.safe > 0 ? 'rgba(243,239,226,.6)' : THEIRS, 1.4); if (q && !far) { c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(q[0] - 24, q[1] - q[2] - 11, 48, 5); c.fillStyle = THEIRS; c.fillRect(q[0] - 24, q[1] - q[2] - 11, 48 * clamp(f.hp / f.max), 5); }
    }
    if (m?.st === 'play' && me.alive && me.team !== null) { const now = clock(), F = this.field, p = me.hp < me.max * 0.4 && F.near(me.p, ['fix'], 460, now), w = F.near(me.p, ['power'], 460, now); txt(13); if (p) mark(p.p, 'Repair', KINDS.fix.col, 2.4); if (w) mark(w.p, 'Power', KINDS.power.col, 2.4); }
    if (m && m.st !== 'warm' && me.team !== null) { // score and clock
      const W = touch ? 54 : 64, H = touch ? 30 : 36, a = m.sc[me.team], b = m.sc[1 - me.team], mid = touch ? 62 : 74; for (const [x, s, col] of [[cx - mid / 2 - W, a, OURS], [cx + mid / 2, b, THEIRS]]) { c.fillStyle = col; c.fillRect(x, top, W, H); c.fillStyle = '#10292e'; c.textAlign = 'center'; big(H * 0.9); c.fillText(s, x + W / 2, top + H * 0.82); } c.fillStyle = 'rgba(14,38,43,.8)'; c.fillRect(cx - mid / 2, top, mid, H); c.fillStyle = m.left < 20 && m.st === 'play' ? h.hot : h.ink; big(H * (m.st === 'play' ? 0.72 : 0.62)); c.fillText(m.st === 'play' ? mmss(m.left) : m.st === 'count' ? 'Ready' : 'End', cx, top + H * 0.74);
      const one = t => this.side(t); txt(touch ? 12 : 14); c.fillStyle = h.ink; c.textAlign = 'right'; words(one(me.team), cx - mid / 2 - W - 9, top + H * 0.64); c.textAlign = 'left'; words(one(1 - me.team), cx + mid / 2 + W + 9, top + H * 0.64);
    }
    txt(touch ? 13 : 15); if (m?.st !== 'over') this.feed.forEach((q, i) => { const y = top + (touch ? 50 : 62) + i * (touch ? 18 : 21), t = q.an ? `${q.an} got ${q.bn}` : `${q.bn} crashed`; c.globalAlpha = clamp(6 - q.t); c.textAlign = 'center'; c.fillStyle = q.b.team === me.team ? THEIRS : OURS; words(t, cx, y); }); c.globalAlpha = 1;
    { // where shots come from
      const r = Math.min(150, vh * 0.3), eye = this.kit.camera; for (const q of this.hits) { t0.copy(q.f.p).applyMatrix4(eye.matrixWorldInverse); const a = Math.atan2(t0.x, -t0.z) - Math.PI / 2; c.globalAlpha = clamp((1.3 - q.t) * 1.4); c.strokeStyle = h.hot; c.lineWidth = 6; c.lineCap = 'butt'; c.beginPath(); c.arc(cx, vh / 2, r, a - 0.26, a + 0.26); c.stroke(); } c.globalAlpha = 1; }
    c.textAlign = 'center'; c.fillStyle = h.hot; if (me.alive && this.kit.war.missiles.some(q => q.foeOf === me && q.target && q.p.distanceTo(me.p) < 170)) { big(touch ? 24 : 32); words(touch ? 'Missile: dodge' : 'Missile: dodge with Q or E', cx, vh / 2 - (touch ? 56 : 92)); }
    { const q = this.calls[0]; if (q && m?.st === 'play') { const k = clamp(q.t * 7), y = vh * (touch ? 0.36 : 0.335); c.globalAlpha = k * clamp((2.4 - q.t) * 3); c.textAlign = 'center'; c.fillStyle = q.col; big((touch ? 25 : 36) * (1.25 - 0.25 * k)); words(q.text, cx, y); if (q.sub) { c.fillStyle = h.ink; txt(touch ? 13 : 16); words(q.sub, cx, y + (touch ? 18 : 24)); } c.globalAlpha = 1; } }
    { let y = vh * (touch ? 0.955 : 0.93); c.textAlign = 'center'; for (const [k, t] of [['power', me.power], ['guard', me.guard]]) if (t > 0 && me.alive) { const w = 120; c.fillStyle = 'rgba(8,24,28,.6)'; c.fillRect(cx - w / 2, y, w, 6); c.fillStyle = KINDS[k].col; c.fillRect(cx - w / 2, y, w * t / (k === 'power' ? 12 : 10), 6); txt(touch ? 11 : 13); words(KINDS[k].name, cx, y - (touch ? 4 : 6)); y -= touch ? 21 : 28; } }
    c.fillStyle = h.ink; const say = (t, s, y = vh * 0.36) => { big(touch ? 30 : 44); words(t, cx, y); if (s) { txt(touch ? 14 : 17); const L = []; let l = ''; for (const w of s.split(' ')) { if (c.measureText(l + w).width > Math.min(560, vw * 0.7)) { L.push(l); l = ''; } l += w + ' '; } L.push(l); L.forEach((q, i) => words(q.trim(), cx, y + (touch ? 24 : 32) + i * (touch ? 19 : 23))); } };
    if (this.problem) say(this.data.hint ? 'Changing city' : 'Not connected', this.problem); else if (m?.st === 'warm' && this.link && clock() - (this.link.odd || -9) < 3) say('Different versions', 'Another player has an older or newer version of the game. Everyone reloads the page, then launches again.'); else if (this.link?.off) say('Connection lost', 'Trying to reach the others again.'); else if (!this.solo && !this.seat) say('Connecting', this.room ? `Room: ${this.room}` : 'Looking for other players.');
    else if (m?.st === 'warm' && this.room && this.open < 0) clock() - this.since < 20 ? say(`Looking for room ${this.room}`, 'This can take a few seconds.') : say(`Nobody has opened ${this.room} yet`, 'Check the name with your friends. You join by yourself as soon as the room opens.');
    else if (m?.st === 'warm' && this.room) say(`Room ${this.room} is open`, 'Friends choose Team battle, Friends and Join, and type this name. The match starts by itself when one of them is here.');
    else if (m?.st === 'warm') say('Waiting for another player', 'They open your friends link, press Start, choose Team battle and Friends, then Launch. The match starts by itself.');
    else if (m && me.team === null) say(this.room ? 'This room is full' : 'This match is full', 'Six can play. You can watch, and you take the next free place.');
    else if (m?.st === 'count') { say(m.left > 3.5 ? 'Get ready' : String(Math.max(1, Math.ceil(m.left))), `${this.zone.name}. First to ${m.goal} wins`, vh * (touch ? 0.3 : 0.27)); this.lineup(h, vh * (touch ? 0.42 : 0.4), big, txt); }
    else if (m && !me.alive && m.st === 'play') { // who did it, and what they have left
      const k = this.killer, y = vh * (touch ? 0.66 : 0.74), w = touch ? 250 : 320, H = touch ? 62 : 78; c.fillStyle = 'rgba(14,38,43,.88)'; c.fillRect(cx - w / 2, y, w, H); c.fillStyle = k ? THEIRS : h.ink; c.textAlign = 'left'; big(touch ? 22 : 28); words(k ? `${k.name} got you` : 'Your suit gave out', cx - w / 2 + 14, y + H * 0.42); txt(touch ? 12 : 14); c.fillStyle = h.ink; words(k?.alive ? `${this.SUITS[k.look.id].name} suit, ${Math.max(1, Math.round(k.hp / k.max * 100))}% armour left` : 'You start again close by', cx - w / 2 + 14, y + H * 0.78); c.textAlign = 'right'; big(touch ? 28 : 38); words(Math.max(1, Math.ceil(3.2 - this.dead)), cx + w / 2 - 14, y + H * 0.62);
    }
    if (m && m.st !== 'warm' && (m.st === 'over' || this.kit.G.key.Tab)) this.table(h, m.st === 'over' ? (touch ? 86 : vh * 0.34) : vh * 0.42, txt); c.restore();
  }
  /* the two sides, before the start */
  lineup(h, y, big, txt) {
    const { c, vw, touch, words } = h, cx = vw / 2, w = Math.min(touch ? 190 : 250, vw * 0.36), H = touch ? 27 : 36; for (const t of [0, 1]) { const us = t === this.me.team, L = [...this.all.values()].filter(f => f.team === t), x = us ? cx - w - 26 : cx + 26; c.fillStyle = 'rgba(14,38,43,.8)'; c.fillRect(x, y, w, H * L.length + 8); c.fillStyle = us ? OURS : THEIRS; c.fillRect(us ? x + w - 4 : x, y, 4, H * L.length + 8);
      L.forEach((f, i) => { const yy = y + 4 + H * (i + 0.5), cs = 5, tx = x + (us ? 12 : 16); c.fillStyle = f.look.main; c.fillRect(tx, yy - cs * 1.6, cs * 2, cs * 3.2); c.fillStyle = f.look.glow; c.fillRect(tx + cs * 2, yy - cs * 1.6, 3, cs * 3.2); c.textAlign = 'left'; c.fillStyle = us ? OURS : THEIRS; txt(touch ? 13 : 16, 700); words(f.name, tx + 22, yy + 5); c.textAlign = 'right'; c.fillStyle = h.ink; txt(touch ? 11 : 13); words(this.SUITS[f.look.id].name, x + w - 14, yy + 5); }); }
    c.textAlign = 'center'; c.fillStyle = h.ink; big(touch ? 24 : 32); words('vs', cx, y + H * 0.75);
  }
  table(h, y, txt) {
    const { c, vw, touch, words } = h, m = this.m, T = this.me.team ?? 0, got = {}, L = [...this.all.values()].filter(f => f.team !== null); for (const f of L) if (f.round === m.id) for (const [k, n] of Object.entries(f.by)) got[k] = (got[k] || 0) + n; const help = {}; for (const f of L) if (f.round === m.id) for (const [k, n] of Object.entries(f.help)) help[k] = (help[k] || 0) + n; const worth = f => (got[f.id] || 0) * 3 + (help[f.id] || 0) + (f.round === m.id ? f.dealt / 100 - f.deaths * 0.5 : 0), best = m.st === 'over' && L.length ? L.reduce((a, b) => worth(b) > worth(a) ? b : a) : null, w = Math.min(touch ? 372 : 520, vw * 0.8), x = vw / 2 - w / 2, H = touch ? 21 : 27; L.sort((a, b) => (a.team !== T) - (b.team !== T) || (got[b.id] || 0) - (got[a.id] || 0)); c.fillStyle = 'rgba(14,38,43,.94)'; c.fillRect(x, y, w, H * (L.length + 1) + 10); txt(touch ? 12 : 14); c.fillStyle = h.ink; c.textAlign = 'left'; const at = i => y + H * (i + 0.75) + 4; words('Pilot', x + 14, at(0)); c.textAlign = 'right'; const X = touch ? [178, 124, 72, 10] : [238, 164, 96, 14]; ['Takedowns', 'Assists', 'Losses', 'Damage'].forEach((t, i) => words(t, x + w - X[i], at(0)));
    L.forEach((f, i) => { c.fillStyle = f.team === T ? OURS : THEIRS; c.textAlign = 'left'; txt(touch ? 13 : 15, f === this.me ? 700 : 600); words(f === this.me && f.name !== 'You' ? `${f.name} (you)` : f.bot ? `${f.name}${touch ? '' : ' (computer)'}` : f.name, x + 14, at(i + 1)); c.textAlign = 'right'; const now = f.round === m.id; [got[f.id] || 0, help[f.id] || 0, now ? f.deaths : 0, now ? Math.round(f.dealt) : 0].forEach((n, j) => words(n, x + w - X[j], at(i + 1))); if (f === best) { c.strokeStyle = '#ffc27a'; c.lineWidth = 2; c.strokeRect(x + 5, y + H * (i + 1) + 5, w - 10, H - 1); } });
    if (best) { c.textAlign = 'center'; c.fillStyle = '#ffc27a'; txt(touch ? 13 : 16, 700); const run = Math.max(0, ...L.map(f => f.best || 0)), who = L.find(f => (f.best || 0) === run); const yy = y + H * (L.length + 1) + 10; c.fillStyle = 'rgba(14,38,43,.94)'; c.fillRect(x, yy, w, H + 4); c.fillStyle = '#ffc27a'; words(`Best pilot: ${best.name}${run > 1 ? `     Longest run: ${who.name}, ${run} in a row` : ''}`, vw / 2, yy + H * 0.72); }
  }
}

export default kit => {
  const B = new Battle(kit), D = B.data; let row = null; kit.G.battle = B;
  /* Under the modes, while Team battle is chosen: who against, how many on a side, how good the computer pilots are, and a name for friends to see. */
  const LISTS = { against: [['pc', 'Computer'], ['friends', 'Friends']], meet: [['all', 'Everyone'], ['make', 'Create'], ['join', 'Join']], size: [[1, '1 v 1'], [3, '3 v 3']], skill: Object.entries(SKILL).map(([k, s]) => [k, s.name]) }, LABEL = { against: 'Against', meet: 'Room', size: 'Match', skill: 'Computer pilots' };
  /* Where the game is a page of its own, that page can put a room into a link, and says so when it was opened by one. */
  const page = window.stormglassPage, WORDS = [['amber', 'brave', 'silver', 'quiet', 'lucky', 'polar', 'rapid', 'velvet', 'cosmic', 'golden', 'hidden', 'electric'], ['falcon', 'comet', 'tiger', 'rocket', 'mango', 'otter', 'thunder', 'panda', 'cobra', 'lantern', 'dragon', 'pepper']], idea = () => `${WORDS.map(l => l[Math.random() * l.length | 0]).join(' ')} ${10 + (Math.random() * 90 | 0)}`;
  if (page?.room && roomKey(page.room).length > 2) { Object.assign(D, { against: 'friends', meet: 'join', room: roomName(page.room).trim() }); kit.save.mode = 'battle'; B.said = `You are invited to the room ${D.room}. Press Launch to join.`; kit.store(); }
  const show = e => e.scrollIntoView({ block: 'nearest' }), named = () => D.against === 'friends' && D.meet !== 'all';
  document.addEventListener('click', e => { if (!e.target.closest?.('#go') || kit.save.mode !== 'battle') return; B.said = ''; if (!named() || roomKey(D.room).length > 2) return; e.stopImmediatePropagation(); e.preventDefault(); B.said = 'Type a name for the room first, with at least three letters or numbers.'; picker(); row.querySelector('#roomname').focus({ preventScroll: true }); }, true);
  const picker = () => {
    if (!row) {
      const st = document.createElement('style'); st.textContent = '#battlepick{display:none}#foot:has([data-mode=battle][aria-checked=true]) #battlepick{display:grid;gap:6px}#battlepick div,#battlepick label{display:grid;grid-template-columns:76px minmax(0,1fr);align-items:center;gap:8px;font-size:14px}#battlepick span span{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px}#battlepick button{min-height:38px;padding:4px 6px;font-size:15px}#battlepick input{font:inherit;font-size:16px;color:inherit;background:var(--field);border:0;border-radius:4px;min-height:38px;padding:0 10px;width:100%;user-select:text;-webkit-user-select:text}#battlepick [hidden]{display:none}#roomsay{color:#ffc27a;font-size:14px;line-height:1.35;margin:0}#roomlink{width:100%}[data-battle] #t-exit{display:none}#modes[data-n=many]{grid-template-columns:repeat(3,1fr)}#modes[data-n=many] button{min-height:40px}@media(max-height:480px){#battlepick>*{scroll-margin:8px 0 74px}#battlepick button,#battlepick input{min-height:34px;font-size:13px}#battlepick div,#battlepick label{grid-template-columns:1fr;gap:3px;font-size:13px}}'; document.head.append(st);
      row = document.createElement('div'); row.id = 'battlepick'; row.innerHTML = Object.entries(LISTS).map(([k, l]) => `<div data-row="${k}"><span>${LABEL[k]}</span><span role="radiogroup" aria-label="${LABEL[k]}"><span>${l.map(([v, n]) => `<button role="radio" data-pick="${k}" data-to="${v}">${n}</button>`).join('')}</span></span></div>`).join('') + '<p id="roomsay" role="status"></p><label data-row="name"><span>Your name</span><input id="battlename" maxlength="14" autocomplete="off" placeholder="Shown to friends"></label>'; document.getElementById('modetext').before(row);
      const nm = document.createElement('label'), sh = document.createElement('button'); nm.dataset.row = 'room'; nm.innerHTML = '<span>Room name</span><input id="roomname" maxlength="24" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">'; sh.id = 'roomlink'; sh.type = 'button'; row.querySelector('[data-row=meet]').after(nm, sh); const rn = nm.querySelector('input'); rn.value = D.room;
      rn.addEventListener('input', () => { D.room = roomName(rn.value); B.said = ''; row.querySelector('#roomsay').textContent = ''; kit.store(); }); rn.addEventListener('change', () => { rn.value = D.room = D.room.trim(); kit.store(); }); for (const i of row.querySelectorAll('input')) for (const t of ['keydown', 'keyup']) i.addEventListener(t, e => { e.stopPropagation(); if (t === 'keydown' && e.key === 'Enter') i.blur(); });
      sh.onclick = async e => { e.stopPropagation(); if (roomKey(D.room).length < 3) { B.said = 'Type a name for the room first, with at least three letters or numbers.'; picker(); return; } const url = page.link(D.room.trim()); if (navigator.share && kit.touch) return navigator.share({ title: 'Suits', text: `Join my room ${D.room.trim()}`, url }).catch(() => {}); try { await navigator.clipboard.writeText(url); sh.textContent = 'Link copied'; } catch { B.said = url; picker(); } setTimeout(() => { sh.textContent = 'Share the room link'; }, 3000); };
      const inp = row.querySelector('#battlename'); inp.value = D.name; inp.addEventListener('input', () => { D.name = cleanName(inp.value); kit.store(); }); row.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; e.stopPropagation(); kit.sfx.click(); D[b.dataset.pick] = b.dataset.pick === 'size' ? +b.dataset.to : b.dataset.to; B.said = ''; if (b.dataset.to === 'make' && roomKey(D.room).length < 3) { D.room = idea(); row.querySelector('#roomname').value = D.room; } kit.store(); document.getElementById('modetext').textContent = MODE.text + picker(); if (named()) show(row.querySelector('[data-row=room]')); });
    }
    for (const b of row.querySelectorAll('[data-pick]')) b.setAttribute('aria-checked', String(D[b.dataset.pick]) === b.dataset.to); const pc = D.against === 'pc'; for (const [k, on] of [['meet', !pc], ['room', named()], ['name', !pc], ['size', pc || D.meet !== 'join'], ['skill', pc || D.meet !== 'join']]) row.querySelector(`[data-row=${k}]`).hidden = !on;
    const rn = row.querySelector('#roomname'), sh = row.querySelector('#roomlink'), say = row.querySelector('#roomsay'); if (document.activeElement !== rn) rn.value = D.room; rn.placeholder = D.meet === 'join' ? 'The name your friend chose' : 'Pick an unusual name'; sh.hidden = !page || D.against !== 'friends' || D.meet !== 'make'; if (!sh.textContent) sh.textContent = 'Share the room link'; say.textContent = B.said || ''; say.hidden = !say.textContent; if (B.said) requestAnimationFrame(() => show(say)); // on a phone the Launch button covers the end of the list
    return pc ? (D.size === 1 ? `One computer pilot against you. First to ${GOAL[1]} wins.` : `You and two computer pilots against three others. First to ${GOAL[3]} wins.`) : D.meet === 'make' ? 'Friends choose Join and type the same name. Anyone who knows the name can come in, so an unusual one keeps strangers out. Up to six can play.' : D.meet === 'join' ? 'Type the name your friend gave you. Capitals and spaces do not matter. Whoever created the room chose the kind of match.' : D.size === 1 ? 'Everyone in your crew who launches this meets in one match. With more than two players it grows into teams.' : 'Everyone in your crew who launches this meets in one match. Computer pilots fill the empty places.';
  };
  const MODE = { name: 'Team battle', short: 'Battle', text: '', more: picker };
  return { id: 'battle', mode: MODE, start: () => B.start(), stop: () => B.stop(), update: dt => B.update(dt), hud: h => B.hud(h), goal: () => B.goal(), key: e => { if (!B.on || e.code !== 'KeyG' && e.code !== 'Tab') return false; if (e.code === 'KeyG') kit.note('You stay in the suit during a battle', 1.4); return true; },
    dots: () => B.on && B.me ? B.mates(B.me).filter(f => f.alive).map(f => ({ p: f.p, k: 0 })) : [], tune: (c, id) => { if (B.on) for (const k of NUMBERS) { const v = kit.SUITS[id][k]; if (v === undefined) delete c[k]; else c[k] = v; } }, // bought upgrades do not count here
    actors: () => [B.field.root, ...[...B.bodies.values(), ...B.spare].map(b => b.root)] };
};
export { SEA, damp };
