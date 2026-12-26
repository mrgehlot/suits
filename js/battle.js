/* Team battle, a part of the game that plugs in through plug.js: 1 v 1 up to 3 v 3 over a small piece of the city, against
   friends or computer pilots. This file runs the match and draws its display. fighter.js has the pilots, link.js the connection.

   With friends there is no server. Every device flies its own suit and tells the others about it 20 times a second.
   - Who was hit is decided on the device that fired, on the picture its player sees. It keeps a running total of the damage
     it has done to each pilot's present life; the device of the pilot who was hit takes off whatever is new in that total.
   - A pilot's own device counts that pilot's losses. The score is worked out from those.
   - One device, the host, looks after the clock, the sides and the computer pilots. When it leaves, the next one takes over.

   Friends meet with everyone who has the game, or in a room with a name: one creates it, the others type the same name. No list of
   rooms exists anywhere. Everyone in a room says for how long it has been open (o, or -1 when they have met nobody who opened it), so
   whoever creates a room that is already open hears it from those inside, and is offered to join it instead. */
import * as THREE from 'three';
import { Fighter, Body, SKILL, pilot, look, cleanName, V, cast, collide, surface, inside, SEA, clamp, damp } from './fighter.js';
import { Link, clock, roomKey, roomName } from './link.js';

const ARENA = { c: V(-385, 0, 880), r: 250, top: 230 }, HURT = { palm: 0.08, bot: 0.055, missile: 0.07, beam: 0.08, lotus: 0.04 }, FAST = 120, LONG = 300, GOAL = { 1: 3, 2: 5, 3: 6 }, MOST = 6; // HURT: what a weapon does to a suit, against what it does to a drone; bot is the palm shot of a computer pilot. FAST: top speed in m/s
const NUMBERS = ['speed', 'top', 'armour', 'missiles', 'blast', 'turn', 'beamK', 'drain'], NAMES = ['Kestrel', 'Merlin', 'Osprey', 'Harrier', 'Swift', 'Falcon'], OURS = '#7df2d6', THEIRS = '#ff7d5c';
const R = () => Math.random() - 0.5, mmss = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`, t0 = V(), t1 = V();

class Battle {
  constructor(kit) {
    this.kit = kit; this.G = kit.G; for (const k of ['sfx', 'note', 'touch', 'SUITS', 'calm']) this[k] = kit[k]; this.arena = ARENA; this.on = false; this.all = new Map(); this.bodies = new Map(); this.spare = []; this.feed = []; this.hits = []; this.m = null;
    this.data = kit.data('battle', { against: 'pc', size: 1, skill: 'normal', name: '' }); this.data.meet = ['make', 'join'].includes(this.data.meet) ? this.data.meet : 'all'; this.data.room = roomName(this.data.room); this.made = new Set(); if (!SKILL[this.data.skill]) this.data.skill = 'normal'; if (this.data.size !== 3) this.data.size = 1; if (!this.data.name) try { const p = JSON.parse(localStorage.getItem('stormglass-race') || '{}').pilot; if (p) this.data.name = cleanName(p[0].toUpperCase() + p.slice(1)); } catch {}
    const me = kit.me, hurt = me.damage; this.raw = n => hurt.call(me, n, null, 1); me.damage = (n, d) => { if (!this.on) return hurt.call(me, n, d); if (this.fighting && this.me && !(this.me.safe > 0)) hurt.call(me, n, d); }; // knocks against walls come this way; shots come through take()
    /* The city holds still during a battle: a building that fell on one screen and stood on another would be cover for only one of them. */
    const { wreck, world, people } = kit, wh = wreck.hurt.bind(wreck), tc = world.touch, pu = people.update.bind(people); wreck.hurt = (...a) => this.on ? false : wh(...a); world.touch = (...a) => this.on ? null : tc(...a); people.update = (...a) => { if (!this.on) pu(...a); };
    this.wall();
  }
  /* the edge of the arena: a mesh of light that shows only close by */
  wall() {
    const { c, r, top } = ARENA, mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uP: { value: V() }, uHit: { value: 0 } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vW; uniform vec3 uP; uniform float uHit;
        float hex(vec2 p){ p=abs(p); return max(dot(p,vec2(.5,.8660254)),p.x); }
        void main(){ vec2 q=abs(vW.y-${top.toFixed(1)})<.5?vW.xz:vec2(atan(vW.z-${c.z.toFixed(1)},vW.x-(${c.x.toFixed(1)}))*${r.toFixed(1)},vW.y); q/=9.; vec2 s=vec2(1.,1.7320508), a=mod(q,s)-s*.5, b=mod(q-s*.5,s)-s*.5; float d=.5-hex(dot(a,a)<dot(b,b)?a:b), w=fwidth(d)+.012;
          float n=length(vW-uP), e=1.-smoothstep(w,w*2.2,d), k=exp(-n*n/2600.)*(.5+uHit*1.6), low=exp(-max(0.,vW.y)*.12)*.16; gl_FragColor=vec4(vec3(1.,.5,.32)*(e*k+k*.05+low),1.); }` });
    this.edge = new THREE.Group(); const side = new THREE.Mesh(new THREE.CylinderGeometry(r, r, top + 12, 96, 1, true).translate(0, (top - 12) / 2, 0), mat), lid = new THREE.Mesh(new THREE.CircleGeometry(r, 96).rotateX(Math.PI / 2).translate(0, top, 0), mat); side.renderOrder = lid.renderOrder = 6; this.edge.add(side, lid); this.edge.position.copy(c); this.edge.visible = false; this.mat = mat; this.kit.scene.add(this.edge);
  }
  /* A suit's surfaces are prepared off to the side, so the game does not stand still when it first comes into view. */
  async compile(root) { const { renderer, post, camera, scene } = this.G, old = renderer.getRenderTarget(), was = root.visible; root.visible = true; renderer.setRenderTarget(post.scene); const p = window.__manual ? renderer.compile(root, camera, scene) : renderer.compileAsync(root, camera, scene); renderer.setRenderTarget(old); root.visible = was; await p; }

  /* ---------- start and end ---------- */
  start() {
    this.stop(); const { me, retune } = this.kit; this.on = true; this.solo = this.data.against !== 'pc' ? false : true; this.problem = ''; this.m = null; this.host = false; this.seat = 0; this.round = ''; this.stage = ''; this.fighting = false; this.feed = []; this.hits = []; this.dead = 0; this.paid = '';
    retune(); me.hp = this.kit.suit.cfg.armour; me.ammo = this.kit.suit.cfg.missiles; this.edge.visible = true; document.body.dataset.battle = this.solo ? 'pc' : 'friends';
    this.me = new Fighter('me', cleanName(this.data.name) || 'You', { mine: true, look: this.kit.suit.cfg }); this.shotsWas = this.G.shots || 0; if (this.solo) { this.add(this.me); this.seat = this.me.seat = 1; this.host = true; this.spawn(this.me); } else { this.spawn(this.me); this.connect(); }
  }
  async connect() {
    const D = this.data, key = D.meet === 'all' ? '' : roomKey(D.room); this.room = key ? roomName(D.room).trim() : ''; this.making = !!key && D.meet === 'make'; this.fresh = this.making && !this.made.has(key); this.born = this.making ? clock() : 0; this.since = clock(); if (this.making) this.made.add(key); if (D.meet !== 'all' && key.length < 3) { this.problem = 'The name of the room needs at least three letters or numbers. Go back to the menu and type one.'; return; }
    const L = this.link = new Link(key); const why = await L.open(); if (this.link !== L) return; if (why) { this.problem = why; L.close(); return; }
    this.me.id = L.self(); this.add(this.me); this.last = clock(); this.wait = 1.6; this.timer = setInterval(() => { try { const n = clock(), dt = Math.min(1.2, n - this.last); this.last = n; this.beat(dt); if (this.G.state !== 'play') this.motion(Math.min(dt, 0.1)); } catch (e) { this.kit.trouble(e); } }, 50);
  }
  stop() {
    const was = this.on; this.on = this.fighting = false; clearInterval(this.timer); this.link?.close(); this.link = null; for (const f of [...this.all.values()]) this.remove(f); this.all.clear(); this.edge.visible = false; delete document.body.dataset.battle; this.kit.me.load = null; if (was) { const w = this.kit.war; w.missiles = w.missiles.filter(m => !m.mild); w.bolts = w.bolts.filter(b => !b.mild); this.kit.retune(); }
  }
  add(f) { this.all.set(f.id, f); f.far = Math.random() * 9; return f; }
  remove(f) { this.target(f, false); const b = this.bodies.get(f.id); if (b) { this.bodies.delete(f.id); b.root.visible = false; for (const m of [...(b.b1 || []), ...(b.b2 || [])]) m.visible = false; if (this.spare.length < 5) this.spare.push(b); else b.drop(); } this.all.delete(f.id); }
  enemies(f) { return f.team === null ? [] : [...this.all.values()].filter(o => o.team !== null && o.team !== f.team && o.alive); }
  mates(f) { return [...this.all.values()].filter(o => o !== f && o.team !== null && o.team === f.team); }
  people() { return [...this.all.values()].filter(f => !f.bot && f.seat > 0).sort((a, b) => a.seat - b.seat || (a.id < b.id ? -1 : 1)); }

  /* ---------- places ---------- */
  spawn(f) {
    const foes = this.enemies(f); let best = null, score = -1e9; for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, r = ARENA.r * (0.45 + 0.42 * Math.random()), x = ARENA.c.x + Math.cos(a) * r, z = ARENA.c.z + Math.sin(a) * r, y = Math.max(surface(x, z), 0) + 34 + Math.random() * 60; if (inside(x, y, z, 7)) continue; const p = V(x, y, z); let k = Math.random() * 30; for (const o of foes) { const L = o.p.distanceTo(p); k += Math.min(L, 260) - (L < 260 && !cast(p, t0.subVectors(o.p, p).divideScalar(L || 1), L) ? 90 : 0); } for (const o of this.mates(f)) k -= Math.min(140, o.p.distanceTo(p)) * 0.4; if (k > score) { score = k; best = p; } }
    f.p.copy(best || V(ARENA.c.x, ARENA.top - 40, ARENA.c.z)); f.v.set(0, 0, 0); f.life++; f.alive = true; f.hp = f.max; f.safe = 2.5; f.felt = {}; f.last = null; f.back = 0; f.since = 9; const yaw = Math.atan2(ARENA.c.x - f.p.x, ARENA.c.z - f.p.z); f.q.setFromAxisAngle(t0.set(0, 1, 0), yaw); if (f.ai) f.ai = null; f.aim.copy(ARENA.c).setY(f.p.y);
    if (f !== this.me) return; const { me, suit, camera, fx } = this.kit; me.p.copy(f.p); me.v.set(0, 0, 0); me.yaw = me.face = me.py = yaw; me.pitch = -0.08; me.ground = false; me.T.set(0, 9.8, 0); me.lift = me.fall = me.hop = me.jp = me.tk = me.lp = me.hero = 0; me.dive = false; me.alive = true; me.hp = suit.cfg.armour; me.ammo = suit.cfg.missiles; me.en = 1; me.load = { top: FAST }; this.dead = 0;
    suit.root.position.copy(me.p).setY(me.p.y - 1); t0.set(Math.sin(yaw), 0, Math.cos(yaw)); camera.position.copy(me.p).addScaledVector(t0, -5).y += 1.6; camera.lookAt(t1.copy(me.p).addScaledVector(t0, 20)); fx.trails?.forEach(t => t.clear()); // so that no picture is drawn from the tower in between
  }
  hold(p, v) { const x = p.x - ARENA.c.x, z = p.z - ARENA.c.z, d = Math.hypot(x, z), r = ARENA.r - 1.5; let hit = false; if (d > r) { const nx = x / d, nz = z / d, o = v.x * nx + v.z * nz; p.x = ARENA.c.x + nx * r; p.z = ARENA.c.z + nz * r; if (o > 0) { v.x -= nx * o * 1.15; v.z -= nz * o * 1.15; } hit = true; } if (p.y > ARENA.top - 1.5) { p.y = ARENA.top - 1.5; if (v.y > 0) v.y *= -0.15; hit = true; } return hit; }

  /* ---------- damage ---------- */
  /* n: what the weapon says it does. `by` is always a pilot this device speaks for. */
  hit(by, f, n, how) { if (!this.fighting || !f.alive || by.team === null || by.team === f.team || f.safe > 0 || f.dodging) return; if (by === this.me) this.landed = 0.2; n *= HURT[how] || HURT.palm; if (f.mine) return this.take(f, n, by.id); const e = by.led[f.id]; if (e && e[0] === f.life) e[1] = Math.round((e[1] + n) * 100) / 100; else by.led[f.id] = [f.life, Math.round(n * 100) / 100]; }
  take(f, n, from) {
    if (!this.fighting || !f.alive || f.safe > 0 || f.dodging) return; f.last = { from, t: clock() }; const by = this.all.get(from);
    if (f === this.me) { this.raw(n); if (by) { const h = this.hits.find(q => q.f === by); if (h) h.t = 0; else this.hits.push({ f: by, t: 0 }); } this.fallen(); } else { f.hp -= n; f.since = 0; if (Math.random() < n * 0.12) this.kit.fx.spark(f.p, t0.set(R(), 0.4, R()).normalize(), '#ffc27a', 5, 8); if (f.hp <= 0) this.fell(f); }
  }
  fallen() { const f = this.me; if (f?.alive && !this.kit.me.alive) this.fell(f); }
  fell(f) { f.alive = false; f.hp = 0; f.deaths++; const by = f.last && clock() - f.last.t < 6 && this.all.has(f.last.from) ? f.last.from : ''; f.by[by] = (f.by[by] || 0) + 1; f.back = 3; if (f === this.me) { this.killer = this.all.get(by)?.name || ''; this.note(this.killer ? `${this.killer} got you` : 'Your suit gave out', 2.6); } }

  /* ---------- the match: runs on every device, 20 times a second with friends ---------- */
  beat(dt) {
    if (!this.on) return; const me = this.me; this.fallen(); if (this.link) { this.listen(dt); if (!this.on) return; } if (!this.solo && !this.seat) return this.tell();
    this.elect(); if (this.host) this.drive(dt); else if (this.m && this.m.st !== 'warm') this.m.left -= dt; this.follow();
    for (const v of this.all.values()) if (v.mine) for (const a of this.all.values()) { if (a.mine || a.team === null || a.team === v.team) continue; const e = a.led[v.id]; if (!e || e[0] !== v.life) continue; const d = e[1] - (v.felt[a.id] || 0); v.felt[a.id] = e[1]; if (d > 0) this.take(v, Math.min(d, 260), a.id); }
    for (const f of this.all.values()) for (const [k, n] of Object.entries(f.by)) { const d = n - (f.shownBy[k] || 0); f.shownBy[k] = n; if (d > 0 && f.round === this.round && this.round) { const by = this.all.get(k); this.feed.push({ a: by, b: f, an: by?.name || '', bn: f.name, t: 0 }); if (this.feed.length > 4) this.feed.shift(); if (by === me) { this.sfx.ring(); this.note(`You got ${f.name}`, 1.8); } } }
    if (this.link) this.tell(); void me;
  }
  listen(dt) {
    const L = this.link, here = L.read((peer, s, sent) => {
      let f = this.all.get(peer); if (!f) { f = this.add(new Fighter(peer, 'Player')); f.owner = peer; } const seat = Number.isFinite(s.j) ? clamp(s.j | 0, 0, 1e6) : 0; f.seat = seat; f.away = !!s.a; f.size = s.z === 3 ? 3 : 1; f.maker = s.c === 1; f.open = Number.isFinite(s.o) ? clamp(s.o, -1, 1e7) : -1; f.skill = SKILL[s.k] ? s.k : 'normal'; if (s.m) f.match = this.readMatch(s.m);
      const F = Array.isArray(s.f) ? s.f.slice(0, 1 + MOST) : []; f.hear(F[0], sent); if (f.id === this.hostId) for (const o of F.slice(1)) { const b = this.all.get(typeof o?.i === 'string' ? o.i : ''); if (b?.bot && !b.mine) { if (b.owner !== peer) { b.owner = peer; b.snaps = []; } b.hear(o, sent); } }
    });
    for (const f of [...this.all.values()]) if (!f.bot && f !== this.me) { f.gone = here.has(f.id) ? 0 : (f.gone || 0) + dt; if (f.gone > 2.5 && !L.off) { if (f.team !== null && this.round) this.note(`${f.name} left`, 2); if (this.m?.past && f.team !== null && f.round === this.m.id) this.m.past[1 - f.team] += f.deaths; this.remove(f); } }
    if (this.room && this.meet()) return;
    if (!this.seat && (this.wait -= dt) <= 0) this.me.seat = this.seat = Math.max(0, ...[...this.all.values()].filter(f => !f.bot).map(f => f.seat || 0)) + 1;
  }
  /* The room's age. True when somebody else had opened a room by this name before: then this player goes back to the menu, one press away from joining it. */
  get open() { return this.born ? clock() - this.born : -1; }
  meet() {
    const o = [...this.all.values()].filter(f => !f.bot && f !== this.me && f.gone < 1), old = Math.max(-1, ...o.map(f => f.open ?? -1));
    if (this.fresh && (!this.m || this.m.st === 'warm') && (old > this.open + 3 || o.some(f => f.maker && Math.abs(f.open - this.open) <= 3 && f.id < this.me.id))) { const D = this.data; this.made.delete(roomKey(D.room)); D.meet = 'join'; this.said = `There is already a room called ${this.room}. Press Launch to join it, or press Create and type another name.`; document.exitPointerLock?.(); this.kit.menu(); return true; }
    if (old > this.open) this.born = clock() - old; return false;
  }
  tell() { if (!this.link) return; const mine = [this.me, ...[...this.all.values()].filter(f => f.bot && f.mine)]; this.me.away = document.hidden; this.link.send({ ...(this.room ? { o: Math.round(this.open * 10) / 10, c: this.making ? 1 : 0 } : {}), j: this.seat, a: this.me.away ? 1 : 0, z: this.data.size, k: this.data.skill, f: mine.map(f => f.pack()), m: this.host ? this.m : null }); }
  elect() { if (this.solo) return; this.me.away = document.hidden; const l = this.people().sort((a, b) => !!a.away - !!b.away || a.seat - b.seat || (a.id < b.id ? -1 : 1)), h = l[0]; this.hostId = h?.id; this.host = h === this.me; if (!this.host && h?.match) { if (h.match !== this.heardMatch) { this.heardMatch = h.match; this.m = { ...h.match, past: [...h.match.past], teams: { ...h.match.teams }, bots: h.match.bots.map(b => [...b]) }; } } }
  readMatch(m) {
    const n = (v, a, b) => Number.isFinite(v) ? clamp(v, a, b) : a, pair = p => Array.isArray(p) ? [n(p[0], 0, 9999), n(p[1], 0, 9999)] : [0, 0]; if (typeof m !== 'object' || !['warm', 'count', 'play', 'over'].includes(m.st)) return null; const teams = {}; for (const [k, v] of Object.entries(m.teams || {}).slice(0, MOST)) if (k.length < 65) teams[k] = v === 1 ? 1 : 0;
    return { id: String(m.id ?? '').slice(0, 24), st: m.st, left: n(m.left, 0, 999), teams, bots: (Array.isArray(m.bots) ? m.bots : []).filter(b => Array.isArray(b) && /^bot[0-9]$/.test(b[0])).slice(0, MOST).map(b => [b[0], b[1] === 1 ? 1 : 0, this.SUITS[b[2]] ? b[2] : 'heron']), sc: pair(m.sc), past: pair(m.past), goal: n(m.goal, 1, 99), win: [0, 1].includes(m.win) ? m.win : -1, skill: SKILL[m.skill] ? m.skill : 'normal' };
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
    m.left -= dt; if (m.st === 'count' && m.left <= 0) { m.st = 'play'; m.left = LONG; } else if (m.st === 'play' && (m.left <= 0 || Math.max(...m.sc) >= m.goal)) { m.st = 'over'; m.left = 11; m.win = m.sc[0] === m.sc[1] ? -1 : m.sc[0] > m.sc[1] ? 0 : 1; } else if (m.st === 'over' && m.left <= 0 && !this.solo) m.st = 'warm';
  }
  arrange(m, H) {
    const flip = Math.random() < 0.5 ? 1 : 0, mix = [...H]; if (H.length > 2) for (let i = mix.length; --i;) { const j = Math.random() * (i + 1) | 0; [mix[i], mix[j]] = [mix[j], mix[i]]; } const lead = this.making ? null : H.find(f => f.maker), n = Math.max((lead || this.data).size, Math.ceil(H.length / 2)); m.id = Math.random().toString(36).slice(2, 10); m.teams = {}; m.bots = []; m.past = [0, 0]; m.sc = [0, 0]; m.win = -1; m.skill = (lead || this.data).skill; m.goal = GOAL[n] || 12; m.st = 'count'; m.left = this.solo ? 4 : 6;
    mix.forEach((f, i) => { m.teams[f.id] = (i + flip) % 2; }); for (const t of [0, 1]) while (Object.values(m.teams).filter(x => x === t).length + m.bots.filter(b => b[1] === t).length < n) this.bot(m, t);
  }
  bot(m, t) { let i = 0; while (m.bots.some(b => b[0] === 'bot' + i)) i++; const S = Object.keys(this.SUITS).filter(s => s !== this.kit.suit.id && !m.bots.some(b => b[2] === s)); m.bots.push(['bot' + i, t, S[Math.random() * S.length | 0] || 'heron']); }
  /* brings this device in line with the match */
  follow() {
    const m = this.m; if (!m) return; for (const [id, t, s] of m.bots) { let f = this.all.get(id); if (!f) { f = this.add(new Fighter(id, NAMES[+id.slice(3) % 6], { bot: true, look: { id: s } })); f.life = 1 + (Math.random() * 1e5 | 0); f.p.copy(ARENA.c).setY(ARENA.top - 30); f.fresh = true; } if (this.host && !f.mine) { f.mine = true; f.owner = null; f.snaps = []; f.heard = false; f.back = f.alive ? 0 : 1; if (f.fresh) { f.team = t; f.round = m.id; this.spawn(f); } f.fresh = false; } else if (!this.host && f.mine) { f.mine = false; f.heard = false; f.snaps = []; } f.team = t; }
    for (const f of [...this.all.values()]) if (f.bot) { if (!m.bots.some(b => b[0] === f.id)) this.remove(f); } else f.team = m.teams[f.id] ?? null;
    if (m.id !== this.round) { this.round = m.id; this.feed = []; for (const f of this.all.values()) { if (f.mine) { f.clear(m.id); if (m.id) this.spawn(f); } f.shownBy = f.round === m.id ? { ...f.by } : {}; } }
    this.fighting = m.st === 'play' && !(this.link?.off); if (m.st === this.stage) return; const was = this.stage; this.stage = m.st;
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
    this.mat.uniforms.uP.value.copy(me.p); this.mat.uniforms.uHit.value *= Math.exp(-4 * dt); if (me.alive && f.alive) { if (this.hold(me.p, me.v)) { if (this.mat.uniforms.uHit.value < 0.2) this.note('This is the edge of the arena', 1.2); this.mat.uniforms.uHit.value = 1; me.mach *= 0.9; } }
    if (me.alive && !f.alive) this.spawn(f); if (!f.alive) this.dead += dt; me.load ||= {}; me.load.top = FAST; // the game repairs him at the tower; from there straight back into the arena
    f.p.copy(me.p); f.v.copy(me.v); f.q.copy(suit.root.quaternion); f.hp = me.hp; f.max = suit.cfg.armour; f.fly = me.fly; f.ground = !!me.ground; f.thrust = me.thrust || 0; f.brake = false; f.beam = me.beam; f.big = me.big || 0; f.bc = me.bc || 0; f.tc = me.tc || 0; f.dodging = !!me.dg; f.look = look({ ...suit.cfg, id: suit.id }); f.aim.copy(this.kit.aim || t0.copy(me.p).addScaledVector(me.look || t1.set(0, 0, 1), 200));
    const n = G.shots || 0; if (n !== this.shotsWas) { f.shots[me.side ? 1 : 0] += n - this.shotsWas; this.shotsWas = n; f.safe = Math.min(f.safe, 0.2); } if (f.beam > 0.3 || f.big > 0.3) f.safe = Math.min(f.safe, 0.2);
    for (const b of war.bolts) if (!b.foe && b.team === undefined) b.team = f.team;
    for (const q of war.missiles) { if (!q.mild && !q.counted) { q.counted = true; f.shots[2]++; f.safe = Math.min(f.safe, 0.2); q.foeOf = q.target?.f || null; } const o = q.foeOf; if (o && q.target && o.dodging && q.p.distanceTo(o.p) < 70) { q.point.copy(o.p).addScaledVector(q.v, 0.4); q.target = null; } } // a dodge shakes a missile off
    this.motion(dt); void camera; void fx;
    for (const q of this.feed) q.t += dt; this.feed = this.feed.filter(q => q.t < 6); for (const q of this.hits) q.t += dt; this.hits = this.hits.filter(q => q.t < 1.3); this.landed = Math.max(0, (this.landed || 0) - dt);
  }
  motion(dt) {
    const { war, camera } = this.kit; this.me.safe = Math.max(0, this.me.safe - dt); this.eye = (this.eye || 0) - dt; const look = this.eye <= 0; if (look) this.eye = 0.16;
    for (const f of this.all.values()) {
      if (f === this.me) continue; const was = f.alive0 ?? f.alive;
      if (f.mine) { f.safe = Math.max(0, f.safe - dt); f.since = (f.since ?? 9) + dt; if (f.alive) { pilot(this, f, SKILL[this.m?.skill] || SKILL.normal, dt); this.hold(f.p, f.v); if (f.since > 5) f.hp = Math.min(f.max, f.hp + 7 * dt); } else if ((f.back -= dt) <= 0) this.spawn(f); }
      else { f.replay(this.link?.when(f.owner || f.id) || 0, dt); if (f.news) this.echo(f); }
      if (was && !f.alive) { this.kit.fx.boom(f.p, 2, camera.position); this.kit.fx.debris(f.p, f.v, 12, 0.7, collide, [f.look.main, f.look.second, '#1a1b1d']); this.sfx.boom(f.p.distanceTo(camera.position)); } f.alive0 = f.alive;
      let b = this.bodies.get(f.id); if (!b) this.bodies.set(f.id, b = this.spare.pop() || new Body(this)); b.show(f, dt); this.target(f, f.alive && f.team !== null && this.me.team !== null && f.team !== this.me.team);
      if (look) { const L = f.p.distanceTo(camera.position), h = cast(camera.position, t0.subVectors(f.p, camera.position).divideScalar(L || 1), L); f.seen = f.alive && (!h || h.t > L - 2.5); } f.unseen = f.seen ? 0 : f.unseen + dt; if (f.tgt) { f.tgt.hp = Math.max(1, f.hp); f.tgt.max = f.max; f.tgt.name = f.name; f.tgt.hidden = f.unseen > 0.7; }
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
  goal() { const m = this.m; return this.problem ? 'Not connected' : !this.solo && !this.seat ? 'Connecting' : !m || m.st === 'warm' ? 'Waiting for players' : `First to ${m.goal}${this.room && !this.solo && !this.touch ? `   Room: ${this.room}` : ''}`; }
  hud(h) {
    const { c, vw, vh, touch, words, mark } = h, m = this.m, me = this.me; if (!me) return; const cx = vw / 2, big = (n, w = 700) => { c.font = `${w} ${n}px "Saira Extra Condensed", Saira, sans-serif`; }, txt = (n, w = 600) => { c.font = `${w} ${n}px Saira, sans-serif`; }, top = (this.G.save.view === 2 ? vh * 0.05 : 0) + (touch ? 50 : 56); c.save(); c.globalAlpha = 1;
    for (const f of this.all.values()) { // the others
      if (f === me || !f.alive || m?.st === 'over' || f.team === null || me.team === null) continue; txt(13); const mate = f.team === me.team; if (mate) { mark(f.p, f.name, 'rgba(125,242,214,.8)', 1); continue; } const far = f.unseen > 5; if (f.unseen > 0.7 && !far) continue; const q = mark(f.p, far ? 'Out of sight,' : f.name, far ? 'rgba(255,190,170,.45)' : f.safe > 0 ? 'rgba(243,239,226,.6)' : THEIRS, 1.4); if (q && !far) { c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(q[0] - 24, q[1] - q[2] - 11, 48, 5); c.fillStyle = THEIRS; c.fillRect(q[0] - 24, q[1] - q[2] - 11, 48 * clamp(f.hp / f.max), 5); }
    }
    if (m && m.st !== 'warm' && me.team !== null) { // score and clock
      const W = touch ? 54 : 64, H = touch ? 30 : 36, a = m.sc[me.team], b = m.sc[1 - me.team], mid = touch ? 62 : 74; for (const [x, s, col] of [[cx - mid / 2 - W, a, OURS], [cx + mid / 2, b, THEIRS]]) { c.fillStyle = col; c.fillRect(x, top, W, H); c.fillStyle = '#10292e'; c.textAlign = 'center'; big(H * 0.9); c.fillText(s, x + W / 2, top + H * 0.82); } c.fillStyle = 'rgba(14,38,43,.8)'; c.fillRect(cx - mid / 2, top, mid, H); c.fillStyle = m.left < 20 && m.st === 'play' ? h.hot : h.ink; big(H * (m.st === 'play' ? 0.72 : 0.62)); c.fillText(m.st === 'play' ? mmss(m.left) : m.st === 'count' ? 'Ready' : 'End', cx, top + H * 0.74);
      const one = t => { const l = [...this.all.values()].filter(f => f.team === t); return l.length === 1 ? l[0].name : t === me.team ? 'Your team' : 'Rivals'; }; txt(touch ? 12 : 14); c.fillStyle = h.ink; c.textAlign = 'right'; words(one(me.team), cx - mid / 2 - W - 9, top + H * 0.64); c.textAlign = 'left'; words(one(1 - me.team), cx + mid / 2 + W + 9, top + H * 0.64);
    }
    txt(touch ? 13 : 15); if (m?.st !== 'over') this.feed.forEach((q, i) => { const y = top + (touch ? 50 : 62) + i * (touch ? 18 : 21), t = q.an ? `${q.an} got ${q.bn}` : `${q.bn} crashed`; c.globalAlpha = clamp(6 - q.t); c.textAlign = 'center'; c.fillStyle = q.b.team === me.team ? THEIRS : OURS; words(t, cx, y); }); c.globalAlpha = 1;
    { // where shots come from
      const r = Math.min(150, vh * 0.3), eye = this.kit.camera; for (const q of this.hits) { t0.copy(q.f.p).applyMatrix4(eye.matrixWorldInverse); const a = Math.atan2(t0.x, -t0.z) - Math.PI / 2; c.globalAlpha = clamp((1.3 - q.t) * 1.4); c.strokeStyle = h.hot; c.lineWidth = 6; c.lineCap = 'butt'; c.beginPath(); c.arc(cx, vh / 2, r, a - 0.26, a + 0.26); c.stroke(); } c.globalAlpha = 1; }
    c.textAlign = 'center'; c.fillStyle = h.hot; if (me.alive && this.kit.war.missiles.some(q => q.foeOf === me && q.target && q.p.distanceTo(me.p) < 170)) { big(touch ? 24 : 32); words(touch ? 'Missile: dodge' : 'Missile: dodge with Q or E', cx, vh / 2 - (touch ? 56 : 92)); }
    c.fillStyle = h.ink; const say = (t, s, y = vh * 0.36) => { big(touch ? 30 : 44); words(t, cx, y); if (s) { txt(touch ? 14 : 17); const L = []; let l = ''; for (const w of s.split(' ')) { if (c.measureText(l + w).width > Math.min(560, vw * 0.7)) { L.push(l); l = ''; } l += w + ' '; } L.push(l); L.forEach((q, i) => words(q.trim(), cx, y + (touch ? 24 : 32) + i * (touch ? 19 : 23))); } };
    if (this.problem) say('Not connected', this.problem); else if (this.link?.off) say('Connection lost', 'Trying to reach the others again.'); else if (!this.solo && !this.seat) say('Connecting', this.room ? `Room: ${this.room}` : 'Looking for other players.');
    else if (m?.st === 'warm' && this.room && this.open < 0) clock() - this.since < 20 ? say(`Looking for room ${this.room}`, 'This can take a few seconds.') : say(`Nobody has opened ${this.room} yet`, 'Check the name with your friends. You join by yourself as soon as the room opens.');
    else if (m?.st === 'warm' && this.room) say(`Room ${this.room} is open`, 'Friends choose Team battle, Friends and Join, and type this name. The match starts by itself when one of them is here.');
    else if (m?.st === 'warm') say('Waiting for another player', 'They open your friends link, press Start, choose Team battle and Friends, then Launch. The match starts by itself.');
    else if (m && me.team === null) say(this.room ? 'This room is full' : 'This match is full', 'Six can play. You can watch, and you take the next free place.');
    else if (m?.st === 'count') say(m.left > 3.5 ? 'Get ready' : String(Math.max(1, Math.ceil(m.left))), `First to ${m.goal} wins`);
    else if (m && !me.alive && m.st === 'play') say(`Back in ${Math.max(1, Math.ceil(3.2 - this.dead))}`, '');
    if (m && m.st !== 'warm' && (m.st === 'over' || !me.alive || this.kit.G.key.Tab)) this.table(h, m.st === 'over' ? (touch ? 86 : vh * 0.34) : vh * 0.42, txt); c.restore();
  }
  table(h, y, txt) {
    const { c, vw, touch, words } = h, m = this.m, T = this.me.team ?? 0, got = {}, L = [...this.all.values()].filter(f => f.team !== null); for (const f of L) if (f.round === m.id) for (const [k, n] of Object.entries(f.by)) got[k] = (got[k] || 0) + n; const w = Math.min(touch ? 300 : 380, vw * 0.8), x = vw / 2 - w / 2, H = touch ? 21 : 27; L.sort((a, b) => (a.team !== T) - (b.team !== T) || (got[b.id] || 0) - (got[a.id] || 0)); c.fillStyle = 'rgba(14,38,43,.94)'; c.fillRect(x, y, w, H * (L.length + 1) + 10); txt(touch ? 12 : 14); c.fillStyle = h.ink; c.textAlign = 'left'; const at = i => y + H * (i + 0.75) + 4; words('Pilot', x + 14, at(0)); c.textAlign = 'right'; words('Takedowns', x + w - 70, at(0)); words('Losses', x + w - 12, at(0));
    L.forEach((f, i) => { c.fillStyle = f.team === T ? OURS : THEIRS; c.textAlign = 'left'; txt(touch ? 13 : 15, f === this.me ? 700 : 600); words(f === this.me && f.name !== 'You' ? `${f.name} (you)` : f.bot ? `${f.name} (computer)` : f.name, x + 14, at(i + 1)); c.textAlign = 'right'; words(got[f.id] || 0, x + w - 70, at(i + 1)); words(f.round === m.id ? f.deaths : 0, x + w - 12, at(i + 1)); });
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
      sh.onclick = async e => { e.stopPropagation(); if (roomKey(D.room).length < 3) { B.said = 'Type a name for the room first, with at least three letters or numbers.'; picker(); return; } const url = page.link(D.room.trim()); if (navigator.share && kit.touch) return navigator.share({ title: 'Stormglass', text: `Join my room ${D.room.trim()}`, url }).catch(() => {}); try { await navigator.clipboard.writeText(url); sh.textContent = 'Link copied'; } catch { B.said = url; picker(); } setTimeout(() => { sh.textContent = 'Share the room link'; }, 3000); };
      const inp = row.querySelector('#battlename'); inp.value = D.name; inp.addEventListener('input', () => { D.name = cleanName(inp.value); kit.store(); }); row.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; e.stopPropagation(); kit.sfx.click(); D[b.dataset.pick] = b.dataset.pick === 'size' ? +b.dataset.to : b.dataset.to; B.said = ''; if (b.dataset.to === 'make' && roomKey(D.room).length < 3) { D.room = idea(); row.querySelector('#roomname').value = D.room; } kit.store(); document.getElementById('modetext').textContent = MODE.text + picker(); if (named()) show(row.querySelector('[data-row=room]')); });
    }
    for (const b of row.querySelectorAll('[data-pick]')) b.setAttribute('aria-checked', String(D[b.dataset.pick]) === b.dataset.to); const pc = D.against === 'pc'; for (const [k, on] of [['meet', !pc], ['room', named()], ['name', !pc], ['size', pc || D.meet !== 'join'], ['skill', pc || D.meet !== 'join']]) row.querySelector(`[data-row=${k}]`).hidden = !on;
    const rn = row.querySelector('#roomname'), sh = row.querySelector('#roomlink'), say = row.querySelector('#roomsay'); if (document.activeElement !== rn) rn.value = D.room; rn.placeholder = D.meet === 'join' ? 'The name your friend chose' : 'Pick an unusual name'; sh.hidden = !page || D.against !== 'friends' || D.meet !== 'make'; if (!sh.textContent) sh.textContent = 'Share the room link'; say.textContent = B.said || ''; say.hidden = !say.textContent; if (B.said) requestAnimationFrame(() => show(say)); // on a phone the Launch button covers the end of the list
    return pc ? (D.size === 1 ? `One computer pilot against you. First to ${GOAL[1]} wins.` : `You and two computer pilots against three others. First to ${GOAL[3]} wins.`) : D.meet === 'make' ? 'Friends choose Join and type the same name. Anyone who knows the name can come in, so an unusual one keeps strangers out. Up to six can play.' : D.meet === 'join' ? 'Type the name your friend gave you. Capitals and spaces do not matter. Whoever created the room chose the kind of match.' : D.size === 1 ? 'Everyone in your crew who launches this meets in one match. With more than two players it grows into teams.' : 'Everyone in your crew who launches this meets in one match. Computer pilots fill the empty places.';
  };
  const MODE = { name: 'Team battle', short: 'Battle', text: '', more: picker };
  return { id: 'battle', mode: MODE, start: () => B.start(), stop: () => B.stop(), update: dt => B.update(dt), hud: h => B.hud(h), goal: () => B.goal(), key: e => { if (!B.on || e.code !== 'KeyG' && e.code !== 'Tab') return false; if (e.code === 'KeyG') kit.note('You stay in the suit during a battle', 1.4); return true; },
    dots: () => B.on && B.me ? B.mates(B.me).filter(f => f.alive).map(f => ({ p: f.p, k: 0 })) : [], tune: (c, id) => { if (B.on) for (const k of NUMBERS) { const v = kit.SUITS[id][k]; if (v === undefined) delete c[k]; else c[k] = v; } }, // bought upgrades do not count here
    actors: () => [B.edge, ...[...B.bodies.values(), ...B.spare].map(b => b.root)] };
};
export { SEA, damp };
