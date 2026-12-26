/* Friends' race, an add-on part (see plug.js). List it last in PARTS: its tune() takes bought upgrades off for the length of a race.
   Fly through the rings against a ghost of an earlier run. Each pilot's best run is kept on this device and,
   when the page has a shared store, in one document per pilot that everyone with the game can read. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { simplify, smooth, clamp } from './util.js';

export const GONE = { manta: 'Manta', basalt: 'Basalt', firecrest: 'Firecrest', nightshade: 'Nightshade' }; // suits taken out of the game that still have times on the board
const PILOTS = { abhishek: { name: 'Abhishek', col: '#7df2d6' }, akash: { name: 'Akash', col: '#ffb45e' }, devansh: { name: 'Devansh', col: '#c39bff' } };
const COURSE = 'loop1', KEY = 'stormglass-race'; // give the course a new name when its rings move, so old times do not stay on the board
/* Off the deck, down into a street, out over the bay, under the bridge, back up another street and over the top of the tower. */
const RINGS = [[0, 300, 220], [55, 165, 440], [55, 62, 660], [55, 40, 880], [50, 26, 1110], [-330, 14, 1300], [-520, 50, 1130], [-495, 62, 880], [-495, 48, 620], [-495, 130, 330], [-400, 220, 60], [-190, 320, -170], [110, 450, -120], [0, 505, 40]];
const NUMBERS = ['speed', 'top', 'armour', 'missiles', 'blast', 'turn', 'beamK', 'drain'];
const RATE = 10, LONGEST = 300, R = 13.5, N = 7;  // ghost samples a second, seconds recorded, ring radius, numbers in a sample
const $ = id => document.getElementById(id), sec = t => t < 60 ? `${t.toFixed(2)} s` : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

/* ---------- ghost recordings: place in tenths of a metre and attitude, as 16-bit numbers in base64 ---------- */
export function pack(list) { const b = new Uint8Array(Int16Array.from(list).buffer); let s = ''; for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096)); return btoa(s); }
export function unpack(s) { try { const b = Uint8Array.from(atob(s), c => c.charCodeAt(0)); if (b.length % (N * 2) || b.length < N * 4) return null; return new Int16Array(b.buffer); } catch { return null; } }
/* What the store or this device hands back may be anything: only a run that makes sense is used. */
export function valid(d, rings) {
  if (!d || !Number.isFinite(d.t) || d.t < 5 || d.t > 3600) return null;
  const splits = Array.isArray(d.splits) && d.splits.length === rings && d.splits.every(Number.isFinite) ? d.splits.slice() : null;
  return { t: d.t, suit: typeof d.suit === 'string' ? d.suit.slice(0, 20) : '', splits, ghost: typeof d.ghost === 'string' && d.ghost.length < 120000 && unpack(d.ghost) ? d.ghost : '', at: Number.isFinite(d.at) ? d.at : 0 };
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), seg = new THREE.Vector3(), rel = new THREE.Vector3(), pt = new THREE.Vector3();
export class Race {
  constructor(kit) {
    const { scene, me, suit, G, fx, sfx, note, touch, SUITS, launch } = kit; Object.assign(this, { kit, scene, me, suit, G, fx, sfx, note, touch, launch, suits: SUITS }); this.gates = this.rings(); this.runs = {}; this.shared = {}; this.net = 'wait'; this.busy = {}; this.pilot = null; this.rival = 'best'; this.time = 0; this.next = 0; this.running = false; this.flash = null; this.track = null;
    try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); if (PILOTS[d.pilot]) this.pilot = d.pilot; if (PILOTS[d.rival] || d.rival === 'none') this.rival = d.rival; if (d.course === COURSE) for (const p in PILOTS) { const r = valid(d.runs?.[p], this.gates.length); if (r) this.runs[p] = r; } } catch {}
    this.mat = new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color() }, uK: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vN,vV; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-m.xyz; gl_Position=projectionMatrix*m; }',
      fragmentShader: 'varying vec3 vN,vV; uniform vec3 uCol; uniform float uK; void main(){ float d=length(vV), f=1.-abs(dot(normalize(vN),vV/d)); gl_FragColor=vec4(uCol*(.1+1.5*f*f)*uK*smoothstep(2.5,8.,d),1.); }' });
    const g = new THREE.BoxGeometry(0.4, 1.8, 0.3); this.ghost = new THREE.Mesh(g, this.mat); this.ghost.visible = false; this.ghost.renderOrder = 7; this.scene.add(this.ghost);
    this.build(); this.connect();
  }
  rings() {
    this.mats = [[0.5, 2.6, 2.1], [3.2, 1.1, 0.6]].map(c => new THREE.MeshBasicMaterial({ color: new THREE.Color(...c) })); const geo = new THREE.TorusGeometry(13, 0.55, 8, 6), last = RINGS.length - 1;
    return RINGS.map(([x, y, z], i) => { const n = RINGS[Math.min(i + 1, last)], q = RINGS[Math.max(0, i - 1)], m = new THREE.Mesh(geo, this.mats[0]); m.position.set(x, y, z); m.lookAt(x + n[0] - q[0], y + (n[1] - q[1]) * 0.8, z + n[2] - q[2]); m.visible = false; this.scene.add(m); return m; });
  }
  store() { try { localStorage.setItem(KEY, JSON.stringify({ course: COURSE, pilot: this.pilot, rival: this.rival, runs: this.runs })); } catch {} }
  ranked() { return Object.keys(PILOTS).filter(p => this.runs[p]).sort((a, b) => this.runs[a].t - this.runs[b].t); }
  opponent() { if (this.rival === 'none') return null; return this.runs[this.rival] ? this.rival : this.ranked()[0] || null; }

  /* ---------- the shared board ---------- */
  async connect() {
    const late = setTimeout(() => { if (this.net === 'wait') this.net = 'late', this.draw(); }, 10000);
    let db = null, user = null; try { db = await window.claude?.use?.('db'); if (db) user = await window.claude.use('user'); } catch {}
    if (!db) { clearTimeout(late); this.net = 'off'; this.draw(); return; }
    try { if (await user?.can?.('data.write') === false) this.readonly = true; } catch {}
    this.db = db; this.seen = false;
    db.collection('race-' + COURSE).onSnapshot(s => {
      if (s.metadata.fromCache && s.empty) return;
      for (const d of s.docs) if (PILOTS[d.id]) { const r = valid(d.data(), this.gates.length); this.shared[d.id] = r; if (r && !(this.runs[d.id]?.t <= r.t)) { this.runs[d.id] = r; if (this.on && d.id !== this.pilot && this.seen) this.note(`${PILOTS[d.id].name} just flew ${sec(r.t)}`, 4); this.store(); } }
      if (!s.metadata.fromCache) { clearTimeout(late); this.net = 'on'; if (!this.seen) { this.seen = true; setTimeout(() => this.sendAll(), 0); } }
      this.draw();
    }, () => { clearTimeout(late); this.net = 'off'; this.db = null; this.draw(); });
  }
  /* Runs flown while the board could not be reached go up once it answers. */
  async sendAll() { for (const p in this.runs) await this.send(p); }
  async send(p, again = true) {
    if (!this.db || !this.seen || this.readonly || this.busy[p]) return; const mine = this.runs[p]; if (!mine || this.shared[p]?.t <= mine.t) return; this.busy[p] = true;
    try {
      const ref = this.db.doc(`race-${COURSE}/${p}`), now = await ref.get(), there = now.exists ? valid(now.data(), this.gates.length) : null; // another device may have been faster meanwhile
      if (there && there.t <= mine.t) { this.shared[p] = there; if (there.t < this.runs[p].t) this.runs[p] = there; } else { await ref.set({ v: 1, ...mine }); this.shared[p] = mine; }
      this.failed = false;
    } catch (e) {
      if (e?.code === 'invalid_argument') this.readonly = true; else if (again) { this.busy[p] = false; await new Promise(r => setTimeout(r, 2000 + Math.random() * 2000)); return this.send(p, false); } else this.failed = true;
    }
    this.busy[p] = false; this.store(); this.draw(); if (!this.failed && this.runs[p].t < (this.shared[p]?.t ?? 0)) this.send(p); // beaten again while it was being sent
  }
  status() {
    if (this.net === 'wait') return 'Looking for the shared scoreboard.'; if (this.net === 'late') return 'The shared scoreboard is not answering yet. Times are kept on this device until it does.';
    if (this.net === 'off') return 'Times are kept on this device only. The shared scoreboard could not be reached.'; if (this.readonly) return 'You see everyone\u2019s times, but yours stay on this device until you are allowed to edit the game.';
    return this.failed ? 'Your last time could not be sent yet. It is safe on this device.' : 'Times pass between you and your friends whenever two of you have the game open at the same time.';
  }

  /* ---------- the ghost ---------- */
  /* One light mesh in cruising pose, made from the suit he wears: arms along the body, a little apart. */
  shape() {
    const s = this.suit; if (this.shapeOf === s.id && this.shaped) return; const list = [], M = new Map(), bend = { shL: -0.22, shR: 0.22, hpL: -0.05, hpR: 0.05 };
    const at = j => { if (!j || j === s.root) return new THREE.Matrix4(); if (M.has(j)) return M.get(j); const p = j.position.clone(); if (j === s.J.hips) p.set(0, s.rig.hipY, 0); const m = at(j.parent).clone().multiply(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), bend[j.name] || 0), new THREE.Vector3(1, 1, 1))); M.set(j, m); return m; };
    for (const [m, , low] of s.lods) { let q = m.parent, own = false; for (let j = q; j; j = j.parent) if (j === s.root) own = true; if (!own) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', low.attributes.position.clone()); g.setAttribute('normal', low.attributes.normal.clone()); g.setIndex(low.index); list.push((g.index ? g.toNonIndexed() : g).applyMatrix4(at(q))); }
    if (!list.length) return; const all = mergeGeometries(list), g = simplify(all, 0.035); list.forEach(x => x.dispose()); all.dispose(); this.ghost.geometry.dispose(); this.ghost.geometry = g; g.computeBoundingSphere(); this.shapeOf = s.id; this.shaped = true;
  }
  /* Where the ghost is `t` seconds into its run. Smooth between samples. */
  place(t) {
    const a = this.track, n = a.length / N, x = clamp(t * RATE, 0, n - 1), i = Math.min(n - 2, Math.floor(x)), f = x - i, k = (j, c) => a[clamp(j, 0, n - 1) * N + c] / 10, out = this.ghost.position;
    out.fromArray([0, 1, 2].map(c => { const p0 = k(i - 1, c), p1 = k(i, c), p2 = k(i + 1, c), p3 = k(i + 2, c); return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))); }));
    qa.fromArray(a, i * N + 3).normalize(); qb.fromArray(a, i * N + N + 3).normalize(); this.ghost.quaternion.slerpQuaternions(qa, qb, f);
  }
  choose() { this.foe = this.opponent(); const r = this.foe && this.runs[this.foe]; this.beat = r || null; this.track = r?.ghost ? unpack(r.ghost) : null; if (this.track) { this.shape(); this.mat.uniforms.uCol.value.set(PILOTS[this.foe].col); this.place(0); } }

  /* ---------- the race ---------- */
  start() { this.on = true; this.kit.retune(); this.me.ammo = Math.min(this.me.ammo, this.suit.cfg.missiles); this.clear(); this.note(`${PILOTS[this.pilot]?.name || 'Pilot'}, fly through the first ring. The clock starts there.`, 6); }
  stop() { const was = this.on; this.on = this.running = false; this.ghost.visible = false; this.gates.forEach(g => g.visible = false); this.flash = null; $('racecard').classList.remove('on'); if (was) this.kit.retune(); }
  /* Everyone flies the suit as it came: bought upgrades do not count in a race. */
  tune(c, id) { if (this.on) for (const k of NUMBERS) { const v = this.suits[id][k]; if (v === undefined) delete c[k]; else c[k] = v; } }
  clear() { this.running = false; this.next = 0; this.time = 0; this.splits = []; this.rec = []; this.was = null; this.choose(); }
  /* Once a frame in flight, after the suit has moved. */
  update(dt) {
    const { me, gates, mats } = this, p = me.p;
    if (!me.alive) { if (this.running) { this.note('Race stopped. Fly through the first ring to start again.', 5); this.clear(); } this.was = null; }
    else {
      const from = this.was || p, g = gates[this.next]; seg.subVectors(p, from); const L = seg.lengthSq(), jump = L > (60 + me.v.length() * dt * 3) ** 2; let t0 = this.time; if (this.running) this.time += dt;
      // the whole way flown since the last frame counts, so a fast suit cannot slip through a ring between two pictures
      const f = jump || !L ? 1 : clamp(rel.subVectors(g.position, from).dot(seg) / L), hit = pt.copy(from).addScaledVector(seg, f).distanceTo(g.position) < R;
      if (hit) { if (!this.next) { this.running = true; this.time = dt * (1 - f); t0 = -dt * f; $('racecard').classList.remove('on'); } this.ring(t0 + dt * f, g); }
      if (this.running || this.rec.length) this.record(from, p, t0, this.time, this.done ?? this.time);
      if (this.done !== undefined) this.finish();
      (this.was ||= new THREE.Vector3()).copy(p);
    }
    gates.forEach((m, i) => { m.visible = i >= this.next; m.material = mats[i === this.next ? 1 : 0]; });
    if (this.flash && (this.flash.t -= dt) <= 0) this.flash = null;
    const show = !!this.track; if (show) { this.place(this.running ? this.time : 0); const end = this.beat.t; this.mat.uniforms.uK.value = this.running ? 1 - smooth(end, end + 1.5, this.time) : 0.75; } this.ghost.visible = show && this.mat.uniforms.uK.value > 0.01;
    if (this.cardT > 0 && (this.cardT -= dt) <= 0) $('racecard').classList.remove('on');
  }
  record(a, b, t0, t1, end) {
    const root = this.suit.root, off = rel.subVectors(root.position, b); while (this.rec.length / N < LONGEST * RATE) { const t = this.rec.length / N / RATE; if (t > end) break; const f = t1 > t0 ? clamp((t - t0) / (t1 - t0)) : 1; pt.lerpVectors(a, b, f).add(off);
      for (const v of [pt.x, pt.y, pt.z]) this.rec.push(Math.round(clamp(v * 10, -32767, 32767))); for (const v of root.quaternion.toArray()) this.rec.push(Math.round(v * 32767)); }
  }
  ring(t, g) {
    const { me, fx, sfx } = this; sfx.ring(); fx.ring(g.position.clone(), me.v.lengthSq() > 1 ? me.v : new THREE.Vector3(0, 0, 1), 26, 0.6, '#ffb48a', 1.2); me.en = Math.min(1, me.en + 0.3); this.splits.push(Math.round(Math.max(0, t) * 1000) / 1000); this.next++;
    if (this.next > 1 && this.beat?.splits) { const d = t - this.beat.splits[this.next - 1]; this.flash = { t: 2.2, good: d <= 0, text: `${Math.abs(d).toFixed(2)} s ${d <= 0 ? 'ahead of' : 'behind'} ${this.foe === this.pilot ? 'your best' : PILOTS[this.foe].name}` }; }
    if (this.next === this.gates.length) this.done = Math.max(0, t);
  }
  finish() {
    const t = Math.round(this.done * 1000) / 1000, p = this.pilot, old = this.runs[p], lead = this.ranked()[0], first = lead ? this.runs[lead].t : null, best = !old || t < old.t; this.done = undefined;
    if (best && PILOTS[p]) { this.runs[p] = { t, suit: this.suit.id, splits: this.splits, ghost: pack(this.rec), at: Date.now() }; this.store(); this.send(p); }
    const top = best && (first === null || t < first); this.card(t, best, top, old); this.G.progress?.earn?.(best ? 300 : 150, best ? 'New best time' : 'Race finished'); this.clear(); this.draw();
  }

  /* ---------- on the screen ---------- */
  goal() { const beat = this.beat ? `\nTo beat: ${sec(this.beat.t)}${this.touch ? '' : `, ${PILOTS[this.foe].name}`}` : ''; return this.running || this.time ? `${this.touch ? `${this.next + 1}/${this.gates.length}` : `Ring ${this.next + 1} of ${this.gates.length}`}   ${sec(this.time)}${beat}` : `Ready at ring 1${beat}`; }
  /* The ghost's name over its head, and how far ahead or behind at each ring. */
  hud(c, vw, vh, camera) {
    const say = (t, x, y) => { const f = c.fillStyle; c.fillStyle = 'rgba(0,0,0,.6)'; c.fillText(t, x + 1, y + 1); c.fillStyle = f; c.fillText(t, x, y); }; c.save(); c.textAlign = 'center';
    if (this.ghost.visible) { pt.copy(this.ghost.position); pt.y += 1.6; const L = pt.distanceTo(camera.position); pt.project(camera); if (L > 9 && pt.z < 1 && Math.abs(pt.x) < 1 && Math.abs(pt.y) < 1) { c.font = '600 13px Saira, sans-serif'; c.fillStyle = PILOTS[this.foe].col; say(`${this.foe === this.pilot ? 'Your best' : PILOTS[this.foe].name} ${Math.round(L)} m`, (pt.x * 0.5 + 0.5) * vw, (-pt.y * 0.5 + 0.5) * vh - 14); } }
    if (this.flash && !$('racecard').classList.contains('on')) { c.globalAlpha = clamp(this.flash.t * 2); c.font = `700 ${vh < 480 ? 20 : 26}px Saira, sans-serif`; c.fillStyle = this.flash.good ? '#7df2d6' : '#ffb48a'; say(this.flash.text, vw / 2, vh * (vh < 480 ? 0.24 : 0.17)); } c.restore();
  }
  build() {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('../race.css', import.meta.url); document.head.append(css); const card = document.createElement('div'); card.id = 'racecard'; card.setAttribute('role', 'status'); const dlg = document.createElement('div'); dlg.id = 'racedlg'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', 'Friends\u2019 race');
    dlg.innerHTML = '<div><header><h2>Friends\u2019 race</h2><button data-race="close">Close</button></header><p id="raceask"></p><fieldset><legend>Who is flying?</legend><div class="seg" id="racewho"></div></fieldset><fieldset><legend>Best times</legend><table id="racetable"></table></fieldset><fieldset><legend>Race against</legend><div class="seg" id="racefoe"></div></fieldset><p id="racenet"></p><button class="main" data-race="go">Race</button></div>';
    document.body.append(card, dlg);
    // in the hangar: a button under the modes, and Launch asks first when nobody has said who is flying
    const btn = this.btn = document.createElement('button'); btn.id = 'racebtn'; btn.hidden = true; btn.textContent = 'Pilots and best times'; btn.onclick = () => this.open(); $('modes').after(btn);
    $('panel').addEventListener('click', () => { btn.hidden = this.kit.save.mode !== 'race'; });
    $('foot').addEventListener('click', e => { if (e.target.closest('#go') && this.kit.save.mode === 'race' && !this.pilot) { e.stopPropagation(); this.open(true); } }, true);
    dlg.addEventListener('click', e => { const b = e.target.closest('button'); if (e.target === dlg) return this.close(); if (!b) return; const d = b.dataset; if (d.who) this.pilot = d.who; if (d.foe) this.rival = d.foe; if (d.who || d.foe) { this.store(); this.draw(); dlg.querySelector(d.who ? `[data-who="${d.who}"]` : `[data-foe="${d.foe}"]`)?.focus(); } if (d.race === 'close') this.close(); if (d.race === 'go') { if (!this.pilot) return this.draw(true); this.close(); this.kit.save.mode = 'race'; this.kit.store(); this.launch(); } });
    dlg.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') this.close(); if (e.key === 'Tab') { const l = [...dlg.querySelectorAll('button:not(:disabled)')], i = l.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === l.length - 1) { e.preventDefault(); l.at(e.shiftKey ? -1 : 0).focus(); } } });
    card.addEventListener('click', e => { if (e.target.closest('button')) this.launch(); }); this.draw();
  }
  open(ask = false) { this.back = document.activeElement; $('racedlg').classList.add('on'); this.draw(ask); $('racedlg').querySelector(this.pilot ? '[data-race=go]' : '[data-who]').focus(); }
  close() { $('racedlg').classList.remove('on'); this.back?.isConnected && this.back.focus?.(); this.changed(); }
  changed() { if (this.live && this.G.state === 'menu') this.kit.retune(); } // draws the menu again
  rows() { const l = this.ranked(), top = l.length ? this.runs[l[0]].t : 0; return [...l, ...Object.keys(PILOTS).filter(p => !this.runs[p])].map((p, i) => { const r = this.runs[p]; return `<tr${p === this.pilot ? ' class="me"' : ''}><td>${r ? i + 1 : ''}</td><th scope="row"><i style="background:${PILOTS[p].col}"></i>${PILOTS[p].name}</th><td>${r ? sec(r.t) : 'No time yet'}</td><td>${r && i ? '+' + (r.t - top).toFixed(2) : ''}</td><td>${r ? this.suits[r.suit]?.name || GONE[r.suit] || '' : ''}</td></tr>`; }).join(''); }
  draw(ask) {
    if (!$('racetable')) return; $('raceask').textContent = ask ? 'Choose who is flying first, so that the time goes to the right name.' : `Fly through all ${this.gates.length} rings in order. The clock starts at the first one. Bought upgrades do not count here.`; $('raceask').classList.toggle('ask', !!ask);
    $('racewho').innerHTML = Object.entries(PILOTS).map(([p, q]) => `<button data-who="${p}" aria-pressed="${p === this.pilot}">${q.name}</button>`).join(''); $('racetable').innerHTML = this.rows();
    $('racefoe').innerHTML = [['best', 'The fastest'], ...Object.entries(PILOTS).map(([p, q]) => [p, q.name]), ['none', 'Nobody']].map(([k, n]) => `<button data-foe="${k}" aria-pressed="${k === this.rival}"${PILOTS[k] && !this.runs[k] ? ' disabled' : ''}>${n}</button>`).join(''); $('racenet').textContent = this.status(); this.changed();
  }
  /* The line under the modes in the hangar. */
  text() { this.live = true; this.btn.hidden = false; const l = this.ranked()[0]; return ` ${this.pilot ? `${PILOTS[this.pilot].name} is flying.` : ''}${l ? ` Fastest: ${PILOTS[l].name}, ${sec(this.runs[l].t)}.` : ' No times yet.'}`; }
  card(t, best, top, old) {
    const el = $('racecard'); el.innerHTML = `<h2>${sec(t)}</h2><p>${top ? 'The fastest time of all' : best ? 'Your best yet' : `${(t - old.t).toFixed(2)} s off your best`}</p><table>${this.rows()}</table>${this.touch ? '<button>Race again</button>' : '<p>Press <kbd>Enter</kbd> to race again</p>'}`; el.classList.add('on'); this.cardT = 14;
  }
}

export default kit => {
  const race = kit.G.race = new Race(kit);
  return {
    id: 'race', mode: { name: 'Friends\u2019 race', text: `${RINGS.length} rings, against the ghost of the best run.`, more: () => race.text() },
    start: () => race.start(), stop: () => race.stop(), update: dt => race.update(dt), goal: () => race.goal(), tune: (c, id) => race.tune(c, id), actors: () => [race.ghost, ...race.gates],
    hud: h => { h.mark(race.gates[race.next].position, `Ring ${race.next + 1} of ${race.gates.length}`, '#ffb48a', 9); race.hud(h.c, h.vw, h.vh, kit.camera); },
    dots: () => race.on ? [{ p: race.gates[race.next].position, k: 1 }] : [],
    key: e => { if (!race.on || e.code !== 'Enter') return false; race.launch(); return true; },
  };
};
