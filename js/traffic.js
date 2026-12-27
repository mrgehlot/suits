/* Traffic: cars keep to their lanes, queue behind each other, stop at red lights, and can be thrown about and burnt out. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { haze } from './sky.js';
import { loft, rng, clamp, damp, lerp } from './util.js';
import { bridged, collide, height, ny, P, SEA, street } from './city.js';
import { LIGHT } from './people.js';
import { sfx } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = () => Math.random() - 0.5, UP = V(0, 1, 0), N = V(), Q = new THREE.Quaternion(), A = V(), D = V();
const SPOT = {};
export class Traffic {
  constructor(scene, city, fx) {
    this.fx = fx; this.sight = city.sight; const r = rng(91), tag = (g, k) => { g = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; };
    const sec = (l, p = 5) => l.map(s => ({ ...s, p })), parts = [
      tag(loft(sec([{ y: 0.3, w: 0.84, f: 2.0 }, { y: 0.42, w: 0.92, f: 2.16 }, { y: 0.72, w: 0.94, f: 2.2 }, { y: 0.92, w: 0.88, f: 2.08 }, { y: 0.97, w: 0.8, f: 1.95 }]), { nu: 28, nv: 8, caps: true }), 0),
      tag(loft(sec([{ y: 0.95, w: 0.82, f: 1.0, b: 1.45 }, { y: 1.2, w: 0.76, f: 0.72, b: 1.22 }, { y: 1.42, w: 0.66, f: 0.38, b: 0.92 }]), { nu: 22, nv: 4 }), 1), tag(loft(sec([{ y: 1.4, w: 0.67, f: 0.4, b: 0.94 }, { y: 1.455, w: 0.6, f: 0.3, b: 0.84 }], 4), { nu: 18, nv: 2, caps: true }), 0)];
    for (const s of [-1, 1]) { parts.push(tag(new THREE.BoxGeometry(0.4, 0.13, 0.1).translate(s * 0.6, 0.7, 2.13), 2), tag(new THREE.BoxGeometry(0.44, 0.11, 0.1).translate(s * 0.58, 0.76, -2.14), 3), tag(new THREE.BoxGeometry(0.17, 0.11, 0.09).translate(s * 0.93, 1.02, 0.78), 0)); for (const z of [-1.3, 1.32]) parts.push(tag(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14).rotateZ(Math.PI / 2).translate(s * 0.82, 0.33, z), 4), tag(new THREE.CylinderGeometry(0.19, 0.19, 0.235, 10).rotateZ(Math.PI / 2).translate(s * 0.82, 0.33, z), 5)); }
    parts.push(tag(new THREE.BoxGeometry(1.2, 0.2, 0.06).translate(0, 0.5, 2.15), 4), tag(new THREE.BoxGeometry(0.5, 0.12, 0.04).translate(0, 0.52, -2.17), 5));
    // far away a car is a few hundred pixels: the same outline and lamps with a tenth of the triangles
    const low = [tag(loft(sec([{ y: 0.12, w: 0.86, f: 2.05 }, { y: 0.55, w: 0.94, f: 2.2 }, { y: 0.97, w: 0.8, f: 1.95 }]), { nu: 8, nv: 2, caps: true }), 0), tag(loft(sec([{ y: 0.95, w: 0.82, f: 1.0, b: 1.45 }, { y: 1.42, w: 0.66, f: 0.38, b: 0.92 }]), { nu: 8, nv: 1 }), 1), tag(new THREE.PlaneGeometry(1.25, 1.2).rotateX(-Math.PI / 2).translate(0, 1.44, -0.27), 0)];
    for (const s of [-1, 1]) low.push(tag(new THREE.BoxGeometry(0.4, 0.13, 0.1).translate(s * 0.6, 0.7, 2.13), 2), tag(new THREE.BoxGeometry(0.44, 0.11, 0.1).translate(s * 0.58, 0.76, -2.14), 3));
    const lg = mergeGeometries(low); lg.scale(1.08, 1.08, 1.08);
    const g = mergeGeometries(parts); g.scale(1.08, 1.08, 1.08); this.max = 760; const st = this.st = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1); g.setAttribute('aS', st);
    const mat = haze(new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.35 }), 'cars', sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind,aS; varying float vK,vS; varying vec3 vP;').replace('#include <begin_vertex>', `vec3 transformed=position; vK=kind; vS=aS; vP=position;
        if(aS>1.5){ transformed+=(vec3(fract(sin(dot(position,vec3(12.9,78.2,37.7)))*4375.),fract(sin(dot(position,vec3(39.3,11.1,83.1)))*2375.),fract(sin(dot(position,vec3(73.1,52.2,9.7)))*1375.))-.5)*vec3(.16,.2,.2); transformed.y*=mix(1.,.8,step(.95,position.y)); }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK,vS; varying vec3 vP;').replace('#include <color_fragment>', `#include <color_fragment>
        if(vK>4.5) diffuseColor.rgb=vec3(.42); else if(vK>3.5) diffuseColor.rgb=vec3(.018); else if(vK>.5) diffuseColor.rgb=vec3(.02); else { float seam=thin(vP.z-.62,.02,fwidth(vP.z))+thin(vP.z+.55,.02,fwidth(vP.z)); diffuseColor.rgb*=1.-.6*min(seam,1.)*step(vP.y,1.02); }
        if(vS>1.5) diffuseColor.rgb=mix(vec3(.014),vec3(.09,.045,.02),step(.55,fbm(vP.xz*3.+vP.y*2.)));`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vS>1.5||vK>3.5&&vK<4.5?.9:vK>.5&&vK<1.5?.07:roughness;')
        .replace('#include <emissivemap_fragment>', 'if(vS<1.5){ if(vK>2.5&&vK<3.5) totalEmissiveRadiance+=vec3(1.,.05,.02)*(mix(.5,3.,uNight)+vS*3.); else if(vK>1.5&&vK<2.5) totalEmissiveRadiance+=vec3(1.,.9,.72)*mix(.6,6.,uNight); }');
    });
    const m = this.m = new THREE.InstancedMesh(g, mat, this.max); m.setColorAt(0, new THREE.Color()); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; scene.add(m);
    lg.setAttribute('aS', this.st2 = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1)); const far = this.far = new THREE.InstancedMesh(lg, mat, this.max); far.setColorAt(0, new THREE.Color()); far.frustumCulled = false; far.receiveShadow = true; far.count = 0; scene.add(far);
    // lanes: every stretch of road, both ways, two lanes each
    this.lanes = []; this.cars = []; const pal = ['#d8d8d4', '#1b1e22', '#6c7378', '#8d2f28', '#28435e', '#c9a227', '#b9bcbd', '#33413a', '#e9e9e6', '#4a4d52'];
    const dry = (x, z) => bridged(x, z) || street(x, z) && height(x, z) === 0;
    if (ny) this.lanes = ny.lanes(); else for (const ax of [0, 1]) for (let i = -44; i < 44; i++) { const line = (i + 0.5) * P, ok = s => ax ? dry(line, s) : dry(s, line); for (let a = -5000, b; a < 4000; a = b + 10) { b = a; if (!ok(a)) continue; while (ok(b + 10)) b += 10; if (b - a < 150) continue; for (const dir of [1, -1]) for (const off of [2.5, 6.8]) this.lanes.push({ ax, x: line + off * dir * (ax ? -1 : 1), a, b, dir, cars: [] }); } }
    const total = this.lanes.reduce((s, l) => s + l.b - l.a, 0), n = total / (ny ? 95 : 465) | 0;
    for (const l of this.lanes) { const k = Math.round((l.b - l.a) / total * n); for (let i = 0; i < k; i++) { const c = { l, s: (i + 0.2 + r() * 0.6) / k * (l.b - l.a), v: 9, top: 8.5 + r() * 6, col: new THREE.Color(pal[r() * pal.length | 0]), hp: 60, st: 0, p: V(), q: new THREE.Quaternion(), w: V(), vel: V(), t: 0, stop: 0, brake: 0, yaw: l.ax ? (l.dir > 0 ? 0 : Math.PI) : l.dir * Math.PI / 2 }; l.cars.push(c); this.cars.push(c); } l.cars.sort((a, b) => a.s - b.s); }
    this.o = new THREE.Object3D();
  }
  place(c) { const l = c.l; if (l.path) { ny.place(l, c.s, SPOT); c.p.set(SPOT.x, 0, SPOT.z); c.yaw = SPOT.yaw; return; } const w = l.dir > 0 ? l.a + c.s : l.b - c.s; c.p.set(l.ax ? l.x : w, 0, l.ax ? w : l.x); }
  reset() { for (const c of this.cars) { c.hp = 60; c.st = 0; c.stop = 0; } }
  ray(o, d, max, pad = 0) { let best = null; for (const c of this.seen || []) { const ox = c.p.x - o.x, oy = c.p.y + 0.75 - o.y, oz = c.p.z - o.z, t = ox * d.x + oy * d.y + oz * d.z; if (t < 0 || t > max || best && t > best.t) continue; const q = ox * ox + oy * oy + oz * oz - t * t; if (q < (1.35 + pad) ** 2) best = { t, x: c }; } return best; }
  hurt(c, dmg, push) { if (c.st === 2) { c.vel.addScaledVector(push, 0.4); if (push.lengthSq() > 30) c.live = true; return; } c.hp -= dmg; c.stop = 12; if (c.hp <= 0) this.blow(c, push); else this.fx.spark(V(c.p.x, 0.9, c.p.z), UP, '#ffc27a', 8, 6); }
  blow(c, push) { if (c.st === 2) return; c.st = 2; c.live = true; c.t = 0; c.vel.copy(push).multiplyScalar(0.7); c.vel.y = Math.max(5.5, c.vel.y); c.w.set(R() * 7, R() * 3, R() * 7); c.q.setFromAxisAngle(UP, c.yaw); const at = V(c.p.x, c.p.y + 0.8, c.p.z); this.fx.boom(at, 1.7, this.cam); this.onBlow?.(c, at); }
  scare(p, r) { for (const c of this.seen || []) if (!c.st && c.p.distanceTo(p) < r) c.stop = Math.max(c.stop, 6 + Math.random() * 7); }
  blast(p, rad, dmg, force = 13) { for (const c of [...(this.seen || [])]) { const L = c.p.distanceTo(p); if (L < rad) { const k = 1 - L / rad; this.hurt(c, dmg * (0.3 + k), D.subVectors(c.p, p).setY(rad * 0.3).normalize().multiplyScalar(force * (0.3 + k)).clone()); } } this.scare(p, rad * 4 + 20); }

  update(dt, cam, me, people) {
    this.cam = cam; const seen = this.seen = [], S = this.sight, RUN = 1400, busy = this.busy ||= []; busy.length = 0; const fw = this.dir ||= V(); let i = 0, j = 0; me.look && fw.copy(me.look); const mv = me.v.length();
    for (const l of this.lanes) { // streets far away stand still until the player comes near
      if (l.path ? cam.x < l.x0 - RUN || cam.x > l.x1 + RUN || cam.z < l.z0 - RUN || cam.z > l.z1 + RUN : Math.abs((l.ax ? cam.x : cam.z) - l.x) > RUN || (l.ax ? cam.z : cam.x) < l.a - RUN || (l.ax ? cam.z : cam.x) > l.b + RUN) continue; busy.push(l);
      const C = l.cars, n = C.length, len = l.b - l.a;
      for (let k = 0; k < n; k++) {
        const c = C[k]; if (c.st === 2) continue; const f = C[(k + 1) % n]; let gap = f === c ? 1e3 : f.s - c.s; if (gap < 0) gap += len; if (f.st === 2 && (l.path ? Math.hypot(f.p.x - ny.place(l, f.s, SPOT).x, f.p.z - SPOT.z) : f.p.distanceTo(V(f.l.ax ? f.l.x : f.p.x, 0, f.l.ax ? f.p.z : f.l.x))) > 2.4) gap = 1e3;
        let v = c.top; if (gap < 7 + c.v * 1.4) v = Math.max(0, (gap - 6.4) * 0.8);
        if (l.path) { const T = l.stops; let j = c.j || 0; while (j < T.length && T[j] < c.s - 0.4) j++; while (j && T[j - 1] >= c.s - 0.4) j--; c.j = j; const left = T[j] - c.s; if (left < 5 + c.v * 1.5 && !LIGHT.go(l.ways[j])) v = Math.min(v, Math.max(0, (left - 0.6) * 0.8)); }
        else { const w = l.dir > 0 ? l.a + c.s : l.b - c.s, cell = Math.floor(w / P) * P + P / 2, rel = (w - cell) * l.dir; if (rel < -15 && rel > -15 - 5 - c.v * 1.5 && !LIGHT.go(l.ax)) v = Math.min(v, Math.max(0, (-15.6 - rel) * 0.8)); }
        if (c.stop > 0) { c.stop -= dt; v = 0; }
        // somebody or something in the way
        if (me.p.y < 4 && c.near) { const dx = me.p.x - c.p.x, dz = me.p.z - c.p.z, sx = Math.sin(c.yaw), sz = Math.cos(c.yaw), a = dx * sx + dz * sz; if (a > 0 && a < 14 && Math.abs(dx * sz - dz * sx) < 2.2) v = Math.min(v, Math.max(0, (a - 4.4) * 0.8)); }
        const was = c.v; c.v += clamp(v - c.v, -8 * dt, 2.6 * dt); c.brake = c.v < was - 0.4 * dt || c.v < 0.3 ? 1 : 0; c.s += c.v * dt; if (c.s > len) { c.s -= len; C.push(C.splice(k, 1)[0]); C.sort((a, b) => a.s - b.s); break; } this.place(c);
      }
    }
    const arr = this.m.instanceMatrix.array, o = this.o;
    for (const l of busy) for (const c of l.cars) {
      const dx = c.p.x - cam.x, dz = c.p.z - cam.z, d2 = dx * dx + dz * dz; c.near = d2 < 90000;
      if (c.st === 2) {
        c.t += dt; if (c.live) { c.vel.y -= 9.81 * dt; c.p.addScaledVector(c.vel, dt); const w = c.w.length(); if (w > 0.01) c.q.premultiply(Q.setFromAxisAngle(A.copy(c.w).divideScalar(w), w * dt)); const s = A.set(c.p.x, c.p.y + 0.72, c.p.z), n = collide(s, 0.72, N); if (n) { c.p.set(s.x, s.y - 0.72, s.z); const k = c.vel.dot(n); if (k < 0) { if (k < -4) sfx.crash(c.p.distanceTo(cam)); c.vel.addScaledVector(n, -1.3 * k).multiplyScalar(0.72); c.w.multiplyScalar(0.7); } if (n.y > 0.5) { D.set(0, 1, 0).applyQuaternion(c.q); const side = Math.abs(D.y) > 0.5 ? Math.sign(D.y) : 0; const tilt = Math.abs(V(0, 0, 1).applyQuaternion(c.q).y), nose = tilt > 0.25, goal = side ? V(0, side, 0) : nose ? V(0, 1, 0) : V(D.x, 0, D.z).normalize(); Q.setFromUnitVectors(D, goal).multiply(c.q); c.q.slerp(Q, damp(5, dt)); c.vel.multiplyScalar(Math.exp(-2.5 * dt)); if (c.vel.lengthSq() < 0.3 && c.t > 1.5 && tilt < 0.05) c.live = false; } } if (c.p.y < SEA - 3) c.live = false; }
        if (c.t < 26 && d2 < 160000 && Math.random() < dt * 9) { this.fx.smoke.emit(c.p.x + R(), c.p.y + 1.1, c.p.z + R(), 0.6 + R(), 2.6 + Math.random(), R(), 2.6, 0.7, 3.4, 0.06, 0.055, 0.05, 0.55, 0.4, -0.4); if (c.t < 18) this.fx.glow.emit(c.p.x + R() * 1.4, c.p.y + 0.8, c.p.z + R() * 1.4, R(), 1.8, R(), 0.45, 1.3, 0.3, 2.6, 0.8, 0.14, 0.8, 1); }
        if (c.t > 45 && d2 > 40000) { c.st = 0; c.hp = 60; c.stop = 0; this.place(c); }
      } else if (c.near && !c.st) { const L = Math.hypot(me.p.x - c.p.x, me.p.z - c.p.z); // the suit against a car
        if (L < 2.5 && me.p.y < 2.7) { const sx = Math.sin(c.yaw), sz = Math.cos(c.yaw), dx1 = me.p.x - c.p.x, dz1 = me.p.z - c.p.z, a = dx1 * sx + dz1 * sz, b = dx1 * sz - dz1 * sx; if (Math.abs(a) < 2.9 && Math.abs(b) < 1.65) { if (mv > 22 || me.hero === 2 && me.ht < 0.12) this.blow(c, me.v.clone().multiplyScalar(0.4)); else if (Math.abs(a) - 2.35 > Math.abs(b) - 1.05) { const k = Math.sign(a) * 2.95 - a; me.p.x += sx * k * 0.5; me.p.z += sz * k * 0.5; } else { const k = Math.sign(b) * 1.7 - b; me.p.x += sz * k * 0.5; me.p.z -= sx * k * 0.5; } } } }
      if (d2 > 1.7e6 || i >= this.max || j >= this.max || d2 > 3600 && dx * fw.x + dz * fw.z - cam.y * fw.y < 0.3 * Math.sqrt(d2 + cam.y * cam.y) || d2 > 2500 && c.p.y < 6 && !S.sees(c.p.x, c.p.z)) { if (d2 < 90000) seen.push(c); continue; } if (d2 < 90000) seen.push(c);
      o.position.copy(c.p); if (c.st === 2) o.quaternion.copy(c.q); else o.quaternion.setFromAxisAngle(UP, c.yaw); if (c.st === 2) { D.set(0, 0.72, 0).applyQuaternion(c.q); o.position.y += 0.72 - D.y; o.position.x -= D.x; o.position.z -= D.z; } o.updateMatrix(); if (d2 + cam.y * cam.y > 8100 && c.st !== 2) { o.matrix.toArray(this.far.instanceMatrix.array, j * 16); this.st2.array[j] = c.st || c.brake; this.far.setColorAt(j++, c.col); } else { o.matrix.toArray(arr, i * 16); this.st.array[i] = c.st || c.brake; this.m.setColorAt(i++, c.col); } if (d2 < 10000 && c.p.y < 1.5) people.shade(c.p.x, c.p.z, c.st ? 0 : c.yaw, 1.5, 2.9);
    }
    this.m.count = i; this.m.instanceMatrix.needsUpdate = this.st.needsUpdate = this.m.instanceColor.needsUpdate = true; this.far.count = j; this.far.instanceMatrix.needsUpdate = this.st2.needsUpdate = this.far.instanceColor.needsUpdate = true;
  }
}
