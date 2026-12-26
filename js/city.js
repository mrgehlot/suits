import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise, fbm, smooth, clamp, lerp, loft, GLSL_NOISE } from './util.js';
import { haze, U, GLSL_SKY, STATIC, MIRROR } from './sky.js';
import { buildTower } from './tower.js';

export const SEA = -5, P = 110, R = 1540;      // sea level, block pitch, city radius
export const DECK = { y: 330, z0: 27, z1: 55, w: 10 };
const coast = x => 1180 + (noise(x * 0.0013 + 40, 3) - 0.5) * 420 + (noise(x * 0.007, 8) - 0.5) * 40;

export function height(x, z) {
  const rim = Math.max(Math.abs(x), Math.abs(z)); if (rim > 7400) return -60; // beyond the land there is only sea
  const land = coast(x) - z;
  let h = land > 0 ? 0 : Math.max(-60, land * 0.35);
  const d = Math.hypot(x, z + 150);
  if (land > -100) {
    const m = smooth(1750, 4300, d) * smooth(-60, 900, land);
    if (m > 0) {
      const r = 1 - Math.abs(2 * fbm(x * 0.00062 + 5, z * 0.00062 + 2, 6) - 1);
      h += m * (Math.pow(r, 2.6) * 1500 + fbm(x * 0.004, z * 0.004, 4) * 130);
    }
  }
  for (const [ix, iz, ir, ih] of [[-330, 3050, 560, 150], [2100, 2700, 420, 210], [-2600, 2500, 480, 260]]) {
    const q = Math.hypot(x - ix, z - iz) / ir;
    if (q < 1.6) h = Math.max(h, -60 + (ih + 60) * Math.exp(-q * q * 1.7) * (0.72 + 0.55 * fbm(x * 0.006, z * 0.006, 4)));
  }
  return rim > 6200 ? lerp(h, -60, smooth(6200, 7400, rim)) : h;
}
/* The ground asked for while playing: worked out once per 6 m square and remembered, flat city blocks answered at once. */
const SQ = 6, SN = 2600, known = new Float32Array(SN * SN).fill(NaN);
const corner = (i, j) => { const k = j * SN + i, h = known[k]; return h === h ? h : known[k] = height((i - SN / 2) * SQ, (j - SN / 2) * SQ); };
export function surface(x, z) {
  const a = x / SQ + SN / 2, b = z / SQ + SN / 2, i = Math.floor(a), j = Math.floor(b); if (!(i >= 0 && j >= 0 && i < SN - 1 && j < SN - 1)) return Math.max(height(x, z), SEA);
  const u = a - i, v = b - j, h0 = corner(i, j), h1 = corner(i + 1, j), h2 = corner(i, j + 1), h3 = corner(i + 1, j + 1); return Math.max(h0 + (h1 - h0) * u + (h2 - h0 + (h0 - h1 - h2 + h3) * u) * v, SEA);
}

/* ---------- colliders: axis-aligned boxes in a hash grid ---------- */
const CELL = 60, grid = new Map(), key = (i, j) => i * 4096 + j;
export function addBox(x, y0, z, hx, y1, hz) {
  const b = { x0: x - hx, x1: x + hx, y0, y1, z0: z - hz, z1: z + hz };
  for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++)
    for (let j = Math.floor(b.z0 / CELL); j <= Math.floor(b.z1 / CELL); j++) {
      const k = key(i, j); grid.has(k) ? grid.get(k).push(b) : grid.set(k, [b]);
    }
  return b;
}
const EMPTY = [];
const near = (x, z) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || EMPTY;
/* Push a sphere out of the world. Returns the contact normal or null; `touched.box` is the box it met, if any.
   A sphere whose middle is still outside is pushed straight away from the nearest point, so roofs hold right up to
   their edge. One whose middle has got inside leaves by the nearest side that does not lead into another box. */
export const touched = { box: null };
const within = (x, y, z, r, skip) => { for (const b of near(x, z)) if (b !== skip && x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r && z > b.z0 - r && z < b.z1 + r) return true; return false; };
export function collide(p, r, out) {
  let hit = null; touched.box = null;
  for (let pass = 0; pass < 4; pass++) {
    let best = null, deep = 1e-4, nx = 0, ny = 0, nz = 0;
    for (let di = -1; di <= 1; di += 2) for (let dj = -1; dj <= 1; dj += 2)
      for (const b of near(p.x + di * r, p.z + dj * r)) {
        if (b === best) continue; const cx = p.x < b.x0 ? b.x0 : p.x > b.x1 ? b.x1 : p.x, cy = p.y < b.y0 ? b.y0 : p.y > b.y1 ? b.y1 : p.y, cz = p.z < b.z0 ? b.z0 : p.z > b.z1 ? b.z1 : p.z, dx = p.x - cx, dy = p.y - cy, dz = p.z - cz, q = dx * dx + dy * dy + dz * dz;
        if (q >= r * r) continue;
        if (q > 1e-9) { const L = Math.sqrt(q); if (r - L > deep) { deep = r - L; best = b; nx = dx / L; ny = dy / L; nz = dz / L; } continue; }
        const ways = [[p.x - b.x0, -1, 0, 0], [b.x1 - p.x, 1, 0, 0], [b.y1 - p.y, 0, 1, 0], [p.z - b.z0, 0, 0, -1], [b.z1 - p.z, 0, 0, 1]]; if (b.y0 > 1) ways.push([p.y - b.y0, 0, -1, 0]);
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
export function buried(p, m = 0.3) { let y = null; for (const b of near(p.x, p.z)) if (p.x > b.x0 + m && p.x < b.x1 - m && p.z > b.z0 + m && p.z < b.z1 - m && p.y > b.y0 && p.y < b.y1 - m) y = Math.max(y ?? -1e9, b.y1); return y; }
export function inside(x, y, z, m = 0) {
  if (y < surface(x, z) + m) return true;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
    for (const b of near(x + i * m, z + j * m)) if (x > b.x0 - m && x < b.x1 + m && y > b.y0 - m && y < b.y1 + m && z > b.z0 - m && z < b.z1 + m) return true;
  return false;
}
/* March a ray through the world: {t, n, b} at the first surface (b is the box, none for the ground), or null. */
const AX = ['x', 'y', 'z'], LO = ['x0', 'y0', 'z0'], HI = ['x1', 'y1', 'z1'];
export function cast(o, d, max) {
  const step = 5; let seen = null;
  for (let t = 0, on = true; on; t += step) {
    if (t >= max) { t = max; on = false; } // always look where the ray ends too: a short one can end in the next square
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, list = near(x, z);
    if (list !== seen) {
      seen = list; let bt = Infinity, bn = -1, bb = null;
      for (let i = 0; i < list.length; i++) {
        const b = list[i]; let a = 0, c = max, n = -1;
        for (let e = 0; e < 3; e++) {
          const p = o[AX[e]], v = d[AX[e]], lo = b[LO[e]], hi = b[HI[e]]; if (Math.abs(v) < 1e-6) { if (p < lo || p > hi) { a = 1; c = 0; } continue; }
          let q = (lo - p) / v, w = (hi - p) / v; if (q > w) { const s = q; q = w; w = s; }
          if (q > a) { a = q; n = e; } if (w < c) c = w; if (a > c) break;
        }
        if (a <= c && n >= 0 && a < bt) { bt = a; bn = n; bb = b; }
      }
      if (bn >= 0) return groundHit(o, d, t, bt) || { t: bt, b: bb, n: new THREE.Vector3().setComponent(bn, -Math.sign(d[AX[bn]])) };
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

/* ---------- facades: windows, floors and lit rooms drawn in the shader ---------- */
function facade(inst) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  return haze(m, 'facade' + inst, sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      ${inst ? 'attribute vec4 aB; attribute float aO;' : ''} varying vec3 vL,vWN; flat varying vec4 vB; flat varying float vH;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vWN=normal;
      ${inst ? 'vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vL=position*sc; vL.y+=aO; vB=aB; vH=sc.y;'
        : 'vL=vec3(uv.x,position.y,position.z); vB=vec4(.37,6.,.62,0.); vH=420.;'}`);
    const f = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec3 vL,vWN; flat varying vec4 vB; flat varying float vH; float gGlass,gRough,gCav; vec2 gRel; vec3 gEmit,gTan;`)
      .replace('#include <color_fragment>', /* glsl */`
      { vec3 N=normalize(vWN); float seed=vB.x, st=floor(vB.y+.5); gEmit=vec3(0.); gGlass=0.; gRough=.85; gRel=vec2(0.); gTan=vec3(1.,0.,0.);
        vec3 V=normalize(cameraPosition-vHazeW); float dist=length(cameraPosition-vHazeW);
        vec3 tint=.5+.5*cos(6.283*(seed+vec3(0.,.08,.17)));
        if(st>4.5&&st<5.5){ diffuseColor.rgb=vec3(.05); gEmit=vec3(3.,.12,.06)*step(.92,vL.y/vH+.5)*(.35+.65*step(.5,fract(uTime*.6+seed)))*(.25+uNight); }
        else if(abs(N.y)>.6||st>3.5&&st<4.5){
          vec2 q=abs(N.y)>.6?vL.xz:vec2(vL.x+vL.z,vL.y); float n=fbm(q*.35+seed*40.);
          diffuseColor.rgb=mix(vec3(.15,.155,.16),vec3(.30,.29,.27),n)*(.75+.4*seed);
          if(abs(N.y)>.6&&dist<90.) gRel=(texture2D(uNoise,mat2(.8,.6,-.6,.8)*q*.021).ba+texture2D(uNoise,mat2(.5,-.87,.87,.5)*q*.047).ba)*.05*(1.-smoothstep(25.,90.,dist)); // gravel
          if(st>3.5){ float rib=vL.y*2.2, rw=max(fwidth(rib),1e-3); if(abs(N.y)<.6) diffuseColor.rgb*=1.-.25*mix(.35,1.-smoothstep(.35-rw,.35+rw,abs(fract(rib)-.5)*2.),1.-smoothstep(.12,.4,rw)); gRough=.6; }
        } else {
          vec3 T=normalize(cross(vec3(0.,1.,0.),N));
          float u=${inst ? 'dot(vL,T)' : 'vL.x'}, v=${inst ? 'vL.y+vH*.5' : 'vL.y'};
          float cw=st<.5?3.:st<1.5?3.6:st<2.5?6.:st<3.5?2.4:3.2, fh=st<1.5&&st>.5?3.5:4.;
          vec2 g=vec2(u/cw+.5,v/fh), id=floor(g), q=fract(g), fw=max(fwidth(g),1e-4);
          vec2 fr=st<.5?vec2(.035,.09):st<1.5?vec2(.24,.24):st<2.5?vec2(.02,.27):st<3.5?vec2(.27,.05):vec2(.025,.07);
          vec2 fs=max(fr,fw*.8), keep=fr/fs; // frames thinner than a pixel are drawn a pixel wide and fainter, so they stay whole lines
          vec2 e=1.-(1.-smoothstep(fs-fw,fs+fw,q)*smoothstep(fs-fw,fs+fw,1.-q))*keep;
          float far=smoothstep(.14,.46,max(fw.x,fw.y)), avg=(1.-2.*fr.x)*(1.-2.*fr.y), open=e.x*e.y;
          vec3 vt=vec3(dot(V,T),V.y,max(dot(V,N),.12)); float deep=st<.5||st>5.5?.10:.34;
          vec2 q2=q-vt.xy/vt.z*deep/vec2(cw,fh); vec2 e2=1.-(1.-smoothstep(fs-fw,fs+fw,q2)*smoothstep(fs-fw,fs+fw,1.-q2))*keep;
          float jamb=open*(1.-e2.x*e2.y)*(1.-far); q=mix(q2,q,far);
          vec3 sl=vec3(dot(uSunDir,T),uSunDir.y,dot(uSunDir,N)); vec2 qs=q+sl.xy/max(sl.z,.05)*deep/vec2(cw,fh); vec2 e3=smoothstep(fr-.02-fw,fr+.02+fw,qs)*smoothstep(fr-.02-fw,fr+.02+fw,1.-qs);
          float inShade=open*(1.-e3.x*e3.y)*step(0.,sl.z)*(1.-far);
          float win=mix(open*e2.x*e2.y,avg,far);
          float lobby=step(v,5.5)*step(vHazeW.y,5.6); if(lobby>.5){ vec2 sg=vec2(u/4.6+.5,v/5.5), sq=fract(sg), sf=max(fwidth(sg),1e-4); float sb=1.-smoothstep(.25,.7,max(sf.x,sf.y));
            float pane=smoothstep(.07-sf.x,.07+sf.x,sq.x)*smoothstep(.07-sf.x,.07+sf.x,1.-sq.x)*smoothstep(.08-sf.y,.08+sf.y,sq.y)*(1.-smoothstep(.70-sf.y,.70+sf.y,sq.y)); win=mix(.52,pane,sb); jamb=0.; inShade=0.; id=vec2(floor(sg.x),0.); }
          vec3 wall=st<.5?vec3(.20,.22,.24):st<1.5?mix(vec3(.46,.40,.34),vec3(.36,.22,.17),step(.55,seed)):st<2.5?vec3(.55,.54,.51):st<3.5?vec3(.42,.38,.33):vec3(.62,.64,.64);
          wall*=.72+.45*fract(seed*7.3); wall*=.86+.22*fbm(vec2(u*.25,v*.05)+seed*30.);
          wall*=1.-.30*thin(fract(v/fh+.5)-.52,.035,fw.y)*(1.-far); // the joint between two floors
          wall*=1.-.13*smoothstep(.3,.8,fbm(vec2(u*.5,v*.34)+seed*9.))*step(.5,st)*(1.-step(5.5,st)); // weathering in soft patches
          wall*=1.-jamb*.45;
          float hole=0., soot=0., glow_=0.; if(vB.w>.002){ // damage: broken panes, soot, and holes that show floors and steel
            float q0=fbm(vec2(u,v)*.075+seed*17.)*.72+fbm(vec2(u,v)*.35)*.28, lim=mix(.80,.36,vB.w), hw=max(fwidth(q0),.004); hole=smoothstep(lim-hw,lim+hw,q0); soot=smoothstep(lim-.22,lim+.02,q0);
            float slab=1.-smoothstep(.10-fw.y,.10+fw.y,abs(fract(v/fh+.5)-.5)), bar=1.-smoothstep(.05-fw.x,.05+fw.x,abs(fract(u/2.4)-.5));
            vec3 guts=mix(vec3(.018,.017,.016),vec3(.20,.19,.175)*(.6+.7*fbm(vec2(u,v)*.8)),max(slab,bar*.55));
            wall=mix(wall*(1.-.62*soot),guts,hole); float gone=max(hole,step(h21(id+seed*37.),vB.w*1.25-.12+soot*.5)*.94); win*=1.-gone*(1.-far*.5); jamb*=1.-hole; inShade*=1.-hole; if(lobby<.5) wall=mix(wall,mix(wall,vec3(.02),open*.85*(1.-far)),gone*(1.-hole));
            glow_=smoothstep(lim+.09,lim+.01,q0)*hole*step(.45,fbm(vec2(u,v)*.21+seed*3.+uTime*.05))*vB.w*smoothstep(.60,.78,fbm(vec2(u,v)*.55+seed*9.)); }
          float close_=1.-smoothstep(70.,190.,dist);
          if(close_>0.&&st>.5&&st<5.5&&lobby<.5){ // plaster, stone and brick catch the light
            gRel=(texture2D(uNoise,vec2(u,v)*.011+seed).ba*.06+texture2D(uNoise,vec2(u,v)*.034).ba*.05)*close_;
            if(st<1.5&&seed>.55){ float cs=.22, ln=.62; vec2 bq=vec2(u/ln+.5*step(.5,fract(v/cs*.5)),v/cs), bw=max(fwidth(bq),1e-4), bf=abs(fract(bq)-.5); float seen=close_*(1.-smoothstep(.12,.35,max(bw.x,bw.y)));
            vec2 gap=smoothstep(.5-vec2(.03,.09)-bw,.5-vec2(.01),bf); wall*=(1.-.26*max(gap.x,gap.y)*seen)*mix(1.,.85+.3*h21(floor(bq)+seed*7.),seen); } }
          vec3 glass=mix(vec3(.05,.08,.10),vec3(.09,.15,.18)*(.6+tint*.7),st<.5||st>5.5?1.:.35);
          float r=h21(id+seed*91.7), r2=h21(id.yx*1.7+seed*13.1);
          float floorLit=step(.66,h21(vec2(id.y,seed*50.)));
          float on=step(1.-mix(.10,.42,uNight)-floorLit*.22*uNight*step(.4,seed),r);
          vec3 warm=mix(vec3(1.,.66,.36),vec3(.85,.93,1.),step(.62,r2)); warm*=.45+r2*.8;
          vec3 room=vec3(.10);
          if(far<.95&&dist<420.){ // look into a box-shaped room behind each pane
            vec3 rd=vec3(dot(-V,T)/cw,-V.y/fh,max(dot(V,N),.05)/5.5);
            vec2 ro=q; vec3 tt=vec3(vec2(rd.x>0.?1.-ro.x:ro.x,rd.y>0.?1.-ro.y:ro.y)/max(abs(rd.xy),1e-4),1./rd.z);
            float t=min(tt.x,min(tt.y,tt.z)); vec3 h=vec3(ro,0.)+rd*t;
            room=tt.z<=min(tt.x,tt.y)?vec3(.62,.58,.52)*(.6+.6*step(.5,h21(floor(vec2(h.x*5.,1.))+id))*step(h.y,.45)):tt.y<tt.x?(rd.y>0.?vec3(1.)+2.*step(abs(h.x-.5),.18)*step(abs(h.z-.5),.3):vec3(.28,.24,.2)):vec3(.52,.5,.48);
            room*=1.-.45*h.z; float blind=step(1.-r2*.55,q.y); room=mix(room,vec3(.7,.66,.58),blind*.7);
          } else room=vec3(.55);
          float lum=mix(on,mix(.10,.42,uNight)+floorLit*.12*uNight,far);
          vec3 em=mix(warm,vec3(.95,.78,.58)*.8,far)*room*lum;
          gEmit=em*win*mix(.22,1.35,uNight)*(1.-step(h21(id+seed*5.),vB.w*1.4))+vec3(1.9,.42,.05)*glow_*(.55+.45*vnoise(vec2(u*2.,v*2.-uTime*3.)));
          if(lobby>.5){ float s1=h21(id+seed*17.); vec3 sc=.55+.45*cos(6.283*(s1+vec3(0.,.33,.67))); gEmit=vec3(1.,.76,.48)*win*mix(.05,.55,uNight)*(.35+.65*s1)*(.55+.7*vnoise(vec2(u*1.3,v*.9)+seed*20.));
            float sign_=smoothstep(.74,.76,v/5.5)*(1.-smoothstep(.93,.95,v/5.5))*step(.45,s1)*step(.14,fract(u/4.6+.5))*step(fract(u/4.6+.5),.86); wall=mix(wall*.8,sc*.35,sign_); gEmit+=sc*sign_*uNight*.5; }
          diffuseColor.rgb=mix(wall,glass+room*.05*(1.-on),win); diffuseColor.rgb*=1.-inShade*.4; gGlass=win; gTan=T; gRough=mix(.82-.16*vnoise(vec2(u,v)*1.7+seed*5.),.07+.05*r,win);
          if(st>5.5){ float band=smoothstep(.04,.0,abs(fract(v/42.)-.5)-.005); gEmit+=vec3(.55,.9,.85)*band*.7; }
        }
        gCav=mix(.62,1.,smoothstep(0.,75.,vHazeW.y)); // less sky reaches the street
      }`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=gCav; reflectedLight.indirectSpecular*=mix(.55,1.,gCav);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gGlass*.72;')
      .replace('#include <normal_fragment_maps>', `if(gGlass>.5){ float near_=1.-smoothstep(120.,420.,length(cameraPosition-vHazeW)); vec2 c=floor(vec2(dot(vL.xz,vec2(1.)),vL.y)/vec2(3.2,4.)); normal=normalize(normal+(vec3(h21(c),h21(c+9.),0.)-vec3(.5,.5,0.))*.022*near_); }
      else if(abs(gRel.x)+abs(gRel.y)>0.){ vec3 up_=abs(normalize(vWN).y)>.6?vec3(0.,0.,1.):vec3(0.,1.,0.); normal=normalize(normal-(viewMatrix*vec4(gTan*gRel.x+up_*gRel.y,0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gEmit;');
    // the glass wants its colour as reflectance, so lift the metal tint
    sh.fragmentShader = f.replace('#include <lights_physical_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.52,.56),.45*gGlass);\n#include <lights_physical_fragment>');
  });
}

export class City {
  constructor(scene) {
    this.scene = scene; this.r = rng(77); this.lod = [];
    this.terrain(); this.water(); this.buildings(); this.tower(); this.bridge(); this.trees(); this.lamps(); this.street();
    { const t = new THREE.DataTexture(new Uint8Array(32 * 32), 32, 32, THREE.RedFormat); for (const [x, z] of this.parks) t.image.data[(z / P + 16) * 32 + x / P + 16] = 255; t.needsUpdate = true; U.uPark.value = t; }
    scene.traverse(o => { if (o.isMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  }
  /* Nothing here moves, so its shadow lives in the maps drawn once (see sky.js), never in the every-frame one. */
  add(geo, mat, cast = true) { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; if (cast) { m.layers.enable(STATIC); m.layers.enable(MIRROR); } this.scene.add(m); return m; }

  /* Sorts many copies of one shape into map squares, so whatever is behind the camera or too far to see is never drawn.
     `levels` lists [geometry, nearest, farthest]: lighter shapes take over with distance. `shade` is the shape that throws the shadow. */
  scatter(M, size, levels, mat, { data, colors, shade, order = 0, slots } = {}) {
    const cells = new Map(); M.forEach((m, i) => { const k = Math.floor(m.elements[12] / size) * 4096 + Math.floor(m.elements[14] / size); cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]); });
    for (const list of cells.values()) {
      const n = list.length, mt = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16), cl = colors && new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), at = data && new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), ao = data && new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      list.forEach((i, k) => { M[i].toArray(mt.array, k * 16); if (cl) colors[i].toArray(cl.array, k * 3); if (at) for (let c = 0; c < 4; c++) at.array[k * 4 + c] = data[i * 4 + c]; if (slots) slots[i] = { mt, at, ao, k }; });
      const mk = geo => { let g = geo; if (at) { g = new THREE.BufferGeometry(); for (const a in geo.attributes) g.setAttribute(a, geo.attributes[a]); g.setIndex(geo.index); g.setAttribute('aB', at); g.setAttribute('aO', ao); } const im = new THREE.InstancedMesh(g, mat, 0); im.instanceMatrix = mt; im.count = n; if (cl) im.instanceColor = cl; im.receiveShadow = true; im.renderOrder = order; im.computeBoundingSphere(); this.scene.add(im); return im; };
      for (const [geo, a, b] of levels) { const im = mk(geo); if (shade === geo && levels.length === 1) { im.layers.enable(STATIC); im.layers.enable(MIRROR); } if (a || b < 1e9) this.lod.push([im, a, b]); }
      if (shade && levels.length > 1) mk(shade).layers.set(STATIC);
    }
  }
  /* Picks each square's shape by its distance from the camera. */
  update(cam) { const w = this.sheet, x = Math.round(cam.x / 500) * 500, z = Math.round(cam.z / 500) * 500; if (w && (w.position.x !== x || w.position.z !== z)) { w.position.x = x; w.position.z = z; w.updateMatrix(); w.updateMatrixWorld(true); } // the sea goes along, so it never ends
    for (const [m, a, b] of this.lod) { const s = m.boundingSphere, d = Math.max(0, s.center.distanceTo(cam) - s.radius); m.visible = d >= a && d < b; } }

  terrain() {
    const n = 400, L = 7600, pos = [], idx = [], w = t => L * Math.sign(t) * (0.24 * Math.abs(t) + 0.76 * Math.abs(t) ** 3);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = w(i / n * 2 - 1), z = w(j / n * 2 - 1); pos.push(x, height(x, z), z);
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
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; uniform sampler2D uPark; float gR,gTown; vec3 gE;')
        .replace('#include <color_fragment>', /* glsl */`
        { vec3 w=vHazeW; float n=fbm(w.xz*.018), n2=fbm(w.xz*.21); float s=normalize(vWN).y; gR=.95; gE=vec3(0.); gTown=0.;
          vec3 grass=mix(vec3(.055,.085,.03),vec3(.13,.14,.055),n), rock=mix(vec3(.13,.12,.11),vec3(.27,.25,.23),n2);
          vec3 c=mix(rock,grass*(.7+.6*n2),smoothstep(.70,.86,s+(n2-.5)*.2));
          c=mix(c,rock,smoothstep(330.,560.,w.y+n*160.));
          c=mix(c,vec3(.78,.82,.88),smoothstep(620.,760.,w.y+(n-.5)*330.)*smoothstep(.55,.78,s));
          c=mix(vec3(.34,.29,.21)*(.8+.4*n2),c,smoothstep(.0,3.,w.y+step(-.4,w.y)*4.));
          float R0=length(w.xz);
          if(R0<${R}.&&w.y>-.6){
            vec2 f=abs(fract(w.xz/${P}.)-.5)*${P}.; float a=min(f.x,f.y), b=max(f.x,f.y); vec2 fw=fwidth(w.xz); float px=max(fw.x,fw.y);
            float blur=smoothstep(.4,3.,px);
            float road=1.-smoothstep(9.-px*.5,9.+px*.5,a);
            vec3 asph=vec3(.045,.047,.05)*(.8+.5*n2);
            float along=f.x<f.y?w.z:w.x; float cross_=step(b,13.);
            float dash=mix(smoothstep(-.02,.02,abs(fract(along/9.)-.5)-.25),.5,smoothstep(1.5,5.,px)), line=thin(a-.35,.36,px)+thin(a-4.6,.26,px)*dash;
            float zeb=step(9.8,b)*step(b,12.6)*mix(smoothstep(-.03-px*.7,.03+px*.7,abs(fract(a/1.5)-.5)-.25),.5,smoothstep(.4,1.,px));
            asph=mix(asph,vec3(.52,.47,.30),clamp(line*(1.-step(b,13.)),0.,1.)*.8);
            asph=mix(asph,vec3(.55),zeb*.75);
            vec3 walk=vec3(.30,.29,.28)*(.8+.3*n2)*(1.-.28*max(thin(fract(w.x*.5)-.5,.05,px*.5),thin(fract(w.z*.5)-.5,.05,px*.5))*(1.-smoothstep(.3,1.2,px)));
            vec2 cell=floor(w.xz/${P}.+.5); float park=step(.5,texelFetch(uPark,ivec2(clamp(cell+16.,0.,31.)),0).r);
            vec2 pq=w.xz-cell*110.; float path=1.-smoothstep(1.6-px*.5,1.6+px*.5,min(abs(length(pq)-17.),min(abs(pq.x),abs(pq.y))+step(length(pq),17.)*9.)); // a round walk with four ways in
            float mow=.93+.07*step(.5,fract((w.x+w.z)*.09))*(1.-blur);
            vec3 lawn=mix(grass*1.5*mow*(.75+.5*n2),vec3(.33,.29,.23)*(.85+.3*n2),path);
            vec3 lot=mix(vec3(.23,.23,.22)*(.7+.5*n2),lawn,park);
            vec3 town=mix(lot,walk,1.-step(13.5,a)); town=mix(town,asph,road);
            float lamp=exp(-pow(length(vec2(a-10.,(fract(along/28.)-.5)*28.))/8.,2.));
            gE=vec3(1.,.63,.32)*lamp*uNight*.10*(1.-blur*.5);
            float k=1.-smoothstep(${R - 60}.,${R}.,R0); c=mix(c,town,k); gE*=k; // damp patches on the road shine and mirror the sky
            float damp_=smoothstep(.50,.72,fbm(w.xz*.06+31.))*road; c*=1.-.22*damp_*k; gR=mix(.95,mix(.74,.30,damp_),road*k); gTown=k*(1.-damp_*.9);
          }
          diffuseColor.rgb=c; }`)
        .replace('#include <normal_fragment_maps>', `if(gTown>.01){ float L=length(cameraPosition-vHazeW), g=gTown*(1.-smoothstep(30.,130.,L)); if(g>.01){ vec2 s=texture2D(uNoise,vHazeW.xz*.017).ba+texture2D(uNoise,vHazeW.zx*.045+.4).ba*.7; normal=normalize(normal-(viewMatrix*vec4(s.x,0.,s.y,0.)).xyz*.10*g); } }
        { float L=length(cameraPosition-vHazeW), k=(1.-smoothstep(300.,2600.,L))*smoothstep(.2,4.,abs(vHazeW.y)); if(k>.01){
          float hb=fbm(vHazeW.xz*.05+vHazeW.y*.045)*9.+fbm(vHazeW.xz*.31+vHazeW.y*.2)*1.7*(1.-smoothstep(60.,500.,L));
          vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition); vec3 r1=cross(dy,normal),r2=cross(normal,dx); float det=dot(dx,r1); vec3 gr=sign(det)*(dFdx(hb)*r1+dFdy(hb)*r2);
          normal=normalize(abs(det)*normal-gr*k*.8+1e-6); } }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;');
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
          float k=1./(1.+L*.0011); vec3 w=wave(vW.xz); float h=w.x; vec3 N=normalize(vec3(-w.y*.55*k,1.,-w.z*.55*k));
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
    const r = this.r, M = [], B = [], M2 = [], B2 = [], mat = new THREE.Matrix4();
    this.blds = []; let cur = null;
    const box = (x, y, z, sx, sy, sz, st, seed = r(), solid = true, fine = false) => {
      const part = { fine, i: fine ? M2.length : M.length, x, y, z, sx, sy, sz, st, seed, box: null }; cur.parts.push(part);
      mat.makeScale(sx, sy, sz).setPosition(x, y + sy / 2, z); (fine ? M2 : M).push(mat.clone()); (fine ? B2 : B).push(seed, st, r(), 0);
      if (solid) { part.box = addBox(x, y, z, sx / 2, y + sy, sz / 2); part.box.o = cur; }
    };
    this.parks = [];
    const glH = (x, y) => { const f = v => v - Math.floor(v); let a = f(x * 123.34), b = f(y * 456.21); const d = a * (a + 45.32) + b * (b + 45.32); return f((a + d) * (b + d)); };
    for (let i = -13; i <= 13; i++) for (let j = -13; j <= 13; j++) {
      const cx = i * P, cz = j * P, d = Math.hypot(cx, cz);
      if (d > R - 90 || cz > coast(cx) - 75 || cz > coast(cx - 50) - 75 || cz > coast(cx + 50) - 75) continue;
      if (i === 0 && j === 0) continue;
      if (glH(i + 3.7, j + 3.7) >= 0.9) { this.parks.push([cx, cz]); continue; }
      const core = Math.exp(-((cx - 40) ** 2 + (cz + 80) ** 2) / 330 ** 2), mid = Math.exp(-((cx + 620) ** 2 + (cz - 300) ** 2) / 260 ** 2);
      const big = core + mid * 0.6, nx = r() < 0.25 + big * 0.5 ? 1 : 2, nz = r() < 0.25 + big * 0.5 ? 1 : 2, S = 80;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const w = S / nx, dd = S / nz, x = cx - S / 2 + w * (a + 0.5), z = cz - S / 2 + dd * (b + 0.5);
        let sx = w * (0.68 + r() * 0.24), sz = dd * (0.68 + r() * 0.24);
        let h = 14 + r() ** 2 * 52 + big * (60 + r() ** 1.4 * 215) + (r() < 0.08 ? 50 + r() * 60 : 0);
        if (Math.abs(cx) < 80 && cz > 0 && cz < 700) h = Math.min(h, 150 - 40 * r()); // keep the view from the deck open
        const st = big > 0.35 ? [0, 0, 2, 3, 6, 0][r() * 6 | 0] : [1, 1, 2, 3, 0][r() * 5 | 0], seed = r();
        if (h > 90) { sx = Math.min(sx, 52); sz = Math.min(sz, 52); }
        cur = { x, z, hx: w * 0.47, hz: dd * 0.47, h, parts: [], id: this.blds.length }; this.blds.push(cur);
        let y = 0, tiers = h > 70 ? 1 + (r() * 3 | 0) : 1;
        if (h > 60 && r() < 0.6) { const ph = 12 + r() * 10; box(x, 0, z, Math.min(w * 0.94, sx * 1.35), ph, Math.min(dd * 0.94, sz * 1.35), st === 0 ? 2 : st, seed); y = ph; }
        for (let k = 0; k < tiers; k++) {
          const th = (h - y) * (k === tiers - 1 ? 1 : 0.45 + r() * 0.25);
          box(x, y, z, sx, th, sz, st, seed); y += th;
          box(x, y, z, sx + 0.6, 1.1, sz + 0.6, 4, r()); // the roof slab is solid too
          if (st !== 0 && st !== 6 && th > 16) for (let q = y - th + 8 + r() * 4; q < y - 5; q += st === 1 ? 14 : 24) box(x, q, z, sx + 0.9, 0.5, sz + 0.9, 4, seed, false, true);
          if ((st === 0 || st === 3) && th > 40) for (const [a1, b1] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) box(x + a1 * sx / 2, y - th, z + b1 * sz / 2, 1.3, th + 2, 1.3, 4, 0.8, false, true);
          if (k < tiers - 1) { sx *= 0.72 + r() * 0.12; sz *= 0.72 + r() * 0.12; }
        }
        const units = []; for (let k = 0, n = 1 + r() * 4; k < n; k++) {
          const ux = 3 + r() * sx * 0.22, uz = 3 + r() * sz * 0.22;
          const px = x + (r() - 0.5) * (sx - ux - 2), uh = 2 + r() * 4.5, pz = z + (r() - 0.5) * (sz - uz - 2), us = r(); if (units.some(([a, b, c, d]) => Math.abs(a - px) < (c + ux) / 2 + 2.4 && Math.abs(b - pz) < (d + uz) / 2 + 2.4)) continue; // no gaps too narrow to get out of
          units.push([px, pz, ux, uz]); box(px, y, pz, ux, uh + 1.1, uz, 4, us);
        }
        if (h > 130) box(x, y, z, 0.9, 18 + r() * 34, 0.9, 5, r(), false);
        cur.top = y + 1.1; if (h > 60) { box(x, -60, z, 0.01, 0.01, 0.01, st, seed, false); cur.spare = cur.parts.pop(); } // a spare piece, for a tower that breaks in two
      }
    }
    const g = new THREE.BoxGeometry(1, 1, 1), skin = facade(true);
    const S = [], S2 = []; this.scatter(M, 330, [[g, 0, 1e9]], skin, { data: B, shade: g, slots: S }); this.scatter(M2, 330, [[g, 0, 420]], skin, { data: B2, shade: null, slots: S2 });
    for (const b of this.blds) for (const q of b.spare ? [...b.parts, b.spare] : b.parts) q.s = (q.fine ? S2 : S)[q.i]; this.count = M.length + M2.length; // ledges thinner than a pixel stop at 420 m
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

  lamps() {
    const pole = new THREE.CylinderGeometry(0.07, 0.11, 8, 6).translate(0, 4, 0), arm = new THREE.BoxGeometry(2.2, 0.09, 0.09).translate(1, 8, 0), head = new THREE.BoxGeometry(0.9, 0.1, 0.32).translate(1.9, 7.93, 0);
    const M = [], o = new THREE.Object3D();
    for (let a = -11.5; a <= 11.5; a++) for (let b = -R; b < R; b += 28) for (const ax of [0, 1]) { const x = ax ? a * P + 9.8 : b + 14, z = ax ? b + 14 : a * P + 9.8, m = Math.abs(Math.abs((((b + 14) / P) % 1 + 1) % 1 - 0.5)) * P; if (m < 14 || Math.hypot(x, z) > R - 80 || z > coast(x) - 45) continue; o.position.set(x, 0, z); o.rotation.y = ax ? Math.PI : -Math.PI / 2 * -1; o.updateMatrix(); M.push(o.matrix.clone()); }
    this.scatter(M, 330, [[mergeGeometries([pole, arm]), 0, 230]], haze(new THREE.MeshStandardMaterial({ color: '#30363a', roughness: 0.5, metalness: 0.7 }), 'plain'));
    this.scatter(M, 660, [[head, 0, 900]], haze(new THREE.MeshStandardMaterial({ color: '#222' }), 'lamp', sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(1.,.72,.42)*5.*smoothstep(.2,.6,uNight);'); }));
  }

  /* Traffic lights that keep the same clock as the cars, and things to sit on and trip over. */
  street() {
    const paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }, bx = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
    const steel = [0.05, 0.06, 0.06], lamp = (y, c) => paint(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12).rotateX(Math.PI / 2).translate(-3.6, y, 0.2), c);
    const sig = mergeGeometries([paint(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8).translate(0, 3.1, 0), steel), bx(3.8, 0.1, 0.1, -1.9, 6.1, 0, steel), bx(0.42, 1.25, 0.3, -3.6, 5.7, 0, [0.02, 0.02, 0.02]), lamp(6.08, [9, 0, 0]), lamp(5.7, [0, 9, 0]), lamp(5.32, [0, 0, 9])]);
    const M = [[], []], B = [], o = new THREE.Object3D(), r = rng(12), dry = (x, z) => Math.hypot(x, z) < R - 80 && z < coast(x) - 60;
    for (let i = -12; i < 12; i++) for (let j = -12; j < 12; j++) { const x = (i + 0.5) * P, z = (j + 0.5) * P; if (!dry(x, z)) continue; for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { o.position.set(x + dx * 11.6 - dz * 9.7, 0, z + dz * 11.6 + dx * 9.7); o.rotation.set(0, Math.atan2(-dx, -dz), 0); o.updateMatrix(); M[dz ? 1 : 0].push(o.matrix.clone()); } }
    for (const ax of [0, 1]) this.scatter(M[ax], 330, [[sig, 0, 330]], haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'signal' + ax, sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', 'vec3 lc=vColor.rgb; float isL=step(2.,max(lc.r,max(lc.g,lc.b))); diffuseColor.rgb=mix(lc,vec3(.02),isL);').replace('#include <emissivemap_fragment>', `float q=mod(uTime+${ax * 13}.,26.); if(isL>.5) totalEmissiveRadiance+=lc.r>1.?vec3(5.,.25,.12)*step(13.,q):lc.g>1.?vec3(4.6,2.2,.2)*step(11.,q)*step(q,13.):vec3(.2,4.2,1.7)*step(q,11.);`); }));
    const wood = [0.20, 0.115, 0.06], seat = [bx(1.9, 0.05, 0.13, 0, 0.46, -0.16, wood), bx(1.9, 0.05, 0.13, 0, 0.46, 0, wood), bx(1.9, 0.05, 0.13, 0, 0.46, 0.16, wood), bx(1.9, 0.13, 0.04, 0, 0.68, -0.27, wood), bx(1.9, 0.13, 0.04, 0, 0.86, -0.3, wood)]; for (const s of [-0.8, 0.8]) seat.push(bx(0.06, 0.46, 0.45, s, 0.23, 0, steel), bx(0.06, 0.5, 0.05, s, 0.68, -0.3, steel));
    const bin = paint(new THREE.CylinderGeometry(0.27, 0.23, 0.85, 12).translate(1.7, 0.42, -0.1), [0.04, 0.09, 0.075]), pot = [paint(new THREE.CylinderGeometry(0.62, 0.48, 0.6, 10).translate(-2.1, 0.3, -0.1), [0.33, 0.31, 0.28]), paint(new THREE.IcosahedronGeometry(0.62, 1).scale(1, 0.8, 1).translate(-2.1, 0.95, -0.1), [0.05, 0.10, 0.025])];
    for (let a = -11.5; a <= 11.5; a++) for (let b = -R; b < R; b += 36.6667) for (const ax of [0, 1]) for (const s of [-1, 1]) { const m = Math.abs((((b / P) % 1 + 1) % 1) - 0.5) * P, u = a * P + s * 14.2, x = ax ? u : b, z = ax ? b : u; if (r() < 0.35 || m < 17 || !dry(x, z)) continue; o.position.set(x, 0, z); o.rotation.set(0, ax ? -s * Math.PI / 2 : s > 0 ? Math.PI : 0, 0); o.updateMatrix(); B.push(o.matrix.clone()); }
    this.scatter(B, 330, [[mergeGeometries([...seat, bin, ...pot]), 0, 150]], haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'props'));
  }

  trees() {
    const r = this.r, tint = (g, c, wob) => {
      g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = wob ? 1 + (noise(x * 2.3 + 9, y * 2.3 + z * 3.1) - 0.5) * wob : 1;
        if (wob) p.setXYZ(i, x * k, y, z * k);
        const s = wob ? 0.55 + 0.12 * y : 1; col.set([c[0] * s, c[1] * s, c[2] * s], i * 3);
      }
      g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
    };
    const G = [0.10, 0.17, 0.05];
    const BALL = [[0, 5, 0, 2.3], [1.3, 4.1, 0.5, 1.5], [-1.1, 4.3, -0.7, 1.6], [0.1, 3.9, -1.3, 1.4]], ball = (d, k, n = 4) => BALL.slice(0, n).map(([x, y, z, s]) => tint(new THREE.IcosahedronGeometry(s * k, d).translate(x, y, z), G, 0.35)), trunk = n => tint(new THREE.CylinderGeometry(0.16, 0.28, 3, n, 1, true).translate(0, 1.5, 0), [0.12, 0.08, 0.05], 0);
    const g = mergeGeometries([trunk(6), ...ball(1, 1)]), g1 = mergeGeometries([trunk(3), ...ball(0, 1.12)]), g2 = tint(new THREE.OctahedronGeometry(2.9).scale(1, 1.05, 1).translate(0, 4.4, 0), G, 0.3);
    const M = [], o = new THREE.Object3D(), put = (x, y, z, s) => { o.position.set(x, y, z); o.rotation.y = r() * 6; o.scale.setScalar(s); o.updateMatrix(); M.push(o.matrix.clone()); };
    for (const [x, z] of this.parks) for (let i = 0; i < 34; i++) put(x + (r() - 0.5) * 80, 0, z + (r() - 0.5) * 80, 0.8 + r() * 0.9);
    for (let i = 0; i < 700; i++) { const a = (Math.floor(r() * 24) - 11.5) * P + (r() < 0.5 ? 9.9 : -9.9), b = (r() - 0.5) * 2 * R, x = r() < 0.5 ? a : b, z = x === a ? b : a; if (Math.hypot(x, z) < R - 90 && z < coast(x) - 20 && Math.abs(Math.abs(((b / P) % 1 + 1) % 1 - 0.5)) > 0.12) put(x, 0, z, 0.6 + r() * 0.35); }
    const town = M.length; for (let i = 0; i < 30000 && M.length < 5200; i++) { const x = (r() - 0.5) * 7000, z = (r() - 0.55) * 7000, h = height(x, z); if (Math.hypot(x, z) > R + 20 && h > 2 && h < 330 && fbm(x * 0.004, z * 0.004, 3) > 0.42) put(x, h - 0.6, z, 1.3 + r() * 1.7); }
    const colors = M.map(() => new THREE.Color().setHSL(0.22 + r() * 0.08, 0.2, 0.6 + r() * 0.3));
    // leaves let the sun through: they glow when it stands behind them
    const leaf = haze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'leaf', sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `{ vec3 V=normalize(cameraPosition-vHazeW); float g=step(diffuseColor.r,diffuseColor.g), t=pow(max(dot(-V,uSunDir),0.),3.)*.9+.12; totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.25,1.35,.45)*uSunCol*t*g*(uNight>.8?.1:1.)*citySun(); }`); });
    this.scatter(M.slice(0, town), 330, [[g, 0, 40], [g1, 40, 420], [g2, 420, 1e9]], leaf, { colors, shade: g1 });
    this.scatter(M.slice(town), 1400, [[g1, 0, 120], [g2, 120, 1e9]], leaf, { colors: colors.slice(town), shade: g2 });
  }
}
