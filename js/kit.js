import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* Building kit for the rooms inside Lodestar Tower. Everything that stands still in a room ends up in one mesh with one
   material: colour, surface kind and baked light are stored per corner point, so a furnished floor costs a single draw.
   This file must also run without a browser, because the light is worked out beforehand (see tools/bake.mjs). */
export const P = { plain: 0, tile: 1, wood: 2, marble: 3, carpet: 4, brushed: 5, paint: 6, panel: 7, slats: 8, leather: 9, screen: 10, water: 11, rubber: 12, leaf: 13, lamp: 14, mosaic: 15, carbon: 16, stone: 17, film: 18, lane: 19 };
const m = (c, r = 0.5, me = 0, o = {}) => ({ c: new THREE.Color(c).convertLinearToSRGB(), r, m: me, e: 0, p: 0, q: 0, ...o });
export const mat = m;
export const M = {
  white: m('#dedfdb', 0.42), pearl: m('#d9d5ca', 0.32, 0.08), panel: m('#c9cdcc', 0.42, 0.05, { p: P.panel }), grey: m('#7d8486', 0.5), dark: m('#23282b', 0.42, 0.35), black: m('#0c0d0e', 0.45), gloss: m('#0a0b0d', 0.08), rubber: m('#141516', 0.85),
  floor: m('#33383b', 0.14, 0, { p: P.tile }), pale: m('#b9b7b0', 0.16, 0, { p: P.tile }), wood: m('#9a6a42', 0.34, 0, { p: P.wood }), oak: m('#c39a6b', 0.4, 0, { p: P.wood }), walnut: m('#5d3b26', 0.3, 0, { p: P.wood }), marble: m('#dcd8d0', 0.1, 0, { p: P.marble }), noir: m('#1b1a1d', 0.08, 0, { p: P.marble, q: 1 }), stone: m('#8b857b', 0.75, 0, { p: P.stone }),
  gold: m('#c8995c', 0.24, 1), brass: m('#b48a4c', 0.3, 1, { p: P.brushed }), steel: m('#9da4a8', 0.3, 1, { p: P.brushed }), chrome: m('#dfe3e6', 0.06, 1), iron: m('#3b4043', 0.42, 0.9), carbon: m('#121314', 0.25, 0.2, { p: P.carbon }), slats: m('#7a5537', 0.5, 0, { p: P.slats }),
  leaf: m('#4b6a30', 0.75, 0, { p: P.leaf }), soil: m('#3a2b20', 0.95), water: m('#1f7f8c', 0.03, 0, { p: P.water }),
};
export const paint = (c, r = 0.22) => m(c, r, 0.25, { p: P.paint });
export const fabric = (c, k = 0) => m(c, 0.92, 0, { p: P.carpet, q: k });
export const hide = c => m(c, 0.46, 0, { p: P.leather });
export const glow = (c, e = 0.5) => m(c, 0.5, 0, { p: P.lamp, e });
export const screen = (tile, e = 0.45) => m('#ffffff', 0.12, 0, { p: P.screen, q: tile, e });

const UP = new THREE.Vector3(0, 1, 0), T = new THREE.Matrix4(), T2 = new THREE.Matrix4(), N3 = new THREE.Matrix3(), v = new THREE.Vector3();
export class Kit {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.mat = []; this.idx = []; this.boxes = []; this.lamps = []; this.panes = []; this.n = 0; this.stack = [new THREE.Matrix4()]; }
  get top() { return this.stack.at(-1); }
  /* Everything built inside `fn` is moved and turned together. */
  at(x, y, z, ry, fn, s = 1) { this.stack.push(this.top.clone().multiply(T.makeTranslation(x, y, z)).multiply(T2.makeRotationY(ry)).multiply(new THREE.Matrix4().makeScale(s, s, s))); fn(this); this.stack.pop(); return this; }
  add(mt, geo, local) {
    const M4 = local ? this.top.clone().multiply(local) : this.top; N3.getNormalMatrix(M4); const g = geo.attributes, n = g.position.count, base = this.n, flip = M4.determinant() < 0;
    const c = [mt.c.r * 255, mt.c.g * 255, mt.c.b * 255].map(Math.round), a = [mt.r * 255, mt.m * 255, mt.e * 255, mt.q * 8].map(Math.round), C = g.color;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.position, i).applyMatrix4(M4); this.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(g.normal, i).applyMatrix3(N3).normalize(); this.nor.push(v.x, v.y, v.z); g.uv ? this.uv.push(g.uv.getX(i), g.uv.getY(i)) : this.uv.push(0, 0); C ? this.col.push(C.getX(i) * 255 | 0, C.getY(i) * 255 | 0, C.getZ(i) * 255 | 0, mt.p) : this.col.push(c[0], c[1], c[2], mt.p); this.mat.push(...a); }
    const I = geo.index?.array, k = I ? I.length : n; for (let i = 0; i < k; i += 3) { const p = I ? I[i] : i, q = I ? I[i + 1] : i + 1, r = I ? I[i + 2] : i + 2; flip ? this.idx.push(base + p, base + r, base + q) : this.idx.push(base + p, base + q, base + r); }
    this.n += n; geo.dispose(); return this;
  }
  local(x, y, z, rx = 0, ry = 0, rz = 0) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)); }
  /* y is the underside, so things are placed by what they stand on. */
  box(mt, w, h, d, x, y, z, { r = 0, rx = 0, ry = 0, rz = 0, solid = false, cell = 0.8, seg = 1 } = {}) {
    const s = q => Math.max(1, Math.min(64, Math.round(q / cell))); let g; if (r) { g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01)); } else g = new THREE.BoxGeometry(w, h, d, s(w), s(h), s(d));
    const L = this.local(x, y + h / 2, z, rx, ry, rz); if (solid) this.wall(w, h, d, L); return this.add(mt, g, L);
  }
  wall(w, h, d, L) { const M4 = this.top.clone().multiply(L), e = M4.elements, hx = (Math.abs(e[0]) * w + Math.abs(e[4]) * h + Math.abs(e[8]) * d) / 2, hy = (Math.abs(e[1]) * w + Math.abs(e[5]) * h + Math.abs(e[9]) * d) / 2, hz = (Math.abs(e[2]) * w + Math.abs(e[6]) * h + Math.abs(e[10]) * d) / 2; this.boxes.push({ x0: e[12] - hx, x1: e[12] + hx, y0: e[13] - hy, y1: e[13] + hy, z0: e[14] - hz, z1: e[14] + hz }); return this.boxes.at(-1); }
  block(w, h, d, x, y, z) { return this.wall(w, h, d, this.local(x, y + h / 2, z)); }
  cyl(mt, r0, r1, h, x, y, z, { n = 24, rx = 0, ry = 0, rz = 0, open = false, solid = false, rows = 1 } = {}) { const L = this.local(x, y + h / 2, z, rx, ry, rz); if (solid) this.wall(r1 * 1.8, h, r1 * 1.8, L); return this.add(mt, new THREE.CylinderGeometry(r0, r1, h, n, rows, open), L); }
  /* A round bar from one point to another. */
  bar(mt, a, b, r = 0.03, n = 8, r2 = r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()); return this.add(mt, new THREE.CylinderGeometry(r2, r, L, n, 1), new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); }
  tube(mt, pts, r = 0.03, n = 8, seg = pts.length * 6, closed = false) { return this.add(mt, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed), seg, r, n, closed)); }
  ball(mt, r, x, y, z, { n = 20, sx = 1, sy = 1, sz = 1 } = {}) { return this.add(mt, new THREE.SphereGeometry(r, n, Math.ceil(n * 0.65)), new THREE.Matrix4().makeTranslation(x, y, z).scale(new THREE.Vector3(sx, sy, sz))); }
  ring(mt, R, r, x, y, z, { rx = Math.PI / 2, ry = 0, n = 48, k = 8, arc = 6.2832 } = {}) { return this.add(mt, new THREE.TorusGeometry(R, r, k, n, arc), this.local(x, y, z, rx, ry)); }
  spin(mt, pts, x, y, z, { n = 28 } = {}) { return this.add(mt, new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), n), this.local(x, y, z)); }
  /* Flat faces for floors, ceilings and walls, cut into squares fine enough to hold soft light. */
  face(mt, w, h, x, y, z, rx, ry, cell = 0.45) { return this.add(mt, new THREE.PlaneGeometry(w, h, Math.max(1, Math.round(w / cell)), Math.max(1, Math.round(h / cell))), this.local(x, y, z, rx, ry)); }
  floor(mt, w, d, x, y, z, cell) { return this.face(mt, w, d, x, y, z, -Math.PI / 2, 0, cell); }
  ceil(mt, w, d, x, y, z, cell = 0.7) { return this.face(mt, w, d, x, y, z, Math.PI / 2, 0, cell); }
  sheet(mt, w, h, x, y, z, ry = 0, rx = 0) { return this.add(mt, new THREE.PlaneGeometry(w, h), this.local(x, y, z, rx, ry)); }
  /* A light that shines: seen as a glowing panel, and used when the light in the room is worked out. */
  lamp(c, k, w, d, x, y, z, { rx = Math.PI / 2, ry = 0, e = 0.6, show = true } = {}) {
    if (show) this.face(glow(c, e), w, d, x, y, z, rx, ry, 9); const L = this.top.clone().multiply(this.local(x, y, z, rx, ry)), q = new THREE.Color(c); this.lamps.push({ m: L.elements.slice(), w, d, c: [q.r * k, q.g * k, q.b * k] }); return this;
  }
  glass(w, h, x, y, z, ry = 0, rx = 0, k = {}) { const L = this.top.clone().multiply(this.local(x, y, z, rx, ry)); this.panes.push({ g: k.geo || new THREE.PlaneGeometry(w, h), m: L, c: new THREE.Color(k.c || '#bfe6e2'), a: k.a ?? 0.06 }); if (k.solid) this.wall(w, h, 0.12, this.local(x, y, z, 0, ry)); return this; }
  geometry() {
    const g = new THREE.BufferGeometry(), S = (n, A, z, nrm) => g.setAttribute(n, new THREE.BufferAttribute(A, z, nrm)), n8 = Int8Array.from({ length: this.n * 4 }, (_, i) => (i & 3) === 3 ? 0 : Math.round(this.nor[(i >> 2) * 3 + (i & 3)] * 127));
    S('position', new Float32Array(this.pos), 3); S('normal', n8, 4, true); S('uv', new Float32Array(this.uv), 2); S('aC', new Uint8Array(this.col), 4, false); S('aM', new Uint8Array(this.mat), 4, false); g.setIndex(this.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1)); return g;
  }
}
/* Runs a build that pauses between pieces, so opening a door never holds the picture up. */
export async function build(gen, kit, slice = 7, rest = () => new Promise(r => setTimeout(r, 0))) { let t = performance.now(); for (const _ of gen(kit)) if (performance.now() - t > slice) { await rest(); t = performance.now(); } return kit; }
