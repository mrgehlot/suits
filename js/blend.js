/* Suits modelled in Blender. Each has its own folder, suits/<id>/: shape.js holds a near and a far copy, the numbers of its
   joints and the places of its thrusters; mask, normal and wear are its
   pictures. pack.mjs, kept beside the models, makes these files.
   The skeleton, thrusters and poses are the game's own (suit.js): here the rigid pieces are loaded and given their surface. */
import * as THREE from 'three';
import { haze } from './sky.js';

/* Suits made this way, by id. */
export const BLENDER = window.__blender || ['heron', 'tracer', 'classic', 'bulwark', 'stealth'];
const BASE = { hipY: 1.13, hipDrop: 0.05, hipX: 0.11, thigh: 0.5, shin: 0.445, chest: 0.14, shX: 0.256, shY: 0.291, shZ: -0.04, upper: 0.3, fore: 0.25, neck: 0.36, head: 0.071, splay: 0.07, arm: 0.12, headMove: 0.8, hand: 1.12, sole: 0.14, metal: 1 };
const done = {}, jobs = {}, small = matchMedia('(pointer:coarse)').matches;
export const model = id => done[id];

const bytes = (s, T) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); return new T(a.buffer); };
/* The shapes come deflated, with bytes of equal weight kept together and each number stored as the step from the one before (shrink.mjs). */
async function unpack(shape) {
  if (!shape.packed || shape.raw) return; const z = bytes(shape.data, Uint8Array); shape.raw = new Uint8Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); shape.data = null; let at = 0;
  for (const set of [shape.near, shape.far]) for (const r of Object.values(set)) { r.at = at; at += r.n * (r.uv ? 14 : 10) + r.m * 3; }
}
function steps(raw, at, n, stride) { const o = new Uint16Array(n * stride); for (let c = 0; c < stride; c++) { let last = 0; const a = at + c * n * 2, b = a + n; for (let i = 0; i < n; i++) { const d = raw[a + i] | raw[b + i] << 8; last = last + (d >> 1 ^ -(d & 1)) & 65535; o[i * stride + c] = last; } } return o; }
/* One piece, measured from its joint. */
function piece(r, raw) {
  const { n, m } = r, p = steps(raw, r.at, n, 3), k = steps(raw, r.at + n * 6, n, 2), P = new Float32Array(n * 3), N = new Float32Array(n * 3), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) P[i * 3 + c] = r.lo[c] + p[i * 3 + c] / 16383 * (r.hi[c] - r.lo[c]);
    let x = k[i * 2] / 4095 - 1, y = k[i * 2 + 1] / 4095 - 1; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)]; const l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l;
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); if (r.uv) g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(steps(raw, r.at + n * 10, n, 2), v => v / 16383), 2));
  const I = new (n > 65535 ? Uint32Array : Uint16Array)(m), q = r.at + n * (r.uv ? 14 : 10); for (let i = 0, top = 0; i < m; i++) { const d = raw[q + i] | raw[q + m + i] << 8 | raw[q + 2 * m + i] << 16; I[i] = top - d; if (!d) top++; }
  g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
}
const rest = () => new Promise(r => setTimeout(r));
async function pieces(set, raw) { const out = {}; let n = 0; for (const [key, r] of Object.entries(set)) { out[key] = piece(r, raw); if (++n % 6 === 0) await rest(); } return out; }
/* Phones get the pictures at half size (mask.s.webp and so on): three for each suit would fill their memory, and it is less to download. */
const picture = url => new THREE.ImageLoader().loadAsync(small ? url.replace('.webp', '.s.webp') : url).then(img => { const t = new THREE.Texture(img); t.flipY = false; t.anisotropy = 8; t.needsUpdate = true; return t; });
/* Fetches a suit once and keeps it. */
export function loadModel(id) {
  return jobs[id] ||= (async () => {
    const at = `suits/${id}`, [shape, mask, normal, wear] = await Promise.all([import(`../${at}/shape.js`).then(m => m.default), picture(`${at}/mask.webp`), picture(`${at}/normal.webp`), picture(`${at}/wear.webp`).catch(() => null)]);
    // a point is given for the R side, or for a pair at once; the L side is its mirror
    const points = { ...shape.points }; for (const n of ['palm', 'ball', 'heel', 'screen']) { const p = points[n + 'R'] || points[n]; if (!p) continue; points[n + 'R'] = p; points[n + 'L'] ||= { ...p, at: [-p.at[0], p.at[1], p.at[2]] }; }
    await unpack(shape); const near = await pieces(shape.near, shape.raw), far = await pieces(shape.far, shape.raw); shape.raw = null;
    done[id] = { near, far, mask, normal, wear, rig: { ...BASE, ...shape.rig }, points };
  })().catch(e => { delete jobs[id]; throw e; });
}

/* Painted armour. mask: roughness, second colour, light lines; normal: the relief, and in blue the shade in the creases. */
export function armour() {
  const u = { uMask: { value: null }, uRelief2: { value: null }, uBare: { value: null }, uHasBare: { value: 0 }, uSecond: { value: new THREE.Color() }, uHot: { value: new THREE.Color() }, uHeat: { value: 3 }, uWear: { value: 1 } };
  const m = haze(new THREE.MeshPhysicalMaterial({ defines: { USE_UV: '' } }), 'blend', sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMask,uRelief2,uBare; uniform vec3 uSecond,uHot; uniform float uHeat,uWear,uHasBare; vec3 gM,gN; float gBare;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        gM=texture2D(uMask,vUv).rgb; gN=texture2D(uRelief2,vUv).rgb; gBare=smoothstep(.45,.75,gM.r+(texture2D(uNoise,vUv*9.).r-.5)*.5)*min(uWear,1.)*.35;
        if(uHasBare>.5) gBare=clamp(texture2D(uBare,vUv).r*uWear,0.,1.);
        diffuseColor.rgb=mix(mix(diffuseColor.rgb,uSecond,gM.g),mix(vec3(.34,.33,.31),vec3(.66,.65,.63),uHasBare),gBare)*mix(.35,1.,gN.b)*(1.-gM.b*.7);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*.35+gM.r*.65,.05,1.);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,1.,gBare);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec2 s0=dFdx(vUv), s1=dFdy(vUv); vec3 a=cross(q1,normal), b=cross(normal,q0), T=a*s0.x+b*s1.x, B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B));
          vec2 n=gN.rg*2.-1.; if(d>0.) normal=normalize(normal*sqrt(max(0.,1.-dot(n,n)))+(T*n.x-B*n.y)*inversesqrt(d)*faceDirection); }`)
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal=normalize(mix(nonPerturbedNormal,normal,.7));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=mix(uHot,uHot*.3+vec3(.7,.62,.55),pow(gM.b,5.)*.5)*gM.b*uHeat;');
  });
  m.userData.u = u; return m;
}
