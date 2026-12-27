/* What stands and floats in the arena of a team battle: supplies to fly through, the scoreboard in the sky, the masts round the
   edge, and the shields round the pilots. battle.js decides what they do; this file finds their places and draws them.
   The places are read off the city itself, so every device finds the same ones and none has to be sent. */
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
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

export class Arena {
  constructor(B, { c, r, top }) {
    this.B = B; this.c = c; this.r = r; this.top = top; this.root = new THREE.Group(); this.root.visible = false; B.G.scene.add(this.root); const small = this.small = !!B.touch;
    /* supplies: a metal pad, a ring that fills while it is empty, a column of light, and a sign */
    const n = PLAN.length, k = this.k = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1), cols = PLAN.map(p => C(KINDS[p].col)), tint = new THREE.InstancedBufferAttribute(new Float32Array(cols.flatMap(q => [q.r, q.g, q.b])), 3);
    this.pads = new THREE.InstancedMesh(new THREE.CylinderGeometry(2.5, 2.8, 0.18, 28).translate(0, 0.09, 0), haze(new THREE.MeshStandardMaterial({ color: '#2b3236', roughness: 0.45, metalness: 0.8 }), 'plain'), n); this.pads.receiveShadow = true;
    const inst = (g, uni, vs, fs) => { g.setAttribute('aK', k); g.setAttribute('aC', tint); const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, ...uni }, vertexShader: `attribute float aK; attribute vec3 aC; varying float vK; varying vec3 vC,vP; varying vec2 vU; void main(){ vK=aK; vC=aC; vU=uv; vP=position; ${vs} }`, fragmentShader: `varying float vK; varying vec3 vC,vP; varying vec2 vU; uniform float uTime; void main(){ ${fs} }` }), n); m.renderOrder = 7; m.frustumCulled = false; return m; };
    const put = 'gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);';
    this.rings = inst(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2).translate(0, 0.22, 0), {}, put, 'float d=length(vP.xz)/2.5, a=atan(vP.z,vP.x)/6.2832+.5, w=fwidth(d)*1.2+.01; float ring=smoothstep(.76,.76+w,d)*smoothstep(.92,.92-w,d)*(vK>=1.?1.:step(a,vK)*.45), dash=smoothstep(.5,.5+w,d)*smoothstep(.56,.56-w,d)*step(.5,fract(a*12.+uTime*.15)); float on=step(1.,vK); gl_FragColor=vec4(vC*(ring*1.7+on*(dash+.35*exp(-d*d*4.)*(1.2+.5*sin(uTime*3.)))),1.);');
    this.beams = inst(new THREE.CylinderGeometry(0.9, 1.5, 22, 14, 1, true).translate(0, 11, 0), {}, 'vec4 m=viewMatrix*instanceMatrix*vec4(position,1.); vU.x=abs(normalize((viewMatrix*instanceMatrix*vec4(normal,0.)).xyz).z); gl_Position=projectionMatrix*m;', 'float h=vU.y; gl_FragColor=vec4(vC*step(1.,vK)*pow(vU.x,1.5)*pow(1.-h,2.)*smoothstep(0.,.3,h)*(.4+.1*sin(h*40.-uTime*5.)),1.);');
    this.signs = PLAN.map(p => { const s = new THREE.Sprite(this.sign(p)); s.scale.set(3.6, 3.6, 1); s.renderOrder = 8; return s; });
    this.root.add(this.pads, this.rings, this.beams, ...this.signs);
    /* masts that hold the edge up, with a lamp strip each */
    const N = 16, pts = [[0, 0], [1.5, 0], [1.5, 1.2], [0.8, 2.2], [0.55, 24], [1.05, 25], [1.05, 28], [0.3, 30], [0, 30]].map(p => new THREE.Vector2(...p)), mast = new THREE.LatheGeometry(pts, 6).toNonIndexed(); mast.computeVertexNormals();
    this.masts = new THREE.InstancedMesh(mast, haze(new THREE.MeshStandardMaterial({ color: '#39434a', roughness: 0.5, metalness: 0.7 }), 'plain'), N); this.masts.castShadow = false;
    this.lamps = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.12, 1.12, 1.5, 6, 1, true).translate(0, 26.5, 0), new THREE.ShaderMaterial({ ...ADD, uniforms: { uTime: U.uTime, uNight: U.uNight }, vertexShader: 'varying float vA; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vA=atan(instanceMatrix[3].z,instanceMatrix[3].x)*9.; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'uniform float uTime,uNight; varying float vA; void main(){ gl_FragColor=vec4(vec3(1.,.42,.25)*(1.4+uNight*2.)*(.55+.45*sin(uTime*2.+vA)),1.); }' }), N); this.masts.frustumCulled = this.lamps.frustumCulled = false; this.root.add(this.masts, this.lamps); this.N = N;
    /* the scoreboard: four screens of light high over the middle */
    const cv = this.cv = document.createElement('canvas'); cv.width = small ? 512 : 1024; cv.height = cv.width / 4; this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const W = 60, H = 15, mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: this.tex }, uTime: U.uTime, uNight: U.uNight }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D t; uniform float uTime,uNight; varying vec2 vU; void main(){ vec4 q=texture2D(t,vU); float px=fwidth(vU.y)*60., s=mix(1.,.86+.14*sin(vU.y*377.),clamp(1.5-px*2.,0.,1.)), roll=.94+.06*sin(vU.y*7.-uTime*1.7); gl_FragColor=vec4(q.rgb*s*roll*mix(1.7,1.05,uNight),q.a); }' });
    this.board = new THREE.Group(); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(this.screen ||= new THREE.PlaneGeometry(W, H), mat), a = i * Math.PI / 2; m.position.set(Math.sin(a) * W / 2, 0, Math.cos(a) * W / 2); m.rotation.y = a; m.renderOrder = 6; this.board.add(m); } this.board.position.set(c.x, top - 34, c.z); this.root.add(this.board);
    /* shields: one shell for each pilot who can be in the arena */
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
  roof(x, z) { const h = cast(V(x, this.top, z), V(0, -1, 0), this.top + 20); return h ? this.top - h.t : SEA; }
  flat(x, z) { const h = this.roof(x, z); if (h < SEA + 2) return null; for (let i = 0; i < 8; i++) if (Math.abs(this.roof(x + Math.cos(i * 0.785) * 3, z + Math.sin(i * 0.785) * 3) - h) > 0.35) return null; return inside(x, h + 3.2, z, 2.4) || cast(V(x, h + 2, z), V(0, 1, 0), 45) ? null : h; }
  place() {
    if (this.spots) return; const { c, r } = this; this.spots = PLAN.map((kind, i) => {
      let at = null, best = -1; const mid = kind === 'power', a0 = (i * 60 + 20) * Math.PI / 180, x0 = c.x + (mid ? 0 : Math.cos(a0) * r * (i % 2 ? 0.66 : 0.42)), z0 = c.z + (mid ? 0 : Math.sin(a0) * r * (i % 2 ? 0.66 : 0.42));
      for (let k = 0; k < 150; k++) { const a = k * 2.39996, d = Math.sqrt(k) * 4.6, x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d, h = this.flat(x, z); if (h === null) continue; const s = (h > 6 && h < (mid ? 140 : 90) ? 60 + (mid ? h * 0.4 : 0) : 0) - d; if (!at || s > best) { best = s; at = V(x, h, z); } }
      at ||= V(x0, Math.max(this.roof(x0, z0), 0), z0); return { kind, at, p: at.clone().setY(at.y + 3.1), back: 0 };
    });
    this.spots.forEach((s, i) => { O.position.copy(s.at); O.rotation.set(0, 0, 0); O.scale.setScalar(1); O.updateMatrix(); for (const m of [this.pads, this.rings, this.beams]) m.setMatrixAt(i, O.matrix); });
    for (let i = 0; i < this.N; i++) { const a = i / this.N * 6.2832, x = c.x + Math.cos(a) * (r + 2.6), z = c.z + Math.sin(a) * (r + 2.6); O.position.set(x, Math.max(this.roof(x, z), SEA) - 0.3, z); O.rotation.set(0, -a, 0); O.updateMatrix(); this.masts.setMatrixAt(i, O.matrix); this.lamps.setMatrixAt(i, O.matrix); }
    for (const m of [this.pads, this.rings, this.beams, this.masts, this.lamps]) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
  }
  /* now: this device's clock. off: nothing to fetch yet */
  reset(now, lead) { this.place(); for (const s of this.spots) s.back = s.kind === 'power' ? now + lead + 25 : 0; }
  ready(i, now) { return this.spots[i].back <= now; }
  take(i, now) { this.spots[i].back = now + KINDS[this.spots[i].kind].back; }
  /* the nearest supply of these kinds that is there */
  near(p, kinds, far, now) { let b = null, L = far; for (const s of this.spots || []) if (kinds.includes(s.kind) && s.back <= now) { const d = s.p.distanceTo(p); if (d < L) { L = d; b = s; } } return b; }

  /* ---------- every frame ---------- */
  show(now, t, cam) {
    if (!this.spots) return; let dirty = false; this.spots.forEach((s, i) => { const full = KINDS[s.kind].back, k = s.back <= now ? 1 : clamp(1 - (s.back - now) / full, 0, 0.999); if (Math.abs(this.k.array[i] - k) > 0.004 || k === 1 && this.k.array[i] !== 1) { this.k.array[i] = k; dirty = true; } const g = this.signs[i]; g.visible = k === 1; g.position.copy(s.p); g.position.y += Math.sin(t * 1.8 + i) * 0.22; const d = g.position.distanceTo(cam); g.scale.setScalar(clamp(d * 0.05, 3, 6)); g.material.opacity = clamp((d - 2) / 5) * clamp((210 - d) / 60, 0.25, 1); }); if (dirty) this.k.needsUpdate = true;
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
