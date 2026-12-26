/* People on the pavements. Up to a few hundred live around the player and are moved on as they fly. Each one is a small
   character with moving arms and legs; the bending is done by the graphics card, the thinking here. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { haze } from './sky.js';
import { loft, clamp, lerp, damp } from './util.js';
import { collide, inside, surface, P } from './city.js';
import { sfx } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = () => Math.random() - 0.5, pick = a => a[Math.random() * a.length | 0], UP = V(0, 1, 0);
const SKIN = ['#f0c8a8', '#e0ac86', '#c68a5f', '#9c6540', '#6f4630', '#4c2f22'], HAIR = ['#17120f', '#2b1d14', '#4a3220', '#7a5a34', '#b08a4e', '#8a8a88', '#5a2a1c'], TOP = ['#e8e4da', '#1f2a3a', '#7d2f34', '#355c4b', '#c7863a', '#4b5f86', '#26272b', '#b9b2a4', '#8a4f6d', '#d3c04e', '#5c7f8f', '#a33d2c'], LEG = ['#22283a', '#1a1b1f', '#3a4b66', '#5b5346', '#8b8069', '#2f3b34', '#6a6f78'];
export const LIGHT = { t: 0, go: ax => { const c = (LIGHT.t + (ax ? 13 : 0)) % 26; return c < 11; } }; // both road directions share one clock

function body(fine, low) {
  const out = [], n = fine ? [14, 8] : low ? [4, 1] : [6, 3], add = (g, part, mat) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); const c = g.attributes.position.count; g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(c * 2).map((_, i) => i % 2 ? mat : part), 2)); out.push(g); };
  const L = (rows, part, mat, x = 0, z = 0, p = 2.2) => add(loft(rows.map(([y, w, f, b, dx = 0, dz = 0]) => ({ y, w, f, b: b ?? f, x: dx, z: dz + z, p })), { nu: n[0], nv: low ? Math.max(1, Math.round(rows.length * 0.5)) : Math.max(n[1], rows.length * (fine ? 2 : 1)), caps: !low }).translate(x, 0, 0), part, mat);
  // torso, neck, head
  L([[0.86, 0.15, 0.1], [0.94, 0.165, 0.115], [1.06, 0.145, 0.1], [1.25, 0.175, 0.115], [1.38, 0.185, 0.105], [1.45, 0.12, 0.08], [1.48, 0.055, 0.055]], 0, 1, 0, 0, 2.6); L([[1.44, 0.052, 0.052], [1.56, 0.05, 0.055]], 0, 0);
  L([[1.52, 0.035, 0.05, 0.03, 0, 0.02], [1.555, 0.058, 0.078, 0.06, 0, 0.012], [1.62, 0.073, 0.09, 0.085], [1.69, 0.077, 0.088, 0.095], [1.745, 0.06, 0.066, 0.075], [1.775, 0.018, 0.02, 0.02]], 0, 0);
  L([[1.6, 0.074, -0.02, 0.098], [1.66, 0.084, 0.01, 0.106], [1.7, 0.087, 0.088, 0.108], [1.755, 0.07, 0.078, 0.086], [1.79, 0.02, 0.024, 0.024]], 0, 3); // short hair
  L([[1.36, 0.07, 0.0, 0.1], [1.5, 0.088, 0.0, 0.112], [1.66, 0.086, 0.0, 0.108]], 0, 6, 0, -0.012); // long hair, only on some
  if (fine) { add(new THREE.ConeGeometry(0.014, 0.036, 5).rotateX(1.9).translate(0, 1.635, 0.096), 0, 0); for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.0105, 8, 6).translate(s * 0.03, 1.662, 0.079), 0, 4); add(new THREE.BoxGeometry(0.03, 0.006, 0.01).translate(s * 0.031, 1.683, 0.083), 0, 3); add(new THREE.SphereGeometry(0.016, 6, 5).scale(0.5, 1.2, 1).translate(s * 0.077, 1.645, 0), 0, 0); } add(new THREE.BoxGeometry(0.036, 0.006, 0.008).translate(0, 1.595, 0.083), 0, 5); }
  add(new THREE.BoxGeometry(0.27, 0.36, 0.13).translate(0, 1.22, -0.17), 0, 7); // backpack, only on some
  for (const [s, a, b] of [[-1, 1, 2], [1, 3, 4]]) {
    L([[0.5, 0.056, 0.062], [0.7, 0.07, 0.078], [0.88, 0.085, 0.092]], a, 2, s * 0.085); L([[0.07, 0.042, 0.045], [0.3, 0.056, 0.058, 0.064], [0.5, 0.058, 0.062]], b, 2, s * 0.085);
    L([[0.0, 0.044, 0.17, 0.07], [0.045, 0.046, 0.16, 0.07], [0.085, 0.04, 0.05, 0.06]], b, 4, s * 0.085, 0.01, 3);
    const A = a + 4, B = b + 4, x = s * 0.225; L([[1.13, 0.04, 0.042], [1.28, 0.047, 0.05], [1.4, 0.056, 0.058], [1.44, 0.03, 0.035]], A, 1, x); L([[0.9, 0.03, 0.032], [1.0, 0.037, 0.038], [1.14, 0.041, 0.042]], B, 8, x); L([[0.79, 0.016, 0.03], [0.84, 0.02, 0.04], [0.9, 0.024, 0.032]], B, 0, x);
  }
  add(new THREE.BoxGeometry(0.075, 0.15, 0.012).translate(0.225, 0.8, 0.045), 8, 9); // a phone, held up to film
  return mergeGeometries(out);
}
const material = () => haze(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'people', sh => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', /* glsl */`#include <common>
    attribute vec2 aK; attribute vec4 aPose,aTop,aLeg,aWho; varying vec3 vCol; varying vec3 vLoc; varying float vMat;
    vec2 rot(vec2 p,float a){ float s=sin(a),c=cos(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }
    void bone(inout vec3 p,inout vec3 n,float y,float x,float ax,float az){ p-=vec3(x,y,0.); p.yz=rot(p.yz,ax); n.yz=rot(n.yz,ax); p.xy=rot(p.xy,az); n.xy=rot(n.xy,az); p+=vec3(x,y,0.); }
    void act(inout vec3 p,inout vec3 n){
      float k=aK.x, g=aPose.y, run=smoothstep(1.,2.,g), G=min(g,1.), limp=aPose.w, up=max(aPose.z,0.), low=max(-aPose.z,0.);
      if(k>.5&&k<4.5){ float s=k<2.5?-1.:1., f=aPose.x+(s>0.?0.:3.14159); float hip=-sin(f)*mix(.44,.85,run)*G-.12*run*G, kn=(.08+max(cos(f),0.)*mix(.95,1.75,run))*G;
        hip+=-1.55*low+limp*(s>0.?-.5:.25)*(.6+aWho.x); kn+=2.0*low+limp*(s>0.?.9:.35);
        if(mod(k,2.)<.5) bone(p,n,.5,s*.085,kn,0.); bone(p,n,.9,s*.085,hip,s*.05*limp*4.); }
      if(k>4.5){ float s=k<6.5?-1.:1., f=aPose.x+(s>0.?3.14159:0.); float sh=-sin(f)*mix(.42,.8,run)*G, el=-mix(.18,1.5,run*G)-.1*G, out_=s*.07;
        float film=aWho.w*step(0.,s); sh=mix(sh,-1.25,film); el=mix(el,-1.0,film);
        sh=mix(sh,-2.75+.25*sin(aPose.x*2.+s),up); el=mix(el,-.45,up); out_=mix(out_,s*.35,up); sh=mix(sh,-2.3,low); el=mix(el,-1.9,low);
        sh+=limp*(s>0.?-1.7:.5); el+=limp*-.5; out_+=limp*s*.8;
        if(mod(k,2.)<.5) bone(p,n,1.14,s*.225,el,0.); bone(p,n,1.42,s*.205,sh,out_); }
      if(k<.5||k>4.5){ float lean=.16*run*G+.55*low; bone(p,n,.9,0.,lean,sin(aPose.x)*.03*G); }
      p.y+=abs(cos(aPose.x))*.04*G-.40*low;
      float w=aWho.y; p.x*=w; p.z*=mix(1.,w,.6); }`)
    .replace('#include <beginnormal_vertex>', `float mt=aK.y; vec3 objectNormal=normal, pp=position; act(pp,objectNormal);
      if((mt>5.5&&mt<6.5&&aLeg.w<.5)||(mt>6.5&&mt<7.5&&aWho.z<.5)||(mt>8.5&&aWho.w<.5)) pp=vec3(0.,-9.,0.);`)
    .replace('#include <begin_vertex>', `vec3 transformed=pp; vMat=mt; vLoc=position; float sk=floor(aTop.w), hr=fract(aTop.w)*10.;
      vec3 skin=sk<.5?vec3(.86,.57,.40):sk<1.5?vec3(.74,.41,.24):sk<2.5?vec3(.56,.25,.115):sk<3.5?vec3(.33,.13,.05):sk<4.5?vec3(.16,.062,.03):vec3(.075,.03,.016);
      vec3 hair=hr<1.?vec3(.008,.006,.005):hr<2.?vec3(.024,.012,.007):hr<3.?vec3(.07,.032,.014):hr<4.?vec3(.19,.10,.034):hr<5.?vec3(.43,.25,.08):hr<6.?vec3(.26):vec3(.10,.023,.011);
      float sleeve=step(.5,fract(aWho.x*7.3)); vCol=mt<.5?skin:mt<1.5?aTop.rgb:mt<2.5?aLeg.rgb:mt<3.5?hair:mt<4.5?vec3(.022):mt<5.5?skin*vec3(.55,.33,.3):mt<6.5?hair:mt<7.5?aLeg.rgb*.5+.02:mt<8.5?mix(skin,aTop.rgb,sleeve):vec3(.01);`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol,vLoc; varying float vMat;')
    .replace('#include <color_fragment>', 'diffuseColor.rgb=vCol*(vMat>.5&&vMat<2.5?.82+.36*vnoise(vLoc.xy*vec2(26.,9.)+vCol.xy*90.):1.); if(vMat>.5&&vMat<1.5) diffuseColor.rgb*=1.-.45*(1.-smoothstep(.905,.93,vLoc.y));');
});

export class People {
  constructor(scene, fx) {
    this.fx = fx; this.N = 240; this.list = []; this.down = 0; this.fear = 0; this.scene = scene; const mat = material();
    this.sets = [[body(true), 90], [body(false), this.N], [body(false, true), this.N]].map(([g, n]) => { const at = k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }, a = { pose: at('aPose'), top: at('aTop'), leg: at('aLeg'), who: at('aWho') }, m = new THREE.InstancedMesh(g, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; scene.add(m); return { m, a, n }; });
    // a soft dark patch under each person and car near the camera
    this.blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; void main(){ float d=length(vU); gl_FragColor=vec4(0.,0.,0.,.55*smoothstep(1.,.1,d)); }' }), 420); this.blob.frustumCulled = false; this.blob.renderOrder = 2; this.blob.count = 0; scene.add(this.blob);
    this.o = new THREE.Object3D(); this.c = new THREE.Color();
  }
  clear() { this.list = []; this.down = 0; this.fear = 0; this.draw(V(0, 1e5, 0)); }
  make(x, z, ax, dir) {
    const c = s => { this.c.set(s); return [this.c.r, this.c.g, this.c.b]; }, fem = Math.random() < 0.5;
    return { p: V(x, 0, z), v: V(), yaw: ax ? (dir > 0 ? 0 : Math.PI) : dir * Math.PI / 2, ax, dir, side: ax ? x : z, st: 'walk', t: 0, ph: Math.random() * 6, g: 1, arm: 0, limp: 0, hp: 100, slow: 1.05 + Math.random() * 0.55, h: (fem ? 0.93 : 1) * (0.95 + Math.random() * 0.1), top: [...c(pick(TOP)), (Math.random() * SKIN.length | 0) + (Math.random() * HAIR.length | 0) * 0.1 + 0.05], leg: [...c(pick(LEG)), fem && Math.random() < 0.75 ? 1 : 0], w: 0.9 + Math.random() * 0.24, bag: Math.random() < 0.22 ? 1 : 0, id: Math.random(), film: 0, q: new THREE.Quaternion(), wait: 0 };
  }
  /* A free spot on a pavement, `far` metres away or more unless the street is being filled for the first time. */
  spot(c, near, far) {
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * 6.283, r = near + (far - near) * Math.sqrt(Math.random()), ax = Math.random() < 0.5 ? 1 : 0, off = (Math.random() < 0.5 ? 11.3 : -11.3) + R() * 2.2, x0 = c.x + Math.cos(a) * r, z0 = c.z + Math.sin(a) * r, line = v => (Math.floor(v / P) + 0.5) * P + off, x = ax ? line(x0) : x0, z = ax ? z0 : line(z0);
      if (Math.hypot(x, z) > 1430 || surface(x, z) !== 0 || surface(x + 14, z) !== 0 || surface(x, z + 14) !== 0 || surface(x, z + 45) !== 0 || inside(x, 1, z, 0.5)) continue; return this.make(x, z, ax, Math.random() < 0.5 ? 1 : -1);
    } return null;
  }
  scare(p, r, k = 1) { for (const o of this.list) if (o.st !== 'air' && o.st !== 'down') { const d = Math.hypot(o.p.x - p.x, o.p.z - p.z); if (d < r) { if (o.st !== 'flee' && Math.random() < 0.05) sfx.scream(o.p.distanceTo(this.cam)); const cower = o.st !== 'flee' && Math.random() < 0.16; o.st = cower ? 'cower' : 'flee'; o.t = (5 + Math.random() * 8) * k; o.from = p.clone(); o.film = 0; } } }
  /* first person a ray meets */
  ray(o, d, max, pad = 0) { let best = null; if (o.y > 90 && d.y > -0.05) return null; for (const x of this.list) { const y = x.st === 'down' ? 0.25 : 0.95, ox = x.p.x - o.x, oy = x.p.y + y - o.y, oz = x.p.z - o.z, t = ox * d.x + oy * d.y + oz * d.z; if (t < 0 || t > max || best && t > best.t) continue; const ex = ox - d.x * t, ey = oy - d.y * t, ez = oz - d.z * t; if (ex * ex + ez * ez < (0.34 + pad) ** 2 && Math.abs(ey) < (x.st === 'down' ? 0.35 : 0.85) + pad) best = { t, x }; } return best; }
  hurt(o, dmg, push) {
    const was = o.hp; o.hp -= dmg; o.film = 0; o.v.copy(push); o.v.y = Math.max(o.v.y, 1.6); o.st = 'air'; o.t = 0; o.spin = V(push.z, 0, -push.x).normalize().multiplyScalar(2 + Math.min(9, push.length() * 0.7)); o.q.setFromAxisAngle(UP, o.yaw); o.air = true; if (Math.random() < 0.5) sfx.scream(o.p.distanceTo(this.cam)); if (was > 0) this.onHurt?.(o, o.hp <= 0);
  }
  blast(p, rad, dmg, force = 14) { let n = 0; for (const o of this.list) { const d = V(o.p.x - p.x, o.p.y + 0.9 - p.y, o.p.z - p.z), L = d.length(); if (L < rad) { const k = 1 - L / rad; d.y += rad * 0.25; this.hurt(o, dmg * (0.35 + k), d.normalize().multiplyScalar(force * (0.35 + k))); n++; } } this.scare(p, rad * 5 + 25); return n; }

  update(dt, cam, me, fear) {
    this.cam = cam; const L = this.list, high = cam.y - Math.max(0, surface(cam.x, cam.z)) > 330; if (high && !L.length) return; const c = me.p, first = !L.length;
    if (!high) { let n = first ? this.N : 5; while (L.length < this.N && n-- > 0) { const o = this.spot(c, first ? 6 : 95, 175); if (o) L.push(o); } }
    const mv = me.v.length(), heroNear = me.p.y < 30; let panic = 0;
    for (let i = L.length; i--;) {
      const o = L[i], dx = c.x - o.p.x, dz = c.z - o.p.z, D = Math.hypot(dx, dz); o.t -= dt;
      if (D > 200 || high && D > 60 || (o.st === 'down' && o.hp <= 0 && o.t < -24 && D > 25)) { L.splice(i, 1); continue; }
      // the suit runs into someone
      if (D < 0.95 && Math.abs(me.p.y - 1 - o.p.y) < 1.8 && o.st !== 'air' && (mv > 5 || me.hero === 2 && me.ht < 0.1) && o.st !== 'down') { this.hurt(o, mv * 5, me.v.clone().multiplyScalar(0.6).add(V(R(), 2, R()))); continue; }
      let want = 0, yaw = o.yaw, run = 0, arm = 0, limp = 0;
      if (o.st === 'air') {
        o.v.y -= 9.81 * dt; o.p.addScaledVector(o.v, dt); const w = o.spin.length(); if (w > 0.01) o.q.premultiply(Q.setFromAxisAngle(A.copy(o.spin).divideScalar(w), w * dt)); limp = 1; const s = B.set(o.p.x, o.p.y + 0.35, o.p.z), n = collide(s, 0.33, N);
        if (n) { o.p.set(s.x, s.y - 0.35, s.z); const k = o.v.dot(n); if (k < 0) { o.v.addScaledVector(n, -1.25 * k); if (k < -11) o.hp += k * 3; } if (n.y > 0.5) { o.v.multiplyScalar(Math.exp(-7 * dt)); o.spin.multiplyScalar(Math.exp(-14 * dt)); A.set(0, 1, 0).applyQuaternion(o.q); if (o.v.lengthSq() < 1.2 && o.t < -0.5) { o.st = 'down'; o.t = 3.5 + Math.random() * 3; if (o.hp <= 0) { this.down++; o.t = 0; } A.y = 0; if (A.lengthSq() < 0.01) A.set(1, 0, 0); o.lie = Math.atan2(A.x, A.z); o.face = Math.random() < 0.5 ? 1 : -1; } } }
      } else if (o.st === 'down') {
        limp = o.hp > 0 && o.t < 1.2 ? clamp(o.t / 1.2) : 1; Q.setFromEuler(E.set(o.face * Math.PI / 2 * (o.hp > 0 ? clamp(o.t / 1.2 + 0.15) : 1), o.lie, 0, 'YXZ')); o.q.slerp(Q, damp(9, dt)); if (o.hp > 0 && o.t <= 0) { o.st = 'flee'; o.t = 14; o.from = c.clone(); o.hurt = true; o.yaw = o.lie; }
      } else {
        if (o.st === 'flee') {
          panic++; const f = o.from; run = o.hurt ? 1 : 2; want = o.hurt ? 1.3 : 3.6 + o.slow; yaw = Math.atan2(o.p.x - f.x, o.p.z - f.z) + Math.sin(o.id * 40 + o.t * 0.7) * 0.5; arm = o.id > 0.62 && !o.hurt ? 1 : 0; if (o.t <= 0) { o.st = 'back'; }
        } else if (o.st === 'cower') { arm = -1; if (o.t <= 0) o.st = 'flee', o.t = 6; panic++; }
        else if (o.st === 'back') { const line = v => Math.floor(v / P) * P + P / 2, lx = line(o.p.x), lz = line(o.p.z), ex = o.p.x - lx, ez = o.p.z - lz; o.ax = Math.abs(ex) < Math.abs(ez) ? 1 : 0; const t = 11.3 + (o.id - 0.5) * 2.2, k = o.ax ? ex : ez; o.side = (o.ax ? lx : lz) + (k < 0 ? -t : t); const gap = o.side - (o.ax ? o.p.x : o.p.z); run = 1; want = o.slow; yaw = o.ax ? Math.atan2(gap, 0.4 * o.dir) : Math.atan2(0.4 * o.dir, gap); if (Math.abs(gap) < 0.4) o.st = 'walk'; }
        else { // walking along the pavement; at a kerb, wait for the cars to be stopped, and at a corner sometimes turn
          const s = o.ax ? o.p.z : o.p.x, cell = Math.floor(s / P) * P + P / 2, rel = (s - cell) * o.dir; want = o.slow; run = 1; yaw = o.ax ? (o.dir > 0 ? 0 : Math.PI) : o.dir * Math.PI / 2;
          if (rel > -9.9 && rel < -9.3 && LIGHT.go(o.ax ? 0 : 1)) { want = 0; run = 0; }
          if (rel > -11.6 && rel < -11 && o.turn !== cell) { o.turn = cell; if (Math.random() < 0.4) { const old = o.ax ? o.p.z : o.p.x; o.ax = 1 - o.ax; o.side = old; const lc = Math.floor((o.ax ? o.p.z : o.p.x) / P) * P + P / 2; o.dir = (o.ax ? o.p.z : o.p.x) > lc ? 1 : -1; } }
          const drift = o.side - (o.ax ? o.p.x : o.p.z); if (Math.abs(drift) > 0.05 && want) yaw += clamp(drift, -1, 1) * 0.5 * (o.ax ? o.dir : -o.dir);
          if (heroNear && D < 26 && mv < 14) { if (o.look === undefined) o.look = Math.random(); if (o.look < 0.55) { want = 0; run = 0; yaw = Math.atan2(dx, dz); o.film = lerp(o.film, o.look < 0.3 ? 1 : 0, damp(5, dt)); if (o.look > 0.45) arm = 0.9; } } else { o.film *= Math.exp(-5 * dt); if (D > 40) o.look = undefined; }
          if (surface(o.p.x + Math.sin(yaw) * 3, o.p.z + Math.cos(yaw) * 3) !== 0) { o.dir *= -1; }
        }
        let d = (yaw - o.yaw) % 6.283; if (d > Math.PI) d -= 6.283; if (d < -Math.PI) d += 6.283; o.yaw += d * damp(o.st === 'flee' ? 7 : 5, dt); o.sp = lerp(o.sp ?? want, want, damp(5, dt));
        if (o.sp > 0.02) { const nx = o.p.x + Math.sin(o.yaw) * o.sp * dt, nz = o.p.z + Math.cos(o.yaw) * o.sp * dt; B.set(nx, 0.9, nz); if (o.st === 'walk' && !o.near) { o.p.x = nx; o.p.z = nz; } else { collide(B, 0.38, N); o.p.x = B.x; o.p.z = B.z; } o.near = o.st !== 'walk'; if (o.st === 'flee' && surface(o.p.x + Math.sin(o.yaw) * 2, o.p.z + Math.cos(o.yaw) * 2) !== 0) o.from.set(o.p.x + Math.sin(o.yaw) * 20, 0, o.p.z + Math.cos(o.yaw) * 20); }
        o.p.y = 0; if (o.st === 'flee' && inside(o.p.x, 0.9, o.p.z, 0.05)) o.st = 'back';
      }
      const g = o.sp > 0.1 && o.st !== 'air' && o.st !== 'down' ? run * clamp(o.sp / (run > 1 ? 3 : 0.9)) : 0; o.g = lerp(o.g, g, damp(8, dt)); o.ph += (o.sp || 0) * dt * 6.283 / (1.42 + 0.95 * clamp(o.g - 1)) / o.h; o.arm = lerp(o.arm, arm, damp(7, dt)); o.limp = lerp(o.limp, limp, damp(limp ? 9 : 4, dt));
    }
    this.fear = lerp(this.fear, clamp(panic / 45), damp(1.5, dt)); this.draw(cam, me);
  }
  draw(cam, me) {
    const n = [0, 0, 0], fw = me?.look, o = this.o; let b = 0; const top = Math.min(1, 1);
    for (const x of this.list) {
      const d = x.p.distanceTo(cam), k = d < 34 && n[0] < 90 ? 0 : d < 85 ? 1 : 2; if (fw && d > 25 && (x.p.x - cam.x) * fw.x + (x.p.y - cam.y) * fw.y + (x.p.z - cam.z) * fw.z < 0.3 * d) continue; const s = this.sets[k], i = n[k]++; if (i >= s.n) { n[k]--; continue; }
      const lying = x.st === 'air' || x.st === 'down'; o.position.copy(x.p); if (lying) { A.set(0, 0.95, 0).applyQuaternion(x.q); o.position.y += (x.st === 'air' ? 0.55 : 0.16); o.position.addScaledVector(A, -1); if (x.st === 'down' && x.hp > 0) o.position.y = lerp(o.position.y, 0, clamp(1 - x.t / 1.2)); o.quaternion.copy(x.q); } else o.rotation.set(0, x.yaw, 0);
      o.scale.setScalar(x.h * top); o.updateMatrix(); o.matrix.toArray(s.m.instanceMatrix.array, i * 16);
      const z = i * 4, { pose, top: t, leg, who } = s.a; pose.array[z] = x.ph % 6283.185; pose.array[z + 1] = x.g; pose.array[z + 2] = x.arm; pose.array[z + 3] = x.limp; t.array.set(x.top, z); leg.array.set(x.leg, z); who.array[z] = x.id; who.array[z + 1] = x.w; who.array[z + 2] = x.bag; who.array[z + 3] = x.film;
      if (d < 90 && b < 300 && !(x.st === 'air' && x.p.y > 2)) { o.position.set(x.p.x, 0.03, x.p.z); o.rotation.set(0, lying ? x.lie || 0 : x.yaw, 0); o.scale.set(lying ? 0.55 : 0.42, 1, lying ? 1.05 : 0.42); o.updateMatrix(); this.blob.setMatrixAt(b++, o.matrix); }
    }
    this.sets.forEach((s, k) => { s.m.count = n[k]; if (n[k]) { s.m.instanceMatrix.needsUpdate = true; for (const q in s.a) s.a[q].needsUpdate = true; } }); this.b = b;
  }
  shade(x, z, yaw, w, l) { if (this.b >= 420) return; const o = this.o; o.position.set(x, 0.035, z); o.rotation.set(0, yaw, 0); o.scale.set(w, 1, l); o.updateMatrix(); this.blob.setMatrixAt(this.b++, o.matrix); }
  done() { this.blob.count = this.b || 0; this.blob.instanceMatrix.needsUpdate = true; }
}
const Q = new THREE.Quaternion(), A = V(), B = V(), N = V(), E = new THREE.Euler();
/* For other parts that need a crowd of their own. */
export const crowdBody = () => body(false), crowdMaterial = people => people.sets[0].m.material;
