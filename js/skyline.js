/* The town seen from above as a small picture: one dot for every 8 m, holding how high the roofs stand there (2 m to a step). Two things
   read it, both without drawing anything again: how much open sky a spot sees between its neighbours, and what a pane of glass mirrors. */
import * as THREE from 'three';
import { U } from './sky.js';

const DOT = 8, STEP = 2;
export class Skyline {
  /* boxes: every solid block of the town, as city.js keeps them. */
  constructor(boxes, r) {
    this.boxes = boxes; this.r = r; const w = this.w = Math.ceil((r.x1 - r.x0) / DOT), h = this.h = Math.ceil((r.z1 - r.z0) / DOT);
    this.a = new Uint8Array(w * h); const t = this.t = new THREE.DataTexture(this.a, w, h, THREE.RedFormat); t.unpackAlignment = 1; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    U.uTops.value = t; U.uTopsK.value.set(r.x0, r.z0, 1 / (w * DOT), 1 / (h * DOT)); this.draw();
  }
  draw() {
    const { a, w, h, r } = this; a.fill(0);
    for (const b of this.boxes()) {
      if (b.y0 > 14 && b.y1 - b.y0 < 12 || !(b.y1 > 3) || b.y1 > 1500) continue; const v = Math.min(255, Math.round(b.y1 / STEP));
      const i0 = Math.max(0, Math.round((b.x0 - r.x0) / DOT)), i1 = Math.min(w - 1, Math.round((b.x1 - r.x0) / DOT) - 1), j0 = Math.max(0, Math.round((b.z0 - r.z0) / DOT)), j1 = Math.min(h - 1, Math.round((b.z1 - r.z0) / DOT) - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * w + i; if (a[k] < v && (!b.poly || within(b.poly, r.x0 + (i + 0.5) * DOT, r.z0 + (j + 0.5) * DOT))) a[k] = v; }
    }
    this.t.needsUpdate = true;
  }
}
function within(p, x, z) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }

export const GLSL_TOPS = /* glsl */`
uniform sampler2D uTops; uniform vec4 uTopsK; uniform float uGlassK;
float topAt(vec2 p,float lod){ return textureLod(uTops,(p-uTopsK.xy)*uTopsK.zw,lod).r*510.; }
/* How much of the sky is open here: 1 on a free roof, about a third at the foot of a narrow street. */
float openSky(vec3 w,vec3 n){ vec2 o=n.xz; float a=max(topAt(w.xz+o*18.,1.6)-w.y,0.)/30., b=max(topAt(w.xz+o*46.,3.)-w.y,0.)/64.; return .22+.78/(1.+a*.62+b*.85); }
/* What a ray from a pane meets: rgb the light of the houses over there, a how surely something is met. */
vec4 townSeen(vec3 p,vec3 d,float night){
  float l=max(length(d.xz),.02), t=7./l, h=0., was=0.; vec3 q=p; float hit=0.;
  for(int i=0;i<14;i++){ q=p+d*t; if(q.y>420.) break; if(q.y<0.){ hit=1.; break; } h=topAt(q.xz,.0); if(h>q.y&&i>0){ hit=1.; break; } was=t; t*=1.28; }
  if(hit<.5) return vec4(0.);
  float a=was, b=t; for(int i=0;i<5;i++){ float m=(a+b)*.5; q=p+d*m; if(q.y<0.||topAt(q.xz,0.)>q.y) b=m; else a=m; } q=p+d*b; h=topAt(q.xz,0.);
  if(q.y<.6) return vec4(uHorizon*.16+uSunCol*.06,1.);
  float ex=topAt(q.xz+vec2(7.,0.),0.)-topAt(q.xz-vec2(7.,0.),0.), ez=topAt(q.xz+vec2(0.,7.),0.)-topAt(q.xz-vec2(0.,7.),0.); // which way the wall over there looks
  float edge=smoothstep(-1.,9.,max(h,topAt(q.xz+d.xz/l*7.,.6))-q.y); // the roof line fades over a few metres, so the 8 m dots do not show as steps
  vec2 c=floor(q.xz/26.); float s=h21(c), s2=h21(c+3.7); vec3 n=abs(ex)>abs(ez)?vec3(-sign(d.x),0.,0.):vec3(0.,0.,-sign(d.z));
  vec3 wall=s<.35?vec3(.14,.18,.21):s<.6?vec3(.36,.29,.23):s<.8?vec3(.42,.40,.37):vec3(.30,.19,.14);
  vec2 g=vec2(abs(n.x)>.5?q.z:q.x,q.y)/vec2(3.4+2.*s2,3.8), f=abs(fract(g)-.5); float px=max(fwidth(g.x),fwidth(g.y)), k=1.-smoothstep(.35,1.1,px), w=mix(.36,smoothstep(.36,.28,f.x)*smoothstep(.34,.26,f.y),k);
  wall=mix(wall,vec3(.05,.07,.09),w*.5); float sun=max(dot(n,uSunDir),0.)*smoothstep(-20.,60.,q.y-h*.35);
  vec3 lit=wall*(uHorizon*(.44+.40*clamp(q.y/max(h,1.),0.,1.))+uSunCol*sun*.95); lit+=vec3(1.,.72,.42)*w*night*.55*step(.72,h21(floor(g)+c));
  return vec4(lit,edge); }
`;
