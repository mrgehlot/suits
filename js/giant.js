/* Breakwater, the giant machine. It wades out of the water on four legs and walks into the city, through whatever stands in its way.
   Its guns, missile rack, head and legs can be shot off in any order. With two legs gone it falls. Then the three armour shells
   on its back can be torn off, and under them is the core. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V, R, cast, surface, SEA, clamp, damp, smooth } from './boss.js';
import { haze, U, STATIC, MIRROR } from './sky.js';
import { height } from './city.js';
import { CITY } from './place.js';

const UP = V(0, 1, 0), a0 = V(), a1 = V(), a2 = V(), a3 = V(), q0 = new THREE.Quaternion(), m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4(), C = h => new THREE.Color(h);
const STAND = 74, THIGH = 32, SHIN = 80, PACE = 8, WAY = CITY.giant;
const RUST = { c: C('#8a3c20'), k: [0.25, 0.62, 0] }, DARK = { c: C('#23282b'), k: [0.75, 0.5, 0] }, STEEL = { c: C('#737a7c'), k: [0.9, 0.42, 0] }, CREAM = { c: C('#c9b994'), k: [0.1, 0.7, 0] }, BLACK = { c: C('#0c0e0f'), k: [0.3, 0.8, 0] }, AMBER = { c: C('#ff9a2a'), k: [0, 0.5, 5] }, WARM = { c: C('#ffd9a0'), k: [0, 0.5, 2.2] }, RED = { c: C('#ff3a14'), k: [0, 0.5, 6] };
/* what has to be shot at: hit points, how far round its middle a shot counts */
const HP = { gun: 520, rack: 520, head: 700, leg: 900, shell: 620, core: 2400 };

/* ---------- building ---------- */
const slab = (w, h, d, b = 0.35) => { const x = w / 2 - b, y = h / 2 - b, s = new THREE.Shape([[-x, -y - b], [x, -y - b], [x + b, -y], [x + b, y], [x, y + b], [-x, y + b], [-x - b, y], [-x - b, -y]].map(p => new THREE.Vector2(...p))); return new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1 }).translate(0, 0, -d / 2 + b); };
const cyl = (r0, r1, h, n = 20) => new THREE.CylinderGeometry(r1, r0, h, n);
const warp = (g, f) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i), p.getY(i), p.getZ(i))); g.computeVertexNormals(); return g; };
class Bin {
  constructor() { this.l = []; }
  add(g, s, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed(); g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z); const n = g.attributes.position.count, c = new Float32Array(n * 3), k = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c.set([s.c.r, s.c.g, s.c.b], i * 3); k.set(s.k, i * 3); }
    for (const a in g.attributes) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 3)); this.l.push(g); return this;
  }
  both(make, s, x, y, z, rx = 0, ry = 0, rz = 0) { this.add(make(), s, x, y, z, rx, ry, rz); return this.add(make(), s, -x, y, z, rx, -ry, -rz); }
  mesh(u) { const m = new THREE.Mesh(mergeGeometries(this.l), metal(u)); m.layers.enable(STATIC); m.layers.enable(MIRROR); m.userData.u = u; return m; }
}
/* One surface for the whole machine: painted plates with seams, rust that runs down from them, soot where it is damaged, lamps.
   The city's building shadows are left out, since the map they come from also holds the machine's own shadow on the streets. */
const look = () => ({ uDmg: { value: 0 }, uLamp: { value: 1 }, uHurt: { value: 0 } });
const metal = u => haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide }), 'giant', sh => {
  Object.assign(sh.uniforms, u);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aK; varying vec3 vK,vLp,vLn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=aK; vLp=position; vLn=normal;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vK,vLp,vLn; uniform float uDmg,uLamp,uHurt; float gR,gM; vec3 gE;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 an=abs(vLn); vec2 q=an.x>an.y&&an.x>an.z?vLp.zy:an.y>an.z?vLp.xz:vLp.xy; float px=max(length(fwidth(q)),1e-3), lamp=step(.5,vK.z);
        vec2 S=vec2(9.6,6.4), g=q/S+.37; vec2 ce=floor(g), f=fract(g); float cut=h21(ce+1.3); vec2 S2=S; if(cut<.34){ S2.x*=.5; f.x=fract(f.x*2.); ce.x+=.5*step(.5,fract(g.x)); } else if(cut<.6){ S2.y*=.5; f.y=fract(f.y*2.); ce.y+=.5*step(.5,fract(g.y)); }
        vec2 e=(.5-abs(f-.5))*S2; float seam=max(thin(e.x,.09,px),thin(e.y,.09,px))*(1.-lamp), far=smoothstep(.25,1.4,px), row=ce.y; g=ce+.01;
        vec2 ri=vec2(min(e.x,e.y),e.x<e.y?q.y:q.x); float rivet=(1.-smoothstep(.10,.16,length(vec2(ri.x-.42,(fract(ri.y/.8)-.5)*.8))))*(1.-smoothstep(.05,.14,px))*(1.-lamp);
        float id=h21(ce*1.7+3.7), n=fbm(q*.11+id*3.*(1.-far)), run=fbm(vec2(q.x*.55+7.,q.y*.07)), fine=fbm(q*.9);
        vec3 c=diffuseColor.rgb; c*=1.+(id-.5)*.34*(1.-far*.5); c*=.82+.36*fbm(q*.045+9.); c=mix(c,vec3(dot(c,vec3(.35)))*vec3(1.05,1.,.92),.22*smoothstep(.35,.7,n)); float rust=smoothstep(.47,.68,run*.62+n*.42)*(1.-lamp); c=mix(c,vec3(.13,.062,.034)*(.7+.8*fine),rust*.75);
        float chip=smoothstep(.60,.66,fine*.55+seam*.10+n*.32)*(1.-far)*(1.-lamp); c=mix(c,vec3(.30,.30,.29),chip*.8); c*=1.-seam*.6; c*=1.+rivet*.5; float drip=smoothstep(.45,.8,run)*(1.-smoothstep(0.,3.5,e.y))*(1.-far); c*=1.-.45*drip*(1.-lamp);
        float burn=smoothstep(1.02-uDmg*.95,1.2-uDmg*.75,n*.7+fine*.45); c=mix(c,vec3(.018,.016,.015),burn*(1.-lamp)); float ember=burn*smoothstep(.60,.72,fbm(q*.5+uTime*.03))*step(.05,uDmg)*(1.-lamp);
        gR=clamp(vK.y+rust*.3+burn*.3+(fine-.5)*.25-chip*.2,.2,1.); gM=mix(vK.x*(1.-rust)*(1.-burn),.9,chip*.8); gE=diffuseColor.rgb*vK.z*uLamp+vec3(2.6,.62,.10)*ember*uDmg*uLamp+vec3(1.,.55,.25)*uHurt*.5; diffuseColor.rgb=mix(c,vec3(.02),lamp); }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gM;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gE;')
    .replace('directLight.color *= citySun();', 'directLight.color *= 1.;');
});

export class Giant {
  constructor(F) { this.F = F; this.root = new THREE.Group(); this.marks = [0.3, 0.55]; this.tops = []; }
  async build() {
    const { G } = this.F, rest = () => new Promise(r => setTimeout(r, window.__manual ? 0 : 12)); this.parts = {}; this.root.visible = false; this.root.rotation.order = 'YXZ';
    this.hull = this.makeHull(); this.root.add(this.hull); await rest(); this.makeWeapons(); await rest(); this.makeCore(); await rest(); this.makeLegs(); G.scene.add(this.root);
    this.eyeBeam = G.fx.big.map(m => { const n = new THREE.Mesh(m.geometry, m.material.clone()); n.material.uniforms.uTime = U.uTime; n.userData.r = m.userData.r * 1.5; n.visible = false; n.frustumCulled = false; n.renderOrder = 9; G.scene.add(n); return n; });
    /* The two shadow maps of the city are drawn once and kept, so the machine must not be in them when the wide one is drawn. */
    const sky = G.sky, off = f => (...a) => { const v = this.root.visible, t = this.tops.map(x => x.o.visible); this.root.visible = false; this.tops.forEach(x => { x.o.visible = false; }); try { return f(...a); } finally { this.root.visible = v; this.tops.forEach((x, i) => { x.o.visible = t[i]; }); } }; sky.renew = off(sky.renew.bind(sky)); sky.bake = off(sky.bake.bind(sky));
  }
  piece(id, bin, par, x, y, z) { const o = new THREE.Group(), u = look(); o.add(bin.mesh(u)); o.position.set(x, y, z); par.add(o); return this.parts[id] = { id, o, u, par, at: o.position.clone(), q: o.quaternion.clone() }; }
  makeHull() {
    const b = new Bin(), nose = g => warp(g, (x, y, z) => { const k = smooth(16, 30, z), t = smooth(-20, -30, z); return [x * (1 - 0.34 * k - 0.2 * t), y * (1 - 0.25 * k) + 1.5 * k, z]; });
    b.add(nose(slab(35, 13, 60, 1.6)), RUST, 0, 0, 0); b.add(nose(slab(29, 5, 54, 1)), DARK, 0, -7.6, 0); b.add(slab(26, 6, 44, 1.2), DARK, 0, 8.6, -2); b.add(slab(22, 1.2, 40, 0.4), STEEL, 0, 12, -2);
    // side plates stand off the hull, each a little different, with a pale band along them
    for (let i = 0; i < 5; i++) { const z = -21 + i * 10.4; b.both(() => slab(1.4, 8.6, 9.6, 0.5), i % 2 ? RUST : { c: C('#74331c'), k: RUST.k }, 18.4 - (i === 4 ? 1.6 : 0), 1.2, z, 0, i === 4 ? -0.16 : 0, 0.07); b.both(() => slab(0.5, 1.5, 9.2, 0.15), CREAM, 19.4 - (i === 4 ? 1.6 : 0), 3.4, z, 0, i === 4 ? -0.16 : 0, 0.07); }
    for (const s of [-1, 1]) for (const z of [-19, 19]) { b.add(cyl(6.4, 6.4, 7, 28), DARK, s * 18, -1, z, 0, 0, Math.PI / 2); b.add(cyl(4.8, 4.8, 8.6, 28), STEEL, s * 18.4, -1, z, 0, 0, Math.PI / 2); b.add(new THREE.TorusGeometry(5.6, 0.35, 8, 36), STEEL, s * 21.6, -1, z, 0, Math.PI / 2); }
    // wheelhouse, with lit windows: the only things on it at a human size
    b.add(slab(13, 8, 11, 0.8), CREAM, 0, 16, -15); b.add(slab(15, 1, 13, 0.3), DARK, 0, 20.4, -15); b.add(slab(9, 5, 8, 0.6), CREAM, 0, 23, -15.5); b.add(slab(10.4, 0.7, 9.4, 0.25), DARK, 0, 25.8, -15.5);
    for (const [w, y, z] of [[13, 17.6, -9.45], [9, 23.6, -11.45]]) for (let i = 0; i < w - 2; i++) b.add(slab(0.72, 1.1, 0.2, 0.05), WARM, i - (w - 3) / 2, y, z); for (let i = 0; i < 9; i++) b.both(() => slab(0.2, 1.1, 0.72, 0.05), WARM, 6.55, 17.6, -19 + i);
    b.add(cyl(0.5, 0.25, 15, 10), STEEL, 0, 33, -17); for (const y of [30, 34, 38]) b.add(slab(5 - (y - 30) * 0.3, 0.25, 0.25, 0.05), STEEL, 0, y, -17); b.add(new THREE.SphereGeometry(0.6, 12, 8), RED, 0, 40.8, -17);
    // funnels, pipes, vents, winches, deck lamps
    b.both(() => cyl(2.6, 2.1, 13, 24), RUST, 9, 18, -20, -0.12); b.both(() => cyl(2.25, 2.25, 2.4, 24), BLACK, 9, 24.6, -20.8, -0.12); b.both(() => cyl(2.7, 2.6, 1.2, 24), CREAM, 9, 20.6, -20.3, -0.12);
    for (const [x, y, r] of [[13.6, 11, 0.7], [15, 9.6, 0.5], [12.2, 12.4, 0.4]]) b.both(() => cyl(r, r, 40, 10), STEEL, x, y, -3, Math.PI / 2); for (let i = 0; i < 6; i++) b.both(() => slab(1.2, 2.6, 0.5, 0.12), BLACK, 14.2, 10.4, -20 + i * 7);
    for (let i = 0; i < 7; i++) b.both(() => slab(4.6, 0.35, 1, 0.1), BLACK, 9.5, 12.8, -8 + i * 1.6, -0.5); b.both(() => cyl(1.5, 1.5, 4, 16), DARK, 8.5, 13.6, 18, 0, 0, Math.PI / 2); for (const z of [-25, -8, 9, 24]) b.both(() => new THREE.SphereGeometry(0.55, 10, 8), AMBER, z === 24 ? 13 : 18.6, z === 24 ? 6.6 : 6.4, z);
    for (let i = 0; i < 9; i++) b.add(slab(24 - Math.abs(i - 4) * 1.2, 0.6, 1.2, 0.2), STEEL, 0, -10.2, -20 + i * 5); b.add(cyl(10.4, 9.4, 4.4, 36), DARK, 0, 13.6, 4); b.add(new THREE.TorusGeometry(9.2, 0.7, 10, 44), STEEL, 0, 15.8, 4, Math.PI / 2); b.add(cyl(3.4, 4, 6, 20), DARK, 0, 2, 31, Math.PI / 2);
    for (const y of [12.9, 13.4]) { b.both(() => slab(0.09, 0.09, 40, 0.02), CREAM, 10.8, y, -2); b.add(slab(21.6, 0.09, 0.09, 0.02), CREAM, 0, y, 18); } for (let i = 0; i < 17; i++) b.both(() => slab(0.09, 1.2, 0.09, 0.02), CREAM, 10.8, 12.9, -22 + i * 2.5);
    for (let i = 0; i < 9; i++) b.both(() => slab(1.3, 0.1, 0.1, 0.02), STEEL, 3.4, 13 + i * 0.75, -9.2); for (const [x, z, w, h] of [[6.5, 13, 3, 1.6], [-7, 14.5, 2.4, 2.2], [8.6, -7, 2, 1.8], [-8.8, -5.5, 2.6, 1.3]]) b.add(slab(w, h, w * 1.2, 0.2), x > 0 ? STEEL : DARK, x, 12.6 + h / 2, z);
    const u = this.hu = look(), g = new THREE.Group(); g.add(b.mesh(u)); g.add(this.plate()); return g;
  }
  /* a painted number and hazard stripes, which give it a size */
  plate() { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#c9b994'; g.font = '700 210px "Saira Extra Condensed", Saira, sans-serif'; g.textBaseline = 'middle'; g.fillText('B-07', 18, 136); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { g.globalAlpha = Math.random() * 0.8; g.beginPath(); g.arc(Math.random() * 512, Math.random() * 256, Math.random() * 5, 0, 7); g.fill(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = haze(new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }), 'plain'), o = new THREE.Group(); for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(17, 6.5), m); p.position.set(s * 13.2, 8.8, -2); p.rotation.y = s * Math.PI / 2; o.add(p); } return o; }
  makeWeapons() {
    for (const [id, s] of [['gunR', 1], ['gunL', -1]]) { const b = new Bin(); b.add(cyl(5, 4.6, 3, 28), DARK, 0, 1, 0); b.add(new THREE.TorusGeometry(4.7, 0.25, 8, 32), AMBER, 0, 2.4, 0, Math.PI / 2); const P = this.piece(id, b, this.hull, s * 14.5, 11.5, 18), t = new Bin();
      t.add(warp(slab(8.4, 5.6, 11, 0.9), (x, y, z) => [x * (1 - 0.18 * smooth(0, 5, z)), y * (1 - 0.2 * smooth(0, 5, z)), z]), RUST, 0, 0, -0.5); t.add(slab(9.4, 2, 7, 0.5), DARK, 0, -1.6, -1.5); t.add(slab(5, 1.2, 5, 0.3), CREAM, 0, 3.2, -1.8); for (const x of [-1.9, 1.9]) { t.add(cyl(1.15, 1, 7, 18), DARK, x, 0, 7, Math.PI / 2); t.add(cyl(0.72, 0.72, 12, 18), STEEL, x, 0, 12, Math.PI / 2); t.add(cyl(1.15, 1.15, 2, 18), DARK, x, 0, 18, Math.PI / 2); t.add(cyl(0.7, 0.7, 0.3, 16), AMBER, x, 0, 19, Math.PI / 2); }
      const top = new THREE.Group(); top.add(t.mesh(P.u)); top.position.y = 5; P.o.add(top); P.top = top; P.r = 5.6; P.name = 'Gun'; P.mid = V(0, 5, 0); P.cd = 2 + s; }
    { const b = new Bin(); b.add(slab(17, 3, 7, 0.6), DARK, 0, 0, 0); b.add(slab(18, 8, 8, 0.8), RUST, 0, 5, 0, 0.5); for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) { const x = -6.8 + i * 3.4, y = 3.4 + j * 3.4; const a = V(x, y - 5, 4.05).applyAxisAngle(V(1, 0, 0), 0.5 - Math.PI * 0); b.add(cyl(1.3, 1.3, 0.5, 18), STEEL, a.x, 5 + a.y, a.z, Math.PI / 2 + 0.5); b.add(cyl(1, 1, 0.6, 18), BLACK, a.x, 5 + a.y, a.z + 0.05, Math.PI / 2 + 0.5); b.add(cyl(0.4, 0.4, 0.7, 12), RED, a.x, 5 + a.y, a.z + 0.05, Math.PI / 2 + 0.5); } const P = this.piece('rack', b, this.hull, 0, 11.6, -26.5); P.o.rotation.y = 0; P.o.children[0].rotation.x = -0.9; P.r = 7.5; P.name = 'Missile rack'; P.mid = V(0, 4.5, -1); }
    { const b = new Bin(), jaw = (g, a, c) => warp(g, (x, y, z) => [x * (1 - a * smooth(-6, 8, z)), y * (1 - c * smooth(-6, 8, z)), z]); b.add(jaw(slab(16, 6, 15, 1.1), 0.3, 0.35), RUST, 0, 2.6, 6); b.add(jaw(slab(14, 4, 13, 0.9), 0.35, 0.4), DARK, 0, -2.4, 5.5); b.add(slab(10.6, 1.1, 1.4, 0.3), RED, 0, 0.35, 12.6); b.add(slab(12.6, 0.6, 2.6, 0.2), BLACK, 0, 1.35, 12.2); b.both(() => slab(1.4, 4.4, 9, 0.4), CREAM, 7.6, 1.6, 4.5, 0, 0.18); b.both(() => cyl(0.18, 0.08, 9, 8), STEEL, 5, 9, 1, -0.4); b.both(() => new THREE.SphereGeometry(0.7, 12, 8), WARM, 3.8, -2.6, 11.4); b.both(() => cyl(0.7, 0.7, 7, 12), STEEL, 3, -1, -2, Math.PI / 2); const P = this.piece('head', b, this.hull, 0, 2.5, 34); P.r = 7.5; P.name = 'Head'; P.mid = V(0, 0.5, 6); }
  }
  makeCore() {
    const g = this.heart = new THREE.Group(); g.position.set(0, 16.5, 4); this.hull.add(g); const b = new Bin(); b.add(new THREE.IcosahedronGeometry(4.6, 3), { c: C('#ff7a1e'), k: [0, 0.4, 3.2] }); this.cu = look(); this.coreMesh = b.mesh(this.cu); g.add(this.coreMesh); const c = new Bin(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; c.add(slab(1, 7.5, 1.4, 0.25), STEEL, Math.sin(a) * 5.6, 0, Math.cos(a) * 5.6, 0, a); } for (const y of [-2.4, 2.4]) c.add(new THREE.TorusGeometry(5.6, 0.45, 8, 36), DARK, 0, y, 0, Math.PI / 2); g.add(this.cage = c.mesh(this.cu));
    for (let i = 0; i < 3; i++) { const b = new Bin(), at = i * Math.PI * 2 / 3, prof = []; for (let k = 0; k <= 10; k++) { const t = 0.06 + k / 10 * 1.5; prof.push(new THREE.Vector2(Math.sin(t) * 10.2, Math.cos(t) * 8.6)); } for (let k = 10; k >= 0; k--) { const t = 0.06 + k / 10 * 1.5; prof.push(new THREE.Vector2(Math.sin(t) * 8.9, Math.cos(t) * 7.4)); } prof.push(prof[0].clone());
      b.add(new THREE.LatheGeometry(prof, 12, at - 1.02, 2.04), i ? RUST : { c: C('#74331c'), k: RUST.k }); for (const s of [-1, 1]) { const e = at + s * 1.0; for (let k = 0; k < 6; k++) { const t = 0.2 + k * 0.24; b.add(slab(1.1, 1.1, 2.3, 0.2), DARK, Math.sin(e) * Math.sin(t) * 10.1, Math.cos(t) * 8.5, Math.cos(e) * Math.sin(t) * 10.1, t - 0.05, e); } } b.add(slab(5.4, 1, 0.7, 0.2), CREAM, Math.sin(at) * 9.9, 3.2, Math.cos(at) * 9.9, -0.35, at); b.add(slab(3, 2.2, 2.4, 0.4), STEEL, Math.sin(at) * 10, -0.4, Math.cos(at) * 10, 0, at);
      const P = this.piece('shell' + i, b, this.hull, 0, 15.6, 4); P.r = 6; P.name = 'Armour shell'; P.mid = V(Math.sin(at) * 6.6, 5, Math.cos(at) * 6.6); P.shell = true; }
  }
  makeLegs() {
    this.legs = []; for (const [i, sx, sz] of [[0, 1, 1], [1, -1, -1], [2, -1, 1], [3, 1, -1]]) {
      const L = { i, sx, sz, hip: V(sx * 20, -1, sz * 19), home: V(sx * 44, 0, sz * 33), foot: V(), from: V(), to: V(), k: 1, u: look(), knee: V() }, t = new Bin(), k = new Bin(), s = new Bin();
      // thigh, lying along +z from the hip to the knee
      t.add(slab(5.4, 6.4, THIGH - 5, 0.8), DARK, 0, 0, THIGH / 2); t.add(warp(slab(7.2, 7.6, 19, 1), (x, y, z) => [x, y * (1 - 0.14 * smooth(-6, 9, z)), z]), RUST, 0, 0.7, 15.5); t.add(slab(7.7, 1.2, 15, 0.2), CREAM, 0, 1.6, 15.5); t.add(cyl(1, 1, 22, 14), STEEL, 0, -4.8, 14, Math.PI / 2); t.add(cyl(1.5, 1.5, 10, 14), DARK, 0, -4.8, 9, Math.PI / 2);
      // knee: the lit ring is where to aim
      k.add(cyl(5.2, 5.2, 7.6, 28), DARK, 0, 0, 0, 0, 0, Math.PI / 2); k.both(() => cyl(3.7, 3.7, 0.9, 28), STEEL, 4.2, 0, 0, 0, 0, Math.PI / 2); k.both(() => new THREE.TorusGeometry(4.4, 0.55, 10, 36), AMBER, 3.9, 0, 0, 0, Math.PI / 2); k.both(() => cyl(1.4, 1.4, 1, 6), DARK, 4.8, 0, 0, 0, 0, Math.PI / 2);
      // shin, standing on its foot at y = 0 and reaching up to the knee
      const top = SHIN - 2; s.add(warp(slab(5.6, top - 6, 6.4, 0.8), (x, y, z) => { const v = 0.62 + 0.38 * smooth(-top / 2, top / 2, y); return [x * v, y, z * v]; }), DARK, 0, top / 2 + 4, 0); s.add(warp(slab(7.6, 34, 8.4, 1), (x, y, z) => { const v = 0.74 + 0.26 * smooth(-17, 12, y); return [x * v, y, z * v]; }), RUST, 0, 54, 0.6); s.add(warp(slab(6.4, 17, 7, 0.9), (x, y, z) => { const v = 0.84 + 0.16 * smooth(-8, 8, y); return [x * v, y, z * v]; }), { c: C('#5e2a18'), k: RUST.k }, 0, 25, 0.4);
      s.add(slab(8, 1.6, 8.9, 0.25), CREAM, 0, 64, 0.6); s.add(slab(7.2, 1.6, 8, 0.25), CREAM, 0, 44, 0.6); s.both(() => cyl(0.6, 0.6, 40, 10), STEEL, 3.6, 42, -3.4); s.add(cyl(1, 1, 30, 12), STEEL, 0, 52, -5); for (const y of [36, 14]) s.both(() => new THREE.SphereGeometry(0.5, 10, 8), AMBER, 3.4, y, 2.6); for (let y = 8; y < 34; y += 2) s.add(slab(1.6, 0.18, 0.18, 0.04), STEEL, 0, y, 3.9);
      s.add(cyl(6.6, 4, 4.6, 24), DARK, 0, 3.4, 0); s.add(cyl(7.4, 6.8, 1.4, 24), STEEL, 0, 0.7, 0); for (let j = 0; j < 4; j++) { const a = j * Math.PI / 2 + Math.PI / 4; s.add(warp(slab(4.6, 3, 8, 0.6), (x, y, z) => [x * (1 - 0.25 * smooth(-3, 4, z)), y > 0 ? y * (1 - 0.7 * smooth(-3, 4, z)) : y, z]), RUST, Math.sin(a) * 8, 1.6, Math.cos(a) * 8, 0, a); }
      L.thigh = new THREE.Group(); L.thigh.add(t.mesh(L.tu = look())); L.kn = new THREE.Group(); L.kn.add(k.mesh(L.u)); L.shin = new THREE.Group(); L.shin.add(s.mesh(L.su = look())); this.root.add(L.thigh, L.kn, L.shin); this.legs.push(L);
    }
  }

  /* ---------- the fight ---------- */
  begin() {
    const { G } = this.F; for (const t of this.tops) t.o.visible = true; this.tops = []; this.down = 0; this.dead = 0; this.ventCd = 3; this.vy = 0; this.t = 0; this.intro = true; this.state = 'walk'; this.speed = 0; this.tilt = V(); this.tiltTo = V(); this.pulse = null; this.eye = { s: 'wait', t: 0, cd: 7 }; this.rackN = 0; this.rackCd = 9; this.pulseCd = 5; this.stepT = 0; this.shadowT = 0; this.crushT = 0; this.lamp = 1; this.burnT = 0; this.over = false; this.waveT = 9; this.big = [];
    this.gone = 0; this.root.position.set(WAY.x, 0, WAY.z); this.root.rotation.set(0, Math.atan2(WAY.dx, WAY.dz), 0); this.root.visible = true; this.cage.visible = this.coreMesh.visible = true; for (const u of [this.hu, this.cu, ...Object.values(this.parts).map(p => p.u), ...this.legs.flatMap(l => [l.u, l.tu, l.su])]) { u.uDmg.value = u.uHurt.value = 0; u.uLamp.value = 1; }
    const F = this.F, make = (P, name, r, hp, o = {}) => { P.gone = false; P.hp = hp; P.name = name; P.d = F.target(name, r, hp, { quiet: true, hurt: () => { P.u.uHurt.value = 0.5; this.awake = 9; }, ...o }); return P; };
    for (const P of Object.values(this.parts)) { P.par.add(P.o); P.o.position.copy(P.at); P.o.quaternion.copy(P.q); P.o.scale.setScalar(1); if (P.shell) { make(P, P.name, P.r, HP.shell, { hidden: true, guard: () => this.down > 1 ? 1 : (this.clang(P.d.p), 0), gone: () => this.off(P, 40) }); } else make(P, P.name, P.r, P.id === 'head' ? HP.head : P.id === 'rack' ? HP.rack : HP.gun, { gone: () => this.off(P, 40) }); if (P.top) P.top.rotation.set(0, 0, 0); }
    for (const L of this.legs) { this.root.add(L.shin); L.shin.visible = L.kn.visible = true; make(L, 'Knee', 6.6, HP.leg, { gone: () => this.breakLeg(L) }); L.k = 1; this.home(L, L.foot); L.foot.y = height(L.foot.x, L.foot.z); L.kn.scale.setScalar(1); }
    this.core = { u: this.cu, o: this.heart, mid: V(), r: 6.5 }; make(this.core, 'Core', 6.5, HP.core, { hidden: true, guard: () => this.naked() ? 1 : 0, gone: () => this.finale() });
    this.root.position.y = this.stand(); this.pose(0); F.sfx.far('collapse', 500, { v: 1.4, r: 0.55, reach: 2400 }); F.note(F.touch ? `Breakwater is coming out of the ${CITY.water}. Break two of its legs: aim for the lit knees.` : `Breakwater is coming out of the ${CITY.water}. Break two of its legs: aim for the lit knees.`, 6);
  }
  end() { this.root.visible = false; for (const t of this.tops || []) { this.root.add(t.o); } this.tops = []; for (const m of this.eyeBeam || []) m.visible = false; }
  calm() { this.eye = { s: 'wait', t: 0, cd: 6 }; this.pulse = null; for (const m of this.eyeBeam) m.visible = false; }
  /* what is left of it is repaired while the player is away; what has come off stays off */
  again() { for (const P of this.all()) if (!P.gone) { P.d.hp = Math.min(P.d.max, P.d.hp + P.d.max * 0.15); } }
  all() { return [...Object.values(this.parts), ...this.legs, this.core]; }
  naked() { return this.down > 1 && [0, 1, 2].every(i => this.parts['shell' + i].gone); }
  get armed() { return ['gunL', 'gunR', 'rack', 'head'].filter(k => !this.parts[k].gone).length; }
  health() {
    const l = this.legs.map(x => x.gone ? 0 : x.d.hp / HP.leg).sort((a, b) => a - b), legs = this.down ? 0 : (l[0] + l[1]) / 2, s = [0, 1, 2].reduce((a, i) => a + (this.parts['shell' + i].gone ? 0 : this.parts['shell' + i].d.hp / HP.shell), 0) / 3; return 0.45 * legs + 0.25 * s + 0.3 * Math.max(0, this.core.d.hp / HP.core);
  }
  open() { return this.naked(); }
  tell() { const n = this.legs.filter(l => l.gone).length, s = [0, 1, 2].filter(i => !this.parts['shell' + i].gone).length; return !this.down ? n ? 'Break one more leg' : 'Break two legs' : this.down === 1 ? 'It is falling' : s ? `Tear off the armour on its back: ${s} left` : 'Hit the core'; }
  /* A small marker with its own bar on every part that can be broken now. Only the one nearest the aim shows its name, or they would cover each other. */
  hud(h, y) {
    const { c, words, vw, vh, touch, hot, ink } = h, cam = this.F.G.camera, n = this.armed; if (this.dead) return; c.textAlign = 'center'; c.font = `600 ${touch ? 12 : 14}px Saira, sans-serif`; if (n) { c.fillStyle = ink; words(`Weapons still firing: ${n}`, vw / 2, y); }
    let best = null, near = 90; const list = []; for (const P of this.all()) { if (P.gone || P.d.hidden) continue; const p = a0.copy(P.d.p).project(cam); if (p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) continue; const X = (p.x + 1) / 2 * vw, Y = (1 - p.y) / 2 * vh, e = Math.hypot(X - vw / 2, Y - vh / 2), q = { X, Y, P }; list.push(q); if (e < near) { near = e; best = q; } }
    for (const q of list) { const { X, Y, P } = q, on = q === best, main = P.shell || P === this.core || !this.down && P.hip, s = on ? 9 : main ? 6.5 : 4.5, w = on ? 46 : 22, k = clamp(P.d.hp / P.d.max); c.globalAlpha = on ? 1 : main ? 0.9 : 0.6; c.lineWidth = on ? 2.2 : 1.6; c.strokeStyle = main ? '#ffd27a' : hot; c.beginPath(); c.moveTo(X, Y - s); c.lineTo(X + s, Y); c.lineTo(X, Y + s); c.lineTo(X - s, Y); c.closePath(); c.stroke(); if (on || k < 0.995) { c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(X - w / 2 - 1, Y - s - 9, w + 2, 5); c.fillStyle = main ? '#ffd27a' : hot; c.fillRect(X - w / 2, Y - s - 8, w * k, 3); } }
    if (best) { c.globalAlpha = 1; c.fillStyle = ink; words(`${best.P.name}  ${Math.round(best.P.d.p.distanceTo(this.F.G.me.p))} m`, best.X, best.Y + 25); } c.globalAlpha = 1;
  }
  clang(p) { const { fx, camera } = this.F.G; if (this.t - (this.clangT || 0) < 0.12) return; this.clangT = this.t; a3.subVectors(camera.position, p).normalize(); fx.spark(p, a3, '#ffc27a', 5, 9); }

  off(P, pay) { // a piece breaks away
    if (P.gone) return; P.gone = true; const { fx, camera } = this.F.G, p = P.d.p.clone(), out = a1.subVectors(p, this.root.position).setY(0).normalize().clone(); P.u.uDmg.value = 0.75; P.u.uLamp.value = 0; fx.boom(p, 4.5, camera.position); fx.debris(p, V(0, 6, 0), 14, 2.2, this.F.kit.collide, ['#a8431f', '#23282b', '#737a7c']); this.F.sfx.boom(p.distanceTo(camera.position) * 0.6);
    this.F.drop(P.o, out.multiplyScalar(P.shell ? 26 : 13).add(V(R() * 5, P.shell ? 24 : 15, R() * 5)), V(R() * 2.4, R() * 1.2, R() * 2.4), P.r * 0.55, 40); this.F.earn(pay, `${P.name} torn off`); if (P.id === 'head') { this.calm(); }
    if (P.shell && this.naked()) { this.core.d.hidden = false; this.F.note('The core is open. Give it everything.', 4); this.spawn(3); } else if (!P.shell && !this.armed) this.F.note('Its weapons are gone.', 2.5);
  }
  breakLeg(L) {
    if (L.gone) return; L.gone = true; const { fx, camera } = this.F.G, p = L.d.p.clone(); fx.boom(p, 5.5, camera.position); fx.debris(p, V(0, 4, 0), 16, 2.4, this.F.kit.collide, ['#a8431f', '#23282b', '#737a7c']); this.F.sfx.boom(p.distanceTo(camera.position) * 0.5); this.F.sfx.far('collapse', p.distanceTo(camera.position), { v: 0.9, r: 0.7, reach: 1600 }); L.kn.visible = false; L.tu.uDmg.value = 0.55; L.su.uDmg.value = 0.5; L.su.uLamp.value = 0; this.F.earn(50, 'Leg broken');
    this.F.G.scene.attach(L.shin); const out = a1.set(L.shin.position.x - this.root.position.x, 0, L.shin.position.z - this.root.position.z).normalize(); this.tops.push({ o: L.shin, ax: V().crossVectors(UP, out).normalize(), out: out.clone(), q: L.shin.quaternion.clone(), a: 0, w: 0.09, end: 1.5 });
    const n = this.legs.filter(l => l.gone).length; if (!this.down) { if (n >= 2) { this.down = 1; this.vy = 0; this.calm(); this.F.note('It is going down.', 3); } else { this.tiltTo.set(L.sz * 0.05, 0, -L.sx * 0.06); this.F.note('One leg gone. One more and it falls.', 3); } }
  }
  topple(dt) {
    const { fx, wreck, city, people, traffic, camera } = this.F.G;
    for (const t of this.tops) { if (t.done) continue; t.w += 0.42 * Math.sin(t.a + 0.06) * dt * 1.6; t.a += t.w * dt; if (t.a >= t.end) { t.a = t.end; t.done = true; } t.o.quaternion.setFromAxisAngle(t.ax, t.a).multiply(t.q);
      for (const k of [30, 55, 78]) { a0.copy(t.o.position).addScaledVector(a1.set(0, k, 0).applyAxisAngle(t.ax, t.a), 1); for (const b of city.blds) if (!b.state && a0.y < b.top + 2 && Math.abs(b.x - a0.x) < b.hx + 3 && Math.abs(b.z - a0.z) < b.hz + 3) { wreck.cam = camera.position; wreck.hurt(b, 6000 * dt * 8, a0.clone(), t.out); } if (t.done) { if (surface(a0.x, a0.z) <= SEA + 0.01) this.F.splash(a0, 8); else { this.F.dust(a0, 7, 24); people.blast(a0, 10, 130, 11); traffic.blast(a0, 9, 110); } } } if (t.done) this.F.sfx.collapse(t.o.position.distanceTo(camera.position), 0.7); }
  }
  spawn(n) { const { war } = this.F.G; for (let i = 0; i < n; i++) { const d = war.spawn('mite', this.root.position); d.p.set(this.root.position.x + R() * 40, this.root.position.y + 34 + i * 5, this.root.position.z + R() * 40); d.boss = true; } }

  /* ---------- walking ---------- */
  home(L, out, ahead = 0) { out.copy(L.home).applyAxisAngle(UP, this.root.rotation.y); out.x += this.root.position.x + WAY.dx * ahead; out.z += this.root.position.z + WAY.dz * ahead; return out; }
  stand() { const g = this.legs.filter(l => !l.gone); return g.reduce((a, l) => a + (l.k < 1 ? Math.min(l.from.y, l.to.y) : l.foot.y), 0) / Math.max(1, g.length) + STAND; }
  walk(dt) {
    const p = this.root.position, G = this.F.G, n = this.legs.filter(l => !l.gone).length, go = !this.down && this.gone < WAY.go && !this.dead ? PACE * (n < 4 ? 0.55 : 1) : 0; this.speed += (go - this.speed) * damp(0.8, dt); p.x += WAY.dx * this.speed * dt; p.z += WAY.dz * this.speed * dt; this.gone += this.speed * dt; const T = n < 4 ? 1.7 : 1.45;
    if (!this.down) { this.stepT -= dt; if (this.stepT <= 0) { let best = null, far = 5; for (const L of this.legs) { if (L.gone || L.k < 1) continue; const e = this.home(L, a0).setY(L.foot.y).distanceTo(L.foot); if (e > far) { far = e; best = L; } } if (best) { const L = best; L.k = 0; L.from.copy(L.foot); this.home(L, L.to, this.speed * T * 1.9); L.to.y = Math.max(-58, height(L.to.x, L.to.z)); this.stepT = T * 0.86; } } }
    for (const L of this.legs) if (!L.gone && L.k < 1) { const was = L.k; L.k = Math.min(1, L.k + dt / T); const e = smooth(0, 1, L.k); L.foot.lerpVectors(L.from, L.to, e); L.foot.y += Math.sin(Math.PI * L.k ** 0.85) * 21; if (this.down) L.foot.y = Math.max(L.to.y, L.foot.y); if (L.k > 0.25 && was <= 0.25 || L.k > 0.6 && was <= 0.6) this.crush(a2.copy(L.foot).setY(L.foot.y + 20), 6); if (L.k >= 1) this.stomp(L); }
    if (!this.down) p.y += (this.stand() + Math.sin(this.t * 1.1) * 0.5 - p.y) * damp(1.1, dt); else if (this.down === 1) this.falling(dt); this.tilt.lerp(this.tiltTo, damp(this.down ? 3 : 1.6, dt)); const sway = this.speed / PACE; this.root.rotation.x = this.tilt.x + Math.sin(this.t * 0.9) * 0.008 * sway; this.root.rotation.z = this.tilt.z + Math.sin(this.t * 1.08 + 1) * 0.014 * sway;
    this.crushT -= dt; if (this.crushT <= 0 && (this.speed > 1 || this.down === 1)) { this.crushT = 0.25; const low = p.y - 10; for (const b of G.city.blds) if (!b.state && b.top > low && Math.abs(b.x - p.x) < b.hx + 20 && Math.abs(b.z - p.z) < b.hz + 32) { G.wreck.cam = G.camera.position; G.wreck.hurt(b, 1e5, V(b.x, Math.max(6, Math.min(low, b.h * 0.8)), b.z), V(R() * 0.6, 0, -1)); } }
  }
  crush(at, r) { const { city, wreck, camera } = this.F.G; for (const b of city.blds) if (!b.state && at.y - 20 < b.top && Math.abs(b.x - at.x) < b.hx + r && Math.abs(b.z - at.z) < b.hz + r) { wreck.cam = camera.position; wreck.hurt(b, 1e5, V(at.x, clamp(at.y, 4, b.h * 0.8), at.z), V(R(), 0, -1)); } }
  stomp(L) {
    const { fx, me, people, traffic, camera } = this.F.G, p = L.foot, d = p.distanceTo(camera.position), wet = p.y < SEA - 0.5; this.crush(a2.copy(p).setY(p.y + 10), 8); this.F.sfx.far('slam', d, { v: 1.5, r: 0.5, reach: 1700, duck: 0.3 }); this.F.sfx.far('land', d, { v: 1.2, r: 0.5, reach: 900 });
    if (wet) { this.F.splash(p, 11); return; } this.F.dust(p, 9, 24); fx.ring(a0.copy(p).setY(p.y + 0.6).clone(), UP, 34, 0.7, '#cfc6b6', 0.5); fx.decal(a0.clone().setY(p.y + 0.1), UP, 24, -1); people.scare(p, 90, 1.4); people.blast(p, 13, 150, 12); traffic.blast(p, 13, 140); const D = Math.hypot(me.p.x - p.x, me.p.z - p.z); if (D < 34 && me.p.y < p.y + 12) this.F.hit(14, a1.set(me.p.x - p.x, 14, me.p.z - p.z).normalize().clone(), 18);
  }
  falling(dt) {
    const p = this.root.position, G = this.F.G, g = Math.max(height(p.x, p.z), SEA - 6) + 11.5, g1 = this.legs.filter(l => l.gone); this.vy -= 9.5 * dt; p.y += this.vy * dt; const u = clamp((p.y - g) / (STAND - 12)); this.tiltTo.set(g1.reduce((a, l) => a + l.sz, 0) * 0.07 * Math.min(1, u * 2), 0, -g1.reduce((a, l) => a + l.sx, 0) * 0.08 * Math.min(1, u * 2)); if (Math.random() < dt * 20) this.F.dust(p, 14, 12);
    if (p.y <= g) { p.y = g; this.down = 2; this.tiltTo.set(0.02, 0, 0.03); this.speed = 0; for (const [x, z] of [[0, 0], [18, 22], [-18, 22], [18, -22], [-18, -22]]) this.F.dust(a0.set(p.x + x, p.y, p.z + z), 16, 34); this.crush(a2.copy(p), 30); G.people.blast(p, 46, 200, 14); G.traffic.blast(p, 44, 200); G.fx.ring(p.clone().setY(g - 9), UP, 130, 1.1, '#cfc6b6', 0.6); G.fx.shake = 1.2; const d = p.distanceTo(G.camera.position); this.F.sfx.collapse(d * 0.5, 1); this.F.sfx.far('slam', d, { v: 1.6, r: 0.45, reach: 2400, duck: 0.6 }); if (surface(p.x, p.z) <= SEA + 0.01) for (let i = 0; i < 6; i++) this.F.splash(a0.set(p.x + R() * 50, SEA, p.z + R() * 60), 14);
      for (let i = 0; i < 3; i++) this.parts['shell' + i].d.hidden = false; for (const L of this.legs) if (!L.gone) L.d.hidden = true; this.F.note('It is down. Tear the armour off its back.', 4.5); this.spawn(3); this.F.earn(50, 'Breakwater brought down'); }
  }
  /* thigh and shin reach from the hip to wherever the foot stands, with the knee out to the side */
  pose() {
    this.root.updateMatrixWorld(true); const inv = m1.copy(this.root.matrixWorld).invert(), limb = (o, p, z, y) => { const x = a3.crossVectors(y, z).normalize(); m0.makeBasis(x, V().crossVectors(z, x), z); o.position.copy(p); o.quaternion.setFromRotationMatrix(m0); };
    for (const L of this.legs) {
      if (L.gone) { const z = V(L.sx * 0.5, -0.75, L.sz * 0.35).normalize(); L.hang = (L.hang || 0) + (1 - (L.hang || 0)) * 0.05; if (this.down > 1) z.set(L.sx, 0.12, L.sz * 0.5).normalize(); limb(L.thigh, L.hip, z, UP); L.d.p.copy(L.hip).applyMatrix4(this.root.matrixWorld); continue; }
      L.hang = 0; const A = a0.copy(L.foot).applyMatrix4(inv), dir = a1.subVectors(A, L.hip), D = clamp(dir.length(), SHIN - THIGH + 1, SHIN + THIGH - 0.5); dir.normalize(); const c = clamp((THIGH * THIGH + D * D - SHIN * SHIN) / (2 * THIGH * D), -1, 1), s = Math.sqrt(1 - c * c), bend = a2.set(L.sx, 0.55, L.sz * 0.55); bend.addScaledVector(dir, -bend.dot(dir)).normalize(); L.knee.copy(L.hip).addScaledVector(dir, THIGH * c).addScaledVector(bend, THIGH * s);
      const z = V().subVectors(L.knee, L.hip).normalize(), up = V().subVectors(L.knee, A).normalize(); limb(L.thigh, L.hip, z, UP); const x = V().crossVectors(up, z).normalize(); m0.makeBasis(x, up, V().crossVectors(x, up)); L.kn.position.copy(L.knee); L.kn.quaternion.setFromRotationMatrix(m0); L.shin.position.copy(A); L.shin.quaternion.copy(L.kn.quaternion); L.d.p.copy(L.knee).applyMatrix4(this.root.matrixWorld);
    }
    this.root.updateMatrixWorld(true); for (const P of [...Object.values(this.parts), this.core]) if (!P.gone) { a0.copy(P.d.p); P.o.localToWorld(P.d.p.copy(P.mid)); if (this.lastDt) P.d.v.subVectors(P.d.p, a0).divideScalar(this.lastDt).clampLength(0, 40); }
  }

  /* ---------- its weapons ---------- */
  arms(dt, L) {
    const F = this.F, G = F.G, { me, fx, war } = G, live = me.alive && !this.intro && L < 950 && !G.room?.foot;
    for (const id of ['gunL', 'gunR']) { const P = this.parts[id]; if (P.gone) continue; const o = P.top.getWorldPosition(V()), D = o.distanceTo(me.p), at = a0.copy(me.p).addScaledVector(me.v, live ? D / 230 * 0.9 : 0), l = P.o.worldToLocal(at.clone()).sub(P.top.position), yaw = Math.atan2(l.x, l.z), pit = clamp(-Math.atan2(l.y, Math.hypot(l.x, l.z)), -1.3, 0.35); let dy = (yaw - P.top.rotation.y) % 6.283; if (dy > Math.PI) dy -= 6.283; if (dy < -Math.PI) dy += 6.283; const r = 1.1 * dt; P.top.rotation.order = 'YXZ'; P.top.rotation.y += clamp(dy, -r, r); P.top.rotation.x += clamp(pit - P.top.rotation.x, -r, r); P.top.position.y = 5; P.kick = (P.kick || 0) * Math.exp(-5 * dt); P.top.children[0].position.z = -P.kick * 2.4; P.cd -= dt;
      if (live && P.cd < 0 && Math.abs(dy) < 0.12 && Math.abs(pit - P.top.rotation.x) < 0.12) { P.side = !P.side; P.cd = P.side ? 0.32 : 3 + Math.random() * 1.2; P.kick = 1; const b = P.top.localToWorld(V(P.side ? 1.9 : -1.9, 0, 19.5)), dir = V(0, 0, 1).applyQuaternion(P.top.getWorldQuaternion(q0)); dir.add(a1.set(R(), R(), R()).multiplyScalar(0.02)).normalize(); F.shell(b, dir.clone().multiplyScalar(230), { r: 1.5, dmg: 15, blast: 9 }); fx.ring(b, dir, 7, 0.3, '#ffb45e', 1.4); fx.light(b, '#ffb45e', 300); fx.spark(b, dir, '#ffb45e', 12, 22); F.sfx.far('boom', D, { v: 0.7, r: 1.2, reach: 1000 }); } }
    const K = this.parts.rack; if (!K.gone) { this.rackCd -= dt; if (live && this.rackCd < 0 && L < 700) { this.rackCd = 9.5; this.rackN = 6; this.rackT = 0; } if (this.rackN > 0 && (this.rackT -= dt) <= 0) { this.rackT = 0.16; this.rackN--; const b = K.o.localToWorld(V((this.rackN % 5 - 2) * 3.4, 9, 1)); F.dart(b, V(R() * 16, 60, R() * 16), 8); fx.spark(b, UP, '#ffb45e', 8, 14); for (let i = 0; i < 4; i++) fx.smoke.emit(b.x, b.y, b.z, R() * 8, 3 + R() * 4, R() * 8, 2, 1, 5, 0.6, 0.58, 0.55, 0.5, 1); F.sfx.far('missile', L, { v: 0.8, r: 0.9, reach: 900 }); } }
    if (!this.parts.head.gone) this.gaze(dt, live, L);
    if (this.down > 1 && !this.dead) { this.ventCd = (this.ventCd ?? 3) - dt; if (live && this.ventCd < 0 && L < 500) { this.ventCd = this.naked() ? 4.5 : 6.5; for (let i = 0; i < 4; i++) { const b = this.hull.localToWorld(V(i % 2 ? 14 : -14, 12, i < 2 ? 6 : -12)); F.dart(b, V(R() * 20, 55, R() * 20), 9); fx.spark(b, UP, '#ffb45e', 8, 14); } F.sfx.far('missile', L, { v: 0.8, r: 0.8, reach: 900 }); }
      this.pulseCd -= dt; if (live && this.pulseCd < 0 && L < 260 && !this.pulse) { this.pulse = { t: -1.7 }; F.sfx.far('twin_charge', L, { v: 1.1, r: 0.6, reach: 800 }); } if (this.pulse) { const P = this.pulse, was = P.t; P.t += dt; const c = this.heart.getWorldPosition(V()); if (P.t < 0) { fx.gather(c, 16, HOT, 3); F.warn(L < 165 ? 'Shock wave: dodge or back away' : 'Shock wave'); this.glow = 1 + (P.t + 1.7) * 1.4; } else { if (was < 0) { fx.ring(c, UP, 150, 1.05, '#ffae5a', 1.6); fx.ring(c, a0.subVectors(G.camera.position, c).clone(), 150, 1.05, '#ffae5a', 0.8); fx.light(c, '#ffae5a', 4000); F.sfx.far('sonic', L, { v: 0.9, r: 0.7, reach: 900 }); fx.shake = Math.max(fx.shake, 0.5); } const f = P.t * 135; if (!P.hit && me.alive && f > c.distanceTo(me.p) && c.distanceTo(me.p) < 145) { P.hit = true; F.hit(22, a0.subVectors(me.p, c).normalize().clone(), 40); } if (P.t > 1.1) { this.pulse = null; this.pulseCd = 7.5; } } } }
  }
  /* The head's beam: a thin line that finds you, then the real one, slower than you are. */
  gaze(dt, live, L) {
    const F = this.F, { fx, me, wreck, camera } = F.G, E = this.eye, H = this.parts.head, eye = H.o.localToWorld(V(0, 0.4, 13.5)), to = a0.subVectors(me.p, eye).clone(), D = to.length(); to.divideScalar(D); E.t += dt; if (E.s === 'wait') { E.cd -= dt; if (live && E.cd < 0 && D < 620) { const f = a1.set(0, 0, 1).applyQuaternion(H.o.getWorldQuaternion(q0)); if (f.dot(to) > -0.1) { E.s = 'find'; E.t = 0; E.dir = to.clone(); F.sfx.far('beam_charge', D, { v: 1.2, r: 0.55, reach: 900 }); } else E.cd = 1; } return; }
    const k = E.s === 'find' ? 2.2 : 0.42, ang = E.dir.angleTo(to); E.dir.lerp(to, Math.min(1, k * dt / Math.max(ang, 1e-3))).normalize(); const h = cast(eye, E.dir, 900), T = h ? h.t : 900, end = eye.clone().addScaledVector(E.dir, T); H.o.children[0].lookAt(end); // the head turns with it
    if (E.s === 'find') { fx.beam(eye, end, HOT, 0.1, this.eyeBeam, 0.5); if (D < 620) F.warn('Beam: keep moving sideways'); if (E.t > 1.5) { E.s = 'fire'; E.t = 0; F.sfx.far('ignite', D, { v: 1.3, r: 0.5, reach: 1200 }); } return; }
    const p = Math.min(1, E.t * 6) * (1 - smooth(2.3, 2.6, E.t)); fx.beam(eye, end, HOT, p, this.eyeBeam, 0.6); const s = clamp(a0.subVectors(me.p, eye).dot(E.dir), 0, T), miss = a0.copy(eye).addScaledVector(E.dir, s).distanceTo(me.p); if (miss < 40) F.warn('Beam: keep moving sideways'); if (miss < 2.8 && !me.dg && me.alive) { this.burnT += dt; if (this.burnT > 0.12) { this.burnT = 0; F.hit(6, E.dir, 2); } }
    if (h) { fx.lights[0].position.copy(end); fx.lights[0].color.copy(HOT); fx.lights[0].intensity = 500; fx.spark(end, h.n, HOT, 4, 20); if (h.b?.o) { wreck.cam = camera.position; wreck.hurt(h.b.o, 900 * dt, end, E.dir); } if (Math.random() < dt * 12 && end.y > SEA + 1) { fx.boom(end, 1.6, camera.position); fx.decal(end, h.n, 7, 1, h.b?.o); } if (end.y > SEA + 1) F.G.world.boom(end, 4); }
    if (E.t > 2.6) { this.calm(); E.s = 'wait'; H.o.children[0].quaternion.identity(); this.eye.cd = 8.5; F.sfx.far('beam_end', D, { v: 1, r: 0.6, reach: 900 }); }
  }

  /* ---------- its body, for shots and for flying into ---------- */
  boxes() { return [[-17.5, -9, -30, 17.5, 6.5, 30], [-13, 6, -24, 13, 12.6, 20], [-6.5, 12, -20.5, 6.5, 25.5, -9.5]]; }
  bones() { const o = []; for (const L of this.legs) if (!L.gone) o.push([L.hip, L.knee, 3.7], [L.knee, L.shin.position, 3.3]); return o; }
  solid(o, d, max) {
    if (!this.root.visible) return null; const inv = m1.copy(this.root.matrixWorld).invert(), p = V().copy(o).applyMatrix4(inv), v = V().copy(d).transformDirection(inv); let best = max;
    for (const b of this.boxes()) { let a = 0, z = best; for (let e = 0; e < 3; e++) { const P = p.getComponent(e), D = v.getComponent(e); if (Math.abs(D) < 1e-6) { if (P < b[e] || P > b[e + 3]) { a = 1; z = 0; } continue; } let s = (b[e] - P) / D, t = (b[e + 3] - P) / D; if (s > t) [s, t] = [t, s]; a = Math.max(a, s); z = Math.min(z, t); } if (a <= z && a > 0.01) best = Math.min(best, a); }
    for (const [A, B, r] of this.bones()) { const u = a1.subVectors(B, A), w = a2.subVectors(p, A), b = u.dot(v), c = u.lengthSq(), e = u.dot(w), f = v.dot(w), den = c - b * b; if (den < 1e-3) continue; const s = clamp((e - b * f) / den), t = clamp(s * b - f, 0, best), gap = a3.copy(p).addScaledVector(v, t).sub(A).addScaledVector(u, -s).length(); if (t > 0 && gap < r) best = Math.min(best, Math.max(0.01, t - Math.sqrt(r * r - gap * gap))); }
    return best < max ? best : null;
  }
  bump() {
    const { me } = this.F.G; if (me.p.distanceToSquared(this.root.position) > 140 * 140) return; const inv = m1.copy(this.root.matrixWorld).invert(), p = V().copy(me.p).applyMatrix4(inv), n = V(); let deep = 0;
    for (const b of this.boxes()) { const r = 1.1; if (p.x < b[0] - r || p.x > b[3] + r || p.y < b[1] - r || p.y > b[4] + r || p.z < b[2] - r || p.z > b[5] + r) continue; const w = [[p.x - b[0] + r, -1, 0, 0], [b[3] - p.x + r, 1, 0, 0], [p.y - b[1] + r, 0, -1, 0], [b[4] - p.y + r, 0, 1, 0], [p.z - b[2] + r, 0, 0, -1], [b[5] - p.z + r, 0, 0, 1]].sort((x, y) => x[0] - y[0])[0]; n.set(w[1], w[2], w[3]); p.addScaledVector(n, w[0]); deep = w[0]; }
    for (const [A, B, r] of this.bones()) { const u = a1.subVectors(B, A), s = clamp(a2.subVectors(p, A).dot(u) / u.lengthSq()), g = a2.subVectors(p, a3.copy(A).addScaledVector(u, s)), D = g.length(); if (D < r + 1 && D > 1e-3) { n.copy(g).divideScalar(D); p.addScaledVector(n, r + 1 - D); deep = r + 1 - D; } }
    if (!deep) return; me.p.copy(p.applyMatrix4(this.root.matrixWorld)); n.transformDirection(this.root.matrixWorld); const into = -me.v.dot(n); if (into > 0) { me.v.addScaledVector(n, into * 1.1); if (into > 18) { this.F.sfx.hit(); this.F.G.fx.spark(a0.copy(me.p).addScaledVector(n, -1), n, '#ffc27a', 14, 12); me.damage(Math.min(20, into * 0.08)); me.mach *= 0.4; } }
  }

  finale() { this.dead = 1e-4; this.calm(); this.F.note('The core is breaking up. Get clear.', 3); this.F.sfx.far('twin_charge', 100, { v: 1.2, r: 0.5, reach: 1500 }); for (const P of this.all()) if (!P.gone) P.d.hidden = true; }
  dying(dt) {
    const { fx, camera, war, me, world } = this.F.G, was = this.dead, c = this.heart.getWorldPosition(V()), d = c.distanceTo(camera.position); this.dead += dt; const at = x => was < x && this.dead >= x;
    if (this.dead < 3) { this.glow = 1.5 + this.dead * 1.6; fx.gather(c, 18, HOT, 4); if (Math.floor(this.dead / 0.2) !== Math.floor(was / 0.2)) { const p = this.root.localToWorld(V(R() * 34, 2 + Math.random() * 12, R() * 54)); fx.boom(p, 2.2 + Math.random() * 1.6, camera.position); this.F.sfx.boom(p.distanceTo(camera.position)); } }
    if (at(3)) { for (const [k, s] of [[0, 11], [14, 7], [-14, 7], [22, 6], [-22, 6]]) fx.boom(a0.copy(c).add(a1.set(R() * 16, k ? 0 : 6, k)).clone(), s, camera.position); fx.light(c, '#ffc27a', 9000); fx.ring(c, UP, 190, 1.4, '#ffd0a0', 1.6); fx.ring(c, a0.subVectors(camera.position, c).clone(), 130, 1.1, '#ffd0a0', 1.1); fx.debris(c, V(0, 16, 0), 44, 3.4, this.F.kit.collide, ['#a8431f', '#23282b', '#737a7c']); fx.shake = 1.2; if (!this.F.calm) this.F.G.slow = 0.8; this.F.sfx.boom(d * 0.3); this.F.sfx.collapse(d * 0.4, 1); this.F.sfx.far('sonic', d, { v: 1, r: 0.6, reach: 2500 }); world.boom(c, 34);
      const L = c.distanceTo(me.p); if (L < 80) { me.v.addScaledVector(a0.subVectors(me.p, c).normalize(), 60 * (1 - L / 80)); } this.coreMesh.visible = this.cage.visible = false; for (const P of Object.values(this.parts)) if (!P.gone) { P.gone = true; P.u.uDmg.value = 0.8; P.u.uLamp.value = 0; this.F.drop(P.o, a0.subVectors(P.d.p, c).normalize().multiplyScalar(20).add(a1.set(0, 26, 0)).clone(), V(R() * 3, R(), R() * 3), P.r * 0.55, 30); }
      this.hu.uDmg.value = 0.95; for (const L of this.legs) { L.tu.uDmg.value = 0.8; L.u.uDmg.value = 0.8; L.su.uDmg.value = 0.6; L.u.uLamp.value = L.tu.uLamp.value = L.su.uLamp.value = 0; } this.lamp = 0; this.tiltTo.set(0.05, 0, -0.05); for (const x of [...war.drones]) if (x.type === 'mite') war.hurt(x, 1e9, camera.position); for (const l of this.legs) l.gone ||= false; }
    if (at(4.6)) this.F.win();
    if (this.dead > 3) { this.root.position.y += (this.rest - this.root.position.y) * damp(1.5, dt); if (Math.random() < dt * 26) { const p = this.root.localToWorld(V(R() * 26, 14, R() * 44)); fx.smoke.emit(p.x, p.y, p.z, 2 + R() * 3, 6 + Math.random() * 5, 1 + R() * 3, 4.6, 4, 17, 0.06, 0.055, 0.05, 0.6, 0.3, -0.5); if (Math.random() < 0.6) fx.glow.emit(p.x, p.y, p.z, R(), 4 + Math.random() * 4, R(), 0.8, 4, 1, 2.6, 0.8, 0.15, 0.6, 1); } } else this.rest = this.root.position.y - 1.5;
  }

  update(dt) {
    const { G } = this.F, { me, fx, camera, sky } = G; this.t += dt; this.lastDt = dt; const L = this.root.position.distanceTo(me.p); if (this.intro && (L < 700 || this.t > 25)) this.intro = false; this.walk(dt); this.pose(); this.topple(dt); this.glow = undefined; if (this.dead) this.dying(dt); else this.arms(dt, L); if (this.dead < 3) this.bump();
    const beat = this.naked() ? 0.75 + 0.35 * Math.sin(this.t * 7) : 0.55 + 0.1 * Math.sin(this.t * 2); this.cu.uLamp.value = this.glow ?? beat; this.hu.uLamp.value = this.lamp; this.coreMesh.rotation.y += dt * 0.5;
    for (const P of this.all()) { P.u.uHurt.value *= Math.exp(-9 * dt); if (P.gone) continue; const k = 1 - P.d.hp / P.d.max; if (P !== this.core) P.u.uDmg.value = k * 0.55; if (k > 0.45 && Math.random() < dt * 9 * k) { const p = P.d.p; fx.smoke.emit(p.x + R() * 4, p.y + 2, p.z + R() * 4, 1 + R(), 4 + Math.random() * 3, R(), 2.6, 1.3, 6, 0.08, 0.075, 0.07, 0.5, 0.4, -0.5); if (Math.random() < 0.4) fx.spark(p, UP, '#ffb45e', 5, 10); } if (!this.dead && P !== this.core && !P.shell && P.id === undefined) P.u.uLamp.value = 0.8 + 0.35 * Math.sin(this.t * 5 + P.i); }
    if (!this.dead && this.root.visible) for (const s of [-1, 1]) if (Math.random() < dt * 11) { const p = this.root.localToWorld(a0.set(s * 9, 26, -21)); fx.smoke.emit(p.x, p.y, p.z, 2 + R() * 2, 7 + Math.random() * 3, 1 + R() * 2, 3.8, 1.8, 9, 0.13, 0.125, 0.12, 0.42, 0.35, -0.4); }
    if (this.root.position.y < 62 && !this.down && this.speed > 1 && Math.random() < dt * 9) { a0.set(R() * 60, 0, 30 + R() * 50).applyAxisAngle(UP, this.root.rotation.y).add(this.root.position).setY(SEA); if (surface(a0.x, a0.z) <= SEA + 0.01) this.F.splash(a0, 9); }
    // its shadow on the streets: the near shadow map is drawn again a few times a second while it is close enough to matter
    this.shadowT -= dt; if (this.shadowT <= 0 && !this.over && L < 480) { this.shadowT = this.speed > 0.5 || this.down === 1 || this.tops.some(t => !t.done) ? (this.F.touch ? 0.5 : 0.25) : 2; sky.mid.at.set(1e9, 0, 0); }
    void camera;
  }
}
const HOT = C('#ff7a24');
