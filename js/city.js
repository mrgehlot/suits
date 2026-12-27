import * as THREE from 'three';
import { WEAK } from './weak.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise, fbm, smooth, clamp, lerp, loft, GLSL_NOISE } from './util.js';
import { haze, U, GLSL_SKY, STATIC, MIRROR } from './sky.js';
import { buildTower } from './tower.js';
import { trees, tufts } from './green.js';
import { Dress, roofShape, skin as dressSkin } from './dress.js';
import { CITY, MAP } from './place.js';
import { WALLS, alter } from './look-india.js';
import { MID, KIND, PLAN, BED, NORTH, P, bridged, coast, crosses, old, plan, quarter, RIVER, riverX, setKind, shore, street, town } from './metro.js';
import { Sight } from './sight.js';
import { Skyline, GLSL_TOPS } from './skyline.js';

export const SEA = -5; export { P }; // sea level; the plan of the town is in metro.js
const ny = await import('./newyork.js'); // the real town: ground, streets and houses. Without it City builds the game's first, invented city, which is no longer offered
const streetAt = ny ? ny.street : street, bridgedAt = ny ? () => false : bridged; export { streetAt as street, bridgedAt as bridged, ny };
export const dry = ny ? (x, z) => !ny.wet(x, z) : (x, z) => surface(x, z) === 0, hill = ny ? ny.hill : () => 0, lie = ny ? ny.lie : (q, x, z, yaw) => q.setFromAxisAngle(UPWARD, yaw); const UPWARD = new THREE.Vector3(0, 1, 0); // land or water; how high the land is; standing on it
export const DECK = { y: 330, z0: 27, z1: 55, w: 10 };
const LAND = 11000;

export function height(x, z) {
  if (ny) return ny.height(x, z);
  const rim = Math.max(Math.abs(x), Math.abs(z)); if (rim > LAND) return -60; // beyond the land there is only sea
  const land = coast(x) - z;
  let h = land > 0 ? 0 : Math.max(-60, land * 0.35);
  const d = Math.hypot(x - MID.x, z - MID.z);
  if (land > -100) {
    const m = smooth(3620, 6300, d) * smooth(-60, 900, land) * (x > 1200 && x < 3400 && z < -4000 ? smooth(420, 1900, Math.hypot(x - riverX(NORTH), z - NORTH)) : 1);
    if (m > 0) {
      const r = 1 - Math.abs(2 * fbm(x * 0.00062 + 5, z * 0.00062 + 2, 6) - 1);
      h += m * (Math.pow(r, 2.6) * (760 + 1500 * noise(x * 0.00055 + 3, z * 0.00055 + 8)) + fbm(x * 0.004, z * 0.004, 4) * 130);
    }
  }
  if (land > 0) { const s = shore(x, z); if (s < 15) h = lerp(BED, h, smooth(1, 11, s)); }
  for (const [ix, iz, ir, ih] of [[-330, 3050, 560, 150], [2100, 2700, 420, 210], [-2600, 2500, 480, 260]]) {
    const q = Math.hypot(x - ix, z - iz) / ir;
    if (q < 1.6) h = Math.max(h, -60 + (ih + 60) * Math.exp(-q * q * 1.7) * (0.72 + 0.55 * fbm(x * 0.006, z * 0.006, 4)));
  }
  return rim > 9300 ? lerp(h, -60, smooth(9300, LAND, rim)) : h;
}
/* The ground asked for while playing: worked out once per 6 m square and remembered, flat city blocks answered at once. */
const SQ = 6, SN = 2600, known = []; // heights already worked out, kept in squares of 64 by 64 that are only made where somebody has been
const corner = (i, j) => { const t = (j >> 6) * 41 + (i >> 6), k = (j & 63) << 6 | i & 63, q = known[t] ||= new Float32Array(4096).fill(NaN), h = q[k]; return h === h ? h : q[k] = height((i - SN / 2) * SQ, (j - SN / 2) * SQ); };
export function surface(x, z) {
  if (ny) return ny.surface(x, z);
  const a = x / SQ + SN / 2, b = z / SQ + SN / 2, i = Math.floor(a), j = Math.floor(b); if (!(i >= 0 && j >= 0 && i < SN - 1 && j < SN - 1)) return Math.max(height(x, z), SEA);
  const u = a - i, v = b - j, h0 = corner(i, j), h1 = corner(i + 1, j), h2 = corner(i, j + 1), h3 = corner(i + 1, j + 1); return Math.max(h0 + (h1 - h0) * u + (h2 - h0 + (h0 - h1 - h2 + h3) * u) * v, SEA);
}

/* ---------- colliders: axis-aligned boxes in a hash grid ---------- */
const CELL = 60, grid = new Map(), key = (i, j) => i * 4096 + j;
export function addBox(x, y0, z, hx, y1, hz) { return keep({ x0: x - hx, x1: x + hx, y0, y1, z0: z - hz, z1: z + hz, poly: null }); }
/* An upright block of any outline. poly: x, z of its corners in turn. */
export function addPrism(poly, y0, y1) { const b = { x0: 1e9, x1: -1e9, y0, y1, z0: 1e9, z1: -1e9, poly }; for (let i = 0; i < poly.length; i += 2) { b.x0 = Math.min(b.x0, poly[i]); b.x1 = Math.max(b.x1, poly[i]); b.z0 = Math.min(b.z0, poly[i + 1]); b.z1 = Math.max(b.z1, poly[i + 1]); } return keep(b); }
function keep(b) {
  for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++)
    for (let j = Math.floor(b.z0 / CELL); j <= Math.floor(b.z1 / CELL); j++) {
      const k = key(i, j); grid.has(k) ? grid.get(k).push(b) : grid.set(k, [b]);
    }
  return b;
}
const boxes = () => { const s = new Set(); for (const l of grid.values()) for (const b of l) s.add(b); return s; };
/* The nearest point of an outline's edge to x, z, and whether x, z lies within it. */
const rim = { x: 0, z: 0, d: 0, in: false, nx: 0, nz: 0 };
function edgeOf(p, x, z) {
  let best = 1e18, inn = false; const n = p.length; for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ax = p[j], az = p[j + 1], bx = p[i], bz = p[i + 1], dx = bx - ax, dz = bz - az; if (az > z !== bz > z && x < ax + (z - az) / dz * dx) inn = !inn; let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1); t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = ax + dx * t, ez = az + dz * t, q = (x - ex) ** 2 + (z - ez) ** 2; if (q < best) { best = q; rim.x = ex; rim.z = ez; const L = Math.hypot(dx, dz) || 1; rim.nx = dz / L; rim.nz = -dx / L; } }
  rim.d = Math.sqrt(best); rim.in = inn; return rim;
}
const holds = (b, x, z, m) => { if (!b.poly) return true; const r = edgeOf(b.poly, x, z); return r.in ? m >= 0 || r.d > -m : m > 0 && r.d < m; }; // x, z within the outline grown by m
const EMPTY = [];
const near = (x, z) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || EMPTY;
/* Push a sphere out of the world. Returns the contact normal or null; `touched.box` is the box it met, if any.
   A sphere whose middle is still outside is pushed straight away from the nearest point, so roofs hold right up to
   their edge. One whose middle has got inside leaves by the nearest side that does not lead into another box. */
export const touched = { box: null };
const within = (x, y, z, r, skip) => { for (const b of near(x, z)) if (b !== skip && x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r && z > b.z0 - r && z < b.z1 + r && holds(b, x, z, r)) return true; return false; };
export function collide(p, r, out) {
  let hit = null; touched.box = null;
  for (let pass = 0; pass < 4; pass++) {
    let best = null, deep = 1e-4, nx = 0, ny = 0, nz = 0;
    for (let di = -1; di <= 1; di += 2) for (let dj = -1; dj <= 1; dj += 2)
      for (const b of near(p.x + di * r, p.z + dj * r)) {
        if (b === best) continue; let cx = p.x < b.x0 ? b.x0 : p.x > b.x1 ? b.x1 : p.x, cy = p.y < b.y0 ? b.y0 : p.y > b.y1 ? b.y1 : p.y, cz = p.z < b.z0 ? b.z0 : p.z > b.z1 ? b.z1 : p.z; if (b.poly) { if (Math.abs(p.x - cx) >= r || Math.abs(p.y - cy) >= r || Math.abs(p.z - cz) >= r) continue; const e = edgeOf(b.poly, p.x, p.z); if (e.in) { cx = p.x; cz = p.z; } else { cx = e.x; cz = e.z; } } const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz, q = dx * dx + dy * dy + dz * dz;
        if (q >= r * r) continue;
        if (q > 1e-9) { const L = Math.sqrt(q); if (r - L > deep) { deep = r - L; best = b; nx = dx / L; ny = dy / L; nz = dz / L; } continue; }
        const e = b.poly && edgeOf(b.poly, p.x, p.z), ways = e ? [[e.d, e.nx, 0, e.nz], [b.y1 - p.y, 0, 1, 0]] : [[p.x - b.x0, -1, 0, 0], [b.x1 - p.x, 1, 0, 0], [b.y1 - p.y, 0, 1, 0], [p.z - b.z0, 0, 0, -1], [b.z1 - p.z, 0, 0, 1]]; if (b.y0 > 1) ways.push([p.y - b.y0, 0, -1, 0]);
        let w = null; for (const a of ways) { const d = a[0] + r + 0.01; if ((!w || d < w[0]) && !within(p.x + a[1] * d, p.y + a[2] * d, p.z + a[3] * d, 0, b)) w = [d, a[1], a[2], a[3]]; }
        w ||= [b.y1 - p.y + r, 0, 1, 0]; if (w[0] > deep) { deep = w[0]; best = b; nx = w[1]; ny = w[2]; nz = w[3]; }
      }
    if (!best) break;
    p.x += nx * deep; p.y += ny * deep; p.z += nz * deep;
    if (!hit || ny > out.y) { out.set(nx, ny, nz); touched.box = best; } hit = out;
  }
  const h = surface(p.x, p.z);
  if (p.y - r < h) { p.y = h + r; out.set(0, 1, 0); hit = out; touched.box = null; }
  return hit;
}
/* The top of whatever a point is buried in, or null when it is in the open. */
export function buried(p, m = 0.3) { let y = null; for (const b of near(p.x, p.z)) if (p.x > b.x0 + m && p.x < b.x1 - m && p.z > b.z0 + m && p.z < b.z1 - m && p.y > b.y0 && p.y < b.y1 - m && holds(b, p.x, p.z, -m)) y = Math.max(y ?? -1e9, b.y1); return y; }
export function inside(x, y, z, m = 0) {
  if (y < surface(x, z) + m) return true;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
    for (const b of near(x + i * m, z + j * m)) if (x > b.x0 - m && x < b.x1 + m && y > b.y0 - m && y < b.y1 + m && z > b.z0 - m && z < b.z1 + m && holds(b, x, z, m)) return true;
  return false;
}
/* March a ray through the world: {t, n, b} at the first surface (b is the box, none for the ground), or null. */
const pin = { t: 0, x: 0, y: 0, z: 0 };
/* Where a ray that is in the box of an outline from t = a to c first meets the block itself. */
function pierce(b, o, d, a, c) {
  const p = b.poly, n = p.length; if (Math.abs(d.y) > 1e-6) { const t = ((d.y < 0 ? b.y1 : b.y0) - o.y) / d.y; if (t > 0 && t >= a - 1e-6 && t <= c + 1e-6 && edgeOf(p, o.x + d.x * t, o.z + d.z * t).in) { pin.t = t; pin.x = pin.z = 0; pin.y = -Math.sign(d.y); return true; } }
  let best = 1e18; for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ax = p[j], az = p[j + 1], ex = p[i] - ax, ez = p[i + 1] - az, nx = ez, nz = -ex, k = d.x * nx + d.z * nz; if (k >= -1e-9) continue; const t = ((ax - o.x) * nx + (az - o.z) * nz) / k; if (t < 0 || t >= best || t > c + 1e-6) continue; const qx = o.x + d.x * t - ax, qz = o.z + d.z * t - az, u = (qx * ex + qz * ez) / (ex * ex + ez * ez || 1), y = o.y + d.y * t; if (u < 0 || u > 1 || y < b.y0 || y > b.y1) continue; best = t; const L = Math.hypot(nx, nz); pin.x = nx / L; pin.z = nz / L; }
  if (best > 1e17) return false; pin.t = best; pin.y = 0; return true;
}
const AX = ['x', 'y', 'z'], LO = ['x0', 'y0', 'z0'], HI = ['x1', 'y1', 'z1'];
export function cast(o, d, max) {
  const step = 5; let seen = null;
  for (let t = 0, on = true; on; t += step) {
    if (t >= max) { t = max; on = false; } // always look where the ray ends too: a short one can end in the next square
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, list = near(x, z);
    if (list !== seen) {
      seen = list; let bt = Infinity, bn = -1, bb = null, px = 0, py = 0, pz = 0;
      for (let i = 0; i < list.length; i++) {
        const b = list[i]; let a = 0, c = max, n = -1;
        for (let e = 0; e < 3; e++) {
          const p = o[AX[e]], v = d[AX[e]], lo = b[LO[e]], hi = b[HI[e]]; if (Math.abs(v) < 1e-6) { if (p < lo || p > hi) { a = 1; c = 0; } continue; }
          let q = (lo - p) / v, w = (hi - p) / v; if (q > w) { const s = q; q = w; w = s; }
          if (q > a) { a = q; n = e; } if (w < c) c = w; if (a > c) break;
        }
        if (a <= c && (n >= 0 || b.poly) && a < bt) { if (b.poly) { if (!pierce(b, o, d, a, c) || pin.t >= bt) continue; bt = pin.t; bn = 3; bb = b; px = pin.x; py = pin.y; pz = pin.z; } else { bt = a; bn = n; bb = b; } }
      }
      if (bn >= 0) return groundHit(o, d, t, bt) || { t: bt, b: bb, n: bn > 2 ? new THREE.Vector3(px, py, pz) : new THREE.Vector3().setComponent(bn, -Math.sign(d[AX[bn]])) };
    }
    if (y < 1200 && y < surface(x, z)) return groundHit(o, d, Math.max(0, t - step), t + step);
    if (y > 1200 && d.y >= 0) return null;
  }
  return null;
}
function groundHit(o, d, a, b) {
  for (let t = a; t < b; t += 1.5) if (o.y + d.y * t < surface(o.x + d.x * t, o.z + d.z * t)) return { t, n: new THREE.Vector3(0, 1, 0) };
  return null;
}

/* Where the first street lamp stands along a street running north and south, and along one running east and west; the next follow every 28 m, as lamps() puts them. */
export const LAMP_AT = [26, 22];
const STREET_GLSL = /* glsl */`
/* The wet street. gPud: standing water, gWetK: how wet, both from the colour step above. */
uniform sampler2D uStreet; uniform mat4 uStreetM; uniform float uStreetK;
/* The slope of small rings where drops land, each square of the grid with its own clock. */
vec2 rings(vec2 p){ vec2 s=vec2(0.); for(int i=0;i<2;i++){ vec2 q=p*(i==0?2.3:3.4)+float(i)*17.3, c=floor(q); float T=uTime*1.5+h21(c)*7., f=fract(T), h=h21(c+mod(floor(T),61.)*3.1); vec2 o=fract(q)-.5-(vec2(h,fract(h*57.3))-.5)*.5; float d=length(o), e=(d-f*.42)/.05; s+=o/max(d,1e-3)*sin(e*2.6)*exp(-e*e)*(1.-f)*(1.-f)*step(h,.25+.75*uRain); } return s; }
/* Street lamps in the wet road, worked out from where lamps() puts them, so they shine on every device, with or without the real reflection. */
float lampShine(vec3 w,vec3 r,float ro){ if(r.y<.03) return 0.; float t=(7.9-w.y)/r.y; if(t>120.) return 0.; vec2 H=w.xz+r.xz*t, rd=normalize(r.xz+1e-4); float s=0.;
  for(int i=0;i<2;i++){ vec2 h=i==0?H:H.yx, q=i==0?rd:rd.yx; float o=i==0?${LAMP_AT[0]}.:${LAMP_AT[1]}., b=floor((h.y-o+14.)/28.)*28.+o; if(abs(fract(b/${P}.)-.5)*${P}.<14.) continue; vec2 d=h-vec2((floor(h.x/${P}.)+.5)*${P}.+7.9,b); float al=dot(d,q), ac=dot(d,vec2(-q.y,q.x)), la=.5+ro*t*.55, lc=.26+ro*t*.055; s+=exp(-al*al/(la*la)-ac*ac/(lc*lc))/(1.+ro*t*.09); }
  return s*(1.-smoothstep(70.,120.,t)); }
`;

/* ---------- facades: windows, floors and lit rooms drawn in the shader ---------- */
function facade(inst, plain = false, wall = false) { // wall: each copy is one flat stretch of wall, looking wherever it likes, instead of a box
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  return haze(m, 'facade' + inst + (plain ? 'plain' : '') + (wall ? 'wall' : ''), sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      ${inst ? 'attribute vec4 aB; attribute float aO;' : ''} varying vec3 vL,vWN; flat varying vec4 vB; flat varying float vH; flat varying vec2 vS;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vWN=normal;
      ${inst ? 'vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vL=position*sc; vL.y+=aO; vB=aB; vH=sc.y; vS=sc.xz;' + (wall ? ' vWN=normalize(instanceMatrix[2].xyz); vL=vec3(instanceMatrix[0].x*position.x,vL.y,instanceMatrix[0].z*position.x); vS=vec2(sc.x);' : '')
        : 'vL=vec3(uv.x,position.y,position.z); vB=vec4(.37,6.,.62,0.); vH=420.; vS=vec2(99.);'}`);
    let f = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec3 vL,vWN; flat varying vec4 vB; flat varying float vH; flat varying vec2 vS; uniform sampler2D uShop; float gGlass,gRough,gCav; vec2 gRel; vec3 gEmit,gTan;`).replace('void main() {', GLSL_TOPS + 'void main() {')
      .replace('#include <color_fragment>', /* glsl */`
      { vec3 N=normalize(vWN); float seed=vB.x, st=floor(vB.y+.5); gEmit=vec3(0.); gGlass=0.; gRough=.85; gRel=vec2(0.); gTan=vec3(1.,0.,0.);
        vec3 V=normalize(cameraPosition-vHazeW); float dist=length(cameraPosition-vHazeW);
        vec3 tint=.5+.5*cos(6.283*(seed+vec3(0.,.08,.17)));
        if(st>4.5&&st<5.5){ diffuseColor.rgb=vec3(.05); gEmit=vec3(3.,.12,.06)*step(.92,vL.y/vH+.5)*(.35+.65*step(.5,fract(uTime*.6+seed)))*(.25+uNight); }
        else if(abs(N.y)>.6||st>3.5&&st<4.5||st>6.5){
          vec2 q=abs(N.y)>.6?vL.xz:vec2(vL.x+vL.z,vL.y); float n=fbm(q*.35+seed*40.);
          diffuseColor.rgb=mix(vec3(.15,.155,.16),vec3(.30,.29,.27),n)*(.75+.4*seed);
          float seen_=1.-smoothstep(140.,420.,dist); vec2 px=fwidth(q); float pq=max(px.x,px.y);
          if(abs(N.y)>.6&&st<6.5){ vec4 t=surf(5.,q,5.); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.13,.13,.135),vec3(.25,.235,.21),step(.5,seed))*(.25+1.6*min(t.r,.55))*(.75+.5*n),seen_); gRough=mix(.9,max(t.a,.8),seen_); gRel=-clamp(t.gb*2.-1.,-.3,.3)*.8*(1.-smoothstep(40.,120.,dist));
            float ed=min(vS.x*.5-abs(vL.x),vS.y*.5-abs(vL.z)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.29,.275)*(.8+.3*n),1.-smoothstep(.55-pq*.5,.55+pq*.5,ed)); diffuseColor.rgb*=1.-.5*smoothstep(.5-pq,.6,ed)*(1.-smoothstep(.6,1.5,ed)); } // coping along the edge, and the dirt beside it
          else if(st<4.5){ vec4 t=surf(4.,q,4.); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.37,.33)*(.7+.45*fract(seed*7.3))*(.4+1.2*t.r),seen_); }
          if(st>6.5){ vec3 mc=mix(vec3(.42,.43,.43),vec3(.30,.33,.33),step(.5,fract(seed*5.)))*(.75+.4*n); gRough=.5; float k=1.-smoothstep(.12,.45,pq);
            if(abs(N.y)>.6){ float cell=clamp(min(vS.x,vS.y)*.46,1.2,2.6); vec2 g=vL.xz/cell+vec2(.5)*step(1.5,floor(vS/cell+.2)); vec2 c=fract(g)-.5; float r=length(c)*cell, R=cell*.40, e=pq; float ring=1.-smoothstep(R-e,R+e,r); float a=atan(c.y,c.x)*.955+uTime*1.6+seed*20.; float blade=smoothstep(.1,.25,abs(fract(a)-.5)); mc=mix(mc,mix(vec3(.02),vec3(.13),blade*step(.12,r)),ring*seen_); mc*=1.-.5*seen_*(1.-smoothstep(e,e*2.+.04,abs(r-R))); }
            else { float w=abs(N.x)>.5?vS.y:vS.x, u=abs(N.x)>.5?vL.z:vL.x, v=vL.y+vH*.5; vec2 pn=vec2(fract(u/1.5+.5),0.); float in_=smoothstep(.06,.09,pn.x)*smoothstep(.06,.09,1.-pn.x)*step(1.5,v)*step(v,vH-.35); float l=fract(v*6.); mc=mix(mc,mc*mix(.42,.28+.9*l,k),in_*seen_); mc*=1.-.4*(1.-smoothstep(0.,.35,v-1.1)); }
            diffuseColor.rgb=mc; }
          if(st>3.5){ float rib=vL.y*2.2, rw=max(fwidth(rib),1e-3); if(abs(N.y)<.6) diffuseColor.rgb*=1.-.25*mix(.35,1.-smoothstep(.35-rw,.35+rw,abs(fract(rib)-.5)*2.),1.-smoothstep(.12,.4,rw)); gRough=.6; }
        } else {
          vec3 T=normalize(cross(vec3(0.,1.,0.),N));
          float u=${inst ? 'dot(vL,T)' : 'vL.x'}, v=${inst ? 'vL.y+vH*.5' : 'vL.y'};
          float cw=st<.5?3.:st<1.5?3.6:st<2.5?6.:st<3.5?2.4:3.2, fh=st<1.5&&st>.5?3.5:4.;
          vec2 g=vec2(u/cw+.5,v/fh), id=floor(g), q=fract(g), q0_=q, fw=max(fwidth(g),1e-4);
          vec2 fr=st<.5?vec2(.035,.09):st<1.5?vec2(.24,.24):st<2.5?vec2(.02,.27):st<3.5?vec2(.27,.05):vec2(.025,.07);
          vec2 fs=max(fr,fw*.8), keep=fr/fs; // frames thinner than a pixel are drawn a pixel wide and fainter, so they stay whole lines
          vec2 e=1.-(1.-smoothstep(fs-fw,fs+fw,q)*smoothstep(fs-fw,fs+fw,1.-q))*keep;
          float far=uBias<-.01?smoothstep(.30,.85,max(fw.x,fw.y)):smoothstep(.14,.46,max(fw.x,fw.y)), avg=(1.-2.*fr.x)*(1.-2.*fr.y), open=e.x*e.y;
          vec3 vt=vec3(dot(V,T),V.y,max(dot(V,N),.12)); float deep=st<.5||st>5.5?.10:.34;
          vec2 q2=q-vt.xy/vt.z*deep/vec2(cw,fh); vec2 e2=1.-(1.-smoothstep(fs-fw,fs+fw,q2)*smoothstep(fs-fw,fs+fw,1.-q2))*keep;
          float jamb=open*(1.-e2.x*e2.y)*(1.-far); q=mix(q2,q,far);
          vec3 sl=vec3(dot(uSunDir,T),uSunDir.y,dot(uSunDir,N)); vec2 qs=q+sl.xy/max(sl.z,.05)*deep/vec2(cw,fh); vec2 e3=smoothstep(fr-.02-fw,fr+.02+fw,qs)*smoothstep(fr-.02-fw,fr+.02+fw,1.-qs);
          float inShade=open*(1.-e3.x*e3.y)*step(0.,sl.z)*(1.-far);
          float win=mix(open*e2.x*e2.y,avg,far);
          float lobby=step(v,5.5)*step(vHazeW.y,5.6), hw_=(abs(N.x)>.5?vS.y:vS.x)*.5, grp=floor((u/4.6+.5)*.5), fits=step(abs((2.*grp+.5)*4.6)+4.62,hw_); vec2 shop=vec2(fract((u/4.6+.5)*.5),v/5.5); if(lobby>.5){ vec2 sg=vec2(u/4.6+.5,v/5.5), sq=fract(sg), sf=max(fwidth(sg),1e-4); float sb=1.-smoothstep(.25,.7,max(sf.x,sf.y));
            float pane=smoothstep(.07-sf.x,.07+sf.x,sq.x)*smoothstep(.07-sf.x,.07+sf.x,1.-sq.x)*smoothstep(.08-sf.y,.08+sf.y,sq.y)*(1.-smoothstep(.70-sf.y,.70+sf.y,sq.y)); float dw=.35*sf.x+.006, doorway=step(1.,floor(shop.x*2.)); pane*=1.-doorway*(1.-smoothstep(dw,dw+sf.x,abs(sq.x-.5)))*.9; pane*=1.-(1.-doorway)*step(sq.y,.15)*.95; pane*=1.-(1.-smoothstep(.006,.006+sf.y,abs(sq.y-.50)))*.9; win=mix(.42,pane,sb)*fits; jamb=0.; inShade=0.; id=vec2(floor(sg.x),0.); }
          vec3 wall=st<.5?vec3(.20,.22,.24):st<1.5?mix(mix(vec3(.62,.52,.38),vec3(.66,.62,.54),step(.28,seed)),mix(vec3(.40,.18,.12),vec3(.47,.29,.19),step(.8,seed)),step(.55,seed)):st<2.5?vec3(.68,.66,.61):st<3.5?mix(vec3(.60,.50,.37),vec3(.64,.62,.57),step(.5,fract(seed*5.1))):vec3(.70,.72,.72);
          wall*=.72+.45*fract(seed*7.3); wall*=.86+.22*fbm(vec2(u*.25,v*.05)+seed*30.);
          float close_=1.-smoothstep(130.,340.,dist);
          if(close_>0.&&st>.5&&st<5.5){ vec4 t=st<1.5?(seed>.55?surf(3.,vec2(u,v),2.45):surf(4.,vec2(u,v),6.)):st<2.5?surf(4.,vec2(u,v)+seed*9.,5.):surf(6.,vec2(u,v),3.2); wall*=mix(1.,.24+1.52*t.r,close_); gRel=-clamp(t.gb*2.-1.,-.4,.4)*.75*(1.-smoothstep(40.,130.,dist)); }
          float streak=texture2D(uNoise,vec2(u*.11+seed,v*.004)).r; wall*=1.-.34*smoothstep(.45,.75,streak)*smoothstep(.0,.6,fract(v/fh+.5))*smoothstep(1.,.75,fract(v/fh+.5))*step(.5,st)*(1.-far); // rain runs down from the sills
          wall*=1.-.30*thin(fract(v/fh+.5)-.52,.035,fw.y)*(1.-far); // the joint between two floors
          wall*=1.-.13*smoothstep(.3,.8,fbm(vec2(u*.5,v*.34)+seed*9.))*step(.5,st)*(1.-step(5.5,st)); // weathering in soft patches
          wall*=1.-jamb*.45;
          float hole=0., soot=0., glow_=0.; if(vB.w>.002){ // damage: broken panes, soot, and holes that show floors and steel
            float q0=fbm(vec2(u,v)*.075+seed*17.)*.72+fbm(vec2(u,v)*.35)*.28, lim=mix(.80,.36,vB.w), hw=max(fwidth(q0),.004); hole=smoothstep(lim-hw,lim+hw,q0); soot=smoothstep(lim-.22,lim+.02,q0);
            float slab=1.-smoothstep(.10-fw.y,.10+fw.y,abs(fract(v/fh+.5)-.5)), bar=1.-smoothstep(.05-fw.x,.05+fw.x,abs(fract(u/2.4)-.5));
            vec3 guts=mix(vec3(.018,.017,.016),vec3(.20,.19,.175)*(.6+.7*fbm(vec2(u,v)*.8)),max(slab,bar*.55));
            wall=mix(wall*(1.-.62*soot),guts,hole); float gone=max(hole,step(h21(id+seed*37.),vB.w*1.25-.12+soot*.5)*.94); win*=1.-gone*(1.-far*.5); jamb*=1.-hole; inShade*=1.-hole; if(lobby<.5) wall=mix(wall,mix(wall,vec3(.02),open*.85*(1.-far)),gone*(1.-hole));
            glow_=smoothstep(lim+.09,lim+.01,q0)*hole*step(.45,fbm(vec2(u,v)*.21+seed*3.+uTime*.05))*vB.w*smoothstep(.60,.78,fbm(vec2(u,v)*.55+seed*9.)); }
          if(st>.5&&st<5.5&&lobby<.5&&far<1.){ // a painted frame, a sill below, a lintel above and a bar across the pane
            vec2 qa=mix(q2,q,far), dE=min(qa-fr,1.-fr-qa)*vec2(cw,fh), fm=fw*vec2(cw,fh); float inn=open*e2.x*e2.y, fr_=1.-smoothstep(.07,.07+max(fm.x,fm.y),min(dE.x,dE.y)); if(st<1.5||st>2.5) fr_=max(fr_,1.-smoothstep(.03,.03+fm.y,abs(qa.y-.56)*fh)); if(st<1.5) fr_=max(fr_,1.-smoothstep(.025,.025+fm.x,abs(qa.x-.5)*cw));
            vec3 fc=fract(seed*13.7)<.5?vec3(.60,.58,.53):vec3(.055,.06,.062); wall=mix(wall,fc,fr_*inn*(1.-far)); win*=1.-fr_*inn*(1.-far);
            float sill=smoothstep(fr.y-.075,fr.y-.07+fw.y,q0_.y)*(1.-smoothstep(fr.y-fw.y,fr.y,q0_.y))*step(fr.x-.03,q0_.x)*step(q0_.x,1.03-fr.x), lint=smoothstep(1.-fr.y,1.-fr.y+fw.y,q0_.y)*(1.-smoothstep(1.06-fr.y,1.07-fr.y,q0_.y))*step(fr.x-.03,q0_.x)*step(q0_.x,1.03-fr.x);
            if(st<1.5||st>2.5&&st<3.5) wall=mix(wall,wall*1.45+vec3(.03),max(sill,lint*.7)*(1.-far)); wall*=1.-.42*(1.-far)*smoothstep(fr.y-.16,fr.y-.075,q0_.y)*(1.-smoothstep(fr.y-.076,fr.y-.07,q0_.y))*step(fr.x,q0_.x)*step(q0_.x,1.-fr.x); }
          vec3 glass=mix(vec3(.05,.08,.10),vec3(.09,.15,.18)*(.6+tint*.7),st<.5||st>5.5?1.:.35);
          float r=h21(id+seed*91.7), r2=h21(id.yx*1.7+seed*13.1);
          float floorLit=step(.66,h21(vec2(id.y,seed*50.)));
          float on=step(1.-mix(.035,.14+.26*fract(seed*7.7),uNight)-floorLit*.20*uNight*step(.4,seed),r);
          vec3 warm=mix(vec3(1.,.66,.36),vec3(.85,.93,1.),step(.62,r2)); warm*=mix(.45+r2*.8,.16+1.05*r2*r2,uNight);
          vec3 room=vec3(.10);
          if(far<.95&&dist<420.){ // look into a box-shaped room behind each pane
            vec3 rd=vec3(dot(-V,T)/cw,-V.y/fh,max(dot(V,N),.05)/5.5);
            vec2 ro=q; vec3 tt=vec3(vec2(rd.x>0.?1.-ro.x:ro.x,rd.y>0.?1.-ro.y:ro.y)/max(abs(rd.xy),1e-4),1./rd.z);
            float t=min(tt.x,min(tt.y,tt.z)); vec3 h=vec3(ro,0.)+rd*t;
            room=tt.z<=min(tt.x,tt.y)?vec3(.62,.58,.52)*(.6+.6*step(.5,h21(floor(vec2(h.x*5.,1.))+id))*step(h.y,.45)):tt.y<tt.x?(rd.y>0.?vec3(1.)+2.*step(abs(h.x-.5),.18)*step(abs(h.z-.5),.3):vec3(.28,.24,.2)):vec3(.52,.5,.48);
            room*=1.-.45*h.z; float blind=step(1.-r2*.55,q.y); room=mix(room,vec3(.7,.66,.58),blind*.7);
          } else room=vec3(.55);
          float tiny_=smoothstep(.8,2.2,max(fw.x,fw.y)), lit_=mix(step(.80,h21(floor(id*vec2(.34,1.))+seed*57.))*.62+floorLit*.16,.15,tiny_); // far off, groups of lit windows, then their average
          float lum=mix(on,mix(.10,.02+lit_*(.35+.5*fract(seed*7.7)),uNight),far);
          vec3 em=mix(warm,vec3(.95,.78,.58)*.8,far)*room*lum;
          gEmit=em*win*mix(mix(.20,.07,far),1.35,uNight)*(1.-step(h21(id+seed*5.),vB.w*1.4))+vec3(1.9,.42,.05)*glow_*(.55+.45*vnoise(vec2(u*2.,v*2.-uTime*3.)));
          if(lobby>.5){ vec2 sd=vec2(grp,seed*50.+floor(N.x*2.+N.z)); float s1=h21(sd), kind=floor(s1*7.999);
            // a shop: a room 9 m wide and 6 m deep whose back wall is one of eight painted pictures
            vec3 rd=vec3(dot(-V,T)/9.2,-V.y/3.85,max(dot(V,N),.05)/6.); vec2 ro=vec2(shop.x,clamp(v/3.85,0.,1.)); vec3 tt=vec3(vec2(rd.x>0.?1.-ro.x:ro.x,rd.y>0.?1.-ro.y:ro.y)/max(abs(rd.xy),1e-4),1./rd.z); float t=min(tt.x,min(tt.y,tt.z)); vec3 h=vec3(ro,0.)+rd*t;
            float lod=clamp(log2(max(fw.x*cw/9.2*2.,fw.y*fh/3.85)*256.),0.,6.); vec2 c0=vec2(mod(kind,4.),floor(kind*.25)); vec3 in_;
            if(tt.z<=min(tt.x,tt.y)) in_=textureLod(uShop,(c0+vec2(clamp(fract(h.x*2.),.02,.98),clamp(1.-h.y,.02,.98)))*.25,lod).rgb;
            else if(tt.y<tt.x) in_=rd.y>0.?vec3(.55)+2.2*step(abs(fract(h.x*4.)-.5),.1)*step(abs(fract(h.z*3.)-.5),.32):mix(vec3(.20,.13,.08),vec3(.34,.32,.29),step(.5,fract(s1*9.)))*(.8+.3*step(.5,fract(h.x*7.+floor(h.z*6.)*.5)));
            else in_=textureLod(uShop,(c0+vec2(clamp(h.z,.02,.98),clamp(1.-h.y,.02,.98)))*.25,lod).rgb*.7;
            in_*=1.-.35*h.z; float open_=mix(1.,step(.25,fract(s1*37.)),uNight*.8); in_*=in_*(1.7-.7*in_)*1.05; gEmit=in_*win*mix(.40,.95,uNight)*mix(.06,1.,open_);
            float bx_=smoothstep(.02,.025,shop.x)*smoothstep(.02,.025,1.-shop.x), sy_=(shop.y-.735)/.2, sign_=step(0.,sy_)*step(sy_,1.)*bx_*fits; float n_=floor(h21(sd+3.)*31.999); vec2 suv=vec2(clamp((shop.x-.5)*1.95+.5,0.,1.),1.-clamp(sy_,0.,1.)); float inS=step(abs(shop.x-.5),.235);
            vec2 b0=vec2(mod(n_,4.)*.25,.5+floor(n_*.25)*.0625); vec3 sc=textureLod(uShop,b0+vec2(mix(.008,clamp(suv.x,.03,.97)*.25,inS),clamp(suv.y,.04,.96)*.0625),clamp(log2(max(fw.x*cw/4.6*256.,fw.y*fh/1.1*64.)),0.,4.)).rgb; wall=mix(wall*.85,sc*.75,sign_); gRel*=1.-sign_; gEmit+=sc*sign_*mix(.03,.75,uNight); wall*=1.-.5*fits*(1.-sign_)*smoothstep(.68,.735,shop.y)*step(shop.y,.735); }
          diffuseColor.rgb=mix(wall,glass+room*.05*(1.-on),win); diffuseColor.rgb*=1.-inShade*.4; gGlass=win; gTan=T; gRough=mix(.82-.16*vnoise(vec2(u,v)*1.7+seed*5.),.07+.05*r,win);
          if(st>5.5){ float band=smoothstep(.04,.0,abs(fract(v/42.)-.5)-.005); gEmit+=vec3(.55,.9,.85)*band*(.03+.75*uNight); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.44,.45),band*.8*(1.-uNight)); }
        }
        gCav=openSky(vHazeW,normalize(vWN)); // less sky reaches the street and what stands close to its neighbours
      }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse*=gCav; { vec3 rv=reflect(normalize(vHazeW-cameraPosition),normalize(mix(normalize(vWN),inverseTransformDirection(normal,viewMatrix),.15))); float L=length(vHazeW-cameraPosition), F=.10+.90*pow(1.-clamp(dot(geometryNormal,geometryViewDir),0.,1.),5.), lo=smoothstep(.5,-.05,rv.y)*(1.-gCav);
        if(gGlass>.3&&uGlassK>.5&&L<520.&&rv.y<.9){ vec4 seen=townSeen(vHazeW,rv,uNight); reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular*1.12,seen.rgb*(F+.40),seen.a*gGlass*(1.-smoothstep(360.,520.,L))); } else reflectedLight.indirectSpecular*=1.-.62*lo; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gGlass*.72;')
      .replace('#include <normal_fragment_maps>', `if(gGlass>.5){ float near_=1.-smoothstep(120.,420.,length(cameraPosition-vHazeW)); vec2 c=floor(vec2(dot(vL.xz,vec2(1.)),vL.y)/vec2(3.2,4.)); normal=normalize(normal+(vec3(h21(c),h21(c+9.),0.)-vec3(.5,.5,0.))*.022*near_); }
      else if(abs(gRel.x)+abs(gRel.y)>0.){ vec3 up_=abs(normalize(vWN).y)>.6?vec3(0.,0.,1.):vec3(0.,1.,0.);  normal=normalize(normal-(viewMatrix*vec4(gTan*gRel.x+up_*gRel.y,0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gEmit;');
    if (wall && !plain && CITY.india) f = alter(f, WALLS(MAP));
    else if (wall) for (const [a, b] of [['lobby=step(v,5.5)*step(vHazeW.y,5.6)', 'lobby=step(v,5.5)*step(vHazeW.y,5.6)*step(vB.y-st,.2)'], ['win=mix(open*e2.x*e2.y,avg,far);', 'win=mix(open*e2.x*e2.y,avg,far); if(vB.y-st>.2){ win=0.; jamb=0.; inShade=0.; open=0.; }']]) { if (!f.includes(a)) console.warn('facade: missing', a); f = f.replace(a, b); } // walls against a neighbour have no windows
    if (wall) { const at = 'float close_=1.-smoothstep(130.,340.,dist);', at2 = 'float r=h21(id+seed*91.7)'; for (const a of [at, at2]) if (!f.includes(a)) console.warn('facade: missing', a); // the colour the map gives this building
      f = f.replace(at, 'vec3 own_=vec3(0.); if(vB.z>.5){ float q_=mod(vB.z,65536.)-1.; own_=clamp(pow(vec3(floor(q_/1024.),mod(floor(q_/32.),32.),mod(q_,32.))/31.,vec3(2.2)),.025,.78); wall=own_*(st>.5&&st<5.5?1.12:.9)*(.88+.24*fbm(vec2(u*.25,v*.05)+seed*30.)); }\n' + at).replace(at2, 'if(vB.z>.5) glass=mix(glass,own_*.55+.02,st<.5||st>5.5?.6:.12);\n' + at2); }
    if (wall && CITY.india && !plain) f = alter(f, [['win=mix(open*e2.x*e2.y,avg,far);', 'win=mix(open*e2.x*e2.y,avg,far); if(vB.y-st>.2){ win=0.; jamb=0.; inShade=0.; open=0.; }']]);
    if (wall && CITY.hills) f = f.replaceAll('step(vHazeW.y,5.6)', 'step(0.,v)').replaceAll('if(vB.y-st>.2){', 'if(vB.y-st>.2||v<0.){'); // on a hill v alone says how far up a wall is; below 0 the wall is a plain base
    if (plain) for (const [a, b] of [['close_=1.-smoothstep(130.,340.,dist)', 'close_=0.'], [wall && CITY.hills ? 'lobby=step(v,5.5)*step(0.,v)' : 'lobby=step(v,5.5)*step(vHazeW.y,5.6)', 'lobby=0.'], ['if(lobby>.5){ vec2 sg', 'if(false){ vec2 sg'], ['if(lobby>.5){ vec2 sd', 'if(false){ vec2 sd'], ['streak=texture2D(uNoise,vec2(u*.11+seed,v*.004)).r', 'streak=.45'], ['if(st>.5&&st<5.5&&lobby<.5&&far<1.)', 'if(false)'], ['if(far<.95&&dist<420.)', 'if(false)'], ['jamb=open*(1.-e2.x*e2.y)*(1.-far)', 'jamb=0.'], ['inShade=open*(1.-e3.x*e3.y)*step(0.,sl.z)*(1.-far)', 'inShade=0.'], ['seen_=1.-smoothstep(140.,420.,dist)', 'seen_=0.']]) { if (!f.includes(a)) console.warn('facade: missing', a); f = f.replaceAll(a, b); } // beyond 640 m none of this can be made out
    if (WEAK) f = f.replaceAll('dist<420.', 'dist<60.').replaceAll('smoothstep(130.,340.,dist)', 'smoothstep(50.,130.,dist)').replaceAll('smoothstep(140.,420.,dist)', 'smoothstep(60.,160.,dist)');
    // the glass wants its colour as reflectance, so lift the metal tint
    sh.fragmentShader = f.replace('#include <lights_physical_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.52,.56),.45*gGlass);\n#include <lights_physical_fragment>');
  });
}

/* What a wet floor adds: the reflection of the street, or of the sky and dim walls. Needs gWetK, gPud and gSl from the colour step. */
const WETLOOK = /* glsl */`if(gWetK>.004){ vec3 V=cameraPosition-vHazeW; float L=length(V); V/=L; float nr=1.-smoothstep(16.,42.,L), ro=mix(.62,.05,gPud);
          vec2 rp=nr>0.&&uRain>.02?rings(vHazeW.xz)*nr*(.25+.75*gPud):vec2(0.), sl=gSl*.34+rp*.16; vec3 N=normalize(vec3(sl.x,1.,sl.y));
          float F=.045+.955*pow(1.-clamp(dot(N,V),0.,1.),mix(4.,4.6,gPud)); F*=mix(.55,1.,gPud); vec3 rf=reflect(-V,N); rf.y=abs(rf.y);
          vec3 wall=uHorizon*.16+vec3(1.,.72,.42)*.05*uNight, seen=mix(wall,skyBase(rf),smoothstep(.12,.62,rf.y)); // without the real reflection: sky above, dim walls lower down
          if(uStreetK>.01){ vec3 at=vHazeW+vec3(sl.x,0.,sl.y)*min(L*.35,6.); vec4 q=uStreetM*vec4(at,1.); vec2 u=q.xy/q.w; float lod=ro*5.; vec2 st=vec2(0.,ro*.055); // rough water draws lights out into long upright streaks
            vec3 m=textureLod(uStreet,u,lod).rgb*.34+textureLod(uStreet,u+st,lod+.6).rgb*.22+textureLod(uStreet,u-st,lod+.6).rgb*.22+textureLod(uStreet,u+st*2.1,lod+1.2).rgb*.11+textureLod(uStreet,u-st*2.1,lod+1.2).rgb*.11; seen=mix(seen,min(m,vec3(7.)),uStreetK*(1.-smoothstep(.1,.6,vHazeW.y))); }
          seen+=vec3(1.,.70,.40)*4.6*smoothstep(.2,.6,uNight)*lampShine(vHazeW,rf,ro)*smoothstep(.2,.6,gWetK/max(uWet,.01)); // none on grass: no lamps stand inside the parks
          outgoingLight=mix(outgoingLight,seen,clamp(F*gWetK,0.,1.)); }
          #include <opaque_fragment>`;

export class City {
  constructor(scene, touch) {
    this.scene = scene; this.small = touch; this.r = rng(77); this.sight = new Sight(scene); this.near = 1; /* below 1 on a struggling card: simpler copies take over sooner */
    if (ny) { this.blds = []; this.parks = []; this.water(); ny.town.build(this, { facade, addBox, addPrism, Dress, WETLOOK, WETNOISE: STREET_GLSL.replace(/float lampShine[^]*$/, 'float lampShine(vec3 w,vec3 r,float ro){ return 0.; }\n'), trees, lights: (c, L, Q) => { c.lamps(L); c.street(Q); } }); this.count = 0; this.tower(); this.tufts = () => {}; this.above(); scene.traverse(o => { if (o.isMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } }); return; }
    this.terrain(); this.water(); this.buildings(); this.tower(); this.bridge(); this.crossings(); this.quays(); trees(this, P, height); this.lamps(); this.street();
    { const t = new THREE.DataTexture(plan, PLAN, PLAN, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; U.uPark.value = t; } this.tufts = tufts(this, P, touch); this.above();
    scene.traverse(o => { if (o.isMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  }
  above() { const r = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; for (const b of boxes()) { r.x0 = Math.min(r.x0, b.x0); r.x1 = Math.max(r.x1, b.x1); r.z0 = Math.min(r.z0, b.z0); r.z1 = Math.max(r.z1, b.z1); } for (const k of ['x0', 'z0']) r[k] = Math.max(-16000, r[k] - 64); for (const k of ['x1', 'z1']) r[k] = Math.min(16000, r[k] + 64); this.skyline = new Skyline(boxes, r); }
  /* Nothing here moves, so its shadow lives in the maps drawn once (see sky.js), never in the every-frame one. */
  add(geo, mat, cast = true) { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; if (cast) { m.layers.enable(STATIC); m.layers.enable(MIRROR); } this.scene.add(m); return m; }

  /* Sorts many copies of one shape into map squares four blocks wide, each drawn at once and only when it can be seen (sight.js).
     shape: what is drawn between a and b metres. shade: what throws the shadow, if that is another shape. sizes: the smallest measure of each copy;
     copies too small to make out are left away far off. plain: a cheaper surface for far away. coarse: a simpler shape for further still (only for copies without data). */
  scatter(M, mat, { shape, a = 0, b = 1e9, shade, data, colors, sizes, plain, coarse, slots, cast = false, size = 4 }) {
    const cells = new Map(), W = size * P, id = v => Math.floor((v + P / 2) / W), tiles = new Map(); M.forEach((m, i) => { const k = (id(m.elements[12]) + 500) * 1000 + id(m.elements[14]) + 500; cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]); });
    shape.computeBoundingBox(); const bb = shape.boundingBox, wide = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z);
    for (const [key, list] of cells) {
      if (sizes) list.sort((p, q) => sizes[q] - sizes[p]);
      const n = list.length, mk = z => new THREE.InstancedBufferAttribute(new Float32Array(n * z), z), mt = mk(16), cl = colors && mk(3), at = data && mk(4), ao = data && mk(1), box = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 };
      list.forEach((i, k) => { const e = M[i].elements; mt.array.set(e, k * 16); if (cl) colors[i].toArray(cl.array, k * 3); if (at) for (let c = 0; c < 4; c++) at.array[k * 4 + c] = data[i * 4 + c]; if (slots) slots[i] = { mt, at, ao, k };
        const w = wide * Math.max(Math.hypot(e[0], e[2]), Math.hypot(e[8], e[10])) * (Math.abs(e[2]) > 1e-4 ? 1.42 : 1), h = e[5]; box.x0 = Math.min(box.x0, e[12] - w); box.x1 = Math.max(box.x1, e[12] + w); box.z0 = Math.min(box.z0, e[14] - w); box.z1 = Math.max(box.z1, e[14] + w); box.y0 = Math.min(box.y0, e[13] + bb.min.y * h); box.y1 = Math.max(box.y1, e[13] + bb.max.y * h); });
      const ball = new THREE.Sphere(new THREE.Vector3((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2)); ball.radius = Math.hypot(box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0) / 2;
      const mesh = geo => { let g = geo; if (at) { g = new THREE.BufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]); g.setIndex(geo.index); g.setAttribute('aB', at); g.setAttribute('aO', ao); } const im = new THREE.InstancedMesh(g, mat, 0); im.instanceMatrix = mt; im.count = n; if (cl) im.instanceColor = cl; im.receiveShadow = true; im.boundingSphere = ball; this.scene.add(im); return im; };
      const im = mesh(shape), far = Math.hypot(ball.center.x, ball.center.z) > 1500; if (cast) { im.layers.enable(STATIC); im.layers.enable(MIRROR); } if (plain && far) im.material = plain; if (shade) mesh(shade).layers.set(STATIC);
      this.sight.keep(im, box, a, b, { sizes: sizes && list.map(i => sizes[i]), plain, fine: mat, coarse, shape }); tiles.set(key, this.sight.still[this.sight.still.length - 1]);
    }
    return m => tiles.get((id(m.elements[12]) + 500) * 1000 + id(m.elements[14]) + 500);
  }
  /* Picks what is drawn for an eye at e. Without a camera everything round the eye is taken, whichever way it looks. */
  update(e, cam = null) { this.tufts(e); ny?.town.net(e); const w = this.sheet, x = Math.round(e.x / 500) * 500, z = Math.round(e.z / 500) * 500; if (w && (w.position.x !== x || w.position.z !== z)) { w.position.x = x; w.position.z = z; w.updateMatrix(); w.updateMatrixWorld(true); } // the sea goes along, so it never ends
    this.sight.update(e, cam, this.near); }

  terrain() {
    // lines of the ground's net lie close together where the ground bends (shores, river, mountains) and far apart where it is flat
    const n = 400, pos = [], idx = [], net = bands => { const at = v => { for (const [a, b, d] of bands) if (v >= a && v < b) return d; return 180; }, T = [0]; const L = 11200, m = 22400; for (let i = 0; i < m; i++) T.push(T[i] + 1 / at(-L + (i + 0.5) * 2 * L / m)); const out = []; let k = 0; for (let i = 0; i <= n; i++) { const t = T[m] * i / n; while (k < m - 1 && T[k + 1] < t) k++; out.push(-L + (k + (t - T[k]) / (T[k + 1] - T[k])) * 2 * L / m); } return out; };
    const X = net([[-90, 310, 11], [1580, 2160, 8], [-3600, 3600, 46], [-7600, 7600, 78]]), Z = net([[-11200, -8000, 170], [-8000, -5400, 66], [-5400, -4500, 32], [-2250, -1820, 11], [-4500, 720, 44], [720, 1620, 13], [1620, 3900, 46], [3900, 11200, 420]]);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = X[i], z = Z[j]; pos.push(x, height(x, z), z);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // cut into 100 pieces, so only the ground in view is drawn; perfectly flat pieces become one simple sheet
    const pieces = [], q = n / 10, N = g.attributes.normal.array;
    for (let J = 0; J < 10; J++) for (let I = 0; I < 10; I++) {
      const P = [], Q = [], K = [], at = (i, j) => { const v = (j * (n + 1) + i) * 3; P.push(pos[v], pos[v + 1], pos[v + 2]); Q.push(N[v], N[v + 1], N[v + 2]); }; let flat = true;
      for (let j = 0; j <= q; j++) for (let i = 0; i <= q; i++) { const v = ((J * q + j) * (n + 1) + I * q + i) * 3; if (pos[v + 1] !== 0 || N[v + 1] < 0.99999) flat = false; }
      if (flat) { at(I * q + q / 2, J * q + q / 2); for (let e = 0; e < 4 * q; e++) { const s = e / q | 0, k = e % q; at(I * q + [0, k, q, q - k][s], J * q + [k, q, q - k, 0][s]); K.push(0, e + 1, (e + 1) % (4 * q) + 1); } }
      else { for (let j = 0; j <= q; j++) for (let i = 0; i <= q; i++) at(I * q + i, J * q + j); for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { const a = j * (q + 1) + i, b = a + q + 1; K.push(a, b, a + 1, a + 1, b, b + 1); } }
      const c = new THREE.BufferGeometry(); c.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); c.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); c.setIndex(K); pieces.push(c);
    }
    const m = haze(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'ground', sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWN=normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; uniform sampler2D uPark; float gR,gPud,gWetK; vec3 gE; vec2 gSl;').replace('void main() {', GLSL_TOPS + 'void main() {').replace('void main() {', STREET_GLSL + 'void main() {')
        .replace('#include <color_fragment>', /* glsl */`
        { vec3 w=vHazeW; float n=fbm(w.xz*.018), n2=fbm(w.xz*.21); float s=normalize(vWN).y; gR=.95; gE=vec3(0.); gSl=vec2(0.); gPud=0.; gWetK=0.; float L_=length(cameraPosition-w);
          vec3 grass=mix(vec3(.045,.078,.026),vec3(.105,.125,.045),n), rock=mix(vec3(.13,.12,.11),vec3(.27,.25,.23),n2);
          float near_=1.-smoothstep(250.,700.,L_); if(near_>0.){ vec4 tr=surf(4.,w.xz*vec2(1.)+w.y*.7,17.), tq=surf2(2.,w.xz,6.); rock*=mix(1.,.4+1.2*tr.r,near_); grass*=mix(1.,.4+1.3*tq.r,near_); gSl=(tr.gb*2.-1.)*near_*.5; }
          vec3 c=mix(rock,grass*(.7+.6*n2),smoothstep(.70,.86,s+(n2-.5)*.2));
          c=mix(c,rock,smoothstep(330.,560.,w.y+n*160.));
          c=mix(c,vec3(.78,.82,.88),smoothstep(620.,760.,w.y+(n-.5)*330.)*smoothstep(.55,.78,s));
          c=mix(vec3(.34,.29,.21)*(.8+.4*n2),c,smoothstep(.0,3.,w.y+step(-.4,w.y)*4.));
          vec2 pu=w.xz/${P}.+64.; float inT=all(greaterThan(pu,vec2(1.)))&&all(lessThan(pu,vec2(127.)))?texture2D(uPark,(pu+.5)/128.).g:0.;
          if(inT>.3&&w.y>-.6){
            vec2 f=abs(fract(w.xz/${P}.)-.5)*${P}.; float a=min(f.x,f.y), b=max(f.x,f.y); vec2 fw=fwidth(w.xz); float px=max(fw.x,fw.y);
            float blur=smoothstep(.4,3.,px);
            float road=1.-smoothstep(9.-px*.5,9.+px*.5,a);
            vec4 ta=surf2(0.,w.xz,5.5); vec3 asph=vec3(.112,.110,.108)*(.35+1.5*ta.r)*(.85+.3*n); float worn=smoothstep(.62,.36,ta.r+(n2-.5)*.5);
            float along=f.x<f.y?w.z:w.x; float cross_=step(b,13.);
            float dash=mix(smoothstep(-.02,.02,abs(fract(along/9.)-.5)-.25),.5,smoothstep(1.5,5.,px)), line=thin(a-.35,.36,px)+thin(a-6.75,.12,px)*(.35+.3*dash);
            float zeb=step(9.8,b)*step(b,12.6)*mix(smoothstep(-.03-px*.7,.03+px*.7,abs(fract(a/1.5)-.5)-.25),.5,smoothstep(.4,1.,px));
            float lane=abs(abs(a-2.4)-.9); asph*=1.-.16*(1.-smoothstep(.0,.5,lane))*(1.-blur)-.2*(1.-smoothstep(.0,.55,abs(a-2.4)))*smoothstep(.45,.7,n2)*(1.-blur); // wheel tracks and oil
            asph=mix(asph,vec3(.55,.49,.30),clamp(line*(1.-step(b,13.)),0.,1.)*.8*(1.-.55*worn));
            asph=mix(asph,vec3(.55),zeb*.78*(1.-.6*worn));
            float gR0=mix(.62,1.,ta.a); vec2 gs=(ta.gb*2.-1.)*.42;
            { vec2 mh=vec2((f.x<f.y?f.x:f.y)-6.9,(fract(along/36.7)-.5)*36.7); float md=length(mh), mp=px*.7; if(md<.6){ float rim=smoothstep(.42-mp,.42+mp,md)*(1.-smoothstep(.46-mp,.46+mp,md)), lid=1.-smoothstep(.42-mp,.42+mp,md), knob=step(.5,fract(mh.x*7.))*step(.5,fract(mh.y*7.)); asph=mix(asph,vec3(.055,.052,.05)*(1.+.8*knob*(1.-blur)),lid); asph=mix(asph,vec3(.015),rim); gR0=mix(gR0,.45,lid); } }
            vec4 tp=surf(1.,f.x<f.y?w.zx:w.xz,4.); vec3 walk=vec3(.40,.385,.365)*(.22+1.6*tp.r)*(.88+.22*n2)*(.9+.2*n);
            { float kb=1.-smoothstep(9.34-px*.5,9.34+px*.5,a), joint=thin(fract(along/1.2)-.5,.02,px/1.2)*(1.-smoothstep(.1,.5,px)); walk=mix(walk,vec3(.46,.45,.43)*(.8+.3*ta.r)*(1.-.5*joint),kb); if(kb>.5) tp=vec4(tp.r,.5,.5,.8); } // the kerb stone
            vec2 cell=floor(w.xz/${P}.+.5); float kind_=texelFetch(uPark,ivec2(clamp(cell+64.,0.,127.)),0).r, park=step(.4,kind_), walks=step(.6,kind_);
            vec2 off_=w.xz/${P}.-cell; vec2 cell2=cell+(abs(off_.x)>abs(off_.y)?vec2(sign(off_.x),0.):vec2(0.,sign(off_.y))); float big_=step(.6,kind_)*step(kind_,.8), k2_=texelFetch(uPark,ivec2(clamp(cell2+64.,0.,127.)),0).r; float open_=big_*step(.6,k2_)*step(k2_,.8); // inside the big park no streets run
            road*=1.-open_;
            vec2 pq=w.xz-cell*110.; float path=(1.-smoothstep(1.6-px*.5,1.6+px*.5,min(abs(length(pq)-17.),min(abs(pq.x),abs(pq.y))+step(length(pq),17.)*9.)))*walks; // a round walk with four ways in
            float mow=.93+.07*step(.5,fract((w.x+w.z)*.09))*(1.-blur);
            vec4 tg=surf2(2.,w.xz,3.2); vec3 lawn=mix(grass*2.3*mow*(.28+1.5*tg.r)*(.75+.5*n2),vec3(.42,.36,.28)*(.4+1.2*ta.r),path);
            vec4 tl=surf(1.,w.xz,5.); vec3 lot=mix(vec3(.31,.30,.28)*(.25+1.5*tl.r)*(.8+.35*n2),lawn,park);
            float isW=(1.-step(13.5,a))*(1.-open_); vec4 tx=mix(mix(tl,mix(tg,ta,path),park),tp,isW); gs=mix((tx.gb*2.-1.)*mix(.8,1.2,park*(1.-path)*(1.-isW)),gs,road); gR0=mix(tx.a,gR0,road);
            vec3 town=mix(lot,walk,isW); town=mix(town,asph,road); town*=1.-.45*(1.-smoothstep(.0,.42,abs(a-8.78)))*(1.-blur*.6)*(1.-open_); // dirt gathers in the gutter
            float lamp=exp(-pow(length(vec2(a-10.,(fract(along/28.)-.5)*28.))/8.,2.));
            gE=vec3(1.,.63,.32)*lamp*uNight*.17*(1.-blur*.5)*(1.-open_);
            float k=smoothstep(.40,.56,inT); c=mix(c,town,k); gE*=k; // damp patches on the road shine and mirror the sky
            float damp_=smoothstep(.50,.72,fbm(w.xz*.06+31.))*road; c*=1.-.22*damp_*k; gR=mix(.95,mix(gR0,.30,damp_),k); gSl=gs*k*(1.-damp_*.85)*(1.-smoothstep(60.,170.,L_));
            if(uWet>.01){ // water stands in the hollows, along the gutters and in the wheel tracks; grass drinks it
              float hard=max(road,max(isW,1.-park)), pn=fbm(w.xz*.05+7.)*.62+fbm(w.xz*.23+3.)*.38, low=road*(.13*(1.-smoothstep(.2,1.9,abs(a-8.3)))+.045*(1.-smoothstep(.0,.7,abs(abs(a-2.4)-.9)))-.02*smoothstep(1.,.0,a))-.05*isW*(1.-road);
              gPud=smoothstep(.565-.05*uWet,.635-.05*uWet,pn+low)*uWet*hard*k; gWetK=uWet*k*mix(.12,1.,hard); gSl*=1.-.93*gPud; gE*=mix(vec3(1.),min(c*5.,1.),uWet)*(1.-.65*gPud); }
          }
          diffuseColor.rgb=c; }`)
        .replace('#include <normal_fragment_maps>', `normal=normalize(normal+(viewMatrix*vec4(gSl.x,0.,gSl.y,0.)).xyz);
        { float L=length(cameraPosition-vHazeW), k=(1.-smoothstep(300.,2600.,L))*smoothstep(.2,4.,abs(vHazeW.y)); if(k>.01){
          float hb=fbm(vHazeW.xz*.05+vHazeW.y*.045)*9.+fbm(vHazeW.xz*.31+vHazeW.y*.2)*1.7*(1.-smoothstep(60.,500.,L));
          vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition); vec3 r1=cross(dy,normal),r2=cross(normal,dx); float det=dot(dx,r1); vec3 gr=sign(det)*(dFdx(hb)*r1+dFdy(hb)*r2);
          normal=normalize(abs(det)*normal-gr*k*.8+1e-6); } }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{ float o_=openSky(vHazeW,vec3(0.)); reflectedLight.indirectDiffuse*=mix(1.,o_,.55); reflectedLight.indirectSpecular*=(1.-gWetK)*mix(.45,1.,o_)*mix(vec3(1.12,1.,.84),vec3(1.),uNight); } reflectedLight.directDiffuse*=1.-.35*gPud; reflectedLight.indirectDiffuse*=1.-.35*gPud;') // a wet street has a reflection of its own
        .replace('#include <opaque_fragment>', WETLOOK);
    });
    pieces.forEach(c => { this.add(c, m).renderOrder = 1; });
  }

  water() {
    const g = new THREE.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: 'varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }',
      fragmentShader: GLSL_NOISE + GLSL_SKY + /* glsl */`varying vec3 vW; uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform float uMirrorK;
        vec3 wave(vec2 p){ float t=uTime; vec4 a=texture2D(uNoise,(p*.045+t*.22)*.015625), b=texture2D(uNoise,(p*.13-vec2(t*.5,t*.2))*.015625), c=texture2D(uNoise,(p*.42+vec2(-t*.7,t*.9))*.015625), d=texture2D(uNoise,(p*1.4+t*1.3)*.015625);
          return vec3(a.g*2.2+b.g*.9+c.g*.32+d.g*.09, a.ba*.099+b.ba*.117+c.ba*.134+d.ba*.126); }
        void main(){ vec3 V=cameraPosition-vW; float L=length(V); V/=L;
          float k=1./(1.+L*.0011); vec3 w=wave(vW.xz); if(uRain>.01) w.yz+=(texture2D(uNoise,(vW.xz*3.1+uTime*vec2(2.3,-1.9))*.015625).ba+texture2D(uNoise,(vW.xz*7.7-uTime*vec2(3.1,2.7))*.015625).ba)*.16*uRain*exp(-L*.006); /* drops roughen the water */ float h=w.x; vec3 N=normalize(vec3(-w.y*.55*k,1.,-w.z*.55*k));
          float F=.02+.98*pow(1.-max(dot(N,V),0.),5.); F=mix(F,min(F,.62),smoothstep(200.,3000.,L));
          vec3 rf=reflect(-V,N); rf.y=abs(rf.y);
          vec3 deep=mix(vec3(.006,.045,.06),vec3(.03,.13,.14),h*.12)*mix(1.,.12,uNight*uNight);
          deep*=.4+.6*length(uHorizon);
          vec3 seen=skyBase(rf);
          if(uMirrorK>.01){ // the real skyline, broken up by the waves and drawn out towards the viewer
            vec4 q=uMirrorM*vec4(vW,1.); vec2 u=q.xy/q.w+N.xz*vec2(.16,.34)*(.35+.65*k); vec2 st=vec2(0.,.012+.02*k);
            vec3 m=texture2D(uMirror,u).rgb*.4+texture2D(uMirror,u+st).rgb*.3+texture2D(uMirror,u-st).rgb*.3; seen=mix(seen,min(m,vec3(3.)),uMirrorK); }
          vec3 c=mix(deep,seen,F);
          float s=max(dot(rf,uSunDir),0.); c+=uSunCol*(pow(s,420.)*9.+pow(s,60.)*.35)*(uNight>.8?.35:1.);
          float a=max(cameraPosition.y,0.)*.0016, f=1.-exp(-L*uFog*1.9*(a>.001?(1.-exp(-a))/a:1.));
          vec3 rd=-V; f=1.-(1.-clamp(f,0.,1.))*(1.-mist(vW,L)); c=mix(c,skyBase(normalize(vec3(rd.x,.02,rd.z))),f);
          gl_FragColor=vec4(c,1.); }`,
    });
    const w = new THREE.Mesh(g, m); w.position.y = SEA; w.frustumCulled = false; w.renderOrder = 2; this.scene.add(w); this.sheet = w;
  }

  buildings() {
    let r = this.r; const M = [], B = [], size = [], mat = new THREE.Matrix4(), R0 = 1540;
    this.blds = []; let cur = null; const dress = this.dress = new Dress();
    const box = (x, y, z, sx, sy, sz, st, seed = r(), solid = true, fine = false) => {
      if (fine) { cur.fine.push(x, y, z, sx, sy, sz, st, seed, r()); return; } // ledges: only written down here, made near the player (sight.js)
      const part = { i: M.length, x, y, z, sx, sy, sz, st, seed, box: null }; cur.parts.push(part); size.push(st === 5 ? sx * 2.6 : Math.min(sx, sy, sz));
      M.push(mat.makeScale(sx, sy, sz).setPosition(x, y + sy / 2, z).clone()); B.push(seed, st, r(), 0);
      if (solid) { part.box = addBox(x, y, z, sx / 2, y + sy, sz / 2); part.box.o = cur; }
    };
    this.parks = []; let roofline = null;
    const start = (x, z, w, d, h) => { cur = { x, z, hx: w * 0.47, hz: d * 0.47, h, parts: [], fine: [], boxes: [], id: this.blds.length }; this.blds.push(cur); return cur; };
    /* One building on its lot; out tells which sides face a street. */
    const lot = (cx, cz, x, z, w, dd, big, out) => {
        let sx = w * (0.68 + r() * 0.24), sz = dd * (0.68 + r() * 0.24);
        let h = 14 + r() ** 2 * 52 + big * (60 + r() ** 1.4 * 215) + (r() < 0.08 ? 50 + r() * 60 : 0); if (roofline) h = roofline(h);
        if (Math.abs(cx) < 80 && cz > 0 && cz < 700) h = Math.min(h, 150 - 40 * r()); // keep the view from the deck open
        const st = big > 0.35 ? [0, 0, 2, 3, 6, 0][r() * 6 | 0] : [1, 1, 2, 3, 0][r() * 5 | 0], seed = r();
        if (h > 90) { sx = Math.min(sx, 52); sz = Math.min(sz, 52); }
        start(x, z, w, dd, h);
        let y = 0, tiers = h > 70 ? 1 + (r() * 3 | 0) : 1;
        if (h > 60 && r() < 0.6) { const ph = 12 + r() * 10; const bw = Math.min(w * 0.94, sx * 1.35), bd = Math.min(dd * 0.94, sz * 1.35), bs = st === 0 ? 2 : st; box(x, 0, z, bw, ph, bd, bs, seed); dress.walls(cur, { x, y: 0, z, sx: bw, sy: ph, sz: bd, st: bs, seed, out, top: true, foot: true }); y = ph; }
        for (let k = 0; k < tiers; k++) {
          const th = (h - y) * (k === tiers - 1 ? 1 : 0.45 + r() * 0.25);
          box(x, y, z, sx, th, sz, st, seed); dress.walls(cur, { x, y, z, sx, sy: th, sz, st, seed, out, top: k === tiers - 1, foot: !y }); y += th;
          box(x, y, z, sx + 0.6, 1.1, sz + 0.6, 4, r()); // the roof slab is solid too
          if (st !== 0 && st !== 6 && th > 16) for (let q = y - th + 8 + r() * 4; q < y - 5; q += st === 1 ? 14 : 24) box(x, q, z, sx + 0.9, 0.5, sz + 0.9, 4, seed, false, true);
          if ((st === 0 || st === 3) && th > 40) for (const [a1, b1] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) box(x + a1 * sx / 2, y - th, z + b1 * sz / 2, 1.3, th + 2, 1.3, 4, 0.8, false, true);
          if (k < tiers - 1) { sx *= 0.72 + r() * 0.12; sz *= 0.72 + r() * 0.12; }
        }
        const units = []; for (let k = 0, n = 1 + r() * 4; k < n; k++) {
          const ux = 3 + r() * sx * 0.22, uz = 3 + r() * sz * 0.22;
          const px = x + (r() - 0.5) * (sx - ux - 2), uh = 2 + r() * 4.5, pz = z + (r() - 0.5) * (sz - uz - 2), us = r(); if (units.some(([a, b, c, d]) => Math.abs(a - px) < (c + ux) / 2 + 2.4 && Math.abs(b - pz) < (d + uz) / 2 + 2.4)) continue; // no gaps too narrow to get out of
          units.push([px, pz, ux, uz]); box(px, y, pz, ux, uh + 1.1, uz, 7, us);
        }
        dress.roof(cur, { x, y, z, sx, sz, st, seed, units }).forEach(([px, pz, e, ph]) => { const c = addBox(px, y, pz, e, y + 1.08 + ph, e); c.o = cur; cur.boxes.push(c); });
        if (h > 130) box(x, y, z, 0.9, 18 + r() * 34, 0.9, 5, r(), false);
        cur.top = y + 1.1; if (h > 60) { box(x, -60, z, 0.01, 0.01, 0.01, st, seed, false); cur.spare = cur.parts.pop(); size[size.length - 1] = 1e4; } // a spare piece, for a tower that breaks in two
    };
    const glH = (x, y) => { const f = v => v - Math.floor(v); let a = f(x * 123.34), b = f(y * 456.21); const d = a * (a + 45.32) + b * (b + 45.32); return f((a + d) * (b + d)); };
    for (let i = -13; i <= 13; i++) for (let j = -13; j <= 13; j++) {
      const cx = i * P, cz = j * P, d = Math.hypot(cx, cz);
      if (d > R0 - 90 || cz > coast(cx) - 75 || cz > coast(cx - 50) - 75 || cz > coast(cx + 50) - 75) continue;
      if (i === 0 && j === 0) continue;
      if (glH(i + 3.7, j + 3.7) >= 0.9) { this.parks.push([cx, cz]); setKind(i, j, KIND.PARK); continue; }
      const core = Math.exp(-((cx - 40) ** 2 + (cz + 80) ** 2) / 330 ** 2), mid = Math.exp(-((cx + 620) ** 2 + (cz - 300) ** 2) / 260 ** 2);
      const big = core + mid * 0.6, nx = r() < 0.25 + big * 0.5 ? 1 : 2, nz = r() < 0.25 + big * 0.5 ? 1 : 2, S = 80;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const w = S / nx, dd = S / nz, x = cx - S / 2 + w * (a + 0.5), z = cz - S / 2 + dd * (b + 0.5);
        lot(cx, cz, x, z, w, dd, big, [b === nz - 1, a === nx - 1, b === 0, a === 0]);
      }
    }
    this.outer(r_ => { r = r_; }, box, start, dress, (f, ...a) => { roofline = f; lot(...a); roofline = null; });
    const g = new THREE.BoxGeometry(1, 1, 1), skin = facade(true);
    const S = []; this.scatter(M, skin, { shape: g, data: B, sizes: size, plain: facade(true, true), slots: S, cast: true });
    /* The small things of a building: ledges here, the rest in dress.js. */
    /* Pitched roofs for the small houses. */
    { const G = this.blds.filter(b => b.gable), T = [], D = [], slot = [], o = new THREE.Object3D(); for (const b of G) { const [x, y, z, sx, sz] = b.gable, t = sz > sx; o.position.set(x, y, z); o.rotation.set(0, t ? Math.PI / 2 : 0, 0); o.scale.set((t ? sz : sx) + 1.1, Math.min(sx, sz) * 0.36, (t ? sx : sz) + 1.3); o.updateMatrix(); T.push(o.matrix.clone()); D.push(b.parts[0].seed, 1, 0, 0); }
      this.scatter(T, dressSkin(), { shape: roofShape(), data: D, slots: slot, cast: true }); G.forEach((b, i) => { const [x, y, z, sx, sz] = b.gable; b.parts.push({ kind: 'gable', gone: true, x, y, z, sx, sy: 3, sz, st: 4, seed: 0, box: null, s: slot[i] }); }); }
    const X = this.sight, bit = dress.kinds(X, this.small); X.kind('ledge', [[g, 0, 420]], skin, { data: true, pad: 24, room: 2048 });
    X.make = (b, put) => { const F = b.fine; for (let i = 0; i < F.length; i += 9) { const [x, y, z, sx, sy, sz, st, seed, a] = F.slice(i, i + 9); put('ledge', { fine: true, x, y, z, sx, sy, sz, st, seed, box: null }, mat.makeScale(sx, sy, sz).setPosition(x, y + sy / 2, z).elements, seed, st, a); } bit(b, put); };
    for (const b of this.blds) {
      for (const q of b.spare ? [...b.parts, b.spare] : b.parts) q.s ||= S[q.i]; b.walls = b.parts.filter(q => q.box && q.sy > 6).map(q => [q.x - q.sx / 2, q.x + q.sx / 2, q.z - q.sz / 2, q.z + q.sz / 2, q.y + q.sy]);
      const c = X.cell(b.x, b.z); c.blds.push(b); c.top = Math.max(c.top, b.top + 9, ...b.parts.map(q => q.y + q.sy));
    }
    this.count = M.length;
  }

  /* The town beyond the old one, block by block. */
  outer(use, box, start, dress, lot) {
    const S = 80, slab = (x, y, z, sx, sz) => box(x, y, z, sx + 0.6, 1.1, sz + 0.6, 4, 0.5);
    for (let i = -40; i <= 40; i++) for (let j = -48; j <= 14; j++) {
      if (!town(i, j) || old(i, j)) continue; const cx = i * P, cz = j * P; if (cz > coast(cx) - 75 || cz > coast(cx - 50) - 75 || cz > coast(cx + 50) - 75) continue;
      const q = quarter(i, j), r = q.r; use(r); setKind(i, j, q.kind); if (q.use === 'park' || q.use === 'big') { this.parks.push([cx, cz, q.use]); continue; } if (q.use === 'bank') { this.parks.push([cx, cz, 'bank']); continue; }
      if (q.use === 'yard') { // long sheds with a small office each
        const two = r() < 0.55, along = r() < 0.5; for (let k = 0; k < (two ? 2 : 1); k++) { const o = two ? (k ? 21 : -21) : 0, w = two ? 32 : 58, L = 62 + r() * 14, h = 8 + r() * 7, x = cx + (along ? o : 0), z = cz + (along ? 0 : o), sx = along ? w : L, sz = along ? L : w, b = start(x, z, sx + 2, sz + 2, h), seed = r(); box(x, 0, z, sx, h, sz, 4, seed); box(x, h, z, sx + 0.5, 0.7, sz + 0.5, 4, seed * 0.7); for (let q = -2; q <= 2; q++) box(x + (along ? 0 : q * sx * 0.18), h + 0.7, z + (along ? q * sz * 0.18 : 0), along ? sx * 0.62 : 2.2, 0.9, along ? 2.2 : sz * 0.62, 2, r(), false); if (r() < 0.6) box(x + (r() - 0.5) * sx * 0.5, h, z + (r() - 0.5) * sz * 0.5, 3 + r() * 3, 3.4, 3 + r() * 3, 7, r()); b.top = h + 0.7; }
        continue;
      }
      if (q.use === 'homes') { // two rows of small houses, gardens between them
        const n = 4 + (r() * 2 | 0), w = S / n, turn = r() < 0.5; for (const side of [-1, 1]) for (let k = 0; k < n; k++) { if (r() < 0.1) continue; const u = -S / 2 + w * (k + 0.5), v = side * (27 + r() * 4), x = cx + (turn ? v : u), z = cz + (turn ? u : v), a = w * (0.62 + r() * 0.22), d = 12 + r() * 5, sx = turn ? d : a, sz = turn ? a : d, h = r() < 0.72 ? 7 : 10.5, seed = r(), b = start(x, z, sx + 2, sz + 2, h), out = [!turn && side > 0, turn && side > 0, !turn && side < 0, turn && side < 0]; box(x, 0, z, sx, h, sz, 1, seed); dress.walls(b, { x, y: 0, z, sx, sy: h, sz, st: 1, seed, out, top: true, foot: false }); slab(x, h, z, sx, sz); b.gable = [x, h + 0.9, z, sx, sz]; if (r() < 0.8) box(x + (r() - 0.5) * sx * 0.5, h + 1, z + (r() - 0.5) * sz * 0.4, 1.1, 3.6, 1.1, 4, seed); b.top = h + 1.1; }
        this.parks.push([cx, cz, 'home', turn]); continue;
      }
      const big = Math.min(1.1, q.tall), nx = r() < 0.25 + big * 0.5 ? 1 : 2, nz = r() < 0.25 + big * 0.5 ? 1 : 2;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) { const w = S / nx, d = S / nz; lot(h => big < 0.2 ? h * 0.8 : h, cx, cz, cx - S / 2 + w * (a + 0.5), cz - S / 2 + d * (b + 0.5), w, d, big, [b === nz - 1, a === nx - 1, b === 0, a === 0]); }
    }
  }

  /* Lodestar Tower: two almond-shaped halves around a lit seam, with a launch deck on the bay side. */
  tower() { this.door = buildTower(this, DECK, addBox); }

  bridge() {
    const x = -330, z0 = coast(x) - 60, z1 = 2640, y = 34, parts = [], b = (w, h, d, px, py, pz) => parts.push(new THREE.BoxGeometry(w, h, d).translate(px, py, pz));
    const t0 = lerp(z0, z1, 0.24), t1 = lerp(z0, z1, 0.76), top = 150;
    b(24, 3, z1 - z0, x, y, (z0 + z1) / 2); addBox(x, y - 2, (z0 + z1) / 2, 12, y + 2, (z1 - z0) / 2);
    for (const t of [t0, t1]) for (const s of [-1, 1]) {
      b(5, top + 30, 8, x + s * 13, top / 2 - 15, t); addBox(x + s * 13, -30, t, 2.5, top, 4);
      if (s > 0) for (const h of [62, 105, 144]) { b(24, 6, 5, x, h, t); addBox(x, h - 3, t, 12, h + 3, 2.5); }
    }
    for (const s of [-1, 1]) for (const [a, c, ya, yc, sag] of [[z0, t0, y + 2, top, 14], [t0, t1, top, top, 104], [t1, z1, top, y + 2, 14]]) {
      const pts = []; for (let i = 0; i <= 28; i++) { const u = i / 28; pts.push(new THREE.Vector3(x + s * 11.5, lerp(ya, yc, u) - sag * 4 * u * (1 - u), lerp(a, c, u))); }
      parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.75, 6));
      for (let i = 1; i < 28; i++) { const p = pts[i], h = p.y - y; if (h > 2) b(0.25, h, 0.25, p.x, y + h / 2, p.z); }
    }
    this.add(mergeGeometries(parts.map(g => g.toNonIndexed())), haze(new THREE.MeshStandardMaterial({ color: '#7d8f8c', roughness: 0.55, metalness: 0.35 }), 'plain'));
  }

  /* Low stone bridges that carry every other street over the river. */
  crossings() {
    const W = 192, paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }, b = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), stone = [0.30, 0.28, 0.25], tar = [0.05, 0.051, 0.053], l = [b(W, 1.3, 27, 0, -0.62, 0, stone), b(W, 0.05, 18, 0, 0.05, 0, tar)];
    for (const s of [-1, 1]) { l.push(b(W, 0.09, 4.4, 0, 0.055, s * 11.2, [0.26, 0.25, 0.235]), b(W, 1.0, 0.35, 0, 0.55, s * 13.4, stone), b(W, 0.16, 0.55, 0, 1.1, s * 13.4, [0.36, 0.34, 0.31]), b(W, 0.02, 0.3, 0, 0.085, s * 0.35, [0.5, 0.42, 0.2])); for (let i = -10; i <= 10; i++) l.push(b(3.2, 0.02, 0.18, i * 9, 0.085, s * 4.6, [0.45, 0.45, 0.43])); }
    const pier = []; for (let k = -2; k <= 2; k++) { pier.push(k * 32); l.push(b(4, 12, 24, k * 32, -7, 0, stone), b(5.2, 0.8, 26, k * 32, -1.6, 0, [0.34, 0.32, 0.29])); }
    { const a = new THREE.Shape(); a.moveTo(-14, -9); for (let i = 0; i <= 14; i++) { const t = Math.PI * (1 - i / 14); a.lineTo(Math.cos(t) * 14, -7.4 + Math.sin(t) * 5.7); } a.lineTo(14, -9); a.lineTo(16, -9); a.lineTo(16, -1); a.lineTo(-16, -1); a.lineTo(-16, -9); const g = new THREE.ExtrudeGeometry(a, { depth: 25.4, bevelEnabled: false, curveSegments: 1 }); for (let k = -3; k < 3; k++) l.push(paint(g.clone().translate(k * 32 + 16, 0, -12.7), stone)); } // arches
    const M = [], X = []; for (let j = -46; j < 11; j++) if (crosses(j)) { const z = (j + 0.5) * P, x = riverX(z); if (!street(x - 130, z) || !street(x + 130, z)) continue; X.push(j); M.push(new THREE.Matrix4().makeTranslation(x, 0, z)); addBox(x, -3, z, W / 2, 0.06, 13.6); for (const s of [-1, 1]) addBox(x, 0, z + s * 13.4, W / 2, 1.18, 0.28); for (const p of pier) addBox(x + p, -14, z, 2, -1, 12); }
    this.scatter(M, haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'props'), { shape: mergeGeometries(l), cast: true }); this.spans = X;
  }

  /* Stone quays with a walk along both sides of the river. */
  quays() {
    const D = 10, mat = haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), 'props'), wall = [0.27, 0.25, 0.225], walk = [0.31, 0.295, 0.265], cap = [0.37, 0.35, 0.32]; let P_ = [], C = [];
    const quad = (a, b, c, d, col) => { for (const v of [a, b, c, a, c, d]) { P_.push(...v); C.push(...col); } }, done = () => { if (!P_.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P_, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); this.add(g, mat); P_ = []; C = []; };
    const end = z => coast(riverX(z)) - 40; let n = 0;
    for (let z = NORTH + 330; z < end(z); z += D) {
      const z2 = z + D, street_ = this.spans.some(j => Math.abs(z + D / 2 - (j + 0.5) * P) < 20);
      for (const s of [-1, 1]) {
        const e = (o, v) => riverX(v) + s * ((RIVER + o) / 0.975), q = (o1, y1, o2, y2, col) => { const a = [e(o1, z), y1, z], b = [e(o2, z), y2, z], c = [e(o2, z2), y2, z2], d = [e(o1, z2), y1, z2]; s > 0 ? quad(d, c, b, a, col) : quad(a, b, c, d, col); };
        q(-5, -9, -5, street_ ? 0.03 : 0.75, wall); if (!street_) { q(-5, 0.75, -4.2, 0.75, cap); q(-4.2, 0.75, -4.2, 0.03, wall); } q(street_ ? -5 : -4.2, 0.03, 18, 0.03, walk);
        const x0 = Math.min(e(-5, z), e(-5, z2), e(18, z), e(18, z2)), x1 = Math.max(e(-5, z), e(-5, z2), e(18, z), e(18, z2)); addBox((x0 + x1) / 2, -9, z + D / 2, (x1 - x0) / 2, 0.03, D / 2); if (!street_) addBox((e(-4.6, z) + e(-4.6, z2)) / 2, 0, z + D / 2, 0.4 + Math.abs(e(0, z) - e(0, z2)) / 2, 0.75, D / 2);
      }
      if (++n % 44 === 0) done();
    }
    done();
  }

  lamps(given) {
    const pole = new THREE.CylinderGeometry(0.07, 0.11, 8, 6).translate(0, 4, 0), arm = new THREE.BoxGeometry(2.2, 0.09, 0.09).translate(1, 8, 0), head = new THREE.BoxGeometry(0.9, 0.1, 0.32).translate(1.9, 7.93, 0);
    const M = given || [], o = new THREE.Object3D();
    if (!given) for (let a = -40.5; a <= 40.5; a++) for (let b = -5000; b < 1500; b += 28) for (const ax of [0, 1]) { const c = ax ? b : b + 1200, x = ax ? a * P + 9.8 : c + 14, z = ax ? c + 14 : a * P + 9.8, m = Math.abs((((ax ? z : x) / P) % 1 + 1) % 1 - 0.5) * P; if (m < 14 || !street(x - 0.8 * ax, z - 0.8 * (1 - ax))) continue; o.position.set(x, 0, z); o.rotation.y = ax ? Math.PI : Math.PI / 2; o.updateMatrix(); M.push(o.matrix.clone()); }
    this.sight.kind('pole', [[mergeGeometries([pole, arm]), 0, 230]], haze(new THREE.MeshStandardMaterial({ color: '#30363a', roughness: 0.5, metalness: 0.7 }), 'plain')); this.sight.sow('pole', M);
    this.scatter(M, haze(new THREE.MeshStandardMaterial({ color: '#222' }), 'lamp', sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(1.,.72,.42)*5.*smoothstep(.2,.6,uNight);'); }), { shape: head, b: 900, size: given ? 8 : 4 });
  }

  /* Traffic lights that keep the same clock as the cars, and things to sit on and trip over. */
  street(given) {
    const paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }, bx = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
    const steel = CITY.india ? [0.42, 0.42, 0.40] : [0.05, 0.06, 0.06], lamp = (y, c) => paint(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12).rotateX(Math.PI / 2).translate(-3.6, y, 0.2), c);
    const sig = mergeGeometries([paint(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8).translate(0, 3.1, 0), steel), bx(3.8, 0.1, 0.1, -1.9, 6.1, 0, steel), bx(0.42, 1.25, 0.3, -3.6, 5.7, 0, [0.02, 0.02, 0.02]), lamp(6.08, [9, 0, 0]), lamp(5.7, [0, 9, 0]), lamp(5.32, [0, 0, 9])]);
    const M = given || [[], []], B = [], o = new THREE.Object3D(), r = rng(12), dry = (x, z) => street(x, z, 60);
    if (!given) for (let i = -40; i < 40; i++) for (let j = -48; j < 14; j++) { const x = (i + 0.5) * P, z = (j + 0.5) * P; if (!dry(x, z) || !street(x + 60, z) || !street(x - 60, z) || !street(x, z + 60, 20) || !street(x, z - 60)) continue; for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { o.position.set(x + dx * 11.6 - dz * 9.7, 0, z + dz * 11.6 + dx * 9.7); o.rotation.set(0, Math.atan2(-dx, -dz), 0); o.updateMatrix(); M[dz ? 1 : 0].push(o.matrix.clone()); } }
    for (const ax of [0, 1]) { this.sight.kind('signal' + ax, [[sig, 0, 330]], haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'signal' + ax, sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', 'vec3 lc=vColor.rgb; float isL=step(2.,max(lc.r,max(lc.g,lc.b))); diffuseColor.rgb=mix(lc,vec3(.02),isL);').replace('#include <emissivemap_fragment>', `float q=mod(uTime+${ax * 13}.,26.); if(isL>.5) totalEmissiveRadiance+=lc.r>1.?vec3(5.,.25,.12)*step(13.,q):lc.g>1.?vec3(4.6,2.2,.2)*step(11.,q)*step(q,13.):vec3(.2,4.2,1.7)*step(q,11.);`); })); this.sight.sow('signal' + ax, M[ax]); }
    if (given) return; const wood = [0.20, 0.115, 0.06], seat = [bx(1.9, 0.05, 0.13, 0, 0.46, -0.16, wood), bx(1.9, 0.05, 0.13, 0, 0.46, 0, wood), bx(1.9, 0.05, 0.13, 0, 0.46, 0.16, wood), bx(1.9, 0.13, 0.04, 0, 0.68, -0.27, wood), bx(1.9, 0.13, 0.04, 0, 0.86, -0.3, wood)]; for (const s of [-0.8, 0.8]) seat.push(bx(0.06, 0.46, 0.45, s, 0.23, 0, steel), bx(0.06, 0.5, 0.05, s, 0.68, -0.3, steel));
    const bin = paint(new THREE.CylinderGeometry(0.27, 0.23, 0.85, 12).translate(1.7, 0.42, -0.1), [0.04, 0.09, 0.075]), pot = [paint(new THREE.CylinderGeometry(0.62, 0.48, 0.6, 10).translate(-2.1, 0.3, -0.1), [0.33, 0.31, 0.28]), paint(new THREE.IcosahedronGeometry(0.62, 1).scale(1, 0.8, 1).translate(-2.1, 0.95, -0.1), [0.05, 0.10, 0.025])];
    for (let a = -48.5; a <= 40.5; a++) for (let b = -5500; b < 4400; b += 36.6667) for (const ax of [0, 1]) for (const s of [-1, 1]) { const m = Math.abs((((b / P) % 1 + 1) % 1) - 0.5) * P, u = a * P + s * 14.2, x = ax ? u : b, z = ax ? b : u; if (m < 17 || !dry(x, z) || r() < 0.35) continue; o.position.set(x, 0, z); o.rotation.set(0, ax ? -s * Math.PI / 2 : s > 0 ? Math.PI : 0, 0); o.updateMatrix(); B.push(o.matrix.clone()); }
    this.sight.kind('bench', [[mergeGeometries([...seat, bin, ...pot]), 0, 150]], haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'props')); this.sight.sow('bench', B);
  }

}
