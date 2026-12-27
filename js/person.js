import * as THREE from 'three';
import { haze } from './sky.js';
import { Suit } from './suit.js';

/* The person inside the suit. It is one body on the same kind of skeleton as the suits, with the same joint names, so it
   stands, walks, runs and jumps with the suits' own routines (Suit.prototype) and follows any change made to them.
   The body, clothes and hair are the CC0 MakeHuman set, packed in persondata.js; pictures are in tex/person_*.webp.
   Nothing is fetched until load() is called. */
const bytes = (s, T) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); return new T(a.buffer); };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const pic = (n, srgb = true) => new Promise(ok => new THREE.TextureLoader().load(`tex/person_${n}.webp`, t => { t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; ok(t); }, undefined, () => ok(null)));

/* Skin lets some light through: the turn into shadow is warmer and softer, and the edge catches the sky. */
const flesh = m => haze(m, 'flesh', sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { float k=clamp(dot(normalize(vViewPosition),normal),0.,1.); totalEmissiveRadiance+=diffuseColor.rgb*vec3(.10,.035,.02)*(1.-k*.6); }`); });
const cloth = m => haze(m, 'cloth', sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { float k=1.-clamp(dot(normalize(vViewPosition),normal),0.,1.); totalEmissiveRadiance+=diffuseColor.rgb*k*k*.12; }`); });

/* Under the suit the clothes are pressed flat: each joint has its own amount, in metres, let go as the armour comes off it. */
const THIN = { value: new Float32Array(18) };
const slim = m => { const old = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m); m.onBeforeCompile = (sh, r) => { old?.call(m, sh, r); sh.uniforms.uThin = THIN; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uThin[18];').replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_SKINNING
    transformed -= objectNormal * (uThin[int(skinIndex.x)]*skinWeight.x + uThin[int(skinIndex.y)]*skinWeight.y + uThin[int(skinIndex.z)]*skinWeight.z + uThin[int(skinIndex.w)]*skinWeight.w);
  #endif`); }; m.customProgramCacheKey = () => 'slim' + (key ? key() : ''); return m; };

let job = null;
export const load = () => job ||= (async () => {
  const [data, ...t] = await Promise.all([import('./persondata.js').then(m => m.default), pic('skin'), pic('cloth'), pic('folds', false), pic('shoe'), pic('hair'), pic('brow'), pic('lash'), pic('eye')]);
  return { data, tex: { skin: t[0], cloth: t[1], folds: t[2], shoe: t[3], hair: t[4], brow: t[5], lash: t[6], eye: t[7] } };
})().catch(e => { job = null; throw e; });

export async function makePerson() {
  const { data, tex } = await load(), R = { ...data.rig }, me = Object.create(Suit.prototype);
  Object.assign(me, { rig: R, hipY: R.hipY, id: 'person', k: {}, fire: [0, 0], stride: 0, jets: [], plates: [], lods: [], near: true, assembleT: 9, glowCol: new THREE.Color('#fff'), mats: { ember: {}, glow: {} }, sheet: { uHeat: {} }, wash: {}, core: {} });
  const root = me.root = new THREE.Group(), body = me.body = new THREE.Group(), J = me.J = {}; root.add(body);
  const joint = (n, par, x, y, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.name = n; par.add(g); return J[n] = g; }, spot = (n, par, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); par.add(o); return J[n] = o; };
  const hips = joint('hips', body, 0, R.hipY), chest = joint('chest', hips, 0, R.chest, R.chestZ), neck = joint('neck', chest, 0, R.neck, R.neckZ); joint('head', neck, 0, R.head, R.headZ);
  for (const [s, n] of [[1, 'R'], [-1, 'L']]) {
    const sh = joint('sh' + n, chest, s * R.shX, R.shY, R.shZ); joint('cap' + n, sh, 0, 0); const wr = joint('wr' + n, joint('el' + n, sh, 0, -R.upper), 0, -R.fore); joint('fing' + n, wr, 0, -R.palm);
    const an = joint('an' + n, joint('kn' + n, joint('hp' + n, hips, s * R.hipX, -R.hipDrop), 0, -R.thigh), 0, -R.shin); spot('sole' + n, an, 0, -R.sole, 0); spot('palm' + n, wr, -s * 0.03, -R.palm * 0.6, 0); spot('tip' + n, wr, s * 0.05, -0.05, -0.04);
  }
  spot('core', chest, ...R.core);

  const std = o => new THREE.MeshStandardMaterial(o), cards = map => haze(std({ map, roughness: 0.62, side: THREE.DoubleSide, alphaTest: 0.35, transparent: false }), 'mover');
  const skin = flesh(new THREE.MeshPhysicalMaterial({ map: tex.skin, roughness: 0.52, specularIntensity: 0.55, clearcoat: 0.08, clearcoatRoughness: 0.5 }));
  const M = { face: skin, skin, cloth: cloth(std({ map: tex.cloth, normalMap: tex.folds, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.88 })), shoe: haze(std({ map: tex.shoe, roughness: 0.5 }), 'mover'), hair: cards(tex.hair), brow: cards(tex.brow), lash: cards(tex.lash), eye: haze(new THREE.MeshPhysicalMaterial({ map: tex.eye, roughness: 0.2, clearcoat: 0.45, clearcoatRoughness: 0.03 }), 'mover') };
  M.hair.color.set('#8a7060'); M.brow.color.set('#5a463a'); M.brow.alphaTest = 0.02; M.brow.transparent = true; M.brow.depthWrite = false; M.lash.color.set('#1a1412'); M.lash.alphaTest = 0.02; M.lash.transparent = true; M.lash.depthWrite = false; me.skins = M;
  new Set(Object.values(M)).forEach(slim); me.thin = (n, v) => { const i = data.joints.indexOf(n); if (i >= 0) THIN.value[i] = v; }; me.loose = () => { THIN.value.fill(0); me.fit(null); };
  /* Inside a suit his joints move to the suit's own, so that arms, legs and head sit in the middle of the armour. `k` gives the share for a joint. */
  const FIT = ['neck', 'head', ...['R', 'L'].flatMap(n => ['sh', 'el', 'wr', 'hp', 'kn', 'an'].map(j => j + n))], home = Object.fromEntries(FIT.map(j => [j, J[j].position.clone()])), goal = V();
  me.fit = (S, k) => { for (const j of FIT) { const e = S ? k(j) : 0; if (e > 0 || me.fitted) J[j].position.lerpVectors(home[j], goal.copy(S?.[j].position || home[j]), e); } const h = S ? k('head') : 0; if (h > 0 || me.fitted) { J.head.scale.setScalar(1 - 0.17 * h); J.head.position.z += 0.016 * h; } me.fitted = !!S; };
  const bones = data.joints.map(n => J[n]), inv = data.joints.map(n => new THREE.Matrix4().fromArray(data.bind[n])), skel = new THREE.Skeleton(bones, inv), heads = [];
  for (const p of data.parts) {
    const g = new THREE.BufferGeometry(), q = bytes(p.p, Uint16Array), P = new Float32Array(p.n * 3); for (let i = 0; i < P.length; i++) P[i] = p.lo[i % 3] + q[i] / 65535 * (p.hi[i % 3] - p.lo[i % 3]);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(bytes(p.nm, Int8Array), v => v / 127), 3)); g.setAttribute('uv', new THREE.BufferAttribute(bytes(p.uv, Uint16Array), 2, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(bytes(p.j, Uint8Array), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(bytes(p.w, Uint8Array), 4, true)); g.setIndex(new THREE.BufferAttribute(bytes(p.i, Uint16Array), 1));
    const m = new THREE.SkinnedMesh(g, M[p.name]); m.name = p.name; m.bind(skel, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = p.name !== 'brow' && p.name !== 'lash' && p.name !== 'eye'; root.add(m); if (!['skin', 'cloth', 'shoe'].includes(p.name)) heads.push(m);
  }

  /* The reactor: an eight-pointed lodestar behind glass in a brass ring, set into the chest. */
  { const o = me.star = new THREE.Group(); o.position.set(...R.core); o.position.z -= 0.004; o.rotation.x = R.coreTilt; chest.add(o); const add = (g, m) => { const q = new THREE.Mesh(g, m); q.castShadow = false; o.add(q); return q; };
    const metal = haze(std({ color: '#b99258', roughness: 0.28, metalness: 1 }), 'mover'), dark = haze(std({ color: '#15181a', roughness: 0.4, metalness: 0.7 }), 'mover'), lit = me.lit = haze(std({ color: '#050505', roughness: 0.25, emissive: '#fff', emissiveIntensity: 3 }), 'mover'), soft = me.soft = haze(std({ color: '#050505', roughness: 0.3, emissive: '#fff', emissiveIntensity: 0.6 }), 'mover');
    add(new THREE.CylinderGeometry(0.044, 0.05, 0.022, 40).rotateX(Math.PI / 2), dark); add(new THREE.TorusGeometry(0.0435, 0.0042, 10, 48).translate(0, 0, 0.011), metal); add(new THREE.CircleGeometry(0.04, 40).translate(0, 0, 0.0112), soft); add(new THREE.TorusGeometry(0.0335, 0.0012, 6, 48).translate(0, 0, 0.0122), lit);
    const s = new THREE.Shape(); for (let i = 0; i <= 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? 0.0095 : i % 4 ? 0.019 : 0.031; i ? s.lineTo(Math.sin(a) * r, Math.cos(a) * r) : s.moveTo(0, r); } add(new THREE.ShapeGeometry(s).translate(0, 0, 0.0126), lit);
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; add(new THREE.BoxGeometry(0.0036, 0.009, 0.004).translate(0, 0.0385, 0.0125).rotateZ(a), metal); }
  }

  me.tint = c => { me.glowCol.copy(c); me.lit.emissive.copy(c).lerp(new THREE.Color('#fff'), 0.25); me.soft.emissive.copy(c); };
  /* One step: the same pose as a suit gets, without anything that belongs to engines and weapons. */
  const plain = { thrust: 0, fly: 0, bank: 0, aim: null, beam: 0, spin: 0, lotus: 0, takeoff: 0, rise: 0, palms: null, drop: 0, boots: 0, charge: 0, kick: 0, brace: 0, recoil: null, roll: 0, vel: null, kneel: 0, push: null, sway: null, jets: null };
  me.step = (dt, s) => { me.pose(dt, { ...s, ...plain, arms: [0, 0] }); const b = 0.85 + 0.15 * Math.sin(s.t * 2.1); me.lit.emissiveIntensity = 2.3 * b; me.soft.emissiveIntensity = 0.3 * b; for (const m of heads) m.visible = J.head.visible; };
  return me;
}
