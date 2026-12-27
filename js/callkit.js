/* The things that take part in the city's emergencies: helicopter, rescue ship, ambulance, fire engine, buses, train cars,
   and a small crowd that can stand anywhere. All of them share one material: every corner point carries its colour and a
   set of surface numbers, so each whole vehicle is a single draw. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { U, haze } from './sky.js';
import { CITY } from './place.js';
import { GLSL_NOISE, loft } from './util.js';
import { crowdBody, crowdMaterial } from './people.js';

const HP = Math.PI / 2, C = new THREE.Color();
let shared; export const gearMat = () => shared ||= haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 }), 'gear', sh => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aG; varying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=aG;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vG.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vG.y;')
    /* light: up to 1 is a lit window that is bright at night, 2 a steady lamp, 3 and 4 the two halves of a flashing warning light */
    .replace('#include <emissivemap_fragment>', `{ float g=vG.z; vec3 c=diffuseColor.rgb; if(g>.01&&g<1.5) totalEmissiveRadiance+=c*g*mix(.12,1.6,uNight); else if(g>1.5&&g<2.5) totalEmissiveRadiance+=c*4.; else if(g>2.5){ float f=fract(uTime*1.7+(g>3.5?.5:0.)); totalEmissiveRadiance+=c*9.*step(f,.5)*(.4+.6*step(.5,fract(f*4.))); } }`);
});
/* surfaces: colour, roughness, metal, light */
export const S = { white: ['#dfe2e0', 0.32, 0.1, 0], dark: ['#1a1d20', 0.55, 0.3, 0], tyre: ['#101112', 0.9, 0, 0], glass: ['#0b1418', 0.07, 0.5, 0], steel: ['#8d9598', 0.35, 0.9, 0], teal: ['#17606a', 0.35, 0.2, 0], orange: ['#d2491a', 0.4, 0.1, 0], red: ['#a51a16', 0.32, 0.15, 0], yellow: ['#d9a51f', 0.45, 0.1, 0], grey: ['#5d6467', 0.6, 0.3, 0], concrete: ['#77756e', 0.92, 0, 0], room: ['#ffd9a0', 0.12, 0.2, 0.9], lamp: ['#fff2d8', 0.4, 0, 2], tail: ['#ff2a14', 0.4, 0, 2], blueA: ['#2a6bff', 0.3, 0, 3], blueB: ['#2a6bff', 0.3, 0, 4], redA: ['#ff2a18', 0.3, 0, 3], redB: ['#ff2a18', 0.3, 0, 4], deck: ['#3b4649', 0.85, 0.1, 0], mark: ['#e8e4d4', 0.7, 0, 0] };
export class Gear {
  constructor() { this.l = []; }
  add(s, g) { if (g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); const n = g.attributes.position.count, c = new Float32Array(n * 3), a = new Float32Array(n * 3); C.set(s[0]); for (let i = 0; i < n; i++) { c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; a[i * 3] = s[1]; a[i * 3 + 1] = s[2]; a[i * 3 + 2] = s[3]; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aG', new THREE.BufferAttribute(a, 3)); this.l.push(g); return this; }
  /* a box, its middle at x, y, z; r rounds the corners */
  box(s, w, h, d, x, y, z, r = 0, ry = 0, rx = 0) { const g = r ? new RoundedBoxGeometry(w, h, d, r > 0.1 ? 2 : 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); return this.add(s, g.translate(x, y, z)); }
  /* a round bar between two points */
  bar(s, a, b, r = 0.05, n = 8, r2 = r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), g = new THREE.CylinderGeometry(r2, r, L, n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return this.add(s, g.translate(...A.add(B).multiplyScalar(0.5).toArray())); }
  /* a hull drawn from cross-sections along its length: [z, half width, up, down, height of its middle] */
  hull(s, rows, p = 2.6, nu = 28, nv = 18) { return this.add(s, loft(rows.map(([z, w, up, dn, y = 0]) => ({ y: z, w, f: dn, b: up, z: -y, p })), { nu, nv, caps: true }).rotateX(HP)); }
  wheel(x, y, z, r = 0.5, w = 0.3) { this.add(S.tyre, new THREE.CylinderGeometry(r, r, w, 18).rotateZ(HP).translate(x, y, z)); return this.add(S.steel, new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.03, 12).rotateZ(HP).translate(x, y, z)); }
  geometry() { const g = mergeGeometries(this.l); g.computeBoundingSphere(); this.l.forEach(q => q.dispose()); this.l = []; return g; }
  mesh() { const m = new THREE.Mesh(this.geometry(), gearMat()); m.receiveShadow = true; return m; }
}

/* A rescue helicopter, nose towards +z, its middle at the cabin. Rotors are separate so that they can turn. */
export function helicopter() {
  const g = new Gear(), o = new THREE.Group();
  g.hull(S.orange, [[-2.5, 0.5, 0.55, 0.35, 0.45], [-1.5, 1.05, 1.0, 0.95, 0.1], [0, 1.22, 1.12, 1.15, 0], [1.4, 1.18, 1.02, 1.12, -0.05], [2.5, 0.92, 0.62, 0.85, -0.25], [3.15, 0.35, 0.2, 0.35, -0.45]], 2.9);
  g.hull(S.glass, [[0.95, 1.13, 0.98, 0.0, 0.1], [1.7, 1.12, 0.93, 0.15, 0.03], [2.5, 0.86, 0.62, 0.3, -0.16], [3.02, 0.36, 0.2, 0.2, -0.38]], 2.7); for (const s of [-1, 1]) { g.box(S.glass, 0.05, 0.62, 1.15, s * 1.2, 0.35, 0.05, 0.02); g.box(S.white, 0.05, 0.16, 2.3, s * 1.2, -0.4, -0.5, 0.02); g.box(S.dark, 0.03, 1.55, 0.03, s * 1.215, -0.1, 0.72); g.box(S.dark, 0.03, 1.55, 0.03, s * 1.2, -0.1, -0.72); g.box(S.dark, 0.03, 0.03, 1.44, s * 1.2, 0.68, 0); g.box(S.steel, 0.04, 0.05, 0.2, s * 1.23, -0.12, -0.5); g.box(S.dark, 0.05, 0.4, 0.75, s * 0.98, 0.1, -1.35, 0.03); }
  g.hull(S.dark, [[-2.2, 0.42, 0.3, 0.3, 1.12], [-0.9, 0.62, 0.42, 0.4, 1.2], [0.7, 0.5, 0.26, 0.4, 1.15], [1.15, 0.2, 0.1, 0.2, 1.05]], 2.6, 20, 10); // engine housing
  g.bar(S.orange, [0, 0.62, -2.2], [0, 0.85, -7.2], 0.42, 14, 0.18); g.box(S.white, 0.5, 0.5, 0.5, 0, 0.78, -5.6, 0.24); g.box(S.orange, 0.09, 1.6, 0.55, 0, 1.5, -7.35, 0.04, 0, -0.42); g.box(S.white, 0.1, 0.4, 0.56, 0, 1.95, -7.56, 0.04, 0, -0.42); g.box(S.orange, 0.09, 0.7, 0.4, 0, 0.55, -7.1, 0.04, 0, 0.5); g.box(S.orange, 2.5, 0.08, 0.5, 0, 0.82, -6.2, 0.03); for (const s of [-1, 1]) g.box(S.white, 0.06, 0.55, 0.6, s * 1.25, 0.85, -6.25, 0.02);
  for (const s of [-1, 1]) { g.bar(S.dark, [s * 1.15, -1.75, -1.9], [s * 1.15, -1.75, 2.0], 0.06); g.bar(S.dark, [s * 1.15, -1.75, 2.0], [s * 1.15, -1.45, 2.45], 0.06); for (const z of [-1.1, 1.1]) g.bar(S.dark, [s * 0.75, -0.95, z], [s * 1.15, -1.75, z], 0.05); }
  g.bar(S.steel, [0, 1.5, 0], [0, 1.95, 0], 0.12, 12); g.box(S.redA, 0.12, 0.12, 0.14, 0, 2.3, -7.7, 0.04); g.box(S.lamp, 0.24, 0.16, 0.12, 0, -1.1, 2.2, 0.04); g.bar(S.steel, [1.1, 1.0, 0.7], [1.65, 1.05, 0.7], 0.07); g.box(S.dark, 0.35, 0.3, 0.45, 1.65, 0.95, 0.7, 0.08);
  o.add(g.mesh()); const m = new Gear(); for (let i = 0; i < 4; i++) { const b = new RoundedBoxGeometry(0.34, 0.045, 5.3, 1, 0.02).rotateZ(0.09).translate(0, 0, 3.0).rotateY(i * HP); m.add(S.dark, b); m.add(S.yellow, new THREE.BoxGeometry(0.35, 0.05, 0.4).translate(0, 0, 5.5).rotateY(i * HP)); m.bar(S.steel, [0, 0, 0], [Math.sin(i * HP) * 0.7, 0, Math.cos(i * HP) * 0.7], 0.08); } m.add(S.steel, new THREE.CylinderGeometry(0.24, 0.3, 0.26, 14)); const main = m.mesh(); main.position.set(0, 1.98, 0); o.add(main);
  const t = new Gear(); for (let i = 0; i < 2; i++) t.box(S.dark, 0.03, 1.75, 0.12, 0, 0, 0, 0, 0, i * HP); const tail = t.mesh(); tail.position.set(0.2, 1.95, -7.55); o.add(tail); o.userData = { main, tail }; o.traverse(q => { q.frustumCulled = false; }); return o;
}
/* The rescue ship out in the bay, bow towards +z. The landing deck is behind the bridge: middle PAD, waterline at 0. */
export const SHIP = { ...(CITY.ship || { x: 0, z: 0 }), yaw: HP, pad: 9.2, along: -26, r: 11 };
export function ship() {
  const g = new Gear(); g.hull(S.white, [[-46, 8.5, 7, 4], [-30, 9.6, 7, 5], [5, 9.8, 7, 5], [28, 8.2, 7.6, 5], [42, 4.4, 8.6, 5], [50, 0.5, 9.6, 3]], 9, 44, 26); g.hull(S.deck, [[-45.6, 8.1, 0.1, 0.3, 7.0], [-30, 9.2, 0.1, 0.3, 7.0], [5, 9.4, 0.1, 0.3, 7.02], [28, 7.8, 0.1, 0.3, 7.62], [42, 4.0, 0.1, 0.3, 8.62], [47, 1.6, 0.1, 0.3, 9.1]], 12, 24, 20); for (const s of [-1, 1]) { const L = [[-45.6, 8.2, 7], [-43, 8.7, 7], [28, 8.0, 7.6], [35, 6.4, 8.05], [42, 4.2, 8.6], [47, 1.8, 9.15]]; for (let i = 0; i < 5; i++) { if (i === 1) continue; for (const h of [0.5, 1]) g.bar(S.white, [s * L[i][1], L[i][2] + h, L[i][0]], [s * L[i + 1][1], L[i + 1][2] + h, L[i + 1][0]], 0.045, 5); g.bar(S.white, [s * L[i][1], L[i][2], L[i][0]], [s * L[i][1], L[i][2] + 1, L[i][0]], 0.05, 5); } g.bar(S.white, [s * 8.9, 7.9, 18], [s * 8.0, 8.6, 28], 0.045, 5); }; g.hull(S.orange, [[-46.1, 8.62, 2.2, 0.2], [-30, 9.72, 2.2, 0.2], [5, 9.92, 2.2, 0.2], [28, 8.35, 2.2, 0.2], [42, 4.6, 2.2, 0.2], [48.4, 1.0, 2.2, 0.2]], 9, 44, 20);
  g.box(S.deck, 23, 0.8, 26, 0, 8.8, -29.5); g.add(S.mark, new THREE.RingGeometry(9.2, 9.8, 56).rotateX(-HP).translate(0, 9.215, -26)); for (const s of [-1, 1]) g.box(S.mark, 0.8, 0.02, 6, s * 2, 9.215, -26); g.box(S.mark, 3.4, 0.02, 0.8, 0, 9.215, -26); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; g.box(S.lamp, 0.22, 0.14, 0.22, Math.cos(a) * 10.4, 9.26, -26 + Math.sin(a) * 10.4); }
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) g.bar(S.steel, [s * 11.4, 8.8, -41 + i * 3], [s * 12.6, 8.5, -41 + i * 3], 0.05, 5);
  g.box(S.white, 16.5, 5, 30, 0, 9.4, 3, 0.4); g.box(S.white, 14.5, 3.6, 20, 0, 13.6, 5, 0.4); g.box(S.white, 16, 3.4, 9, 0, 17, 10, 0.5); g.box(S.glass, 16.1, 1.5, 8.2, 0, 17.5, 10.2, 0.2); for (let r = 0; r < 2; r++) for (const s of [-1, 1]) for (let i = 0; i < 9 - r * 3; i++) g.box(S.room, 0.08, 1.0, 1.6, s * (r ? 7.27 : 8.27), r ? 13.8 : 9.9, -8 + r * 6 + i * 2.8);
  g.box(S.orange, 5, 4.6, 5.5, 0, 17.6, -0.5, 0.6); g.box(S.white, 5.1, 1.2, 5.6, 0, 18.2, -0.5, 0.6); g.bar(S.steel, [0, 18.6, 8], [0, 28, 8], 0.28, 8, 0.12); g.bar(S.steel, [-3, 24, 8], [3, 24, 8], 0.08); g.box(S.redA, 0.5, 0.5, 0.5, 0, 28.2, 8, 0.1); g.box(S.white, 4.4, 0.35, 0.5, 0, 22.2, 8.4, 0.1);
  for (const s of [-1, 1]) { g.box(S.orange, 2.2, 1.9, 7, s * 9.2, 13.0, 4, 0.8); g.box(S.redA, 3.4, 2.6, 0.12, s * 0, 15.2, -5.1); g.box(S.white, 0.12, 0.7, 2.4, s * 8.32, 11.4, 14); } g.box(S.white, 3.2, 1.0, 0.14, 0, 15.2, -5.14); g.box(S.white, 1.0, 2.4, 0.14, 0, 15.2, -5.14);
  g.bar(S.yellow, [0, 7, 27], [0, 14, 27], 0.7, 10); g.bar(S.yellow, [0, 13.4, 27], [0, 16, 40], 0.4, 8, 0.2); return g.mesh();
}
const van = (g, body, stripe, L, H, W = 2.3) => { g.box(body, W, H, L * 0.68, 0, 0.55 + H / 2, -L * 0.16, 0.12); g.hull(body, [[L * 0.14, W * 0.5, 0.85, 0.75, 1.25], [L * 0.3, W * 0.49, 0.7, 0.75, 1.25], [L * 0.42, W * 0.47, 0.1, 0.75, 1.25], [L * 0.5, W * 0.43, 0.02, 0.65, 1.2]], 5, 24, 10); g.hull(S.glass, [[L * 0.17, W * 0.47, 0.98, 0, 1.3], [L * 0.3, W * 0.45, 0.76, 0, 1.3], [L * 0.41, W * 0.42, 0.14, 0, 1.3]], 5, 24, 8); g.box(stripe, W + 0.03, 0.28, L * 0.7, 0, 1.2, -L * 0.15); for (const s of [-1, 1]) { for (const z of [-L * 0.32, L * 0.31]) g.wheel(s * (W / 2 - 0.12), 0.45, z, 0.45, 0.3); g.box(S.lamp, 0.36, 0.2, 0.08, s * W * 0.34, 1.0, L * 0.49); g.box(S.tail, 0.2, 0.3, 0.06, s * W * 0.42, 1.2, -L * 0.502); } };
export function ambulance() { const g = new Gear(); van(g, S.white, S.orange, 6.2, 2.2); for (const s of [-1, 1]) { g.box(s > 0 ? S.blueA : S.blueB, 0.7, 0.2, 0.34, s * 0.55, 2.86, 1.0, 0.06); g.box(S.red, 0.04, 0.75, 0.22, s * 1.16, 2.0, -1.1); g.box(S.red, 0.04, 0.22, 0.75, s * 1.16, 2.0, -1.1); } return g.geometry(); }
export function engine() { const g = new Gear(); g.box(S.red, 2.5, 2.1, 6.2, 0, 1.75, -1.4, 0.1); g.box(S.red, 2.5, 2.3, 2.3, 0, 1.85, 3.0, 0.25); g.box(S.glass, 2.53, 0.85, 1.6, 0, 2.35, 3.38, 0.12); for (const s of [-1, 1]) { g.box(S.steel, 0.05, 1.4, 5.2, s * 1.25, 1.8, -1.5); g.box(S.white, 0.06, 0.25, 8.4, s * 1.26, 1.0, -0.3); for (let i = 0; i < 4; i++) g.box(S.dark, 0.07, 1.3, 0.05, s * 1.26, 1.8, -3.6 + i * 1.4); g.box(s > 0 ? S.blueA : S.blueB, 0.85, 0.24, 0.4, s * 0.6, 3.12, 3.1, 0.06); for (const z of [-3.1, -1.8, 2.9]) g.wheel(s * 1.08, 0.52, z, 0.52, 0.36); g.box(S.lamp, 0.36, 0.24, 0.08, s * 0.85, 1.05, 4.16); g.bar(S.steel, [s * 0.4, 3.15, -4.6], [s * 0.4, 3.45, 3.6], 0.06, 6); } for (let i = 0; i < 16; i++) g.bar(S.steel, [-0.4, 3.17 + i * 0.018, -4.4 + i * 0.5], [0.4, 3.17 + i * 0.018, -4.4 + i * 0.5], 0.03, 5); g.box(S.steel, 2.3, 0.3, 0.3, 0, 0.8, 4.2, 0.08); return g.geometry(); }
export function bus() { const g = new Gear(); g.box(S.teal, 2.6, 2.75, 11.6, 0, 1.75, 0, 0.18); g.box(S.white, 2.62, 0.75, 11.4, 0, 2.86, 0, 0.12); for (const s of [-1, 1]) { for (let i = 0; i < 7; i++) g.box(i % 3 === 1 ? S.room : S.glass, 0.04, 0.95, 1.3, s * 1.31, 2.05, -4.5 + i * 1.45); for (const z of [-3.6, 3.8]) g.wheel(s * 1.12, 0.5, z, 0.5, 0.34); g.box(S.lamp, 0.4, 0.2, 0.06, s * 0.9, 0.85, 5.81); g.box(S.tail, 0.22, 0.4, 0.06, s * 1.05, 1.2, -5.81); } g.box(S.glass, 2.3, 1.45, 0.08, 0, 2.0, 5.79, 0.03); g.box(S.room, 1.6, 0.3, 0.06, 0, 3.0, 5.82); return g.geometry(); }
/* One car of the overhead train, 15 m long; the first and last have a sloping face. Wheels stand at height 0. */
export function carriage(end) {
  const g = new Gear(), a = -7.4, b = end ? 6.2 : 7.4; g.hull(S.white, end ? [[a, 1.42, 1.5, 1.35, 2.05], [4.6, 1.42, 1.5, 1.35, 2.05], [6.4, 1.36, 1.2, 1.3, 1.98], [7.5, 1.12, 0.35, 1.1, 1.75]] : [[a, 1.42, 1.5, 1.35, 2.05], [b, 1.42, 1.5, 1.35, 2.05]], 6, 32, end ? 20 : 4);
  g.box(S.orange, 2.88, 0.3, 13.4 + (end ? -1.6 : 0.8), 0, 1.35, end ? -1.2 : 0); for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) g.box(S.room, 0.05, 0.95, 1.5, s * 1.42, 2.45, -6.2 + i * 2.5, 0.02); for (let i = 0; i < 2; i++) g.box(S.dark, 0.04, 2.05, 0.06, s * 1.43, 1.95, -3.1 + i * 5); for (const z of [-5, -3.4, 3, 4.6]) g.wheel(s * 0.78, 0.42, z, 0.42, 0.14); if (end) { g.box(S.lamp, 0.34, 0.2, 0.1, s * 0.72, 1.25, 7.25, 0.03, 0, -0.3); } }
  g.box(S.dark, 2.1, 0.5, 12, 0, 0.55, -0.3); g.box(S.grey, 1.7, 0.3, 4, 0, 3.6, -2, 0.1); if (end) g.hull(S.glass, [[5.2, 1.28, 0.72, 0.1, 2.75], [6.5, 1.24, 0.42, 0.35, 2.62], [7.52, 1.0, 0.1, 0.4, 2.3]], 5, 24, 8); else g.box(S.dark, 1.6, 2.4, 0.5, 0, 1.9, 7.6); return g.geometry();
}

/* A few people who can be anywhere: on a roof, a bridge or in the suit's arms. They use the street crowd's body and movements. */
export class Folk {
  constructor(scene, people, n = 24) {
    const g = crowdBody(), at = k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.a = { pose: at('aPose'), top: at('aTop'), leg: at('aLeg'), who: at('aWho') };
    const m = this.m = new THREE.InstancedMesh(g, crowdMaterial(people), n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; scene.add(m); this.list = []; this.people = people; this.o = new THREE.Object3D();
  }
  /* arm: 1 waves, -1 crouches, 0 stands; q, if set, is the whole turn of the body, used while carried */
  add(x, y, z, yaw = 0, arm = 0) { const p = this.people.make(0, 0, 0, 1); Object.assign(p, { p: new THREE.Vector3(x, y, z), yaw, arm, to: arm, g: 0, gait: 0, limp: 0, hang: 0, q: null, go: null, bag: 0 }); this.list.push(p); return p; }
  clear() { this.list.length = 0; this.m.count = 0; }
  drop(p) { const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); }
  update(dt) {
    const o = this.o, A = this.a, k = 1 - Math.exp(-7 * dt); let i = 0; for (const p of this.list) {
      if (p.go) { const dx = p.go.x - p.p.x, dz = p.go.z - p.p.z, d = Math.hypot(dx, dz); if (d < 0.3) { p.go = null; p.gait = 0; p.then?.(p); } else { const v = p.pace || 2.6, s = Math.min(d, v * dt); p.p.x += dx / d * s; p.p.z += dz / d * s; p.yaw = Math.atan2(dx, dz); p.gait = v > 2 ? 1.6 : 1; } }
      p.g += (p.gait - p.g) * k; p.arm += (p.to - p.arm) * k; p.limp += (p.hang - p.limp) * k; p.ph += dt * (p.gait ? 8.5 : p.to > 0.5 ? 4.6 : 0); if (i >= this.m.instanceMatrix.count) break;
      o.position.copy(p.p); if (p.q) o.quaternion.copy(p.q); else o.rotation.set(0, p.yaw, 0); o.scale.setScalar(p.h); o.updateMatrix(); o.matrix.toArray(this.m.instanceMatrix.array, i * 16); const z = i * 4; A.pose.array.set([p.ph % 6283.185, p.g, p.arm, p.limp], z); A.top.array.set(p.top, z); A.leg.array.set(p.leg, z); A.who.array.set([p.id, p.w, 0, 0], z); i++; }
    this.m.count = i; if (i) { this.m.instanceMatrix.needsUpdate = true; for (const q in A) A[q].needsUpdate = true; }
  }
}
/* A tall column of smoke that can be seen across the city: one upright sheet that always turns to the camera. */
export function column() {
  const g = new THREE.PlaneGeometry(2, 1, 1, 24).translate(0, 0.5, 0), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uNight: U.uNight, uNoise: U.uNoise, uSunCol: U.uSunCol, uZenith: U.uZenith, uK: { value: 1 } },
    vertexShader: `varying vec2 vQ; varying float vD; uniform float uTime; void main(){ float h=position.y; vQ=vec2(position.x,h); vec3 b=modelMatrix[3].xyz; vec3 to=cameraPosition-b; vec2 r=normalize(vec2(to.z,-to.x)+1e-5); float w=mix(9.,62.,pow(h,.75)); vec3 p=b+vec3(r.x,0.,r.y)*position.x*w; p.y+=h*330.; p.x+=h*h*120.+sin(uTime*.23+h*5.)*7.*h; p.z+=h*h*46.; vD=distance(cameraPosition,p); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: GLSL_NOISE + `varying vec2 vQ; varying float vD; uniform float uTime,uNight,uK; uniform vec3 uSunCol,uZenith; void main(){ float h=vQ.y, w=mix(9.,62.,pow(h,.75)); vec2 q=vec2(vQ.x*w*.075+h*3.,h*22.-uTime*.7); float n=vnoise(q)*.55+vnoise(q*2.3+vec2(3.1,-uTime*.12))*.28+vnoise(q*5.1+vec2(7.,-uTime*.2))*.17;
      n=clamp((n-.5)*2.1+.5,0.,1.); float e=1.-smoothstep(.3,.95,abs(vQ.x)+(.5-n)*.75), a=e*(.55+.45*n)*smoothstep(0.,.03,h)*pow(1.-h,.8)*smoothstep(12.,60.,vD)*uK; if(a<.004) discard; vec3 l=uZenith*.9+uSunCol*(.22+.3*(n-.3)+.12*vQ.x)*(1.-.7*uNight); vec3 c=mix(vec3(.045,.042,.04),vec3(.2,.19,.18),h)*(l+.06)*(.35+1.3*n); c+=vec3(2.2,.6,.1)*smoothstep(.07,0.,h)*n*(.35+uNight); gl_FragColor=vec4(c,a*.9); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; o.visible = false; return o;
}
