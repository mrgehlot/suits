import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng, smooth, clamp, lerp } from './util.js';
import { haze } from './sky.js';

/* Lodestar Tower: three stacked glass volumes held by four pearl blades that rise past the roof and close
   around a lit star. Two open sky gardens split the volumes, and the launch deck opens on the bay side. */
export const DOOR = { z: 14.6, w: 7.6, h: 6.2, back: 8.6 };      // the hangar's inner door and the lobby behind it
const HOLE = { x: 13, y0: 328.6, y1: 340 }, TOP = 500, P = 2.8;
// height, half width, half depth. A repeated height is a step.
const SHAPE = [[7, 31, 22.5], [60, 28.4, 20.6], [116, 27, 19.6], [116, 23, 16], [127, 23, 16], [127, 26.8, 19.5], [226, 25.9, 18.9], [226, 22, 15.4], [237, 22, 15.4], [237, 25.8, 18.8], [HOLE.y0, 25, 18.3], [HOLE.y1, 24.9, 18.2], [400, 22.6, 16.6], [455, 18.6, 13.8], [TOP, 13.4, 10]];
const at = y => { let i = 0; while (i < SHAPE.length - 2 && SHAPE[i + 1][0] <= y) i++; const [a, w0, f0] = SHAPE[i], [b, w1, f1] = SHAPE[i + 1], k = clamp((y - a) / Math.max(1e-6, b - a)); return [lerp(w0, w1, k), lerp(f0, f1, k)]; };
const pw = c => Math.sign(c) * Math.abs(c) ** (2 / P);
/* Angles round the plan, close together at the corners, with one pair exactly on the hangar's edges. */
const ANG = (() => { const e = Math.acos((HOLE.x / 25) ** (P / 2)), L = []; for (let q = 0; q < 4; q++) for (let i = 0; i < 14; i++) L.push(q * Math.PI / 2 + i / 14 * Math.PI / 2); L.push(e, Math.PI - e); return L.sort((a, b) => a - b); })();

function glass() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.1, metalness: 0.7 });
  return haze(m, 'lodestar', sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=uv; vWN=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; varying vec3 vWN; float gWin,gFrame; vec3 gE;')
      .replace('#include <color_fragment>', /* glsl */`{
        vec3 N=normalize(vWN), V=normalize(cameraPosition-vHazeW), T=normalize(cross(vec3(0.,1.,0.),N)); float dist=length(cameraPosition-vHazeW);
        vec2 cell=vec2(2.35,4.6), g=vQ/cell, fw=max(fwidth(g),1e-4), id=floor(g), q=fract(g); float far=smoothstep(.16,.5,max(fw.x,fw.y));
        float slab=thin(min(q.y,1.-q.y),.17,fw.y), bar=thin(min(q.x,1.-q.x),.055,fw.x), rail=thin(q.y-.27,.02,fw.y);
        float third=thin(abs(fract(g.x/3.+.5)-.5),.075,fw.x/3.); // every third bar is a gold fin
        gFrame=clamp(max(slab,max(bar*.8,rail*.5)),0.,1.);
        vec3 tint=mix(vec3(.10,.21,.25),vec3(.17,.27,.30),.5+.5*sin(vQ.y*.021)); float r=h21(id+3.7), fl=h21(vec2(id.y,8.3));
        // whole floors are lit together, softly, so the tower reads as calm bands rather than speckles
        float on=smoothstep(.45,.95,fl)*.8+.2*step(.75,r); vec3 warm=mix(vec3(1.,.72,.44),vec3(.95,.86,.72),fl);
        vec3 vt=vec3(dot(V,T),V.y,max(dot(V,N),.12)); vec3 rd=vec3(-vt.x/cell.x/3.,-vt.y/cell.y,vt.z/7.); vec2 ro=vec2(fract(g.x/3.+.5),q.y);
        float room=.55; if(far<.95&&dist<380.){ vec3 tt=vec3(vec2(rd.x>0.?1.-ro.x:ro.x,rd.y>0.?1.-ro.y:ro.y)/max(abs(rd.xy),1e-4),1./rd.z); float t=min(tt.x,min(tt.y,tt.z)); vec3 h=vec3(ro,0.)+rd*t;
          room=tt.z<=min(tt.x,tt.y)?.55+.3*step(h.y,.4)*h21(floor(vec2(h.x*6.,1.))+id):tt.y<tt.x?(rd.y>0.?1.1+2.6*thin(abs(h.x-.5),.12,.02)*step(abs(h.z-.5),.32):.32):.5; room*=1.-.4*h.z; room=mix(room,.55,far); }
        gWin=1.-gFrame; gE=warm*room*on*gWin*mix(.05,.62,uNight);
        diffuseColor.rgb=mix(tint+room*.03,vec3(.10,.105,.11),gFrame);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.62,.38),third*.9); gFrame=max(gFrame,third); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.05,.34,gFrame);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(.74,.85,gFrame);')
      .replace('#include <normal_fragment_maps>', `{ float k=(1.-smoothstep(140.,460.,length(cameraPosition-vHazeW)))*gWin; vec2 c=floor(vQ/vec2(2.35,4.6)); normal=normalize(normal+(vec3(h21(c),h21(c+9.),0.)-vec3(.5,.5,0.))*.014*k); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;');
  });
}

export function buildTower(city, DECK, addBox) {
  const plain = o => haze(new THREE.MeshStandardMaterial(o), 'plain'), bag = new Map(), r = rng(12);
  const M = { glass: glass(), pearl: plain({ color: '#dcdad2', roughness: 0.34, metalness: 0.12 }), dark: plain({ color: '#1d2225', roughness: 0.42, metalness: 0.65 }), wall: plain({ color: '#8f9695', roughness: 0.5, metalness: 0.25 }), gold: plain({ color: '#c79a5e', roughness: 0.27, metalness: 1 }),
    lit: plain({ color: '#111', emissive: '#9ff0df', emissiveIntensity: 1.5 }), warm: plain({ color: '#111', emissive: '#ffc48a', emissiveIntensity: 1.5 }), star: plain({ color: '#111', emissive: '#d6fff4', emissiveIntensity: 2.4 }), leaf: plain({ color: '#3f5a2a', roughness: 0.9 }), pool: plain({ color: '#1d5560', roughness: 0.04, metalness: 0.35 }) };
  const put = (m, g) => { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); for (const n in g.attributes) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); bag.has(m) ? bag.get(m).push(g) : bag.set(m, [g]); return g; };
  const block = (m, w, h, d, x, y, z, { solid = false, round = 0 } = {}) => { put(m, (round ? new RoundedBoxGeometry(w, h, d, 2, round) : new THREE.BoxGeometry(w, h, d)).translate(x, y, z)); if (solid) addBox(x, y - h / 2, z, w / 2, y + h / 2, d / 2); };

  /* ---- glass volumes ---- */
  { const pos = [], uv = [], idx = [], ys = []; SHAPE.forEach(([y], i) => { ys.push([y, i]); const n = SHAPE[i + 1]; if (n) for (let k = 1, c = Math.floor((n[0] - y) / 18); k < c; k++) ys.push([lerp(y, n[0], k / c), i, 1]); });
    const n = ANG.length; for (const [y, i, mid] of ys) { const [w, f] = mid ? at(y) : SHAPE[i].slice(1); let u = 0, px, pz; for (let k = 0; k <= n; k++) { const a = ANG[k % n], x = w * pw(Math.cos(a)), z = f * pw(Math.sin(a)); if (k) u += Math.hypot(x - px, z - pz) * 25 / w; px = x; pz = z; pos.push(x, y, z); uv.push(u, y); } }
    for (let j = 0; j < ys.length - 1; j++) { const y0 = ys[j][0], y1 = ys[j + 1][0]; if (y1 - y0 < 0.01) continue; for (let k = 0; k < n; k++) { const a = j * (n + 1) + k, xs = [pos[a * 3], pos[a * 3 + 3]], front = pos[a * 3 + 2] > 0; if (front && y0 >= HOLE.y0 - 0.01 && y1 <= HOLE.y1 + 0.01 && Math.max(...xs.map(Math.abs)) < HOLE.x + 0.3) continue; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); { const N = g.attributes.normal; for (let j = 0; j < ys.length; j++) { const a = j * (n + 1), b = a + n; const v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); } } put(M.glass, g); }
  /* A flat slab with the tower's own plan, a rounded lip and an optional line of light under its edge. */
  const slab = (y, h, w, f, m) => { const pos = [], idx = [], uv = [], n = ANG.length, rings = [[0, 0], [1, 0], [1, 1], [0, 1]]; for (const [k, t] of rings) for (let i = 0; i <= n; i++) { const a = ANG[i % n]; pos.push(k * w * pw(Math.cos(a)), y + t * h, k * f * pw(Math.sin(a))); uv.push(0, 0); } for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); put(m, g); };
  const tree = (x, y, z, s) => { for (let k = 0; k < 3; k++) { const g = new THREE.IcosahedronGeometry(s * (0.75 + r() * 0.35), 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = 1 + 0.22 * Math.sin(p.getX(i) * 5 + k) * Math.cos(p.getY(i) * 4 + p.getZ(i) * 3); p.setXYZ(i, p.getX(i) * q, p.getY(i) * q * 0.85, p.getZ(i) * q); } g.computeVertexNormals(); put(M.leaf, g.translate(x + (r() - 0.5) * s, y + s * 1.7 + (r() - 0.4) * s * 0.7, z + (r() - 0.5) * s)); } put(M.dark, new THREE.CylinderGeometry(s * 0.09, s * 0.14, s * 1.6, 6).translate(x, y + s * 0.8, z)); };
  const round = (y, w, f, n, off = 0) => Array.from({ length: n }, (_, i) => { const a = (i + off) / n * Math.PI * 2; return [w * pw(Math.cos(a)), y, f * pw(Math.sin(a))]; });
  for (const [y0, y1, w, f] of [[116, 127, 27, 19.6], [226, 237, 25.9, 18.9]]) { // the two sky gardens
    slab(y0 - 0.7, 1, w + 0.7, f + 0.7, M.pearl); slab(y1 - 0.5, 0.9, w + 0.5, f + 0.5, M.pearl); slab(y1 - 0.62, 0.1, w - 0.8, f - 0.8, M.warm); slab(y0 - 0.95, 0.16, w + 0.35, f + 0.35, M.gold); slab(y0 + 0.2, 0.55, w - 0.7, f - 0.7, M.leaf);
    for (const [x, y, z] of round(y0 + 0.5, w - 2, f - 1.9, 26)) tree(x, y, z, 1.2 + r() * 0.7); }
  for (const [y, w, f] of [[TOP, 13.7, 10.3], [TOP + 6, 9.4, 7]]) { slab(y - 0.5, 1.2, w, f, M.pearl); slab(y - 0.7, 0.22, w - 0.5, f - 0.5, M.gold); }
  slab(TOP + 0.6, 5, 8.6, 6.3, M.dark); slab(TOP + 5, 0.4, 8.75, 6.45, M.warm);

  /* ---- four pearl blades ---- */
  { const K = Math.cos(Math.PI / 4) ** (2 / P), rows = []; for (let y = 0; y <= 566; y += y < 60 ? 5 : y < 440 ? 14 : 6) rows.push(y); rows.push(566);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const pos = [], uv = [], idx = [], edge = [], eI = []; let was = null;
      rows.forEach((y, j) => {
        const [w, f] = [lerp(at(Math.min(y, TOP))[0], 0, 0), at(Math.min(y, TOP))[1]], full = y < 226 && y > 116 || y > 226 && y < 237 ? [lerp(27, 25.8, (y - 116) / 121), lerp(19.6, 18.8, (y - 116) / 121)] : [w, f], up = clamp((y - TOP) / 66);
        const belly = Math.sin(up * Math.PI) * 2.6, cx = lerp(full[0] * K, 1.0, up ** 1.5) + belly, cz = lerp(full[1] * K, 0.8, up ** 1.5) + belly * 0.8, L = Math.hypot(1, 0.92), dx = 1 / L, dz = 0.92 / L;
        const out = 2.7 + 9 * (1 - smooth(0, 70, y)) ** 2 + 2.6 * smooth(330, 500, y) * (1 - smooth(505, 566, y)) - 1.1 * smooth(530, 566, y), inn = -1.2 + smooth(500, 520, y) * 0.3, th = lerp(1.7, 0.6, smooth(300, 566, y)), tx = -dz, tz = dx;
        // section: inner left, outer left, nose, outer right, inner right
        for (const [d, t] of [[inn, th], [out - 0.5, th * 0.72], [out, 0.16], [out, -0.16], [out - 0.5, -th * 0.72], [inn, -th]]) { pos.push(sx * (cx + dx * d + tx * t), y, sz * (cz + dz * d + tz * t)); uv.push(0, 0); }
        for (const t of [0.17, -0.17]) edge.push(sx * (cx + dx * (out + 0.05) + tx * t), y, sz * (cz + dz * (out + 0.05) + tz * t));
        if (j) { const y0 = rows[j - 1], m = (out + inn) / 2, q = Math.min(1.5, (out - inn) / 4) + th * 0.4, e = (out - inn) / 2 - q; for (const o of e > 0.8 ? [-e, 0, e] : [0]) addBox(sx * ((cx + was[0]) / 2 + dx * (m + o)), y0, sz * ((cz + was[1]) / 2 + dz * (m + o)), q, y, q); } was = [cx, cz];
        if (j) { const flip = sx * sz > 0; for (let k = 0; k < 6; k++) { const a = (j - 1) * 6 + k, b = (j - 1) * 6 + (k + 1) % 6, c = a + 6, d = b + 6; flip ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); } const e = (j - 1) * 2; flip ? eI.push(e, e + 1, e + 2, e + 1, e + 3, e + 2) : eI.push(e, e + 2, e + 1, e + 1, e + 2, e + 3); }
      });
      let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); put(M.pearl, g);
      const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3)); l.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(edge.length / 3 * 2), 2)); l.setIndex(eI); l.computeVertexNormals(); put(M.lit, l);
    } }

  /* ---- the star, its rings and the needle ---- */
  { const Y = 532, spike = (dx, dy, dz, L, w) => { const g = new THREE.ConeGeometry(w, L, 4, 1).translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize())); return g.translate(0, Y, 0); };
    for (const [x, y, z, L, w] of [[0, 1, 0, 12, 1.7], [0, -1, 0, 12, 1.7], [1, 0, 0, 6.4, 1.6], [-1, 0, 0, 6.4, 1.6], [0, 0, 1, 6.4, 1.6], [0, 0, -1, 6.4, 1.6]]) put(M.star, spike(x, y, z, L, w));
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) put(M.star, spike(x, y, z, 4.6, 1.2));
    put(M.gold, new THREE.TorusGeometry(7.2, 0.17, 8, 72).rotateX(1.25).translate(0, Y, 0)); put(M.gold, new THREE.TorusGeometry(6.6, 0.13, 8, 72).rotateX(1.9).rotateZ(0.3).translate(0, Y, 0));
    put(M.pearl, new THREE.CylinderGeometry(0.16, 1.1, 46, 10).translate(0, 588, 0)); put(M.gold, new THREE.CylinderGeometry(1.35, 1.35, 1.2, 16).translate(0, 566, 0)); put(M.lit, new THREE.OctahedronGeometry(0.9, 0).translate(0, 611.5, 0));
    for (const [a, b] of [[8.7, 3.6], [7.6, 5.2], [5.2, 6.4]]) addBox(0, TOP, 0, a, TOP + 6.7, b); addBox(0, 519, 0, 1.2, 545, 1.2); addBox(0, 530.5, 0, 6.2, 533.5, 1.2); addBox(0, 530.5, 0, 1.2, 533.5, 6.2); addBox(0, 566, 0, 0.9, 611, 0.9); }

  /* ---- solid shape: boxes that follow the rounded plan ---- */
  { const V0 = DOOR.w / 2 + 0.6, steps = [[1, 0.42], [0.965, 0.6], [0.88, 0.76], [0.74, 0.885], [0.5, 0.965]], ys = [7]; for (const [y] of SHAPE) if (y > ys.at(-1)) { const a = ys.at(-1), n = Math.ceil((y - a) / 14); for (let k = 1; k <= n; k++) ys.push(lerp(a, y, k / n)); }
    for (let i = 0; i < ys.length - 1; i++) { const y0 = ys[i], y1 = ys[i + 1], [w, f] = at((y0 + y1) / 2), hole = y0 >= HOLE.y0 - 0.01 && y1 <= HOLE.y1 + 0.01, h = (y1 - y0);
      for (const [a, b] of steps) { const X = w * a, Z = f * b; if (!hole) { addBox(0, y0, 0, X, y1, Z); continue; }
        const zc = Math.min(Z, DOOR.back); addBox(0, y0, (zc - Z) / 2, X, y1, (zc + Z) / 2); // behind the lobby
        if (Z > DOOR.back) { const z1 = Math.min(Z, DOOR.z); for (const s of [-1, 1]) if (X > V0) addBox(s * (V0 + X) / 2, y0, (DOOR.back + z1) / 2, (X - V0) / 2, y1, (z1 - DOOR.back) / 2); }
        if (Z > DOOR.z && X > HOLE.x) for (const s of [-1, 1]) addBox(s * (HOLE.x + X) / 2, y0, (DOOR.z + Z) / 2, (X - HOLE.x) / 2, y1, (Z - DOOR.z) / 2); } void h; }
    addBox(0, DECK.y + DOOR.h, (DOOR.back + DOOR.z) / 2, V0, HOLE.y1, (DOOR.z - DOOR.back) / 2); }
  for (const [y0, y1, w, f] of [[115.3, 116.3, 27.7, 20.3], [126.5, 127.4, 27.3, 20], [225.3, 226.3, 26.6, 19.6], [236.5, 237.4, 26.3, 19.3], [TOP - 0.5, TOP + 0.7, 13.7, 10.3]]) for (const [a, b] of [[1, 0.5], [0.94, 0.72], [0.78, 0.89], [0.5, 0.98]]) addBox(0, y0, 0, w * a, y1, f * b);

  /* ---- entrance hall and plaza ---- */
  { const g = new THREE.BoxGeometry(70, 7, 56, 1, 1, 1).translate(0, 3.5, 0), uv = g.attributes.uv, p = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < uv.count; i++) uv.setXY(i, Math.abs(N.getX(i)) > 0.5 ? p.getZ(i) + 28 : p.getX(i) + 35, p.getY(i) * 0.655 + 0.001); put(M.glass, g);
    block(M.pearl, 74, 0.9, 60, 0, 7.45, 0, { round: 0.3 }); block(M.gold, 73, 0.14, 59, 0, 6.92, 0); block(M.warm, 71.4, 0.08, 57.4, 0, 6.8, 0); block(M.wall, 74, 0.5, 60, 0, 0.25, 0); addBox(0, 0, 0, 37, 7.9, 30);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) block(M.pearl, 0.55, 6.6, 0.9, -34 + i * 8.5, 3.3, s * 29.1, { round: 0.15 });
    for (const s of [-1, 1]) { block(M.pool, 20, 0.1, 5, s * 19, 7.95, 26.2); block(M.pearl, 20.6, 0.3, 5.6, s * 19, 7.92, 26.2, { round: 0.1 }); for (let i = 0; i < 7; i++) tree(s * 33.6, 7.9, -24 + i * 7.4, 1.3 + r() * 0.5); for (let i = 0; i < 5; i++) tree(s * (6 + i * 6), 7.9, -27, 1.3 + r() * 0.5); } }

  // the front door, for anyone who comes down on foot
  { const x = 4.25, z = 30.05; for (const s of [-1, 1]) { block(M.pearl, 0.5, 4.3, 0.9, x + s * 2.0, 2.15, z, { round: 0.12 }); block(M.gold, 1.68, 3.5, 0.12, x + s * 0.86, 2.0, z + 0.02); block(M.lit, 0.05, 3.6, 0.05, x + s * 1.72, 2.0, z + 0.44); block(M.pearl, 0.05, 0.9, 0.1, x + s * 0.14, 1.9, z + 0.12); } block(M.pearl, 5.0, 0.5, 1.3, x, 4.4, z + 0.15, { round: 0.14 }); block(M.gold, 4.4, 0.07, 0.05, x, 4.4, z + 0.82); block(M.lit, 3.2, 0.05, 0.3, x, 4.14, z + 0.3); }

  /* ---- hangar and deck ---- */
  const { y, z0, z1 } = DECK, zb = DOOR.z, len = z1 - z0, zc = (z1 + zb) / 2;
  addBox(0, y - 1.4, zc, 13, y, (z1 - zb) / 2); addBox(0, y - 1.4, (DOOR.back + zb) / 2, DOOR.w / 2 + 0.8, y, (zb - DOOR.back) / 2 + 0.2);
  for (let i = 0; i < 5; i++) { const a = zb + len * i / 5, b = zb + len * (i + 1) / 5, d = lerp(7.6, 0.75, ((i + 0.6) / 5) ** 0.8); addBox(0, y - 0.6 - d * 0.6, (a + b) / 2, 10.6, y - 1.2, len / 10); addBox(0, y - 0.6 - d * 1.05, (a + b) / 2, 5, y - 1.2, len / 10); }
  { // the deck's hull: flat on top, a keel below that runs back into the tower
    const pos = [], idx = [], uv = [], rows = 16, prof = [[-1, 0], [-1, -0.35], [-0.86, -1], [-0.3, -1.5], [0, -1.62], [0.3, -1.5], [0.86, -1], [1, -0.35], [1, 0]]; for (let j = 0; j <= rows; j++) { const t = j / rows, z = lerp(zb, z1, t), d = lerp(7.6, 0.75, t ** 0.8); for (const [a, b] of prof) { pos.push(a * lerp(1, Math.abs(a) > 0.99 ? 1 : 0.9, t) * 13, y - 0.03 + (b > -0.36 ? b * 1.6 : -0.56 + (b + 0.35) * d), z); uv.push(0, 0); } }
    const n = prof.length; for (let j = 0; j < rows; j++) for (let k = 0; k < n - 1; k++) { const a = j * n + k; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); } for (let k = 1; k < n - 1; k++) idx.push(rows * n, rows * n + k, rows * n + k + 1);
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); put(M.pearl, g); }
  // the roof of the hangar reaches out as a thin visor with light under its lip
  block(M.pearl, 28.6, 1.1, z0 + 3.4 - zb, 0, y + 9.65, (z0 + 3.4 + zb) / 2, { round: 0.4 }); addBox(0, y + 9.1, (z0 + 3.4 + zb) / 2, 14.3, y + 10.2, (z0 + 3.4 - zb) / 2);
  block(M.gold, 28.7, 0.12, 0.12, 0, y + 9.62, z0 + 3.4); block(M.lit, 26, 0.06, 0.16, 0, y + 9.08, z0 + 3); block(M.dark, 25, 0.12, z0 - zb, 0, y + 9.06, (z0 + zb) / 2);
  for (const s of [-1, 1]) {
    block(M.pearl, 1.1, 10, z0 + 0.8 - zb, s * 13.05, y + 4.6, (z0 + 0.8 + zb) / 2, { round: 0.3 }); addBox(s * 13.05, y - 0.4, (z0 + 0.8 + zb) / 2, 0.55, y + 9.6, (z0 + 0.8 - zb) / 2);
    for (let i = 0; i < 5; i++) { const z = zb + 1.5 + i * 2.5; block(M.wall, 0.16, 7.9, 2.2, s * 12.44, y + 4.35, z, { round: 0.06 }); block(M.lit, 0.05, 7.2, 0.07, s * 12.4, y + 4.4, z + 1.25); if (i < 4) block(M.dark, 0.34, 0.9, 1.7, s * 12.3, y + 1.1 + (i % 2) * 0.2, z, { round: 0.08 }); }
    for (let i = 0; i < 4; i++) block(M.lit, 0.16, 0.05, 9.4, s * (2.6 + i * 2.9), y + 8.98, (z0 + zb) / 2 + 0.3);
    block(M.lit, 0.16, 0.07, len - 0.6, s * 12.55, y + 0.02, (z0 + z1) / 2 + 0.3); block(M.pearl, 0.5, 0.34, len - 0.4, s * 12.98, y + 0.1, (z0 + z1) / 2 + 0.6, { round: 0.12 });
    { const g = new THREE.BoxGeometry(0.05, 0.95, len - 1.4).translate(s * 12.98, y + 0.72, (z0 + z1) / 2 + 0.4); put(M.pool, g); } block(M.gold, 0.1, 0.07, len - 1.2, s * 12.98, y + 1.23, (z0 + z1) / 2 + 0.4); addBox(s * 12.98, y, (z0 + z1) / 2 + 0.4, 0.12, y + 1.25, (len - 1.2) / 2);
    // tool walls either side of the door
    block(M.dark, 5.6, 3.3, 0.24, s * 8.4, y + 3.9, zb + 0.5, { round: 0.1 }); for (let i = 0; i < 3; i++) block(M.lit, 1.5, 0.05, 0.03, s * (6.7 + i * 1.7), y + 5.2, zb + 0.64); for (let i = 0; i < 12; i++) block(r() < 0.4 ? M.gold : M.wall, 0.12 + r() * 0.16, 0.5 + r() * 1.1, 0.1, s * (6.1 + i * 0.42), y + 4.2 - r() * 0.4, zb + 0.68, { round: 0.04 });
    block(M.wall, 5.8, 1.05, 1.3, s * 8.4, y + 0.53, zb + 1.2, { round: 0.08 }); addBox(s * 8.4, y, zb + 1.2, 2.9, y + 1.06, 0.65); block(M.dark, 6, 0.1, 1.44, s * 8.4, y + 1.1, zb + 1.2, { round: 0.04 }); for (let i = 0; i < 4; i++) block(M.gold, 0.5, 0.04, 0.05, s * (6.2 + i * 1.45), y + 0.72, zb + 1.87);
  }
  // back wall around the door
  { const w = DOOR.w / 2, side = 12.6 - w; for (const s of [-1, 1]) { block(M.wall, side, 9, 0.5, s * (w + side / 2), y + 4.5, zb + 0.1); addBox(s * (w + side / 2), y, zb + 0.1, side / 2, y + 9, 0.25); block(M.pearl, 0.55, DOOR.h + 0.5, 0.8, s * (w + 0.2), y + (DOOR.h + 0.5) / 2, zb + 0.35, { round: 0.12 }); block(M.lit, 0.07, DOOR.h - 0.1, 0.05, s * (w + 0.2), y + DOOR.h / 2, zb + 0.77); }
    block(M.wall, DOOR.w, 9 - DOOR.h, 0.5, 0, y + (9 + DOOR.h) / 2, zb + 0.1); addBox(0, y + DOOR.h, zb + 0.1, w, y + 9, 0.25); block(M.pearl, DOOR.w + 0.95, 0.6, 0.8, 0, y + DOOR.h + 0.3, zb + 0.35, { round: 0.12 }); block(M.gold, DOOR.w + 0.4, 0.07, 0.05, 0, y + DOOR.h + 0.3, zb + 0.77);
    // the lobby behind it: white panels and hoops of light, ending in a second door
    const d = DOOR.z - DOOR.back, zm = (DOOR.z + DOOR.back) / 2; block(M.dark, DOOR.w + 1, 0.2, d, 0, y - 0.09, zm); block(M.wall, DOOR.w + 1, 0.2, d, 0, y + DOOR.h + 0.1, zm); for (const s of [-1, 1]) block(M.wall, 0.4, DOOR.h, d, s * (w + 0.4), y + DOOR.h / 2, zm);
    for (let i = 0; i < 4; i++) { const z = DOOR.back + 0.9 + i * 1.4; for (const s of [-1, 1]) block(M.lit, 0.06, DOOR.h, 0.12, s * (w + 0.18), y + DOOR.h / 2, z); block(M.lit, DOOR.w, 0.05, 0.12, 0, y + DOOR.h - 0.02, z); }
    for (const s of [-1, 1]) { block(M.dark, w, DOOR.h, 0.3, s * (w / 2 + 0.02), y + DOOR.h / 2, DOOR.back + 0.1); block(M.gold, 0.06, DOOR.h, 0.05, s * 0.1, y + DOOR.h / 2, DOOR.back + 0.28); } }

  for (const [m, list] of bag) city.add(mergeGeometries(list), m, m !== M.lit && m !== M.warm && m !== M.star).userData.tower = true;

  /* The door itself: two leaves with half a star on each. They slide into the wall. */
  const leaves = [-1, 1].map(s => {
    const w = DOOR.w / 2, G = new THREE.Group(), add = (m, g) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; G.add(o); }, B = (m, a, b, c, x, yy, z, rd = 0.06) => add(m, new RoundedBoxGeometry(a, b, c, 2, rd).translate(x, yy, z));
    B(M.pearl, w, DOOR.h, 0.3, s * w / 2, DOOR.h / 2, 0); for (const [h, yy] of [[1.7, 1.05], [2.0, 5.0]]) B(M.wall, w - 0.5, h, 0.08, s * (w / 2 + 0.05), yy, 0.15, 0.03); B(M.gold, 0.05, DOOR.h - 0.1, 0.06, s * 0.05, DOOR.h / 2, 0.15, 0.02);
    const star = new THREE.Shape(); const pts = [[0, 1.25], [0.2, 0.26], [0.62, 0.36], [0.3, 0.12], [0.95, 0], [0.3, -0.12], [0.62, -0.36], [0.2, -0.26], [0, -1.25]]; pts.forEach(([a, b], i) => i ? star.lineTo(a, b) : star.moveTo(a, b)); const e = new THREE.ExtrudeGeometry(star, { depth: 0.05, bevelEnabled: false }); if (s < 0) e.rotateY(Math.PI).translate(0, 0, 0.05); add(M.gold, e.translate(s * 0.09, 3.05, 0.17));
    G.position.set(0, y, zb + 0.12); city.scene.add(G); return G;
  });
  const wall = addBox(0, y, zb + 0.1, DOOR.w / 2, y + DOOR.h, 0.2), back = addBox(0, y, DOOR.back + 0.05, DOOR.w / 2 + 0.6, y + DOOR.h, 0.2); void back;
  const door = { k: 0, to: 0, update(dt) { const k = clamp(door.k + Math.sign(door.to - door.k) * dt * 0.85); if (k === door.k) return; door.k = k; const e = smooth(0, 1, k) * (DOOR.w / 2 - 0.12); leaves.forEach((g, i) => { g.position.x = (i ? 1 : -1) * e; g.updateMatrix(); }); wall.y1 = k > 0.6 ? wall.y0 : y + DOOR.h; } };

  // deck surface with printed markings
  { const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024; const c = cv.getContext('2d'), k = 1024 / 26;
    c.fillStyle = '#33383b'; c.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.035})`; c.fillRect(r() * 1024, r() * 1024, 2 + r() * 14, 1 + r() * 3); }
    c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 2; for (let i = 0; i <= 6; i++) { c.beginPath(); c.moveTo((i * 4 + 1) * k, 0); c.lineTo((i * 4 + 1) * k, 1024); c.moveTo(0, i * 4.33 * k); c.lineTo(1024, i * 4.33 * k); c.stroke(); }
    const star = (R, q, a0) => { c.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 + a0, d = i % 2 ? R * 0.2 : i % 4 ? R * 0.48 : R; c.lineTo(512 + Math.sin(a) * d, 470 - Math.cos(a) * d); } c.closePath(); c.fillStyle = q; c.fill(); };
    c.strokeStyle = '#d8d3c4'; c.lineWidth = 8; c.beginPath(); c.arc(512, 470, 205, 0, 7); c.stroke(); c.lineWidth = 2.5; c.beginPath(); c.arc(512, 470, 186, 0, 7); c.stroke(); for (let i = 0; i < 72; i++) { const a = i / 72 * 6.2832, q = i % 6 ? 176 : 164; c.beginPath(); c.moveTo(512 + Math.cos(a) * 186, 470 + Math.sin(a) * 186); c.lineTo(512 + Math.cos(a) * q, 470 + Math.sin(a) * q); c.stroke(); } star(150, '#c39a62', 0);
    c.fillStyle = '#e8674a'; for (let i = 0; i < 3; i++) { c.save(); c.translate(512, 745 + i * 80); c.beginPath(); c.moveTo(-60, 0); c.lineTo(0, 42); c.lineTo(60, 0); c.lineTo(60, 24); c.lineTo(0, 66); c.lineTo(-60, 24); c.fill(); c.restore(); }
    c.fillStyle = '#d8d3c4'; for (const x of [96, 916]) for (let i = 0; i < 9; i++) c.fillRect(x, 60 + i * 105, 12, 66);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.flipY = false; tex.wrapT = THREE.MirroredRepeatWrapping;
    const g = new THREE.PlaneGeometry(25.4, z1 - zb).rotateX(-Math.PI / 2).translate(0, y + 0.02, zc), uv = g.attributes.uv, ps = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / 26 + 0.5, (ps.getZ(i) - z0 - 1) / 26);
    city.add(g, haze(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.36, metalness: 0.35 }), 'plain'), false); }
  city.hangarLight = new THREE.PointLight('#e4efe6', 170, 40, 1.8); city.hangarLight.position.set(0, y + 7.6, 22); city.scene.add(city.hangarLight);
  return door;
}
