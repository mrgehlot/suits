/* Traffic: cars keep to their lanes, queue behind each other, stop at red lights, and can be thrown about and burnt out. */
import * as THREE from 'three';
import { WEAK } from './weak.js';
import { car, CUTS } from './cars.js';
import { Parked } from './parked.js';
import { india } from './cars-india.js';
import { CITY, MAP } from './place.js';
import { haze } from './sky.js';
import { rng, clamp, damp, lerp } from './util.js';
import { bridged, collide, height, hill, lie, ny, P, SEA, street } from './city.js';
import { LIGHT } from './people.js';
import { deckways, rise } from './deckways.js';
import { sfx } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = () => Math.random() - 0.5, UP = V(0, 1, 0), N = V(), Q = new THREE.Quaternion(), A = V(), D = V();
const SPOT = {}, TILT = new THREE.Euler(0, 0, 0, 'YXZ');
export class Traffic {
  constructor(scene, city, fx) {
    this.fx = fx; this.sight = city.sight; const r = rng(91); this.max = 760;
    const mat = haze(new THREE.MeshStandardMaterial({ roughness: 0.24, metalness: 0.30 }), 'cars', sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind,aS; attribute vec3 aD; varying float vK,vS,vRun; varying vec3 vP,vD;').replace('#include <begin_vertex>', `vec3 transformed=position; vK=kind; vS=max(aS,0.); vRun=step(-.5,aS); vP=position; vD=aD;
        if(aS>1.5&&kind>7.5) transformed=vec3(0.,.4,0.); else if(aS>1.5){ transformed+=(vec3(fract(sin(dot(position,vec3(12.9,78.2,37.7)))*4375.),fract(sin(dot(position,vec3(39.3,11.1,83.1)))*2375.),fract(sin(dot(position,vec3(73.1,52.2,9.7)))*1375.))-.5)*vec3(.16,.2,.2); transformed.y*=mix(1.,.8,step(.95,position.y)); }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK,vS,vRun; varying vec3 vP,vD;').replace('#include <color_fragment>', `#include <color_fragment>
        float fine_=1.-smoothstep(25.,60.,length(cameraPosition-vHazeW));
        if(vK>5.5){ if(vK<6.5) diffuseColor.rgb=vec3(.68,.36,.012); else if(vK<7.5) diffuseColor.rgb=vec3(.60,.55,.44); else if(vK<8.5) diffuseColor.rgb*=.9; else if(vK<9.5) diffuseColor.rgb=vec3(.19,.085,.045); else if(vK<10.5) diffuseColor.rgb=vec3(.022,.024,.032); else diffuseColor.rgb=mix(vec3(.45,.05,.09),diffuseColor.gbr,.5); }
        else if(vK>4.5){ diffuseColor.rgb=vec3(.40); if(vP.y<.80&&abs(vP.x)>.80){ float c=vP.z>0.?(vD.x>1.5?1.72:1.43):(vD.x>1.5?-1.62:-1.41); vec2 q=vec2(vP.z-c,vP.y-.35); float a=atan(q.y,q.x)*.7958, l=length(q); diffuseColor.rgb*=mix(.62,(.14+.86*step(.24,abs(fract(a)-.5)*step(.06,l)+step(l,.06)+step(.205,l)))*.95,fine_); } }
        else if(vK>3.5) diffuseColor.rgb=vec3(.016); else if(vK>1.5) diffuseColor.rgb=vK>2.5?vec3(.25,.01,.01):vec3(.75); else if(vK>.5) diffuseColor.rgb=vec3(.012,.015,.018);
        else { float w=fwidth(vP.z), side_=step(.62,abs(vP.x))*step(.33,vP.y); float seam=(thin(vP.z-vD.x,.014,w)+thin(vP.z-vD.y,.014,w)+thin(vP.z-vD.z,.014,w))*side_; diffuseColor.rgb*=1.-.75*min(seam,1.)*fine_; diffuseColor.rgb*=.55+.45*smoothstep(.2,.55,vP.y); }
        if(vS>1.5) diffuseColor.rgb=mix(vec3(.014),vec3(.09,.045,.02),step(.55,fbm(vP.xz*3.+vP.y*2.)));`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vS>1.5||vK>3.5&&vK<4.5?.9:vK>.5&&vK<1.5?.05:vK>10.5?.62:vK>9.5&&vK<10.5?.92:vK>7.5?.92:vK>5.5?.5:vK>4.5?.35:roughness;')
        .replace('#include <emissivemap_fragment>', 'if(vS<1.5){ if(vK>2.5&&vK<3.5) totalEmissiveRadiance+=vec3(1.,.05,.02)*(vRun*mix(.12,3.,uNight)+vS*3.); else if(vK>1.5&&vK<2.5) totalEmissiveRadiance+=vec3(1.,.9,.72)*vRun*mix(.45,6.,uNight); } if(vP.y<4.) totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.68,.40)*(.08+.26*max(normalize((vec4(normal,0.)*viewMatrix).xyz).y,0.))*uNight;');
    });
    const IN = CITY?.india && india(MAP), TYPES = this.types = IN ? IN.types : CUTS.map((cut, i) => ({ make: f => car(i, f), cut, l: 2.35, w: 1.1, hp: 60 })); // what drives here: shape, where doors end, half length and width, how much it takes
    const dressed = (g, i) => { g.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(Array.from({ length: g.attributes.position.count }, () => TYPES[i].cut).flat()), 3)); return g; };
    const geos = TYPES.map((t, i) => [dressed(t.make(true), i), dressed(t.make(false), i)]), set = () => { const g = new THREE.Group(); scene.add(g); return g; };
    const many = (own, geo) => { const g = new THREE.BufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1)); const m = new THREE.InstancedMesh(g, mat, this.max); m.setColorAt(0, new THREE.Color()); for (const a of [m.instanceMatrix, m.instanceColor, g.attributes.aS]) a.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; own.add(m); return m; };
    this.m = set(); this.far = set(); this.sets = geos.map(([near, low]) => [many(this.m, near), many(this.far, low)]); this.loose = { cars: [], a: 0, b: 1 };
    const pal = ['#c4c6c5', '#15181b', '#5d6469', '#7c2320', '#1f3b5c', '#a9adaf', '#23352e', '#d2d2cc', '#3a3e42', '#8a8478', '#0f2338', '#b9bbbb'].map(c => new THREE.Color(c)), taxi = new THREE.Color('#d99a06'), white = new THREE.Color('#cfd1cf');
    const pick = IN ? IN.pick : q => { const a = q(); return a < 0.56 ? 0 : a < 0.93 ? 1 : 2; }, paint = IN ? IN.paint : (q, i) => i === 2 ? white : i === 0 && q() < (ny ? 0.3 : 0.12) ? taxi : pal[q() * pal.length | 0];
    const still = geos.map(l => l.map(geo => { const g = new THREE.BufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(-1), 1)); return g; }));
    this.parked = new Parked(this.sight, still, mat, paint, pick);
    // lanes: every stretch of road, both ways, one lane each, with parked cars beside it
    this.lanes = []; this.cars = [];
    const dry = (x, z) => bridged(x, z) || street(x, z) && height(x, z) === 0;
    if (ny) { this.lanes = [...this.parked.lanes, ...deckways()]; for (const l of this.lanes) { l.up = l.z0 < ny.hillEnd ? ny.hillEnd : -1e9; } } else for (const ax of [0, 1]) for (let i = -44; i < 44; i++) { const line = (i + 0.5) * P, ok = s => ax ? dry(line, s) : dry(s, line); for (let a = -5000, b; a < 4000; a = b + 10) { b = a; if (!ok(a)) continue; while (ok(b + 10)) b += 10; if (b - a < 150) continue; for (const dir of [1, -1]) for (const off of [2.9]) this.lanes.push({ ax, x: line + off * dir * (ax ? -1 : 1), a, b, dir, cars: [] }); } }
    const total = this.lanes.reduce((s, l) => s + l.b - l.a, 0), n = total / ((IN ? IN.dense : ny ? 80 : 200) * (WEAK ? 1.8 : 1)) | 0;
    for (const l of this.lanes) { const k = Math.round((l.b - l.a) / total * n); for (let i = 0; i < k; i++) { const c = { l, s: (i + 0.2 + r() * 0.6) / k * (l.b - l.a), v: 9, top: 8.5 + r() * 6, style: 0, col: null, hp: 60, st: 0, y0: 0, p: V(), q: new THREE.Quaternion(), w: V(), vel: V(), t: 0, stop: 0, brake: 0, yaw: l.ax ? (l.dir > 0 ? 0 : Math.PI) : l.dir * Math.PI / 2 }; const at = l.path ? ny.place(l, c.s, SPOT) : c.p; c.style = pick(r, at.x, at.z); c.col = paint(r, c.style); c.hp = TYPES[c.style].hp; c.aside = IN ? (r() - 0.5) * IN.side(c.style) : 0; if (TYPES[c.style].l > 4) c.top = 8 + r() * 2; l.cars.push(c); this.cars.push(c); } l.cars.sort((a, b) => a.s - b.s); }
    this.o = new THREE.Object3D();
  }
  place(c) { const l = c.l; if (l.path) { ny.place(l, c.s, SPOT); const e = c.aside || 0; c.p.set(SPOT.x + Math.cos(SPOT.yaw) * e, 0, SPOT.z - Math.sin(SPOT.yaw) * e); c.yaw = SPOT.yaw; c.p.y = c.y0 = l.ys ? rise(l, c.s, SPOT).y : SPOT.z < l.up ? hill(c.p.x, c.p.z) : 0; c.up = l.ys ? SPOT.up : 0; return; } const w = l.dir > 0 ? l.a + c.s : l.b - c.s; c.p.set(l.ax ? l.x : w, 0, l.ax ? w : l.x); }
  reset() { for (const c of this.cars) { c.hp = this.types[c.style].hp; c.st = 0; c.stop = 0; } }
  *all() { yield* this.seen || []; yield* this.parked.by; }
  /* A parked car joins the traffic, to be thrown about like the rest. */
  wake(q) { this.parked.free(q); const c = { l: this.loose, s: 0, v: 0, top: 0, style: q.style, col: q.col, hp: q.hp, st: 0, p: q.p.clone(), y0: q.p.y, q: new THREE.Quaternion(), w: V(), vel: V(), t: 0, stop: 0, brake: -1, yaw: q.yaw }; this.loose.cars.push(c); return c; }
  ray(o, d, max, pad = 0) { let best = null; for (const c of this.all()) { const big = this.types[c.style].l > 4 ? 1 : 0, ox = c.p.x - o.x, oy = c.p.y + 0.75 + big * 0.8 - o.y, oz = c.p.z - o.z, t = ox * d.x + oy * d.y + oz * d.z; if (t < 0 || t > max || best && t > best.t) continue; const q = ox * ox + oy * oy + oz * oz - t * t; if (q < (1.35 + big * 1.1 + pad) ** 2) best = { t, x: c }; } return best; }
  hurt(c, dmg, push) { if (c.parked) { if (c.gone) return; c = this.wake(c); } if (c.st === 2) { c.vel.addScaledVector(push, 0.4); if (push.lengthSq() > 30) c.live = true; return; } c.hp -= dmg; c.stop = 12; if (c.hp <= 0) this.blow(c, push); else this.fx.spark(V(c.p.x, c.p.y + 0.9, c.p.z), UP, '#ffc27a', 8, 6); }
  blow(c, push) { if (c.parked) { if (c.gone) return; c = this.wake(c); } if (c.st === 2) return; c.st = 2; c.live = true; c.t = 0; c.vel.copy(push).multiplyScalar(0.7); c.vel.y = Math.max(5.5, c.vel.y); c.w.set(R() * 7, R() * 3, R() * 7); c.q.setFromAxisAngle(UP, c.yaw); const at = V(c.p.x, c.p.y + 0.8, c.p.z); this.fx.boom(at, 1.7, this.cam); this.onBlow?.(c, at); }
  scare(p, r) { for (const c of this.seen || []) if (!c.st && c.p.distanceTo(p) < r) c.stop = Math.max(c.stop, 6 + Math.random() * 7); }
  blast(p, rad, dmg, force = 13) { for (const c of [...this.all()]) { const L = c.p.distanceTo(p); if (L < rad) { const k = 1 - L / rad; this.hurt(c, dmg * (0.3 + k), D.subVectors(c.p, p).setY(rad * 0.3).normalize().multiplyScalar(force * (0.3 + k)).clone()); } } this.scare(p, rad * 4 + 20); }

  update(dt, cam, me, people) {
    this.cam = cam; const seen = this.seen = [], S = this.sight, RUN = WEAK ? 800 : 1400, busy = this.busy ||= []; busy.length = 0; const fw = this.dir ||= V(); let i = 0, j = 0; me.look && fw.copy(me.look); const mv = me.v.length();
    for (const l of this.lanes) { // streets far away stand still until the player comes near
      if (l.path ? cam.x < l.x0 - RUN || cam.x > l.x1 + RUN || cam.z < l.z0 - RUN || cam.z > l.z1 + RUN : Math.abs((l.ax ? cam.x : cam.z) - l.x) > RUN || (l.ax ? cam.z : cam.x) < l.a - RUN || (l.ax ? cam.z : cam.x) > l.b + RUN) continue; busy.push(l);
      const C = l.cars, n = C.length, len = l.b - l.a, IN_ = this.types.length > 3;
      for (let k = 0; k < n; k++) {
        const c = C[k]; if (c.st === 2) continue; const f = C[(k + 1) % n]; let gap = f === c ? 1e3 : f.s - c.s; if (gap < 0) gap += len; if (IN_) gap -= this.types[c.style].l + this.types[f.style].l - 4.7; if (f.st === 2 && (l.path ? Math.hypot(f.p.x - ny.place(l, f.s, SPOT).x, f.p.z - SPOT.z) : f.p.distanceTo(V(f.l.ax ? f.l.x : f.p.x, 0, f.l.ax ? f.p.z : f.l.x))) > 2.4) gap = 1e3;
        let v = c.top; if (gap < 7 + c.v * 1.4) v = Math.max(0, (gap - 6.4) * 0.8);
        if (l.path) { const T = l.stops; let j = c.j || 0; while (j < T.length && T[j] < c.s - 0.4) j++; while (j && T[j - 1] >= c.s - 0.4) j--; c.j = j; const left = T[j] - c.s; if (left < 5 + c.v * 1.5 && !LIGHT.go(l.ways[j])) v = Math.min(v, Math.max(0, (left - 0.6) * 0.8)); }
        else { const w = l.dir > 0 ? l.a + c.s : l.b - c.s, cell = Math.floor(w / P) * P + P / 2, rel = (w - cell) * l.dir; if (rel < -15 && rel > -15 - 5 - c.v * 1.5 && !LIGHT.go(l.ax)) v = Math.min(v, Math.max(0, (-15.6 - rel) * 0.8)); }
        if (c.stop > 0) { c.stop -= dt; v = 0; }
        // somebody or something in the way
        if (Math.abs(me.p.y - c.p.y) < 4 && c.near) { const dx = me.p.x - c.p.x, dz = me.p.z - c.p.z, sx = Math.sin(c.yaw), sz = Math.cos(c.yaw), a = dx * sx + dz * sz; if (a > 0 && a < 14 && Math.abs(dx * sz - dz * sx) < 2.2) v = Math.min(v, Math.max(0, (a - 4.4) * 0.8)); }
        const was = c.v; c.v += clamp(v - c.v, -8 * dt, 2.6 * dt); c.brake = c.v < was - 0.4 * dt || c.v < 0.3 ? 1 : 0; c.s += c.v * dt; if (c.s > len) { c.s -= len; C.push(C.splice(k, 1)[0]); C.sort((a, b) => a.s - b.s); break; } this.place(c);
      }
    }
    const TYPES_ = this.types, o = this.o, near = TYPES_.map(() => 0), far = TYPES_.map(() => 0), ram = c => { const L = Math.hypot(me.p.x - c.p.x, me.p.z - c.p.z); // the suit against a car
        const { l: hl, w: hw } = this.types[c.style]; if (L < Math.max(2.5, hl + 0.6) && me.p.y - c.p.y > -1.5 && me.p.y - c.p.y < (hl > 4 ? 3.9 : 2.7)) { const sx = Math.sin(c.yaw), sz = Math.cos(c.yaw), dx1 = me.p.x - c.p.x, dz1 = me.p.z - c.p.z, a = dx1 * sx + dz1 * sz, b = dx1 * sz - dz1 * sx; if (Math.abs(a) < hl + 0.55 && Math.abs(b) < hw + 0.55) { if (mv > 22 || me.hero === 2 && me.ht < 0.12) this.blow(c, me.v.clone().multiplyScalar(0.4)); else if (Math.abs(a) - hl > Math.abs(b) - hw) { const k = Math.sign(a) * (hl + 0.6) - a; me.p.x += sx * k * 0.5; me.p.z += sz * k * 0.5; } else { const k = Math.sign(b) * (hw + 0.6) - b; me.p.x += sz * k * 0.5; me.p.z -= sx * k * 0.5; } } } };
    this.parked.update(dt, cam); const low = cam.y - hill(cam.x, cam.z) < 90; if (low) this.parked.shade(cam, people); if (low) for (const c of this.parked.by) if (Math.abs(c.p.x - cam.x) + Math.abs(c.p.z - cam.z) < 130) people.shade(c.p.x, c.p.z, c.yaw, TYPES_[c.style].w + 0.35, TYPES_[c.style].l + 0.4); for (const c of [...this.parked.by]) if (Math.abs(c.p.x - me.p.x) < 3 && Math.abs(c.p.z - me.p.z) < 3) ram(c); busy.push(this.loose);
    for (const l of busy) for (const c of l.cars) {
      const dx = c.p.x - cam.x, dz = c.p.z - cam.z, d2 = dx * dx + dz * dz; c.near = d2 < 90000;
      if (c.st === 2) {
        c.t += dt; if (c.live) { c.vel.y -= 9.81 * dt; c.p.addScaledVector(c.vel, dt); const w = c.w.length(); if (w > 0.01) c.q.premultiply(Q.setFromAxisAngle(A.copy(c.w).divideScalar(w), w * dt)); const s = A.set(c.p.x, c.p.y + 0.72, c.p.z), n = collide(s, 0.72, N); if (n) { c.p.set(s.x, s.y - 0.72, s.z); const k = c.vel.dot(n); if (k < 0) { if (k < -4) sfx.crash(c.p.distanceTo(cam)); c.vel.addScaledVector(n, -1.3 * k).multiplyScalar(0.72); c.w.multiplyScalar(0.7); } if (n.y > 0.5) { D.set(0, 1, 0).applyQuaternion(c.q); const side = Math.abs(D.y) > 0.5 ? Math.sign(D.y) : 0; const tilt = Math.abs(V(0, 0, 1).applyQuaternion(c.q).y), nose = tilt > 0.25, goal = side ? V(0, side, 0) : nose ? V(0, 1, 0) : V(D.x, 0, D.z).normalize(); Q.setFromUnitVectors(D, goal).multiply(c.q); c.q.slerp(Q, damp(5, dt)); c.vel.multiplyScalar(Math.exp(-2.5 * dt)); if (c.vel.lengthSq() < 0.3 && c.t > 1.5 && tilt < 0.05) c.live = false; } } if (c.p.y < SEA - 3) c.live = false; }
        if (c.t < 26 && d2 < 160000 && Math.random() < dt * 9) { this.fx.smoke.emit(c.p.x + R(), c.p.y + 1.1, c.p.z + R(), 0.6 + R(), 2.6 + Math.random(), R(), 2.6, 0.7, 3.4, 0.06, 0.055, 0.05, 0.55, 0.4, -0.4); if (c.t < 18) this.fx.glow.emit(c.p.x + R() * 1.4, c.p.y + 0.8, c.p.z + R() * 1.4, R(), 1.8, R(), 0.45, 1.3, 0.3, 2.6, 0.8, 0.14, 0.8, 1); }
        if (c.t > 45 && d2 > 40000) { if (l === this.loose) { l.cars.splice(l.cars.indexOf(c), 1); break; } c.st = 0; c.hp = TYPES_[c.style].hp; c.stop = 0; this.place(c); }
      } else if (c.near && !c.st) ram(c);
      if (d2 > (WEAK ? 5.5e5 : 1.7e6) || i >= this.max || j >= this.max || d2 > 3600 && dx * fw.x + dz * fw.z - cam.y * fw.y < 0.3 * Math.sqrt(d2 + cam.y * cam.y) || d2 > 2500 && c.p.y - (c.y0 || 0) < 6 && !c.l.ys && !S.sees(c.p.x, c.p.z)) { if (d2 < 90000) seen.push(c); continue; } if (d2 < 90000) seen.push(c);
      o.position.copy(c.p); if (c.st === 2) o.quaternion.copy(c.q); else if (c.l.ys) o.quaternion.setFromEuler(TILT.set(-c.up, c.yaw, 0)); else if (c.y0) lie(o.quaternion, c.p.x, c.p.z, c.yaw); else o.quaternion.setFromAxisAngle(UP, c.yaw); if (c.st === 2) { D.set(0, 0.72, 0).applyQuaternion(c.q); o.position.y += 0.72 - D.y; o.position.x -= D.x; o.position.z -= D.z; } o.updateMatrix(); const n = c.style, F = d2 + cam.y * cam.y > (WEAK ? 500 : 3600) && c.st !== 2, m = this.sets[n][F ? 1 : 0], k = F ? far[n]++ : near[n]++; F ? j++ : i++; o.matrix.toArray(m.instanceMatrix.array, k * 16); m.geometry.attributes.aS.array[k] = c.st || c.brake; m.setColorAt(k, c.col); if (d2 < 10000 && !c.l.ys && c.p.y - (c.y0 || 0) < 1.5) people.shade(c.p.x, c.p.z, c.st ? 0 : c.yaw, TYPES_[c.style].w + 0.4, TYPES_[c.style].l + 0.55);
    }
this.sets.forEach((q, n) => q.forEach((m, F) => { const c = m.count = (F ? far : near)[n]; m.visible = c > 0; if (c) for (const a of [m.instanceMatrix, m.instanceColor, m.geometry.attributes.aS]) { a.clearUpdateRanges(); a.addUpdateRange(0, c * a.itemSize); a.needsUpdate = true; } }));
  }
}
