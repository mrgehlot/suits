/* What makes a box of a building read as a building up close: cornices, balconies, fire stairs, awnings, entrances, cooling units,
   and on the roofs water tanks, stair huts, pipes and solar panels. Few shapes, many copies, drawn only near the camera.
   Every piece belongs to its building's list of parts, so it breaks and falls with it (wreck.js). */
import * as THREE from 'three';
import { GLSL_TOPS } from './skyline.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './util.js';
import { haze } from './sky.js';
import { CITY } from './place.js';

/* Paint of a point: red picks how it is coloured (0 as given in grey, 1 the building's stone, 2 the piece's own bright colour, 3 dark metal, 4 light from a lamp, 5 solar cells), green is the shade. */
const tag = (g, k, s) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = k; a[i * 2 + 1] = s; } g.setAttribute('aC', new THREE.BufferAttribute(a, 2)); return g; };
const bx = (w, h, d, x, y, z, k, s = 1, rx = 0) => tag(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), k, s), cy = (r0, r1, h, x, y, z, k, s = 1, n = 10, rot = 0) => tag(new THREE.CylinderGeometry(r0, r1, h, n).rotateZ(rot).translate(x, y, z), k, s), join = l => mergeGeometries(l);
/* Shapes stand on y = 0 and lean out from a wall towards +z. */
const SHAPE = {
  pier() { return bx(1, 1, 1, 0, 0.5, 0.5, 1, 1.06); }, // one metre each way, stretched to fit
  bar() { return bx(1, 1, 1, 0, 0.5, 0.5, 0, 0.62); },
  cornice() { // four metres of it
    const p = [bx(4, 0.22, 0.95, 0, 0.99, 0.44, 1, 1.1), bx(4, 0.16, 0.74, 0, 0.8, 0.34, 1, 0.95), bx(4, 0.12, 0.3, 0, 0.08, 0.12, 1, 0.9), bx(4, 0.6, 0.12, 0, 0.42, 0.03, 1, 0.8)]; for (let i = 0; i < 4; i++) p.push(bx(0.24, 0.52, 0.5, i - 1.5, 0.46, 0.25, 1, 1)); return join(p);
  },
  balcony() { const p = [bx(3.1, 0.16, 1.0, 0, 0, 0.5, 1, 1), bx(3.1, 0.05, 0.05, 0, 1.08, 0.97, 3, 1)]; for (const s of [-1, 1]) p.push(bx(0.05, 0.05, 0.95, s * 1.52, 1.08, 0.5, 3, 1)); for (let i = 0; i < 17; i++) p.push(bx(0.025, 1, 0.025, -1.52 + i * 0.19, 0.56, 0.97, 3, 1)); for (const s of [-1, 1]) for (let i = 1; i < 5; i++) p.push(bx(0.025, 1, 0.025, s * 1.52, 0.56, i * 0.19, 3, 1)); return join(p); },
  stairs() { // one floor of a fire escape, 3.5 m high
    const p = [bx(4.4, 0.06, 1.1, 0, 0, 0.6, 3, 1), bx(4.4, 0.04, 0.04, 0, 0.95, 1.13, 3, 1), bx(4.4, 0.03, 0.03, 0, 0.5, 1.13, 3, 1)]; for (let i = 0; i < 10; i++) p.push(bx(0.025, 0.95, 0.025, -2.18 + i * 0.4844, 0.48, 1.13, 3, 1)); for (const s of [-1, 1]) p.push(bx(0.04, 0.04, 1.1, s * 2.18, 0.95, 0.6, 3, 1));
    for (const z of [0.42, 0.92]) p.push(tag(new THREE.BoxGeometry(0.05, 4.35, 0.12).rotateZ(-0.64).translate(-0.1, 1.75, z), 3, 1)); for (let i = 1; i < 12; i++) p.push(bx(0.24, 0.03, 0.5, -1.4 + i * 0.217, i * 0.29, 0.67, 3, 1.3)); return join(p);
  },
  awning() { const g = new THREE.BufferGeometry(), W = 4.4, P = [], a = [-W / 2, 0.75, 0.02], b = [W / 2, 0.75, 0.02], c = [W / 2, 0.12, 1.35], d = [-W / 2, 0.12, 1.35], f = [W / 2, -0.14, 1.36], e = [-W / 2, -0.14, 1.36], q = (...v) => { for (const i of [0, 1, 2, 0, 2, 3]) P.push(...v[i]); }; q(d, c, b, a); q(e, f, c, d); for (const [m, n] of [[a, d], [b, c]]) P.push(...m, ...n, m[0], 0.12, 0.02); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return tag(g, 2, 1); },
  entrance() { const p = [bx(5.4, 0.28, 2.3, 0, 3.7, 1.15, 3, 1.5), bx(5.0, 0.03, 2.0, 0, 3.55, 1.15, 4, 1), bx(0.3, 3.7, 0.3, -2.5, 1.85, 0.12, 1, 1), bx(0.3, 3.7, 0.3, 2.5, 1.85, 0.12, 1, 1), bx(4.8, 0.14, 0.12, 0, 2.6, 0.1, 3, 1)]; for (const x of [-1.6, 0, 1.6]) p.push(bx(0.09, 3.5, 0.1, x, 1.75, 0.1, 3, 1)); for (const s of [-1, 1]) { p.push(bx(0.04, 0.9, 0.05, s * 0.16, 1.2, 0.2, 0, 0.7), bx(0.75, 0.7, 0.75, s * 2.35, 0.35, 1.7, 0, 0.16)); p.push(tag(new THREE.IcosahedronGeometry(0.46, 1).scale(1, 1.25, 1).translate(s * 2.35, 1.1, 1.7), 6, 1)); } return join(p); },
  cooler() { return join([bx(0.86, 0.56, 0.42, 0, 0.3, 0.24, 0, 0.62), tag(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 12).rotateX(Math.PI / 2).translate(-0.14, 0.3, 0.455), 3, 1), bx(0.16, 0.4, 0.02, 0.3, 0.3, 0.455, 0, 0.4), bx(0.05, 0.05, 0.45, -0.32, 0, 0.23, 3, 1), bx(0.05, 0.05, 0.45, 0.32, 0, 0.23, 3, 1)]); },
  tank() { const p = [tag(new THREE.CylinderGeometry(1.75, 1.85, 3.4, 18).translate(0, 4.7, 0), 7, 1), tag(new THREE.ConeGeometry(2.05, 1.3, 18).translate(0, 7.05, 0), 3, 2)]; for (const y of [3.4, 4.3, 5.2, 6.1]) p.push(tag(new THREE.CylinderGeometry(1.86, 1.86, 0.07, 18, 1, true).translate(0, y, 0), 3, 1)); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) p.push(bx(0.16, 3, 0.16, x * 1.15, 1.5, z * 1.15, 3, 1)); for (const y of [1, 2.9]) for (const s of [-1, 1]) p.push(bx(2.5, 0.1, 0.1, 0, y, s * 1.15, 3, 1), bx(0.1, 0.1, 2.5, s * 1.15, y, 0, 3, 1)); p.push(cy(0.09, 0.09, 3.2, 0.4, 1.5, 0, 0, 0.5, 6)); return join(p); },
  sintex() { const p = [bx(2.7, 0.8, 1.5, 0, 0.4, 0, 1, 0.8)]; for (const x of [-0.68, 0.68]) { p.push(cy(0.58, 0.6, 1.3, x, 1.45, 0, 0, 0.055, 14), cy(0.24, 0.56, 0.24, x, 2.2, 0, 0, 0.055, 14), cy(0.25, 0.25, 0.1, x, 2.36, 0, 0, 0.075, 10)); for (const y of [1.1, 1.5, 1.9]) p.push(cy(0.625, 0.625, 0.07, x, y, 0, 0, 0.07, 14)); } p.push(cy(0.04, 0.04, 2.1, 0, 1.0, 0.55, 0, 0.7, 5)); return join(p); }, // the black plastic water tanks of Indian roofs
  chajja() { return bx(1, 0.09, 0.62, 0, 0, 0.31, 1, 0.95); }, // the ledge that shades a row of windows, one metre of it, stretched to fit
  blade() { return join([bx(0.09, 1.7, 0.55, 0, 0.95, 0.5, 2, 1), bx(0.05, 0.05, 0.3, 0, 0.4, 0.15, 3, 1), bx(0.05, 0.05, 0.3, 0, 1.5, 0.15, 3, 1)]); }, // a sign that stands out from the wall
  washing() { const p = [bx(3, 0.015, 0.015, 0, 1.5, 0.9, 3, 1)]; for (const [x, w, h, k, s] of [[-1.15, 0.5, 0.75, 2, 0.8], [-0.55, 0.45, 0.6, 0, 1.2], [0.1, 0.7, 1.0, 2, 0.6], [0.8, 0.4, 0.55, 0, 0.5], [1.22, 0.3, 0.8, 2, 0.75]]) p.push(bx(w, h, 0.02, x, 1.5 - h / 2, 0.9, k, s)); return join(p); },
  dish() { return join([cy(0.03, 0.03, 0.9, 0, 0.45, 0, 3, 1, 5), tag(new THREE.SphereGeometry(0.5, 10, 4, 0, 6.283, 0, 0.9).rotateX(-2.2).translate(0, 1.05, -0.2), 0, 0.75)]); },
  hut() { return join([bx(3, 2.7, 3.6, 0, 1.35, 0, 1, 0.9), bx(3.3, 0.14, 3.9, 0, 2.77, 0, 1, 0.7), bx(1.05, 2.1, 0.08, 0.3, 1.05, 1.82, 2, 0.35), bx(0.34, 0.12, 0.2, 0.3, 2.35, 1.9, 4, 0.5)]); },
  pipes() { const p = [cy(0.22, 0.22, 5.2, 0, 0.5, 0, 0, 0.55, 8, Math.PI / 2), cy(0.13, 0.13, 5.2, 0, 0.4, 0.5, 0, 0.42, 8, Math.PI / 2)]; for (const x of [-2, 0, 2]) p.push(bx(0.12, 0.35, 0.9, x, 0.17, 0.2, 3, 1)); for (const [x, z, h, r] of [[-1.7, -1.4, 1.1, 0.24], [-0.7, -1.6, 0.8, 0.17], [0.5, -1.3, 1.4, 0.2], [1.7, -1.5, 0.9, 0.28]]) p.push(cy(r, r, h, x, h / 2, z, 0, 0.6, 8), tag(new THREE.ConeGeometry(r * 1.7, r * 1.1, 8).translate(x, h + r * 0.7, z), 0, 0.5)); p.push(cy(0.05, 0.05, 1.5, 2.2, 0.75, 1.5, 3, 1, 5), tag(new THREE.SphereGeometry(0.62, 12, 5, 0, 6.283, 0, 1.05).rotateX(-2.1).translate(2.2, 1.35, 1.35), 0, 0.85)); return join(p); },
  solar() { const p = []; for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) p.push(tag(new THREE.BoxGeometry(1.9, 0.05, 1.3).rotateX(0.42).translate((i - 1) * 2, 0.62, j * 1.9 - 0.95), 5, 1)); for (let j = 0; j < 2; j++) p.push(bx(6, 0.06, 0.06, 0, 0.25, j * 1.9 - 0.45, 3, 1), bx(6, 0.06, 0.06, 0, 0.8, j * 1.9 - 1.45, 3, 1), bx(0.06, 0.8, 0.06, -2.4, 0.4, j * 1.9 - 1.45, 3, 1), bx(0.06, 0.8, 0.06, 2.4, 0.4, j * 1.9 - 1.45, 3, 1)); return join(p); },
};
/* A pitched roof one metre long, high and deep, on y = 0, with its stone gable ends. */
export function roofShape() {
  const A = [-0.5, 0, 0.5], B = [0.5, 0, 0.5], C = [-0.5, 0, -0.5], E = [0.5, 0, -0.5], T = [-0.5, 1, 0], U = [0.5, 1, 0], mk = (k, ...t) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(t.flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(t.length * 2), 2)); g.computeVertexNormals(); return tag(g, k, 1); };
  return join([mk(8, A, B, U, A, U, T, E, C, T, E, T, U), mk(1, C, A, T, B, E, U)]);
}
/* How far away each still shows, in metres. */
const SEEN = { pier: 260, bar: 200, cornice: 190, balcony: 170, stairs: 170, awning: 150, entrance: 130, cooler: 85, tank: 460, sintex: 260, chajja: 170, blade: 150, washing: 110, dish: 110, hut: 300, pipes: 150, solar: 220 };
export const skin = () => haze(new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }), 'dress', sh => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aC; attribute vec4 aB; varying vec2 vC; varying vec3 vP; flat varying vec4 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=aC; vP=position; vB=aB;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vC; varying vec3 vP; flat varying vec4 vB; float gR,gM; vec3 gE;').replace('#include <color_fragment>', /* glsl */`
    { float k=floor(vC.x+.5), s=vC.y, n=fbm(vHazeW.xz*.8+vHazeW.y*.55), seed=vB.x; gR=.8; gM=0.; gE=vec3(0.); vec3 c=vec3(.5)*s;
      if(k>.5&&k<1.5){ c=${CITY.india ? 'vB.y<9.?mix(vec3(.60,.57,.50),vec3(.46,.45,.42),fract(seed*9.7))*s*(.45+1.1*surf(4.,vec2(vP.x+vP.z,vP.y+vP.z*.5),4.).r):' : ''}(vB.y<1.5?(seed>.55?vec3(.52,.44,.35):seed<.28?vec3(.62,.52,.38):vec3(.66,.62,.54)):vB.y<2.5?vec3(.68,.66,.61):fract(seed*5.1)<.5?vec3(.60,.50,.37):vec3(.64,.62,.57))*(.72+.45*fract(seed*7.3))*s*(.45+1.1*surf(4.,vec2(vP.x+vP.z,vP.y+vP.z*.5),4.).r); }
      else if(k>1.5&&k<2.5){ vec3 a=.5+.5*cos(6.283*(fract(seed*17.3)+vec3(0.,.33,.62))); a=mix(vec3(dot(a,vec3(.33))),a,.62)*.42; float st=fract(seed*31.7)<.6?step(.5,fract(vP.x/.881+.003)):0.; c=mix(a,vec3(.62,.59,.53),st)*s*(.82+.3*n); gR=.9; if(s>.9) gE=c*vec3(1.1,1.,.85)*.10; }
      else if(k>2.5&&k<3.5){ c=vec3(.030,.032,.034)*s*(.8+.6*n); gR=.5; gM=.55; }
      else if(k>3.5&&k<4.5){ c=vec3(.5); gE=vec3(1.,.82,.58)*s*mix(.35,2.4,uNight); }
      else if(k>4.5&&k<5.5){ vec2 q=abs(fract(vP.xz*vec2(3.2,3.6))-.5); c=mix(vec3(.012,.022,.055),vec3(.22),step(.465,max(q.x,q.y))*.5); gR=.16; gM=.3; }
      else if(k>5.5&&k<6.5){ float l=texture2D(uNoise,vHazeW.xz*.35+vHazeW.y*.3).r; c=mix(vec3(.015,.035,.010),vec3(.09,.15,.035),l); gR=.9; }
      else if(k>7.5){ vec3 a=mix(vec3(.20,.085,.055),vec3(.10,.105,.115),step(.45,fract(seed*23.1))); a=mix(a,vec3(.17,.13,.095),step(.78,fract(seed*41.7))); float rw=vHazeW.y*3.2; c=a*(.72+.5*n)*(1.-.35*thin(fract(rw)-.5,.12,fwidth(rw))); gR=.88; }
      else if(k>6.5){ float a=atan(vP.z,vP.x)*5.1; c=vec3(.19,.125,.080)*(.55+.9*h21(vec2(floor(a*2.),seed)))*(1.-.5*thin(fract(a*2.)-.5,.05,fwidth(a*2.)))*(.7+.5*n); gR=.9; }
      else { c*=.78+.4*n; gR=.55; gM=.35; }
      diffuseColor.rgb=c*(1.-.75*vB.w); gE*=1.-step(.3,vB.w); }`)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=openSky(vHazeW,vec3(0.))*.9;').replace('void main() {', GLSL_TOPS + 'void main() {').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gM;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;');
});

export class Dress {
  constructor() { this.r = null; this.o = new THREE.Object3D(); this.to = null; }
  put(b, kind, x, y, z, ry, st, seed, sx = 1, sy = 1, sz = 1, h = 1) {
    if (!this.to) return; const o = this.o; o.position.set(x, y, z); o.rotation.y = ry; o.scale.set(sx, sy, sz); o.updateMatrix(); this.to(kind, { kind, x, y: y + 0.01, z, sx, sy: h, sz, st: 4, seed, box: null }, o.matrix.elements, seed, st, 0);
  }
  /* walls() and roof() only write down what a building gets; raise() and cap() make it when the player is near.
     The walls of one storey-block of a building. `out` tells which of its sides face a street. */
  walls(b, a) { (b.plan ||= []).push(a); }
  raise(b, { x, y, z, sx, sy, sz, st, seed, out, top, foot }) {
    const r = this.r, brick = st === 1, fh = brick ? 3.5 : 4, cw = brick ? 3.6 : 2.4; b.style ??= { flats: brick && r() < 0.5, escape: brick && seed > 0.55 && r() < 0.7, cold: r() < 0.6, door: r() * 4 | 0 }; const S = b.style;
    for (let f = 0; f < 4; f++) {
      const nx = [0, 1, 0, -1][f], nz = [1, 0, -1, 0][f], w = nx ? sz : sx, d = (nx ? sx : sz) / 2, ry = Math.atan2(nx, nz), tx = nz, tz = -nx, at = (u, v, kind, off = 0, s = [1, 1, 1], h = 1, sd = seed) => this.put(b, kind, x + nx * (d + off) + tx * u, v, z + nz * (d + off) + tz * u, ry, st, sd, ...s, h);
      if (top && (st === 1 || st === 2 || st === 3)) { const n = Math.max(1, Math.round(w / 4)), k = w / n; for (let i = 0; i < n; i++) at((i + 0.5) * k - w / 2, y + sy - 1.12, 'cornice', 0, [k / 4, 1, 1]); }
      if (!out[f]) continue;
      { const y0 = y + (foot ? 5.6 : 0), hh = sy - (foot ? 5.6 : 0) - (top && st ? 1.1 : 0); if (hh > 3 && st < 4) {
        if (st === 2) for (let v = y + 4 * (foot ? 2 : 1); v < y + sy - 1.5; v += 4) at(0, v - 0.42, 'pier', 0, [w, 0.8, 0.34]);
        else { const step = st === 0 ? 3 : st === 1 ? 7.2 : 2.4, [kind, tw, td] = st === 0 ? ['bar', 0.13, 0.26] : st === 1 ? ['pier', 0.85, 0.24] : ['pier', 0.62, 0.42]; for (let i = -Math.floor(w / 2 / step + 0.5); i <= w / 2 / step; i++) { const u = (i + 0.5) * step; if (Math.abs(u) < w / 2 - tw / 2) at(u, y0, kind, 0, [tw, hh, td]); }
          if (st) for (let v = y0 - 0.2; v < y + sy - 6; v += fh * 5) at(0, v, 'pier', 0, [w + 0.3, 0.42, 0.55]); } } }
      if (foot) { // shops: groups of two 4.6 m bays, as in the wall shader
        const G = Math.floor((w / 2 / 4.6 - 0.5) / 2 + 1); for (let g = -G; g <= G; g++) { const c = (2 * g + 0.5) * 4.6; if (Math.abs(c) + 4.7 > w / 2) continue; if (f === S.door && g === 0) { at(c, 0, 'entrance'); continue; } if (r() < 0.5) { const sd = r(); for (const e of [-2.3, 2.3]) at(c + e, 3.0, 'awning', 0, [1, 1, 1], 1, sd); } }
      }
      if (!brick) continue; const cols = Math.floor((w / 2 - 1.8) / cw), H = y + sy - 3; let esc = null; if (S.escape && f === (S.door + 1) % 4 || S.escape && !out[(S.door + 1) % 4] && f === S.door) esc = (r() * (cols * 2 - 1) | 0) - cols + 1;
      // windows are numbered from the middle of the block: v = 0 at its foot, a window in the middle of every cell
      if (esc !== null && cols > 1) for (let v = 1; y + v * fh < H - 3.5; v++) if (y + v * fh > 6) at(esc * cw, y + v * fh + 0.55, 'stairs');
      for (let i = -cols; i <= cols; i++) { const flat = S.flats && ((i + 40) % 3 === 1) && (esc === null || Math.abs(i - esc) > 1); for (let v = 0; y + (v + 1) * fh < H; v++) { const Y = y + v * fh; if (Y < 6.4) continue; if (flat) at(i * cw, Y + 0.45, 'balcony'); else if (S.cold && r() < 0.07 && (esc === null || Math.abs(i - esc) > 1)) at(i * cw - 0.4, Y + 0.32, 'cooler'); } }
    }
  }
  /* What stands on a roof, kept clear of the machine boxes already there. */
  roof(b, a) { b.lid = a; this.r = rng(9011 + b.id * 7919); this.to = null; return this.cap(b, a); }
  cap(b, { x, y, z, sx, sz, st, seed, units }) {
    const r = this.r, busy = [...units], solid = [], fit = (w, d, kind, s = 1, h = 2) => { for (let k = 0; k < 6; k++) { const px = x + (r() - 0.5) * (sx - w - 2.4), pz = z + (r() - 0.5) * (sz - d - 2.4); if (sx < w + 3 || sz < d + 3 || busy.some(([a, q, c, e]) => Math.abs(a - px) < (c + w) / 2 + 2.4 && Math.abs(q - pz) < (e + d) / 2 + 2.4)) continue; busy.push([px, pz, w, d]); this.put(b, kind, px, y + 1.08, pz, (r() * 4 | 0) * Math.PI / 2, st, r(), s, s, s, h); return [px, pz]; } return null; };
    if (b.h < 125 && (st === 1 || st === 3) && r() < 0.6) { const p = fit(4.2, 4.2, 'tank', 1, 7.6); if (p) solid.push([...p, 1.9, 7.4]); }
    if (r() < 0.75) { const p = fit(4, 4, 'hut', 1, 2.8); if (p) solid.push([...p, 1.75, 2.8]); }
    for (let k = 0; k < 2; k++) if (r() < 0.7) fit(5.6, 5.6, 'pipes', 1, 1.4); if (b.h < 160) for (let k = 0; k < 3; k++) if (r() < 0.4) fit(6.2, 6.2, 'solar', 1, 0.9);
    return solid;
  }
  /* Tells sight.js the shapes, and gives back what makes up one building again: the same each time, because its numbers start from its own seed. */
  kinds(sight, small) {
    const mat = skin(), k0 = small ? 0.62 : 1; for (const k in SHAPE) sight.kind(k, [[SHAPE[k](), 0, SEEN[k] * k0]], mat, { data: true });
    return (b, put) => { this.to = put; b.style = undefined; if (b.plan) { this.r = rng(4711 + b.id * 7919); for (const a of b.plan) this.raise(b, a); }
      if (b.lid) { const L = []; this.to = (kind, q, ...m) => { if (kind === 'tank' || kind === 'hut') L.push(q); put(kind, q, ...m); }; this.r = rng(9011 + b.id * 7919); this.cap(b, b.lid); L.forEach((q, i) => { q.box = b.boxes[i]; }); } this.to = null; };
  }
}
