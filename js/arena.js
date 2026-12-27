/* What stands and floats in the city during a team battle: supplies to fly through, scoreboards in the sky, and the shields round
   the pilots. battle.js decides what they do; this file finds their places and draws them.
   A battle has no edge. The whole city is divided into squares, and each square has the same seven supplies. Their places are read
   off the city itself, so every device finds the same ones and none has to be sent. They are looked for when somebody comes near. */
import * as THREE from 'three';
import { cast, inside, SEA } from './city.js';
import { U, haze } from './sky.js';
import { clamp } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), C = c => new THREE.Color(c), O = new THREE.Object3D(), OURS = '#7df2d6', THEIRS = '#ff7d5c';
/* back: seconds until a supply is there again */
export const KINDS = {
  fix: { name: 'Repair', col: '#7dff9a', back: 22, got: 'Armour repaired' },
  ammo: { name: 'Missiles', col: '#ffc75e', back: 22, got: 'Missiles full' },
  guard: { name: 'Shield', col: '#6fc3ff', back: 32, got: 'Shield up for 10 seconds' },
  power: { name: 'Power', col: '#ff6fd0', back: 45, got: 'Power for 12 seconds: your shots hit harder' },
};
const PLAN = ['fix', 'ammo', 'guard', 'fix', 'ammo', 'guard', 'power']; // six in a ring, power near the middle
const GRID = 460, REACH = 205, SKY = 640, NEAR = 4, SLOTS = NEAR * PLAN.length, BOARDS = 900; // a square's side; how far from its middle supplies lie; above every roof; squares drawn at a time; scoreboards are this far apart
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

export class Arena {
  constructor(B) {
    this.B = B; this.cells = new Map(); this.away = new Map(); this.queue = []; this.shown = Array(NEAR).fill(null); this.first = 0; this.root = new THREE.Group(); this.root.visible = false; B.G.scene.add(this.root); const small = this.small = !!B.touch;
    /* supplies: a metal pad, a ring that fills while it is empty, a column of light, and a sign */
    const n = SLOTS, k = this.k = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1), cols = Array.from({ length: n }, (_, i) => C(KINDS[PLAN[i % PLAN.length]].col)), tint = new THREE.InstancedBufferAttribute(new Float32Array(cols.flatMap(q => [q.r, q.g, q.b])), 3);
    this.pads = new THREE.InstancedMesh(new THREE.CylinderGeometry(2.5, 2.8, 0.18, 28).translate(0, 0.09, 0), haze(new THREE.MeshStandardMaterial({ color: '#2b3236', roughness: 0.45, metalness: 0.8 }), 'plain'), n); this.pads.receiveShadow = true; this.pads.frustumCulled = false;
    const inst = (g, uni, vs, fs) => { g.setAttribute('aK', k); g.setAttribute('aC', tint); const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, ...uni }, vertexShader: `attribute float aK; attribute vec3 aC; varying float vK; varying vec3 vC,vP; varying vec2 vU; void main(){ vK=aK; vC=aC; vU=uv; vP=position; ${vs} }`, fragmentShader: `varying float vK; varying vec3 vC,vP; varying vec2 vU; uniform float uTime; void main(){ ${fs} }` }), n); m.renderOrder = 7; m.frustumCulled = false; return m; };
    const put = 'gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);';
    this.rings = inst(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2).translate(0, 0.22, 0), {}, put, 'float d=length(vP.xz)/2.5, a=atan(vP.z,vP.x)/6.2832+.5, w=fwidth(d)*1.2+.01; float ring=smoothstep(.76,.76+w,d)*smoothstep(.92,.92-w,d)*(vK>=1.?1.:step(a,vK)*.45), dash=smoothstep(.5,.5+w,d)*smoothstep(.56,.56-w,d)*step(.5,fract(a*12.+uTime*.15)); float on=step(1.,vK); gl_FragColor=vec4(vC*(ring*1.7+on*(dash+.35*exp(-d*d*4.)*(1.2+.5*sin(uTime*3.)))),1.);');
    this.beams = inst(new THREE.CylinderGeometry(0.9, 1.5, 22, 14, 1, true).translate(0, 11, 0), {}, 'vec4 m=viewMatrix*instanceMatrix*vec4(position,1.); vU.x=abs(normalize((viewMatrix*instanceMatrix*vec4(normal,0.)).xyz).z); gl_Position=projectionMatrix*m;', 'float h=vU.y; gl_FragColor=vec4(vC*step(1.,vK)*pow(vU.x,1.5)*pow(1.-h,2.)*smoothstep(0.,.3,h)*(.4+.1*sin(h*40.-uTime*5.)),1.);');
    const looks = Object.fromEntries(Object.keys(KINDS).map(q => [q, this.sign(q)])); this.signs = Array.from({ length: n }, (_, i) => { const s = new THREE.Sprite(looks[PLAN[i % PLAN.length]]); s.visible = false; s.scale.set(3.6, 3.6, 1); s.renderOrder = 8; return s; });
    this.root.add(this.pads, this.rings, this.beams, ...this.signs); O.scale.setScalar(0); O.updateMatrix(); for (const m of [this.pads, this.rings, this.beams]) for (let i = 0; i < n; i++) m.setMatrixAt(i, O.matrix);
    /* the scoreboard: four screens of light high over the middle */
    const cv = this.cv = document.createElement('canvas'); cv.width = small ? 512 : 1024; cv.height = cv.width / 4; this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const W = 60, H = 15, mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: this.tex }, uTime: U.uTime, uNight: U.uNight }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D t; uniform float uTime,uNight; varying vec2 vU; void main(){ vec4 q=texture2D(t,vU); float px=fwidth(vU.y)*60., s=mix(1.,.86+.14*sin(vU.y*377.),clamp(1.5-px*2.,0.,1.)), roll=.94+.06*sin(vU.y*7.-uTime*1.7); gl_FragColor=vec4(q.rgb*s*roll*mix(1.7,1.05,uNight),q.a); }' });
    this.board = new THREE.Group(); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(this.screen ||= new THREE.PlaneGeometry(W, H), mat), a = i * Math.PI / 2; m.position.set(Math.sin(a) * W / 2, 0, Math.cos(a) * W / 2); m.rotation.y = a; m.renderOrder = 6; this.board.add(m); } this.root.add(this.board);
    /* shields: one shell for each pilot */
    const g = new THREE.SphereGeometry(1, 28, 18), sm = new THREE.ShaderMaterial({ ...ADD, uniforms: { uTime: U.uTime, uCol: { value: C('#fff') }, uA: { value: 0 } }, vertexShader: 'varying vec3 vN,vP,vL; void main(){ vL=position; vN=normalMatrix*normal; vec4 m=modelViewMatrix*vec4(position,1.); vP=-m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'varying vec3 vN,vP,vL; uniform vec3 uCol; uniform float uTime,uA; void main(){ float f=1.-max(dot(normalize(vN),normalize(vP)),0.), b=smoothstep(.93,1.,sin(vL.y*9.-uTime*4.)); gl_FragColor=vec4(uCol*uA*(pow(f,3.)*1.5+b*.22*f+.03),1.); }' });
    this.shells = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(g, sm.clone()); m.material.uniforms.uTime = U.uTime; m.visible = false; m.renderOrder = 9; this.root.add(m); return m; });
  }
  /* a sign: the picture and the word */
  sign(kind) {
    const K = KINDS[kind], cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); c.strokeStyle = c.fillStyle = K.col; c.lineWidth = 7; c.lineJoin = c.lineCap = 'round'; c.save(); c.fillStyle = 'rgba(8,26,30,.82)'; c.beginPath(); c.arc(64, 47, 45, 0, 7); c.fill(); c.restore(); c.lineWidth = 3; c.stroke(); c.lineWidth = 7; const p = (...a) => { c.beginPath(); for (let i = 0; i < a.length; i += 2) c[i ? 'lineTo' : 'moveTo'](a[i], a[i + 1]); };
    if (kind === 'fix') { p(54, 14, 74, 14, 74, 36, 96, 36, 96, 56, 74, 56, 74, 78, 54, 78, 54, 56, 32, 56, 32, 36, 54, 36); c.closePath(); c.fill(); }
    if (kind === 'ammo') for (const x of [40, 64, 88]) { p(x - 7, 78, x - 7, 34, x, 16, x + 7, 34, x + 7, 78); c.closePath(); c.fill(); }
    if (kind === 'guard') { p(64, 12, 94, 24, 92, 52, 64, 82, 36, 52, 34, 24); c.closePath(); c.globalAlpha = 0.35; c.fill(); c.globalAlpha = 1; c.stroke(); }
    if (kind === 'power') { p(74, 10, 38, 50, 60, 50, 52, 84, 92, 38, 69, 38); c.closePath(); c.fill(); }
    c.font = '700 25px Saira, sans-serif'; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = 'rgba(8,24,28,.8)'; c.strokeText(K.name, 64, 114); c.fillStyle = '#fff'; c.fillText(K.name, 64, 114);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false });
  }
  /* ---------- places ---------- */
  roof(x, z) { const h = cast(V(x, SKY, z), V(0, -1, 0), SKY + 20); return h ? SKY - h.t : SEA; }
  flat(x, z, h) { for (let i = 0; i < 8; i++) if (Math.abs(this.roof(x + Math.cos(i * 0.785) * 3, z + Math.sin(i * 0.785) * 3) - h) > 0.35) return false; return !inside(x, h + 3.2, z, 2.4); }
  /* the place of supply i in the square (gx, gz): a flat roof if there is one, else the street or a park, or null on open water */
  find(gx, gz, i) {
    const mid = PLAN[i] === 'power', a0 = (i * 60 + 20) * Math.PI / 180, r = mid ? 0 : REACH * (i % 2 ? 0.9 : 0.55), x0 = (gx + 0.5) * GRID + Math.cos(a0) * r, z0 = (gz + 0.5) * GRID + Math.sin(a0) * r; let at = null, best = -1e9;
    for (let k = 0; k < 150; k++) { const a = k * 2.39996, d = Math.sqrt(k) * 4.6; if (best >= 60 - d) break; const x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d, h = this.roof(x, z), s = (h > 6 && h < 140 ? 60 : 0) - d; if (h < SEA + 2 || s <= best || h > 300 || !this.flat(x, z, h)) continue; best = s; at = V(x, h, z); }
    return at && { key: `${gx},${gz},${i}`, kind: PLAN[i], at, p: at.clone().setY(at.y + 3.1) };
  }
  cell(gx, gz) { const k = `${gx},${gz}`; let c = this.cells.get(k); if (!c) { this.cells.set(k, c = { gx, gz, spots: [], n: 0 }); this.queue.push(c); if (this.cells.size > 400) this.cells.delete(this.cells.keys().next().value); } return c; }
  /* the four squares round a place */
  round(p) { const a = Math.floor(p.x / GRID - 0.5), b = Math.floor(p.z / GRID - 0.5); return [this.cell(a, b), this.cell(a + 1, b), this.cell(a, b + 1), this.cell(a + 1, b + 1)]; }
  /* looks for one more place, for up to `ms` milliseconds */
  search(ms = 2) { const t = performance.now(); while (this.queue.length && performance.now() - t < ms) { const c = this.queue[0], s = this.find(c.gx, c.gz, c.n); if (s) c.spots.push(s); if (++c.n >= PLAN.length) { this.queue.shift(); c.done = true; } } }
  spot(key) { const [a, b, i] = key.split(',').map(Number); return this.cells.get(`${a},${b}`)?.spots.find(s => s.key === key) || null; }
  /* now: this device's clock. lead: seconds until the fight begins */
  reset(now, lead) { this.away.clear(); this.first = now + lead + 25; }
  back(s) { return Math.max(this.away.get(s.key) || 0, s.kind === 'power' ? this.first : 0); }
  take(key, now) { const K = KINDS[PLAN[+key.split(',')[2]]]; if (K) this.away.set(key, now + K.back); if (this.away.size > 300) for (const [k, t] of this.away) if (t < now) this.away.delete(k); }
  /* every supply close to p, found so far */
  about(p) { return this.round(p).flatMap(c => c.spots); }
  /* the nearest supply of these kinds that is there */
  near(p, kinds, far, now) { let b = null, L = far; for (const s of this.about(p)) if (kinds.includes(s.kind) && this.back(s) <= now) { const d = s.p.distanceTo(p); if (d < L) { L = d; b = s; } } return b; }

  /* ---------- every frame ---------- */
  show(now, t, cam) {
    this.search(); let dirty = false, moved = false; for (const c of this.round(cam)) { // each square has its own place among those drawn, so moving on renews only what is new
      const j = (c.gx & 1) + 2 * (c.gz & 1), was = this.shown[j]; if (was?.c === c && was.n === c.spots.length) continue; this.shown[j] = { c, n: c.spots.length }; moved = true; this.k.needsUpdate = true;
      for (let i = 0; i < PLAN.length; i++) { const s = c.spots.find(q => +q.key.split(',')[2] === i), o = j * PLAN.length + i; this.signs[o].userData.s = s || null; O.rotation.set(0, 0, 0); O.scale.setScalar(s ? 1 : 0); O.position.copy(s ? s.at : cam); O.updateMatrix(); for (const m of [this.pads, this.rings, this.beams]) m.setMatrixAt(o, O.matrix); }
    }
    if (moved) for (const m of [this.pads, this.rings, this.beams]) m.instanceMatrix.needsUpdate = true;
    this.signs.forEach((g, i) => { const s = g.userData.s; g.visible = false; if (!s) return; const back = this.back(s), k = back <= now ? 1 : clamp(1 - (back - now) / KINDS[s.kind].back, 0, 0.999); if (Math.abs(this.k.array[i] - k) > 0.004 || k === 1 && this.k.array[i] !== 1) { this.k.array[i] = k; dirty = true; } if (k < 1) return; const d = s.p.distanceTo(cam); g.visible = d > 2.5 && d < 320; if (g.visible) { g.position.copy(s.p).y += Math.sin(t * 1.8 + i) * 0.22; g.scale.setScalar(clamp(d * 0.05, 3, 6)); } }); if (dirty) this.k.needsUpdate = true;
    /* the scoreboard nearest to the player: over the roofs in the middle of every large square */
    const bx = Math.floor(cam.x / BOARDS), bz = Math.floor(cam.z / BOARDS); if (this.bx !== bx || this.bz !== bz) { this.bx = bx; this.bz = bz; const x = (bx + 0.5) * BOARDS, z = (bz + 0.5) * BOARDS; let h = 0; for (let i = 0; i < 17; i++) h = Math.max(h, this.roof(x + Math.cos(i * 2.4) * i * 3, z + Math.sin(i * 2.4) * i * 3)); this.board.position.set(x, Math.min(h, 420) + 70, z); }
    this.board.rotation.y = t * 0.05;
  }
  shell(i, p, col, a) { const m = this.shells[i]; if (!m) return; m.visible = a > 0.01; if (!m.visible) return; m.position.copy(p); m.scale.set(1.25, 1.45, 1.25); m.material.uniforms.uCol.value.set(col); m.material.uniforms.uA.value = a; }
  /* score: { a, b, us, them, clock, line } from this player's side */
  score(s) {
    const key = Object.values(s).join('|'); if (key === this.key) return; this.key = key; const cv = this.cv, c = cv.getContext('2d'), W = cv.width, H = cv.height, u = W / 1024, f = (n, w = 700) => { c.font = `${w} ${n * u}px "Saira Extra Condensed", Saira, sans-serif`; };
    c.clearRect(0, 0, W, H); c.fillStyle = 'rgba(8,30,36,.62)'; c.fillRect(0, 0, W, H); c.strokeStyle = 'rgba(160,235,225,.7)'; c.lineWidth = 4 * u; c.strokeRect(6 * u, 6 * u, W - 12 * u, H - 12 * u);
    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; for (const [x, v, n, col] of [[170, s.a, s.us, OURS], [854, s.b, s.them, THEIRS]]) { c.fillStyle = col; f(170); c.fillText(v, x * u, 172 * u); f(44, 600); c.fillText(n, x * u, 226 * u, 300 * u); }
    c.fillStyle = '#f3efe2'; f(124); c.fillText(s.clock, W / 2, 148 * u); f(42, 600); c.fillText(s.line, W / 2, 212 * u, 360 * u); this.tex.needsUpdate = true;
  }
}
