import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U } from './sky.js';

/* Everything that happens to the picture after the 3D scene is drawn. Glow, contact shadows and sun shafts are
   worked out in small pictures, and one last pass puts them together, sets the colours and smooths the edges. */
const QUAD = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', HALF = THREE.HalfFloatType;
const pass = (uniforms, fragmentShader, extra) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD, fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, depthTest: false, depthWrite: false, ...extra }));
const target = () => new THREE.WebGLRenderTarget(4, 4, { type: HALF, depthBuffer: false });
const tex = () => ({ value: null }), v2 = () => ({ value: new THREE.Vector2() });

export class Post {
  constructor(renderer) {
    this.r = renderer; this.ao = true;
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: HALF, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.aoA = target(); this.aoB = target(); this.glow = [0, 1, 2, 3, 4].map(target);
    /* Contact shadows (red), sun shafts (green) and distance (blue), at half size. */
    this.aoPass = pass({ tDepth: { value: this.scene.depthTexture }, uP: { value: new THREE.Vector4() }, uC: v2(), uNF: v2(), uSun: { value: new THREE.Vector3() }, uPx: v2() }, `
      uniform sampler2D tDepth; uniform vec4 uP; uniform vec2 uC,uNF,uPx; uniform vec3 uSun;
      /* Distances are read by whole pixel numbers. Reading them by position lands exactly between two pixels at half size, where rounding
         picks one or the other by chance and draws lines across the picture. */
      vec3 at(ivec2 i){ i=clamp(i,ivec2(0),textureSize(tDepth,0)-1); vec2 u=(vec2(i)+.5)*uPx; float d=texelFetch(tDepth,i,0).r, z=uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); return vec3((u*uP.xy+uP.zw)*z,-z); }
      void main(){ ivec2 t=ivec2(gl_FragCoord.xy)&3; float n=(float((t.x*5+t.y*11)&15)+.5)/16., ao=1., g=0.; ivec2 c=clamp(ivec2(floor(vUv/uPx-.25)),ivec2(1),textureSize(tDepth,0)-2); vec3 p=at(c); float z=-p.z;
        if(z<1800.){ vec3 r=at(c+ivec2(1,0))-p,l=p-at(c-ivec2(1,0)),u=at(c+ivec2(0,1))-p,b=p-at(c-ivec2(0,1));
          vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(b.z)?u:b)); float R=clamp(z*.05,.28,14.), s=0.; vec2 scl=uC*R/z/uPx;
          for(int i=0;i<7;i++){ float a=(float(i)+n)*2.399963, k=sqrt((float(i)+n)/7.); vec3 v=at(c+ivec2(round(vec2(cos(a),sin(a))*k*scl)))-p; float q=dot(v,v); s+=max(0.,dot(v,N)-.02*R)/(q+.02*R*R)*R*smoothstep(R*R*2.2,0.,q); }
          ao=mix(clamp(1.-s*.18,0.,1.),1.,smoothstep(500.,1800.,z)); }
        if(uSun.z>0.){ vec2 e=(uSun.xy-vUv)*vec2(1.6,1.); float k=uSun.z*exp(-3.2*dot(e,e)); if(k>.01){ vec2 dl=(uSun.xy-vUv)*.8; for(int i=0;i<8;i++) g+=step(1.,texelFetch(tDepth,clamp(ivec2((vUv+dl*(float(i)+n)/8.)/uPx),ivec2(0),textureSize(tDepth,0)-1),0).r); g*=k/8.; } }
        gl_FragColor=vec4(ao,g,min(z,9000.),1.); }`);
    this.aoBlur = pass({ t: tex(), uD: v2() }, `uniform sampler2D t; uniform vec2 uD; void main(){ float z=texture2D(t,vUv).b, w=0.; vec2 s=vec2(0.);
      for(int i=0;i<4;i++){ vec3 q=texture2D(t,vUv+uD*(float(i)-1.5)).rgb; float k=exp(-abs(q.b-z)/(z*.02+.05))+1e-3; s+=q.rg*k; w+=k; } gl_FragColor=vec4(s/w,z,1.); }`);
    const SAFE = 'vec3 S(vec2 u){ vec3 c=texture2D(t,u).rgb; if(!(c.r>=0.&&c.g>=0.&&c.b>=0.)) c=vec3(0.); return min(c,vec3(9.)); }'; // nothing broken or blinding may reach the glow
    this.bright = pass({ t: { value: this.scene.texture }, uPx: v2() }, `uniform sampler2D t; uniform vec2 uPx; ${SAFE} vec3 B(vec2 o){ vec3 c=S(vUv+o*uPx); float l=dot(c,vec3(.2126,.7152,.0722)); return c*smoothstep(1.15,1.7,l); }
      void main(){ gl_FragColor=vec4((B(vec2(-1.,-1.))+B(vec2(1.,-1.))+B(vec2(-1.,1.))+B(vec2(1.,1.)))*.25,1.); }`);
    this.down = pass({ t: tex(), uPx: v2() }, `uniform sampler2D t; uniform vec2 uPx; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; for(int i=0;i<4;i++) c+=texture2D(t,vUv+vec2(i<2?-1.:1.,(i&1)==0?-1.:1.)*uPx).rgb; gl_FragColor=vec4(c/8.,1.); }`);
    this.up = pass({ t: tex(), uPx: v2(), uK: { value: 1 } }, `uniform sampler2D t; uniform vec2 uPx; uniform float uK; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 s=vec2(i<2?-1.:1.,(i&1)==0?-1.:1.); c+=texture2D(t,vUv+s*uPx).rgb*2.+texture2D(t,vUv+(i<2?vec2(s.y,0.):vec2(0.,s.y))*uPx*2.).rgb; } gl_FragColor=vec4(c/12.*uK,1.); }`, { blending: THREE.AdditiveBlending, transparent: true });
    this.final = pass({ t: { value: this.scene.texture }, tGlow: { value: this.glow[0].texture }, tAO: { value: this.aoB.texture }, uPx: v2(), uOn: { value: 1 }, uEdge: { value: 1 }, uRay: { value: 0.5 }, uBlur: { value: 0 }, uWarp: { value: 0 }, uHurt: { value: 0 }, uWave: { value: new THREE.Vector4() }, uCrack: { value: 0 }, uSharp: { value: 0 }, uTime: U.uTime, uSunCol: U.uSunCol }, `
      uniform vec4 uWave; uniform float uCrack,uSharp; uniform sampler2D t,tGlow,tAO; uniform vec2 uPx; uniform vec3 uSunCol; uniform float uOn,uEdge,uRay,uBlur,uWarp,uHurt,uTime; ${SAFE}
      float L(vec3 c){ float l=dot(c,vec3(.3,.6,.1)); return sqrt(l/(1.+l)); }
      /* A pressure wave bends the picture: uWave is its middle, radius and strength, uCrack breaks the air inside it into splinters for a moment. */
      vec2 h2(vec2 p){ p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
      vec2 bend(out float lit){ lit=0.; if(uWave.w<=0.) return vUv; float asp=uPx.y/uPx.x; vec2 q=(vUv-uWave.xy)*vec2(asp,1.), dir=q/(length(q)+1e-4); float l=length(q), wd=.022+.075*uWave.z, e=(l-uWave.z)/wd, k=exp(-e*e);
        vec2 s=dir*(-e*k*2.1+.35*k)*wd*uWave.w; lit=uWave.w*(k*k*.35*max(0.,.6-e)-.28*exp(-(e+1.3)*(e+1.3)*1.6)+.5*exp(-(e-.5)*(e-.5)*26.));
        if(uCrack>.01&&l<uWave.z+.05){ float a=atan(q.y,q.x); vec2 g=vec2(a*2.2282+(vUv.y-.5)*0.,log(l+.03)*1.25+.35*sin(a*5.)), ip=floor(g); float d1=9., d2=9.; vec2 id=vec2(0.); for(int i=0;i<9;i++){ vec2 c=ip+vec2(float(i%3)-1.,float(i/3)-1.); vec2 w=vec2(mod(c.x,14.),c.y), z=c+.15+.7*h2(w)-g; float m=dot(z,z); if(m<d1){ d2=d1; d1=m; id=w; } else if(m<d2) d2=m; }
          float in1=smoothstep(uWave.z+.05,uWave.z-.05,l)*smoothstep(.03,.12,l)*exp(-l*1.7), edge=sqrt(d2)-sqrt(d1), px=fwidth(g.y)*1.5; vec2 hh=h2(id+3.); s+=(hh-.5)*.11*uCrack*in1; float fr=smoothstep(uWave.z-.45,uWave.z,l); lit+=((1.-smoothstep(.004,.01+px,edge))*.4*fr*hh.x+(hh.y-.5)*.22*fr)*uCrack*in1; }
        return vUv+s*vec2(1./asp,1.); }
      void main(){ float lit; vec2 u=bend(lit), d=u-.5; float r=dot(d,d), o=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.2)))*43758.5); vec3 c=S(u); if(uWave.w>.02){ vec2 k=(u-vUv)*.16; c.r=S(u+k).r; c.b=S(u-k).b; }
        if(uBlur*r>.012){ vec3 b=vec3(0.); for(int i=0;i<6;i++){ float q=(float(i)+o)/6.; b+=S(u-d*q*uBlur*r*.55)*(1.+uWarp*vec3(q-.5,0.,.5-q)*1.5); } c=b/6.; }
        else if(uEdge>.5&&uWave.w<=0.){ float m=L(c), a=L(S(vUv+vec2(-.5,-.5)*uPx)), b=L(S(vUv+vec2(.5,-.5)*uPx)), e=L(S(vUv+vec2(-.5,.5)*uPx)), f=L(S(vUv+vec2(.5,.5)*uPx)); float lo=min(m,min(min(a,b),min(e,f))), hi=max(m,max(max(a,b),max(e,f)));
          if(hi-lo>max(.025,hi*.09)){ vec2 g=vec2(-((a+b)-(e+f)),(a+e)-(b+f)); g=clamp(g/(min(abs(g.x),abs(g.y))+max((a+b+e+f)*.03,.008)),-8.,8.)*uPx;
            vec3 p=.5*(S(vUv+g*(-1./6.))+S(vUv+g*(1./6.))), q=p*.5+.25*(S(vUv-g*.5)+S(vUv+g*.5)); float k=L(q); c=k<lo||k>hi?p:q; }
          c*=1.+uSharp*clamp((m-(a+b+e+f)*.25)/max(m,.06),-.3,.3)*(hi-lo>.25?.4:1.); } // phones: small detail stands out against its surroundings
        c+=(c*1.1+vec3(.05,.06,.07))*lit; c+=vec3(.10,.17,.25)*uWarp*exp(-r*26.);
        if(uOn>.5){ vec2 s=texture2D(tAO,vUv).rg; c*=mix(s.r,1.,smoothstep(1.,3.,dot(c,vec3(.3,.6,.1)))); c+=uSunCol*s.g*uRay; }
        c+=texture2D(tGlow,vUv).rgb*.42; gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        c=gl_FragColor.rgb*(1.-r*.55); c=mix(c,vec3(.75,.06,.10),uHurt*smoothstep(.12,.5,r)*.7); c+=(fract(o+uTime*7.13)-.5)*.007; gl_FragColor=vec4(c,1.); }`);
    this.u = this.final.material.uniforms;
  }

  size(W, H, samples, ao) {
    const s = this.scene, h = x => Math.max(1, x >> 1); if (s.samples !== samples) { s.samples = samples; s.dispose(); } s.setSize(W, H); this.ao = ao;
    this.aoA.setSize(h(W), h(H)); this.aoB.setSize(h(W), h(H)); this.glow.forEach((g, i) => g.setSize(Math.max(1, W >> (i + 2)), Math.max(1, H >> (i + 2))));
    this.aoPass.material.uniforms.uPx.value.set(1 / W, 1 / H); this.bright.material.uniforms.uPx.value.set(1 / W, 1 / H); this.u.uPx.value.set(1 / W, 1 / H); this.u.uOn.value = ao ? 1 : 0; this.u.uEdge.value = samples ? 0 : 1;
  }

  /* `sun` is where the sun stands in the picture: x, y, and how much it is in view. */
  render(camera, sun) {
    const r = this.r, go = (p, to) => { r.setRenderTarget(to); p.render(r); };
    if (this.ao) {
      const a = this.aoPass.material.uniforms, e = camera.projectionMatrix.elements; a.uP.value.set(2 / e[0], 2 / e[5], (e[8] - 1) / e[0], (e[9] - 1) / e[5]); a.uC.value.set(e[0] / 2, e[5] / 2); a.uNF.value.set(camera.near, camera.far); a.uSun.value.copy(sun); this.u.uRay.value = 0.16 + U.uGlow.value * 0.4;
      go(this.aoPass, this.aoA); const b = this.aoBlur.material.uniforms; b.t.value = this.aoA.texture; b.uD.value.set(1 / this.aoA.width, 0); go(this.aoBlur, this.aoB); b.t.value = this.aoB.texture; b.uD.value.set(0, 1 / this.aoA.height); go(this.aoBlur, this.aoA); this.u.tAO.value = this.aoA.texture;
    }
    const G = this.glow, d = this.down.material.uniforms, u = this.up.material.uniforms; go(this.bright, G[0]);
    for (let i = 1; i < G.length; i++) { d.t.value = G[i - 1].texture; d.uPx.value.set(1 / G[i - 1].width, 1 / G[i - 1].height); go(this.down, G[i]); }
    const auto = r.autoClear; r.autoClear = false; for (let i = G.length - 1; i > 0; i--) { u.t.value = G[i].texture; u.uPx.value.set(0.5 / G[i].width, 0.5 / G[i].height); u.uK.value = 0.9; go(this.up, G[i - 1]); } r.autoClear = auto;
    go(this.final, null);
  }
}
