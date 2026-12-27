/* Trees and grass. Crowns are sprigs of painted leaves on a few dozen small cards, lit as if the crown were round; further away
   the same tree has fewer and larger cards, and beyond that a plain shape. Grass blades stand only close to the camera. */
import { MID, coast, shore, street as own } from './metro.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise, fbm, smooth } from './util.js';
import { haze, U } from './sky.js';

const C0 = new THREE.Vector3(0, 4.7, 0);
/* aL: which surface (0 bark, 1 leaves), light that reaches this spot, how far it moves in the wind. */
function wood(sides, limbs, r) {
  const out = [], tube = (a, b, r0, r1, n) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), n, 1, true); g.translate(0, d.length() / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); out.push(g); }, V = (...a) => new THREE.Vector3(...a);
  tube(V(0, -0.1, 0), V(0.05, 0.5, 0), 0.34, 0.2, sides); tube(V(0.05, 0.5, 0), V(0.02, 2.5, 0.05), 0.2, 0.15, sides); tube(V(0.02, 2.5, 0.05), V(0, 5, 0), 0.15, 0.05, Math.max(3, sides - 2));
  for (let i = 0; i < limbs; i++) { const a = i * 2.4 + r(), y = 2.1 + i * 0.36, l = 1.7 - i * 0.12; tube(V(0, y, 0), V(Math.cos(a) * l, y + 1.1 + r() * 0.5, Math.sin(a) * l), 0.09, 0.03, 4); }
  const g = mergeGeometries(out.map(q => q.toNonIndexed())), n = g.attributes.position.count, A = new Float32Array(n * 3); for (let i = 0; i < n; i++) A[i * 3 + 1] = 0.75; g.setAttribute('aL', new THREE.BufferAttribute(A, 3)); return g;
}
function crown(count, size, seed) {
  const r = rng(seed), P = [], N = [], T = [], L = [], p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < count; i++) { // points spread evenly over a lumpy ball, some of them inside it
    const y = 1 - (i + 0.5) / count * 1.82, h = Math.sqrt(1 - y * y), t = i * 2.39996 + r() * 0.5, lump = 0.8 + 0.42 * noise(Math.cos(t) * 1.6 + 7 + seed, y * 1.8 + Math.sin(t) * 1.6 + 3), k = (i % 4 === 3 ? 0.5 : 0.92) * lump;
    p.set(Math.cos(t) * h * 2.35 * k, y * 2.05 * k, Math.sin(t) * h * 2.35 * k); n.set(p.x / 2.35, p.y / 2.05, p.z / 2.35).normalize(); v.set(r() - 0.5, r() * 0.7, r() - 0.5).multiplyScalar(1.3).add(n).normalize(); a.set(-v.z, 0, v.x); if (a.lengthSq() < 0.01) a.set(1, 0, 0); a.normalize(); b.crossVectors(v, a); const w = r() * 6.283, c = Math.cos(w), s = Math.sin(w), S = size * (0.82 + r() * 0.4) / 2, q = i % 4, u0 = (q & 1) / 2, v0 = (q >> 1) / 2;
    const at = (x, y1) => { const X = x * c - y1 * s, Y = x * s + y1 * c, o = p.clone().addScaledVector(a, X * S).addScaledVector(b, Y * S); P.push(o.x + C0.x, o.y + C0.y, o.z + C0.z); const m = o.clone().multiplyScalar(0.55).add(n); m.normalize(); N.push(m.x, m.y, m.z); T.push(u0 + (x + 1) / 4, v0 + (y1 + 1) / 4); const e = o.length() / 2.5; L.push(1, Math.min(1, 0.28 + 0.5 * e * e + 0.24 * (o.y / 2 + 0.5)), 0.3 + e * 0.5); };
    for (const [x, y1] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) at(x, y1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('aL', new THREE.Float32BufferAttribute(L, 3)); return g;
}
/* What throws the shadow: many small scraps, so that light falls through in patches. */
function dapple() {
  const r = rng(8), P = [], put = (x, y, z, s) => { for (let k = 0; k < 3; k++) { const a = k * 2.094 + r(), e = (r() - 0.5) * s; P.push(x + Math.cos(a) * s, y + e, z + Math.sin(a) * s); } }; for (let i = 0; i < 110; i++) { const y = 1 - (i + 0.5) / 110 * 1.8, h = Math.sqrt(1 - y * y), t = i * 2.39996, k = 0.45 + r() * 0.55; put(Math.cos(t) * h * 2.4 * k, 4.7 + y * 2.1 * k, Math.sin(t) * h * 2.4 * k, 0.55 + r() * 0.35); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); const t = new THREE.CylinderGeometry(0.12, 0.3, 4, 4, 1, true).translate(0, 2, 0).toNonIndexed(); t.deleteAttribute('uv'); return mergeGeometries([g, t]);
}
function blob(fine = 1) { let g = new THREE.IcosahedronGeometry(2.7, fine); const p = g.attributes.position, N = new Float32Array(p.count * 3), L = new Float32Array(p.count * 3), T = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.8 + 0.4 * noise(x + 9, y + z * 1.3 + 5); N.set([x / 2.7, y / 2.7, z / 2.7], i * 3); L.set([2, 0.45 + 0.2 * y / 2.7 + 0.25, 0], i * 3); p.setXYZ(i, x * k, 4.5 + y * k * 0.95, z * k); } g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setAttribute('aL', new THREE.BufferAttribute(L, 3)); return g; }

const leafMat = () => haze(new THREE.MeshStandardMaterial({ roughness: 0.78, side: THREE.DoubleSide }), 'leaf', sh => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aL; varying vec3 vA; varying vec2 vT; varying vec3 vO; uniform float uTime;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vA=aL; vT=uv; vO=position; { vec3 b=instanceMatrix[3].xyz; float f=uTime*1.3+b.x*.11+b.z*.07; transformed.xz+=(vec2(sin(f+position.y*.5),cos(f*.8+position.x))*.05+vec2(sin(uTime*3.7+position.x*3.+b.x),sin(uTime*3.1+position.z*3.))*.025)*aL.z; }`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vA; varying vec2 vT; varying vec3 vO; uniform sampler2D uLeaf; float gLf;`)
    .replace('#include <color_fragment>', `gLf=step(.5,vA.x); { vec3 tone=vec3(1.);
      #ifdef USE_INSTANCING_COLOR
        tone=vColor.rgb;
      #endif
      if(vA.x>.5&&vA.x<1.5){ vec4 q=texture2D(uLeaf,vT); if(q.a<.5) discard; diffuseColor.rgb=mix(vec3(.030,.060,.012),vec3(.150,.215,.045),q.r)*vA.y*tone*1.25; }
      else if(vA.x>1.5){ float n=fbm(vHazeW.xz*.9+vHazeW.y*.7); diffuseColor.rgb=mix(vec3(.022,.045,.010),vec3(.115,.165,.038),n)*vA.y*tone*1.3; }
      else { float n=surf(7.,vec2(atan(vO.z,vO.x)*.35,vO.y),1.6).r; diffuseColor.rgb=vec3(.20,.155,.115)*(.3+1.4*n)*vA.y; } }`)
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif(gLf>.5) normal=normalize(vNormal);')
    .replace('#include <emissivemap_fragment>', `{ vec3 V=normalize(cameraPosition-vHazeW); float t=pow(max(dot(-V,uSunDir),0.),3.)*.9+.12; if(gLf>.5&&vHazeW.y<14.) totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.66,.36)*.13*uNight; if(gLf>.5) totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.25,1.35,.45)*uSunCol*t*(uNight>.8?.1:1.)*citySun(); }`); // leaves let the sun through
});

export function trees(city, P, height, given, street = own) { // given: [x, z] of every tree, when they are known
  const r = city.r, r2 = rng(303), M = [], o = new THREE.Object3D(), put = (x, y, z, s) => { o.position.set(x, y, z); o.rotation.y = r() * 6; o.scale.setScalar(s); o.updateMatrix(); M.push(o.matrix.clone()); };
  const N = { big: 30, bank: 13, home: 7 }, W = { big: 108, bank: 84, home: 78 }; // inside the big park trees run on across the blocks
  if (given) for (const [x, z] of given) put(x, Math.max(0, height(x, z)), z, (street(x, z) ? 0.6 : 0.95) + r() * 0.7); else {
  for (const [x, z, use, turn] of city.parks) for (let i = 0; i < (N[use] ?? 34); i++) { const w = W[use] ?? 80, u = (r() - 0.5) * w, v = (r() - 0.5) * (use === 'home' ? 26 : w), a = x + (turn ? v : u), b = z + (turn ? u : v); if (!use || use === 'park' || shore(a, b) > 18 && b < coast(a) - 20) put(a, 0, b, (use === 'home' ? 0.6 : 0.8) + r() * 0.9); }
  for (let i = 0; i < 9000; i++) { const line = (Math.floor(r() * 82) - 40.5) * P + (r() < 0.5 ? 9.9 : -9.9), b = -5000 + r() * 6500, ax = r() < 0.5, x = ax ? line : b + 1700, z = ax ? b : line; if (Math.abs(Math.abs((((ax ? z : x) / P) % 1 + 1) % 1 - 0.5)) > 0.12 && street(x, z)) put(x, 0, z, 0.6 + r() * 0.35); }
  for (let i = -17; i < 17; i++) for (let j = -17; j < 17; j++) for (const ax of [0, 1]) { // the middle of the city: whole avenues of them
    const line = i * P + Math.round(MID.x / P) * P + P / 2, l2 = i * P + Math.round(MID.z / P) * P + P / 2; if (Math.abs(Math.sin(i * 12.9898 + ax * 78.233) * 43758.5453) % 1 < 0.22) continue; for (const e of [-9.9, 9.9]) for (let s = -35; s < 36; s += 14) { if (r2() < 0.16) continue; const u = s, x = ax ? line + e : (j + Math.round(MID.x / P)) * P + u, z = ax ? (j + Math.round(MID.z / P)) * P + u : l2 + e; if (street(x, z)) put(x, 0, z, 0.72 + r2() * 0.42); } }
  const town = M.length; for (let i = 0; i < 40000 && M.length < town + 6500; i++) { const x = (r() - 0.5) * 11000, z = -1400 + (r() - 0.55) * 11000; if (Math.hypot(x - MID.x, z - MID.z) < MID.r + 180) continue; const h = height(x, z); if ( h > 2 && h < 330 && fbm(x * 0.004, z * 0.004, 3) > 0.42) put(x, h - 0.6, z, 1.3 + r() * 1.7); }
  }
  const colors = M.map(() => { r(); r(); const a = r2(), k = 0.75 + r2() * 0.5; return new THREE.Color(k * (0.85 + a * 0.5), k, k * (0.8 + a * 0.2)); });
  const s = city.small ? 0.7 : 1, tree = (n, size, sides, limbs) => mergeGeometries([wood(sides, limbs, rng(4)), crown(n, size, 6)]), near = tree(city.small ? 64 : 96, 1.55, 8, 5), mid = tree(26, 2.35, 4, 0), low = tree(12, 3.1, 3, 0), far = blob(), shade = dapple(), mat = leafMat();
  city.sight.kind('tree', [[near, 0, 34 * s], [mid, 34 * s, 130 * s], [low, 130 * s, 1e9]], mat, { color: true, room: 256 }); // up close each tree picks its own shape; whole squares of far ones are drawn at once
  city.sight.kind('avenue', [[near, 0, 34 * s], [mid, 34 * s, 130 * s], [low, 130 * s, 480 * s]], mat, { color: true, room: 256 }); // rows along the kerbs, made up near the player (parked.js)
  const tile = city.scatter(M, mat, { shape: far, coarse: blob(0), a: 420 * s, shade, colors, size: given ? 8 : 4 }); city.sight.sow('tree', M, colors, tile);
}

/* Blades of grass on the park lawns, always the same patch carried along with the camera, and only while a park is near. */
export function tufts(city, P, small) {
  const n = small ? 5200 : 15000, W = small ? 30 : 44, r = rng(55), pos = [], tip = [], at = new Float32Array(n * 4);
  for (let k = 0; k < 4; k++) { const a = k * 1.7 + r(), x = (r() - 0.5) * 0.16, z = (r() - 0.5) * 0.16, h = 0.09 + r() * 0.09, w = 0.011, c = Math.cos(a) * w, s = Math.sin(a) * w, lx = (r() - 0.5) * 0.10, lz = (r() - 0.5) * 0.10; for (const [u, t] of [[-1, 0], [1, 0], [0.6, 0.55], [-1, 0], [0.6, 0.55], [-0.6, 0.55], [-0.6, 0.55], [0.6, 0.55], [0, 1]]) { pos.push(x + c * u + lx * t * t, h * t, z + s * u + lz * t * t); tip.push(t); } }
  for (let i = 0; i < n; i++) at.set([r() * W, r() * W, r() * 6.283, r()], i * 4);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(tip, 1)); g.setAttribute('aG', new THREE.InstancedBufferAttribute(at, 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, haze(new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide }), 'tufts', sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aT; attribute vec4 aG; varying vec2 vG; uniform highp sampler2D uPark; uniform float uTime;').replace('#include <begin_vertex>', /* glsl */`
      vec2 o=mod(aG.xy-cameraPosition.xz,${W}.)-${W / 2}., w=cameraPosition.xz+o; float R=length(o), k=1.-smoothstep(float(${W * 0.3}),${W * 0.49},R);
      vec2 cell=floor(w/${P}.+.5), q=w-cell*${P}., f=abs(fract(w/${P}.)-.5)*${P}.; float a=min(f.x,f.y), pd=min(abs(length(q)-17.),min(abs(q.x),abs(q.y))+step(length(q),17.)*9.);
      k*=step(.5,texelFetch(uPark,ivec2(clamp(cell+64.,0.,127.)),0).r)*step(.4,texelFetch(uPark,ivec2(clamp(cell+64.,0.,127.)),0).r)*step(13.7,a)*step(1.75,pd)*step(-.05,position.y)*(.75+.7*aG.w); float cs=cos(aG.z), sn=sin(aG.z);
      vec3 transformed=position*k; transformed.xz=mat2(cs,-sn,sn,cs)*transformed.xz+w; transformed.xz+=vec2(sin(uTime*2.1+w.x*.9+w.y*.5),cos(uTime*1.7+w.y*.8))*.022*aT*aT*k; if(k<=.01) transformed.y=-9.; vG=vec2(aT,aG.w);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <color_fragment>', 'diffuseColor.rgb=mix(vec3(.040,.066,.020),vec3(.19,.235,.075),vG.x)*(.75+.5*vG.y);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
  })); m.frustumCulled = false; m.receiveShadow = true; m.visible = false; city.scene.add(m);
  return cam => { m.visible = cam.y < 26 && city.parks.some(([x, z, use]) => use !== 'bank' && use !== 'home' && Math.abs(cam.x - x) < 41 + W / 2 && Math.abs(cam.z - z) < 41 + W / 2); };
}
