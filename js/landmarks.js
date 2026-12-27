/* Landmarks: buildings drawn by hand where the map's data does not do them justice. newyork.js asks for them, for whichever city is on.

   A marks file (CITY.marks in place.js) exports a list. Each entry:
     name, x, z, yaw   where it stands; yaw is rotation.y, so the local +z front looks towards (sin yaw, cos yaw)
     clear             closed outlines in world metres, each [x, z, x, z, ...]: pieces of data buildings whose middle lies inside are left out
     above             with clear: only what is higher than this goes, and lower walls that reach past it are cut there
     join              the landmark sits on the data building at x, z: damaged with it and falls with it
     paint, roof       with join: colour of that building's walls and roofs
     walls             instead of one landmark: [x0, x1, z0, z1]. Every building in there gets its own, joined; make gets k.walls, its outer walls
     far               metres from which the simple shape is enough (700)
     make(k, fine)     called once with fine true and once with false. The simple one: a few hundred triangles, nothing flat on a wall
   In make, local metres with y up:
     k.add(geometry, colour, kind)      kind: 'wall', 'glass' (panes that may light up), 'glow' (lamps, clocks), 'metal', 'curtain' (a whole glass front), 'screen' (moving adverts)
     k.solid(x, y0, z, hx, y1, hz)      a solid box; k.prism([x, z, ...], y0, y1) the same for other outlines. Whatever is drawn needs one. Counted when fine
     k.box(x, y, z, w, h, d, colour, kind, turn)      a box standing on y;  k.beam([x, y, z], [x, y, z], w, h, colour, kind)      a bar between two points
     k.mesh(points, faces, colour, kind)      flat pieces: faces are lists of point numbers, anticlockwise from outside */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { haze, STATIC, MIRROR } from './sky.js';

const KIND = { wall: 0, glass: 1, glow: 2, metal: 3, curtain: 4, screen: 5 };
export const inside = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };

/* What a landmark draws with. */
class Kit {
  constructor(m, fine, reg) { this.fine = fine; this.reg = fine ? reg : null; this.g = []; this.c = Math.cos(m.yaw || 0); this.s = Math.sin(m.yaw || 0); this.m = m; }
  at(x, z) { return [this.m.x + x * this.c + z * this.s, this.m.z - x * this.s + z * this.c]; }
  add(geo, colour = '#999', kind = 'wall') {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const n in g.attributes) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n); if (!g.attributes.normal) g.computeVertexNormals(); g.morphAttributes = {};
    const n = g.attributes.position.count, c = new THREE.Color(colour).getRGB({}, THREE.SRGBColorSpace), C = new Uint8Array(n * 4), P = g.attributes.position.array, N = g.attributes.normal.array, B = new Int8Array(n * 4), k = KIND[kind] ?? 0;
    for (let i = 0; i < n; i++) { const x = P[i * 3], z = P[i * 3 + 2], nx = N[i * 3], nz = N[i * 3 + 2], w = this.at(x, z); P[i * 3] = w[0]; P[i * 3 + 1] += (this.m.y || 0) + (this.m.up || 0); P[i * 3 + 2] = w[1]; B[i * 4] = (nx * this.c + nz * this.s) * 127; B[i * 4 + 1] = N[i * 3 + 1] * 127; B[i * 4 + 2] = (nz * this.c - nx * this.s) * 127; C[i * 4] = c.r * 255; C[i * 4 + 1] = c.g * 255; C[i * 4 + 2] = c.b * 255; C[i * 4 + 3] = k; }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); o.setAttribute('normal', new THREE.BufferAttribute(B, 4, true)); o.setAttribute('aC', new THREE.BufferAttribute(C, 4)); this.g.push(o); return this;
  }
  solid(x, y0, z, hx, y1, hz) { const u = this.m.up || 0; if (Math.abs(this.s) < 1e-4 && this.c > 0) { const [a, b] = this.at(x, z); this.reg?.box(a, y0 + u, b, hx, y1 + u, hz); } else this.prism([x - hx, z - hz, x + hx, z - hz, x + hx, z + hz, x - hx, z + hz], y0, y1); }
  prism(p, y0, y1) { if (!this.reg) return; const r = new Float32Array(p.length); for (let i = 0; i < p.length; i += 2) { const q = this.at(p[i], p[i + 1]); r[i] = q[0]; r[i + 1] = q[1]; } this.reg.prism(r, y0 + (this.m.up || 0), y1 + (this.m.up || 0)); }
  box(x, y, z, w, h, d, colour, kind, turn = 0) { const g = new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, 0); if (turn) g.rotateY(turn); return this.add(g.translate(x, 0, z), colour, kind); }
  beam(a, b, w, h, colour, kind) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), m = new THREE.Matrix4().lookAt(A, B, Math.abs(B.y - A.y) > l * 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)); return this.add(new THREE.BoxGeometry(w, h, l).applyMatrix4(m.setPosition(A.add(B).multiplyScalar(0.5))), colour, kind); }
  mesh(P, F, colour, kind) { const V = []; for (const f of F) for (let i = 1; i < f.length - 1; i++) V.push(...P[f[0]], ...P[f[i]], ...P[f[i + 1]]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); return this.add(g, colour, kind); }
  done() { if (!this.g.length) return null; const g = mergeGeometries(this.g); this.g.length = 0; g.setAttribute('aD', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count), 1, true)); g.computeBoundingBox(); g.computeBoundingSphere(); return g; }
}

let skin = null;
function material() {
  return skin ||= haze(new THREE.MeshStandardMaterial({ roughness: 0.8 }), 'landmark', sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC; attribute float aD; varying vec3 vC,vQ; flat varying float vK; varying float vD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=aC.rgb/255.; vK=aC.a; vD=aD; vQ=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC,vQ; flat varying float vK; varying float vD; float gR,gM; vec3 gE;')
      .replace('#include <color_fragment>', /* glsl */`
      { vec3 w=vHazeW, N=normalize(vQ), c=pow(vC,vec3(2.2)); float L=length(cameraPosition-w), near_=1.-smoothstep(130.,360.,L), k=floor(vK+.5); gR=.85; gM=0.; gE=vec3(0.);
        vec3 T=abs(N.y)>.95?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),N)); float u=dot(w,T), v=abs(N.y)>.95?w.z:w.y; vec2 px=max(fwidth(vec2(u,v)),vec2(1e-4));
        if(k<.5){ vec4 t=surf(6.,vec2(u,v),3.2); c*=.86+.26*fbm(vec2(u*.25,v*.08)); c*=mix(1.,.45+1.1*t.r,near_); c*=1.-.22*smoothstep(.45,.75,texture2D(uNoise,vec2(u*.11,v*.004)).r); }
        else if(k<1.5){ vec2 id=floor(w.xz*.31+w.y*vec2(.27,.31)); float r=h21(id); c=mix(vec3(.03,.045,.055),c,.35); gR=.10+.08*r; gM=.65; gE=mix(vec3(1.,.68,.38),vec3(.8,.9,1.),step(.7,h21(id+7.)))*step(.62,r)*uNight*.8; }
        else if(k<2.5){ gE=c*mix(.25,2.4,uNight); }
        else if(k<3.5){ float s=fbm(vec2(u*.7,v*.7)); c*=.82+.3*s; float seam=thin(fract(v/1.6)-.5,.02,px.y/1.6)+thin(fract(u/2.2)-.5,.02,px.x/2.2); c*=1.-.35*seam*near_; gR=.26+.16*s; gM=.82; }
        else if(k<4.5){ vec2 g=vec2(u/1.52,v/4.1), id=floor(g), q=fract(g), f=px/vec2(1.52,4.1); float far=smoothstep(.2,.7,max(f.x*.5,f.y)), fr=clamp(max(1.-smoothstep(.035,.035+f.x,min(q.x,1.-q.x)),1.-smoothstep(.05,.05+f.y,min(q.y,1.-q.y))),0.,1.);
          float r=h21(id), lit=step(.72,h21(vec2(floor(id.x*.2),id.y)))*step(.25,r); c=mix(c*(.75+.25*h21(id+3.)),c*.9,far); c=mix(c,vec3(.20,.22,.24),fr*(1.-far)*.7); gR=.07+.05*r*(1.-far); gM=.78; gE=vec3(1.,.80,.55)*mix(lit,.2,far)*uNight*.75*(1.-fr*(1.-far)); }
        else { // adverts: every few seconds another picture made of plain shapes, never the same on two walls
          vec2 cell=floor(vec2(u/9.,v/6.5)), q=fract(vec2(u/9.,v/6.5)); float s=vC.r*7.+h21(cell)*step(.5,vC.g)*13., tm=floor(uTime*.17+s*5.), a=h21(vec2(tm,floor(s*31.))), b=h21(vec2(tm+3.,floor(s*17.))), way=floor(a*4.999); if(vC.g<.5) q=fract(vec2(u/22.+s,v/17.));
          vec3 A=.5+.5*cos(6.283*(b+vec3(0.,.33,.67))), B=.5+.5*cos(6.283*(b+.42+vec3(0.,.28,.6))); float e=max(px.x/9.,px.y/6.5)*1.5+.004, m;
          if(way<1.) m=smoothstep(.3+e,.3-e,length((q-vec2(.5+.12*sin(uTime*.7+s),.5))*vec2(1.35,1.))); else if(way<2.) m=smoothstep(-e,e,sin((q.x+q.y*.6)*9.+uTime*1.3)*.1); else if(way<3.) m=step(q.y,.22+.5*h21(vec2(floor(q.x*8.),tm))*(.6+.4*sin(uTime+floor(q.x*8.)))); else if(way<4.) m=smoothstep(.36,.36-e,abs(q.y-.5))*step(.3,h21(vec2(floor(q.x*13.),floor(q.y*5.)+tm))); else m=smoothstep(.02,.02+e,abs(q.y-.5+.22*sin(q.x*7.+uTime*.8)));
          vec3 pic=mix(A*A*.9,B+.12,m); vec2 dots=fract(vec2(u,v)*7.)-.5; pic*=mix(1.,.55+.9*smoothstep(.5,.2,length(dots)),1.-smoothstep(4.,24.,L)); float edge=step(.02,q.x)*step(q.x,.98)*step(.025,q.y)*step(q.y,.975); pic*=vC.g<.5?1.:edge;
          c=vec3(.02); gR=.35; gE=pic*mix(.75,1.5,uNight); }
        if(vD>.002){ float q0=fbm(vec2(u,v)*.075)*.72+fbm(vec2(u,v)*.35)*.28, h=smoothstep(mix(.80,.36,vD)-.05,mix(.80,.36,vD)+.05,q0); c=mix(c*(1.-.5*vD*q0),vec3(.03),h); gE*=(1.-h)*step(h21(floor(vec2(u,v)*.4)),1.2-vD*1.3); gR=mix(gR,.95,h); gM*=1.-h; }
        diffuseColor.rgb=c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gM;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;');
  });
}

/* Before the town is raised: takes out what the landmarks replace. S: solids, BLD: buildings, bx, bz: corners, open, base: see newyork.js. Returns the new list of buildings. */
export function prepare(marks, S, BLD, bx, bz, open, base) {
  const mid = s => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = S.at[s], n = i + S.n[s]; i < n; i++) { x0 = Math.min(x0, bx[i]); x1 = Math.max(x1, bx[i]); z0 = Math.min(z0, bz[i]); z1 = Math.max(z1, bz[i]); } return [(x0 + x1) / 2, (z0 + z1) / 2, x0, x1, z0, z1]; };
  const cut = []; for (const m of marks) for (const p of m.clear || []) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } cut.push({ m, p, x0, x1, z0, z1 }); }
  const out = [], drop = new Uint8Array(S.st.length), pack = c => { const { r, g, b } = new THREE.Color(c).getRGB({}, THREE.SRGBColorSpace); return 1 + (Math.round(r * 31) << 10 | Math.round(g * 31) << 5 | Math.round(b * 31)); }; let gone = false;
  for (const b of BLD) for (let s = b.s0; s < b.s1; s++) { const k = S.at[s]; let q = null; for (const c of cut) { if (bx[k] < c.x0 - 90 || bx[k] > c.x1 + 90 || bz[k] < c.z0 - 90 || bz[k] > c.z1 + 90) continue; q ||= mid(s);
    if (inside(c.p, q[0], q[1])) { const y = c.m.above; if (y === undefined || S.lo[s] >= y - 0.6) { drop[s] = 1; gone = true; } else if (S.hi[s] + (S.cap[s]?.h || 0) > y) { S.hi[s] = Math.min(S.hi[s], y); if (S.cap[s]) S.cap[s].h = 0; } }
    else if (c.m.above === undefined) for (let i = k; i < k + S.n[s]; i++) if (!open[i]) { const e = i + 1 < k + S.n[s] ? i + 1 : k, x = (bx[i] + bx[e]) / 2, z = (bz[i] + bz[e]) / 2; if (x > c.x0 - 4 && x < c.x1 + 4 && z > c.z0 - 4 && z < c.z1 + 4) { open[i] = 1; base[i] = 0; } } } } // a wall that leaned on it now shows
  if (gone) { const T = {}; for (const n in S) T[n] = []; for (const b of BLD) { const a = T.st.length; for (let s = b.s0; s < b.s1; s++) if (!drop[s]) for (const n in S) T[n].push(S[n][s]); b.s0 = a; b.s1 = T.st.length; } for (const n in S) S[n] = T[n]; }
  const live = BLD.filter(b => b.s1 > b.s0);
  for (const m of marks) {
    if (m.walls) { const [x0, x1, z0, z1] = m.walls; for (const b of live) { const q = mid(b.s0); if (q[0] < x0 || q[0] > x1 || q[1] < z0 || q[1] > z1) continue; const W = []; for (let s = b.s0; s < b.s1; s++) for (let i = S.at[s], e = i + S.n[s]; i < e; i++) { if (!open[i]) continue; const j = i + 1 < e ? i + 1 : S.at[s], dx = bx[i] - bx[j], dz = bz[i] - bz[j], l = Math.hypot(dx, dz); if (l > 3) W.push({ x: (bx[i] + bx[j]) / 2 - q[0], z: (bz[i] + bz[j]) / 2 - q[1], nx: -dz / l, nz: dx / l, w: l, y0: S.lo[s], y1: S.hi[s] }); } if (W.length) (b.marks ||= []).push({ ...m, x: q[0], z: q[1], yaw: 0, list: W, seed: b.seed }); } continue; }
    if (m.join) { let b = null, d = 40; for (const c of live) for (let s = c.s0; s < c.s1; s++) { const k = S.at[s]; if (Math.abs(bx[k] - m.x) > 150 || Math.abs(bz[k] - m.z) > 150) continue; const q = mid(s), e = Math.max(q[2] - m.x, m.x - q[3], q[4] - m.z, m.z - q[5], 0) + Math.hypot(q[0] - m.x, q[1] - m.z) * 0.01; if (e < d) { d = e; b = c; } } if (b) { (b.marks ||= []).push(m); for (let s = b.s0; s < b.s1; s++) { if (m.paint) S.col[s] = pack(m.paint); if (m.roof) S.cap[s] = { k: 0, h: 0, a: 0, ...S.cap[s], col: pack(m.roof) }; } continue; } }
    live.push({ seed: 0.5, s0: S.st.length, s1: S.st.length, m: 1, marks: [m] });
  }
  return live;
}

/* A building's landmarks as meshes in the scene. reg takes what is solid. Returns { list: [meshes], box }. */
export function build(marks, scene, sight, reg) {
  const list = [], box = new THREE.Box3();
  for (const m of marks) {
    const far = m.far || 700, L = [];
    for (const fine of [true, false]) { const k = new Kit(m, fine, reg); k.walls = m.list; k.seed = m.seed || 0; m.make(k, fine); const g = k.done(); if (!g) continue; const o = new THREE.Mesh(g, material()); o.receiveShadow = true; o.matrixAutoUpdate = false; if (fine) o.layers.enable(STATIC); else o.layers.enable(MIRROR); if (fine) box.union(g.boundingBox); L.push(o); scene.add(o); list.push(o); }
    const b = L[0]?.geometry.boundingBox; L.forEach((o, i) => sight.keep(o, { x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z }, i ? far : 0, i || L.length < 2 ? 1e9 : far));
  }
  return { list, box };
}
export const hurt = (mark, d) => { for (const o of mark.list) { const a = o.geometry.attributes.aD; a.array.fill(d * 255); a.needsUpdate = true; } };
