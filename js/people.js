/* People on the pavements. Up to a few hundred live around the player and are moved on as they fly. Each one is a small
   character with moving arms and legs; the bending is done by the graphics card, the thinking here. */
import * as THREE from 'three';
import { WEAK } from './weak.js';
import data from './crowddata.js';
import { haze } from './sky.js';
import { loft, clamp, lerp, damp } from './util.js';
import { collide, dry, hill, inside, lie, surface, ny, P, street } from './city.js';
import { sfx } from './audio.js';
import { CITY } from './place.js';
import { CROWD } from './look-india.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = () => Math.random() - 0.5, pick = a => a[Math.random() * a.length | 0], UP = V(0, 1, 0);
const SKIN = ['#f0c8a8', '#e0ac86', '#c68a5f', '#9c6540', '#6f4630', '#4c2f22'], HAIR = ['#17120f', '#2b1d14', '#4a3220', '#7a5a34', '#b08a4e', '#8a8a88', '#5a2a1c'], TOP = ['#e8e4da', '#1f2a3a', '#7d2f34', '#355c4b', '#c7863a', '#4b5f86', '#26272b', '#b9b2a4', '#8a4f6d', '#d3c04e', '#5c7f8f', '#a33d2c'], LEG = ['#22283a', '#1a1b1f', '#3a4b66', '#5b5346', '#8b8069', '#2f3b34', '#6a6f78'];
export const LIGHT = { t: 0, go: ax => { const c = (LIGHT.t + (ax ? 13 : 0)) % 26; return c < 11; } }; // both road directions share one clock

/* The body is the person of the glass box in three light copies (crowddata.js). aK: the two limbs a point follows, how much it
   follows the second, and what it is made of: 0 skin, 1 top, 2 trousers, 3 hair, 4 shoes, 6 long hair, 7 backpack, 9 phone. */
const bytes = (s, T) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); return new T(a.buffer); };
function body(level) {
  const d = data[level], q = bytes(d.p, Uint16Array), m = bytes(d.nm, Int8Array), k = bytes(d.k, Uint8Array), pos = Array.from(q, (v, i) => d.lo[i % 3] + v / 65535 * (d.hi[i % 3] - d.lo[i % 3])), nor = Array.from(m, v => v / 127), kind = Array.from(k, (v, i) => i % 4 === 2 ? v / 255 : v), idx = Array.from(bytes(d.i, Uint16Array));
  const add = (g, part, mat) => { const o = pos.length / 3, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); kind.push(part, part, 0, mat); } for (const i of g.index ? g.index.array : p.array.keys()) if (i < p.count) idx.push(o + i); };
  if (level !== 'far') {
    const n = level === 'near' ? [16, 9] : [7, 4], L = (rows, mat) => add(loft(rows.map(([y, w, f, b, z = 0]) => ({ y, w, f, b, z, p: 2.3 })), { nu: n[0], nv: n[1] }), 0, mat);
    L([[1.33, 0.075, -0.03, 0.055, 0.0], [1.45, 0.092, -0.01, 0.07, 0.015], [1.58, 0.094, 0.0, 0.085, 0.045], [1.70, 0.096, 0.035, 0.095, 0.06], [1.79, 0.075, 0.07, 0.08, 0.06], [1.825, 0.01, 0.01, 0.01, 0.06]], 6);
    const bag = new THREE.BoxGeometry(0.29, 0.40, 0.15, 3, 3, 2), p = bag.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.145, y = p.getY(i) / 0.2; p.setXYZ(i, p.getX(i) * (1 - 0.12 * y * y), p.getY(i) * (1 - 0.1 * x * x), p.getZ(i) - 0.02 * (1 - x * x) * (1 - y * y) + (y > 0.5 ? 0.02 : 0)); } bag.computeVertexNormals(); bag.translate(0, 1.24, -0.215); add(bag, 0, 7);
    add(new THREE.BoxGeometry(0.075, 0.15, 0.012).translate(0.205, 0.82, 0.08), 8, 9); // a phone, held up to film
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(kind, 4)); g.setIndex(idx); return g;
}
const v3 = a => `vec3(${a.map(x => x.toFixed(4)).join()})`, H = data.piv, picture = { value: null };
const material = () => haze(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'people', sh => {
  picture.value ||= new THREE.TextureLoader().load('tex/crowd.webp', t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; }); sh.uniforms.uCrowd = picture;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', /* glsl */`#include <common>
    attribute vec4 aK; attribute vec4 aPose,aTop,aLeg,aWho; varying vec3 vCol,vLoc,vOn; varying float vMat; varying float vArm; flat varying vec3 vTop,vLeg,vSkin; flat varying vec2 vBare; flat varying float vCut; // vCut: 0 trousers, 1 kurta, 2 sari; aWho.z holds twice that, and 1 more for a bag
    vec2 rot(vec2 p,float a){ float s=sin(a),c=cos(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }
    void bone(inout vec3 p,inout vec3 n,vec3 c,float ax,float az){ p-=c; p.yz=rot(p.yz,ax); n.yz=rot(n.yz,ax); p.xy=rot(p.xy,az); n.xy=rot(n.xy,az); p+=c; }
    /* where limb k takes a point: legs from hip and knee, arms from shoulder and elbow */
    void act(float k,inout vec3 p,inout vec3 n){
      float g=aPose.y, run=smoothstep(1.,2.,g), G=min(g,1.), limp=aPose.w, up=max(aPose.z,0.), low=max(-aPose.z,0.);
      if(k>.5&&k<4.5){ float s=k<2.5?-1.:1., f=aPose.x+(s>0.?0.:3.14159); float hip=-sin(f)*mix(.44,.85,run)*G*(aWho.z>1.5?.6:1.)-.12*run*G, kn=(.08+max(cos(f),0.)*mix(.95,1.75,run))*G; vec3 S=vec3(s,1.,1.);
        hip+=-1.55*low+limp*(s>0.?-.5:.25)*(.6+aWho.x); kn+=2.0*low+limp*(s>0.?.9:.35);
        if(mod(k,2.)<.5) bone(p,n,${v3(H.knee)}*S,kn,0.); bone(p,n,${v3(H.hip)}*S,hip,s*.05*limp*4.); }
      if(k>4.5){ float s=k<6.5?-1.:1., f=aPose.x+(s>0.?3.14159:0.); float sh=-sin(f)*mix(.42,.8,run)*G, el=-mix(.18,1.5,run*G)-.1*G, out_=s*mix(.09,.03,aLeg.w); vec3 S=vec3(s,1.,1.);
        float film=aWho.w*step(0.,s); sh=mix(sh,-1.25,film); el=mix(el,-1.0,film);
        sh=mix(sh,-2.75+.25*sin(aPose.x*2.+s),up); el=mix(el,-.45,up); out_=mix(out_,s*.35,up); sh=mix(sh,-2.3,low); el=mix(el,-1.9,low);
        sh+=limp*(s>0.?-1.7:.5); el+=limp*-.5; out_+=limp*s*.8;
        if(mod(k,2.)<.5) bone(p,n,${v3(H.el)}*S,el,0.); bone(p,n,${v3(H.sh)}*S,sh,out_); }
      if(k<.5||k>4.5){ float lean=.16*run*G+.55*low; bone(p,n,vec3(0.,.95,0.),lean,sin(aPose.x)*.03*G); }
      p.y+=abs(cos(aPose.x))*.04*G-.40*low; }
    /* a woman's outline from the same body: narrower shoulders, waist and jaw, wider hips */
    vec3 figure(vec3 p){ if(aLeg.w<.5) return p; float arm=aK.x>4.5?1.:0., y=p.y; float bell=exp(-pow((y-1.12)/.12,2.)), hips=exp(-pow((y-.93)/.13,2.)), bust=exp(-pow((y-1.29)/.075,2.));
      if(arm>.5){ float s=sign(p.x); p.x=s*(.182+(abs(p.x)-.205)*.80); p.z=.026+(p.z-.026)*.82; return p; }
      if(y<1.5){ p.x*=1.-.16*bell+.07*hips-.13*smoothstep(1.2,1.42,y); p.z=p.z*(1.-.14*bell)+(p.z>0.?.036*bust*smoothstep(.17,.06,abs(abs(p.x)-.07)):-.018*hips); if(y<.8) p.xz=mix(p.xz,vec2(sign(p.x)*.10+(p.x-sign(p.x)*.10)*.86,p.z*.88),smoothstep(.86,.7,y)); }
      else { float j=smoothstep(1.68,1.57,y); p.x*=.95-.10*j; p.z=.06+(p.z-.06)*.95; if(y<1.56) p.x*=.86; } return p; }`)
    .replace('#include <beginnormal_vertex>', `float mt=aK.w; vec3 rest=figure(position), objectNormal=normal, pp=rest; vCut=floor(aWho.z*.5+.01); float hem=vCut>1.5?.13:.55;
      if(vCut>.5&&aK.x>.5&&aK.x<4.5&&mt<2.5&&rest.y>hem){ // cloth round both legs: each leg makes one half of it, so it closes in front and behind
        float sx=aK.x<2.5?-1.:1., g_=min(aPose.y,1.), th=atan(rest.z,rest.x*sx-.10)*.5, dn=.95-rest.y, W=.185+dn*(vCut>1.5?-.02:.10), D=.125+dn*(vCut>1.5?.05:.12)+dn*.22*g_*abs(sin(aPose.x)); vec3 q_=vec3(sx*cos(th)*W,rest.y,sin(th)*D+.005); float k_=smoothstep(1.0,.88,rest.y)*(1.-.8*max(-aPose.z,0.))*(1.-smoothstep(1.,2.,aPose.y)*.6);
        vec3 a_=rest, n_=normal; act(aK.x,a_,n_); q_.y+=abs(cos(aPose.x))*.04*g_; pp=mix(a_,q_,k_); objectNormal=normalize(mix(n_,vec3(q_.x/(W*W)*.17,.12,q_.z/(D*D)*.17),k_)); }
      else act(aK.x,pp,objectNormal); if(aK.z>.01){ vec3 p2=rest,n2=normal; act(aK.y,p2,n2); pp=mix(pp,p2,aK.z); objectNormal=normalize(mix(objectNormal,n2,aK.z)); }
      pp.x*=aWho.y; pp.z*=mix(1.,aWho.y,.6);
      if((mt>5.5&&mt<6.5&&aLeg.w<.5)||(mt>6.5&&mt<7.5&&mod(aWho.z,2.)<.5)||(mt>8.5&&aWho.w<.5)) pp=vec3(0.,-9.,0.);`)
    .replace('#include <begin_vertex>', `vec3 transformed=pp; vMat=mt; vLoc=position; vOn=normal; float sk=floor(aTop.w), hr=fract(aTop.w)*10.;
      vec3 skin=sk<.5?vec3(.72,.44,.31):sk<1.5?vec3(.60,.33,.21):sk<2.5?vec3(.45,.22,.12):sk<3.5?vec3(.28,.125,.062):sk<4.5?vec3(.15,.068,.036):vec3(.075,.034,.02);
      vec3 hair=hr<1.?vec3(.010,.008,.007):hr<2.?vec3(.028,.016,.010):hr<3.?vec3(.07,.035,.017):hr<4.?vec3(.17,.095,.038):hr<5.?vec3(.36,.225,.09):hr<6.?vec3(.26):vec3(.10,.028,.012);
      vArm=mix(step(4.5,aK.x),step(4.5,aK.y),aK.z); vTop=aTop.rgb; vLeg=aLeg.rgb; vSkin=skin; vBare=vec2(step(.45,fract(aWho.x*7.3)),step(.80,fract(aWho.x*11.7)));
      vCol=mt<.5?skin:mt<2.5?aTop.rgb:mt<3.5?hair:mt<4.5?mix(vec3(.05,.038,.03),vec3(.6),step(.66,fract(aWho.x*5.1))):mt<6.5?hair:mt<7.5?aLeg.rgb*.5+.02:vec3(.01);`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uCrowd; varying vec3 vCol,vLoc,vOn; varying float vMat,vArm; flat varying vec3 vTop,vLeg,vSkin; flat varying vec2 vBare; flat varying float vCut;')
    .replace('#include <color_fragment>', /* glsl */`{ vec3 c=vCol; float ax=abs(vLoc.x), x0=ax>.19?.19+(ax-.19)/(1.-.3*smoothstep(.95,1.3,vLoc.y)):ax; x0*=sign(vLoc.x); bool front=vOn.z>0.; float mt=vMat;
      if(mt>.5&&mt<2.5){ bool top_=vLoc.y>(vCut>1.5?.12:vCut>.5?.53:.985)||vArm>.5; mt=top_?1.:2.; c=top_?vTop:vLeg; if(top_?vBare.x>.5&&vArm>.5&&vLoc.y<1.21:vBare.y>.5&&vLoc.y<.555) c=vSkin; if(vCut>1.5&&mt<1.5){ float d_=vLoc.y-1.18-vLoc.x*1.25; if(vArm>.5||vLoc.y>1.02&&d_>.0) c=vArm>.5&&vLoc.y<1.27?vSkin:vTop.gbr*.55; float e_=min(abs(vLoc.y-.16),abs(d_)+step(vLoc.y,1.02)+step(.5,vArm)); c=mix(c,vec3(.62,.40,.10),step(e_,.025)); } }
      if(mt<2.5||mt>3.5&&mt<4.5){ vec2 q=vec2(clamp(x0/.9+.5,.02,.98),clamp(vLoc.y/1.85,.002,.998));
        vec2 uv=front?(vLoc.y>1.56&&ax<.105&&mt<.5?vec2(.6667+(vLoc.x/.22+.5)/3.,(1.81-vLoc.y)/.26*.25+.5):vec2(q.x*.6667,1.-q.y)):vec2(.6667+(1.-q.x)/3.,.5-q.y*.5); uv.y=1.-uv.y;
        vec3 d=texture2D(uCrowd,uv).rgb; if(vCut>.5&&mt>.5&&mt<1.5&&vArm<.5) d=mix(vec3(.38)*(.75+.5*vnoise(vec2(vLoc.x*46.+(front?0.:9.),vLoc.y*3.))),d,smoothstep(1.03,1.08,vLoc.y)); /* cloth that hangs in folds */ c*=mt<.5?d/vec3(0.512,0.724,0.701):mt<1.5?vec3(mix(1.,dot(d,vec3(.8333)),.9)):mix(vec3(1.),d*2.5,mt>3.?.8:.85); }
      else if(mt<6.5){ float a=atan(vLoc.x,vLoc.z-.06); c*=.6+.9*vnoise(vec2(a*34.,vLoc.y*5.)); }
      else if(mt<7.5) c*=.75+.5*vnoise(vLoc.xy*vec2(40.,26.))-.35*(1.-smoothstep(.004,.008,abs(vLoc.y-1.2)));
      diffuseColor.rgb=c; }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vMat<.5?.55:vMat>2.5&&vMat<6.5?.6:.88;')
    .replace('#include <emissivemap_fragment>', '{ float k=1.-clamp(dot(normalize(vViewPosition),normal),0.,1.); totalEmissiveRadiance+=diffuseColor.rgb*k*k*.10; }');
});

export class People {
  constructor(scene, fx) {
    this.fx = fx; this.N = WEAK ? 120 : 240; this.list = []; this.down = 0; this.fear = 0; this.scene = scene; const mat = material();
    this.sets = [[body('near'), 90], [body('mid'), this.N], [body('far'), this.N]].map(([g, n]) => { const at = k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }, a = { pose: at('aPose'), top: at('aTop'), leg: at('aLeg'), who: at('aWho') }, m = new THREE.InstancedMesh(g, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; scene.add(m); return { m, a, n }; });
    // a soft dark patch under each person and car near the camera
    this.blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; void main(){ float d=length(vU); gl_FragColor=vec4(0.,0.,0.,.55*smoothstep(1.,.1,d)); }' }), 420); this.blob.frustumCulled = false; this.blob.renderOrder = 2; this.blob.count = 0; scene.add(this.blob);
    this.o = new THREE.Object3D(); this.c = new THREE.Color();
  }
  clear() { this.list = []; this.down = 0; this.fear = 0; this.draw(V(0, 1e5, 0)); }
  make(x, z, ax, dir) {
    const c = s => { this.c.set(s); return [this.c.r, this.c.g, this.c.b]; }, fem = Math.random() < (CITY.india ? 0.42 : 0.5), IN = CITY.india ? CROWD.wear(fem, pick) : null;
    return { p: V(x, hill(x, z), z), v: V(), yaw: ax ? (dir > 0 ? 0 : Math.PI) : dir * Math.PI / 2, ax, dir, side: ax ? x : z, st: 'walk', t: 0, ph: Math.random() * 6, g: 1, arm: 0, limp: 0, hp: 100, slow: 1.05 + Math.random() * 0.55, h: (fem ? 0.93 : 1) * (0.95 + Math.random() * 0.1), top: [...c(IN ? IN[1] : pick(TOP)), (IN ? pick(CROWD.skin) : Math.random() * SKIN.length | 0) + (IN ? pick(CROWD.hair) : Math.random() * HAIR.length | 0) * 0.1 + 0.05], leg: [...c(IN ? IN[2] || IN[1] : pick(LEG)), fem && Math.random() < 0.75 ? 1 : 0], w: 0.9 + Math.random() * 0.24, bag: (IN ? 2 * IN[0] : 0) + (Math.random() < (IN?.[0] ? 0.05 : 0.22) ? 1 : 0), id: Math.random(), film: 0, q: new THREE.Quaternion(), wait: 0 };
  }
  /* A free spot on a pavement, `far` metres away or more unless the street is being filled for the first time. */
  spot(c, near, far) {
    if (ny) { for (let k = 0; k < 14; k++) { const a = Math.random() * 6.283, r = near + (far - near) * Math.sqrt(Math.random()), q = ny.walk.start(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r); if (!q || Math.hypot(q.x - c.x, q.z - c.z) < near * 0.9 || !dry(q.x, q.z) || inside(q.x, 1 + hill(q.x, q.z), q.z, 0.4)) continue; const o = this.make(q.x, q.z, 1, 1); o.id = q.id; o.way = q.way; ny.walk.aim(o); o.yaw = Math.atan2(o.goal.x - q.x, o.goal.z - q.z); return o; } return null; }
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * 6.283, r = near + (far - near) * Math.sqrt(Math.random()), ax = Math.random() < 0.5 ? 1 : 0, off = (Math.random() < 0.5 ? 11.3 : -11.3) + R() * 2.2, x0 = c.x + Math.cos(a) * r, z0 = c.z + Math.sin(a) * r, line = v => (Math.floor(v / P) + 0.5) * P + off, x = ax ? line(x0) : x0, z = ax ? z0 : line(z0);
      if (!street(x, z) || surface(x, z) !== 0 || surface(x + 14, z) !== 0 || surface(x, z + 14) !== 0 || surface(x, z + 45) !== 0 || inside(x, 1, z, 0.5)) continue; return this.make(x, z, ax, Math.random() < 0.5 ? 1 : -1);
    } return null;
  }
  scare(p, r, k = 1) { for (const o of this.list) if (o.st !== 'air' && o.st !== 'down') { const d = Math.hypot(o.p.x - p.x, o.p.z - p.z); if (d < r) { if (o.st !== 'flee' && Math.random() < 0.05) sfx.scream(o.p.distanceTo(this.cam)); const cower = o.st !== 'flee' && Math.random() < 0.16; o.st = cower ? 'cower' : 'flee'; o.t = (5 + Math.random() * 8) * k; o.from = p.clone(); o.film = 0; } } }
  /* first person a ray meets */
  ray(o, d, max, pad = 0) { let best = null; if (o.y > 90 && d.y > -0.05) return null; for (const x of this.list) { const y = x.st === 'down' ? 0.25 : 0.95, ox = x.p.x - o.x, oy = x.p.y + y - o.y, oz = x.p.z - o.z, t = ox * d.x + oy * d.y + oz * d.z; if (t < 0 || t > max || best && t > best.t) continue; const ex = ox - d.x * t, ey = oy - d.y * t, ez = oz - d.z * t; if (ex * ex + ez * ez < (0.34 + pad) ** 2 && Math.abs(ey) < (x.st === 'down' ? 0.35 : 0.85) + pad) best = { t, x }; } return best; }
  hurt(o, dmg, push) {
    const was = o.hp; o.hp -= dmg; o.film = 0; o.v.copy(push); o.v.y = Math.max(o.v.y, 1.6); o.st = 'air'; o.t = 0; o.spin = V(push.z, 0, -push.x).normalize().multiplyScalar(2 + Math.min(9, push.length() * 0.7)); o.q.setFromAxisAngle(UP, o.yaw); o.air = true; if (Math.random() < 0.5) sfx.scream(o.p.distanceTo(this.cam)); if (was > 0) this.onHurt?.(o, o.hp <= 0);
  }
  blast(p, rad, dmg, force = 14) { let n = 0; for (const o of this.list) { const d = V(o.p.x - p.x, o.p.y + 0.9 - p.y, o.p.z - p.z), L = d.length(); if (L < rad) { const k = 1 - L / rad; d.y += rad * 0.25; this.hurt(o, dmg * (0.35 + k), d.normalize().multiplyScalar(force * (0.35 + k))); n++; } } this.scare(p, rad * 5 + 25); return n; }

  update(dt, cam, me, fear) {
    this.cam = cam; const L = this.list, high = cam.y - Math.max(0, surface(cam.x, cam.z)) > 330; if (high && !L.length) return; const c = me.p, first = !L.length;
    if (!high) { let n = first ? this.N : 5; while (L.length < this.N && n-- > 0) { const o = this.spot(c, first ? 6 : 95, 175); if (o) L.push(o); } }
    const mv = me.v.length(), heroNear = me.p.y - hill(me.p.x, me.p.z) < 30; let panic = 0;
    for (let i = L.length; i--;) {
      const o = L[i], dx = c.x - o.p.x, dz = c.z - o.p.z, D = Math.hypot(dx, dz); o.t -= dt;
      if (D > 200 || high && D > 60 || (o.st === 'down' && o.hp <= 0 && o.t < -24 && D > 25)) { L.splice(i, 1); continue; }
      // the suit runs into someone
      if (D < 0.95 && Math.abs(me.p.y - 1 - o.p.y) < 1.8 && o.st !== 'air' && (mv > 5 || me.hero === 2 && me.ht < 0.1) && o.st !== 'down') { this.hurt(o, mv * 5, me.v.clone().multiplyScalar(0.6).add(V(R(), 2, R()))); continue; }
      let want = 0, yaw = o.yaw, run = 0, arm = 0, limp = 0;
      if (o.st === 'air') {
        o.v.y -= 9.81 * dt; o.p.addScaledVector(o.v, dt); const w = o.spin.length(); if (w > 0.01) o.q.premultiply(Q.setFromAxisAngle(A.copy(o.spin).divideScalar(w), w * dt)); limp = 1; const s = B.set(o.p.x, o.p.y + 0.35, o.p.z), n = collide(s, 0.33, N);
        if (n) { o.p.set(s.x, s.y - 0.35, s.z); const k = o.v.dot(n); if (k < 0) { o.v.addScaledVector(n, -1.25 * k); if (k < -11) o.hp += k * 3; } if (n.y > 0.5) { o.v.multiplyScalar(Math.exp(-7 * dt)); o.spin.multiplyScalar(Math.exp(-14 * dt)); A.set(0, 1, 0).applyQuaternion(o.q); if (o.v.lengthSq() < 1.2 && o.t < -0.5) { o.st = 'down'; o.t = 3.5 + Math.random() * 3; if (o.hp <= 0) { this.down++; o.t = 0; } A.y = 0; if (A.lengthSq() < 0.01) A.set(1, 0, 0); o.lie = Math.atan2(A.x, A.z); o.face = Math.random() < 0.5 ? 1 : -1; } } }
      } else if (o.st === 'down') {
        limp = o.hp > 0 && o.t < 1.2 ? clamp(o.t / 1.2) : 1; Q.setFromEuler(E.set(o.face * Math.PI / 2 * (o.hp > 0 ? clamp(o.t / 1.2 + 0.15) : 1), o.lie, 0, 'YXZ')); o.q.slerp(Q, damp(9, dt)); if (o.hp > 0 && o.t <= 0) { o.st = 'flee'; o.t = 14; o.from = c.clone(); o.hurt = true; o.yaw = o.lie; }
      } else {
        if (o.st === 'flee') {
          panic++; const f = o.from; run = o.hurt ? 1 : 2; want = o.hurt ? 1.3 : 3.6 + o.slow; yaw = Math.atan2(o.p.x - f.x, o.p.z - f.z) + Math.sin(o.id * 40 + o.t * 0.7) * 0.5; arm = o.id > 0.62 && !o.hurt ? 1 : 0; if (o.t <= 0) { o.st = 'back'; }
        } else if (o.st === 'cower') { arm = -1; if (o.t <= 0) o.st = 'flee', o.t = 6; panic++; }
        else if (o.st === 'back' && o.way) { ny.walk.join(o); o.st = 'walk'; run = 1; want = o.slow; }
        else if (o.st === 'back') { const line = v => Math.floor(v / P) * P + P / 2, lx = line(o.p.x), lz = line(o.p.z), ex = o.p.x - lx, ez = o.p.z - lz; o.ax = Math.abs(ex) < Math.abs(ez) ? 1 : 0; const t = 11.3 + (o.id - 0.5) * 2.2, k = o.ax ? ex : ez; o.side = (o.ax ? lx : lz) + (k < 0 ? -t : t); const gap = o.side - (o.ax ? o.p.x : o.p.z); run = 1; want = o.slow; yaw = o.ax ? Math.atan2(gap, 0.4 * o.dir) : Math.atan2(0.4 * o.dir, gap); if (Math.abs(gap) < 0.4) o.st = 'walk'; }
        else { // walking along the pavement; at a kerb, wait for the cars to be stopped, and at a corner sometimes turn
          if (o.way) { const g = o.goal, gx = g.x - o.p.x, gz = g.z - o.p.z; want = o.slow; run = 1; yaw = Math.atan2(gx, gz); if (gx * gx + gz * gz < 0.6) { ny.walk.next(o); o.hold = o.goal.cross; } if (o.hold) { if (LIGHT.go(o.goal.ax)) o.hold = false; else { want = 0; run = 0; } } }
          else {
          const s = o.ax ? o.p.z : o.p.x, cell = Math.floor(s / P) * P + P / 2, rel = (s - cell) * o.dir; want = o.slow; run = 1; yaw = o.ax ? (o.dir > 0 ? 0 : Math.PI) : o.dir * Math.PI / 2;
          if (rel > -9.9 && rel < -9.3 && LIGHT.go(o.ax ? 0 : 1)) { want = 0; run = 0; }
          if (rel > -11.6 && rel < -11 && o.turn !== cell) { o.turn = cell; if (Math.random() < 0.4) { const old = o.ax ? o.p.z : o.p.x; o.ax = 1 - o.ax; o.side = old; const lc = Math.floor((o.ax ? o.p.z : o.p.x) / P) * P + P / 2; o.dir = (o.ax ? o.p.z : o.p.x) > lc ? 1 : -1; } }
          const drift = o.side - (o.ax ? o.p.x : o.p.z); if (Math.abs(drift) > 0.05 && want) yaw += clamp(drift, -1, 1) * 0.5 * (o.ax ? o.dir : -o.dir);
          }
          if (heroNear && D < 26 && mv < 14) { if (o.look === undefined) o.look = Math.random(); if (o.look < 0.55) { want = 0; run = 0; yaw = Math.atan2(dx, dz); o.film = lerp(o.film, o.look < 0.3 ? 1 : 0, damp(5, dt)); if (o.look > 0.45) arm = 0.9; } } else { o.film *= Math.exp(-5 * dt); if (D > 40) o.look = undefined; }
          if (!dry(o.p.x + Math.sin(yaw) * 3, o.p.z + Math.cos(yaw) * 3)) { if (o.way) ny.walk.turn(o); else o.dir *= -1; }
        }
        let d = (yaw - o.yaw) % 6.283; if (d > Math.PI) d -= 6.283; if (d < -Math.PI) d += 6.283; o.yaw += d * damp(o.st === 'flee' ? 7 : 5, dt); o.sp = lerp(o.sp ?? want, want, damp(5, dt));
        if (o.sp > 0.02) { const nx = o.p.x + Math.sin(o.yaw) * o.sp * dt, nz = o.p.z + Math.cos(o.yaw) * o.sp * dt; B.set(nx, 0.9 + hill(nx, nz), nz); if (o.st === 'walk' && !o.near) { o.p.x = nx; o.p.z = nz; } else { collide(B, 0.38, N); o.p.x = B.x; o.p.z = B.z; } o.near = o.st !== 'walk'; if (o.st === 'flee' && !dry(o.p.x + Math.sin(o.yaw) * 2, o.p.z + Math.cos(o.yaw) * 2)) o.from.set(o.p.x + Math.sin(o.yaw) * 20, 0, o.p.z + Math.cos(o.yaw) * 20); }
        o.p.y = hill(o.p.x, o.p.z); if (o.st === 'flee' && inside(o.p.x, o.p.y + 0.9, o.p.z, 0.05)) o.st = 'back';
      }
      const g = o.sp > 0.1 && o.st !== 'air' && o.st !== 'down' ? run * clamp(o.sp / (run > 1 ? 3 : 0.9)) : 0; o.g = lerp(o.g, g, damp(8, dt)); o.ph += (o.sp || 0) * dt * 6.283 / (1.42 + 0.95 * clamp(o.g - 1)) / o.h; o.arm = lerp(o.arm, arm, damp(7, dt)); o.limp = lerp(o.limp, limp, damp(limp ? 9 : 4, dt));
    }
    this.fear = lerp(this.fear, clamp(panic / 45), damp(1.5, dt)); this.draw(cam, me);
  }
  draw(cam, me) {
    const n = [0, 0, 0], fw = me?.look, o = this.o; let b = 0; const top = Math.min(1, 1);
    for (const x of this.list) {
      const d = x.p.distanceTo(cam), k = d < 34 && n[0] < 90 ? 0 : d < 85 ? 1 : 2; if (fw && d > 25 && (x.p.x - cam.x) * fw.x + (x.p.y - cam.y) * fw.y + (x.p.z - cam.z) * fw.z < 0.3 * d) continue; const s = this.sets[k], i = n[k]++; if (i >= s.n) { n[k]--; continue; }
      const lying = x.st === 'air' || x.st === 'down'; o.position.copy(x.p); if (lying) { A.set(0, 0.95, 0).applyQuaternion(x.q); o.position.y += (x.st === 'air' ? 0.55 : 0.16); o.position.addScaledVector(A, -1); if (x.st === 'down' && x.hp > 0) o.position.y = lerp(o.position.y, hill(x.p.x, x.p.z), clamp(1 - x.t / 1.2)); o.quaternion.copy(x.q); } else o.rotation.set(0, x.yaw, 0);
      o.scale.setScalar(x.h * top); o.updateMatrix(); o.matrix.toArray(s.m.instanceMatrix.array, i * 16);
      const z = i * 4, { pose, top: t, leg, who } = s.a; pose.array[z] = x.ph % 6283.185; pose.array[z + 1] = x.g; pose.array[z + 2] = x.arm; pose.array[z + 3] = x.limp; t.array.set(x.top, z); leg.array.set(x.leg, z); who.array[z] = x.id; who.array[z + 1] = x.w; who.array[z + 2] = x.bag; who.array[z + 3] = x.film;
      if (d < 90 && b < 300 && !(x.st === 'air' && x.p.y - hill(x.p.x, x.p.z) > 2)) { o.position.set(x.p.x, 0.03 + hill(x.p.x, x.p.z), x.p.z); lie(o.quaternion, x.p.x, x.p.z, lying ? x.lie || 0 : x.yaw); o.scale.set(lying ? 0.55 : 0.42, 1, lying ? 1.05 : 0.42); o.updateMatrix(); this.blob.setMatrixAt(b++, o.matrix); }
    }
    this.sets.forEach((s, k) => { s.m.count = n[k]; if (n[k]) { s.m.instanceMatrix.needsUpdate = true; for (const q in s.a) s.a[q].needsUpdate = true; } }); this.b = b;
  }
  shade(x, z, yaw, w, l) { if (this.b >= 420) return; const o = this.o; o.position.set(x, 0.035 + hill(x, z), z); lie(o.quaternion, x, z, yaw); o.scale.set(w, 1, l); o.updateMatrix(); this.blob.setMatrixAt(this.b++, o.matrix); }
  done() { this.blob.count = this.b || 0; this.blob.instanceMatrix.needsUpdate = true; }
}
const Q = new THREE.Quaternion(), A = V(), B = V(), N = V(), E = new THREE.Euler();
/* For other parts that need a crowd of their own. */
export const crowdBody = () => body('mid'), crowdMaterial = people => people.sets[0].m.material;
