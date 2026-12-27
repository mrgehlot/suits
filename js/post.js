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
    /* Drops on the glass: how they bend the picture (red, green) and catch light (blue). Small, because drops are soft. */
    this.tDrop = target(); this.dropPass = pass({ uK: { value: 0 }, uS: { value: 0 }, uAsp: { value: 1.6 }, uTime: U.uTime }, `uniform float uK,uS,uAsp,uTime;
      float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      /* Still drops that sit, swell and dry. */
      float still(vec2 u,float n){ u*=n; vec2 c=floor(u); float h=h1(c), g=h1(c+7.7), f=fract(uTime*(.05+.07*g)+h); vec2 o=fract(u)-.5-(vec2(h,g)-.5)*.6; o.y*=.86; float r=(.10+.20*fract(h*31.7))*smoothstep(0.,.06,f)*smoothstep(1.,.75,f); return step(fract(h*71.3),uK)*(1.-smoothstep(r*.1,r*1.15,length(o)))*r*3.; }
      /* Drops that gather, let go and run, leaving beads behind. In flight they run outwards instead of down. */
      float run(vec2 u,float t){ vec2 g=vec2(9.,1.6); float col=floor(u.x*g.x), h=h1(vec2(col,3.3)); u.y+=t*(.10+.12*h)+h*5.; vec2 q=vec2(u.x*g.x,u.y*g.y), c=floor(q); float r=h1(c+1.7), T=fract(t*(.16+.12*r)+r*9.); if(fract(r*17.7)>uK*.85) return 0.;
        float y=smoothstep(0.,.75,T)*.0+.5+.34*sin(6.283*T+.55*sin(6.283*T)), x=.5+(r-.5)*.5+.10*sin(q.y*9.+r*20.); vec2 d=(fract(q)-vec2(x,y))/g; float body=smoothstep(.026,.006,length(d*vec2(1.,.8))), ab=fract(q.y)-y; float tr=smoothstep(0.,.03,ab)*smoothstep(.62,.05,ab)*smoothstep(.011,.002,abs(d.x)); float bead=fract(q.y*7.)-.5; float be=smoothstep(.013,.004,length(vec2(d.x,bead/7./g.y)))*step(0.,ab)*smoothstep(.7,.1,ab);
        return body+tr*.18+be*.45; }
      float wet(vec2 v){ vec2 p=(v-.5)*vec2(uAsp,1.); float l=length(p), H=0.;
        if(uS<.99) H+=(still(p+3.,7.)+still(p+9.,15.)*.55+run(p,uTime))*(1.-uS);
        if(uS>.01){ float a=atan(p.y,p.x)/6.2832; vec2 q=vec2(a*2.67+.5,-log(l+.05)*.55); H+=(run(q,uTime*4.5)*smoothstep(.10,.34,l)+still(p+3.,15.)*.4)*uS; }
        return H; }
      void main(){ float e=.0035, a=wet(vUv), b=wet(vUv+vec2(e/uAsp,0.)), c=wet(vUv+vec2(0.,e)); vec2 n=vec2(b-a,c-a); gl_FragColor=vec4(clamp(n*.13,-.06,.06),clamp(dot(n,vec2(-.5,.85))*.45,-.14,.5)*smoothstep(0.,.2,a),1.); }`);
    const SAFE = 'vec3 S(vec2 u){ vec3 c=texture2D(t,u).rgb; if(!(c.r>=0.&&c.g>=0.&&c.b>=0.)) c=vec3(0.); return min(c,vec3(9.)); }'; // nothing broken or blinding may reach the glow
    this.bright = pass({ t: { value: this.scene.texture }, uPx: v2() }, `uniform sampler2D t; uniform vec2 uPx; ${SAFE} vec3 B(vec2 o){ vec3 c=S(vUv+o*uPx); float l=dot(c,vec3(.2126,.7152,.0722)); return c*smoothstep(1.15,1.7,l); }
      void main(){ gl_FragColor=vec4((B(vec2(-1.,-1.))+B(vec2(1.,-1.))+B(vec2(-1.,1.))+B(vec2(1.,1.)))*.25,1.); }`);
    this.down = pass({ t: tex(), uPx: v2() }, `uniform sampler2D t; uniform vec2 uPx; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; for(int i=0;i<4;i++) c+=texture2D(t,vUv+vec2(i<2?-1.:1.,(i&1)==0?-1.:1.)*uPx).rgb; gl_FragColor=vec4(c/8.,1.); }`);
    this.up = pass({ t: tex(), uPx: v2(), uK: { value: 1 } }, `uniform sampler2D t; uniform vec2 uPx; uniform float uK; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 s=vec2(i<2?-1.:1.,(i&1)==0?-1.:1.); c+=texture2D(t,vUv+s*uPx).rgb*2.+texture2D(t,vUv+(i<2?vec2(s.y,0.):vec2(0.,s.y))*uPx*2.).rgb; } gl_FragColor=vec4(c/12.*uK,1.); }`, { blending: THREE.AdditiveBlending, transparent: true });
    this.final = pass({ t: { value: this.scene.texture }, tGlow: { value: this.glow[0].texture }, tAO: { value: this.aoB.texture }, tDrop: { value: this.tDrop.texture }, uDrop: { value: 0 }, uPx: v2(), uOn: { value: 1 }, uEdge: { value: 1 }, uRay: { value: 0.5 }, uBlur: { value: 0 }, uWarp: { value: 0 }, uHurt: { value: 0 }, uWave: { value: new THREE.Vector4() }, uSharp: { value: 0 }, uTen: { value: 0 }, uTime: U.uTime, uSunCol: U.uSunCol }, `
      uniform vec4 uWave; uniform float uSharp,uDrop; uniform sampler2D t,tGlow,tAO,tDrop; uniform vec2 uPx; uniform vec3 uSunCol; uniform float uOn,uEdge,uRay,uBlur,uWarp,uHurt,uTime,uTen; vec3 S(vec2 u){ vec3 c=texture2D(t,u).rgb; if(uTen>.5){ c*=c; return min(c/max(1.-max(c.r,max(c.g,c.b)),.02),vec3(9.)); } if(!(c.r>=0.&&c.g>=0.&&c.b>=0.)) c=vec3(0.); return min(c,vec3(9.)); }
      float L(vec3 c){ float l=dot(c,vec3(.3,.6,.1)); return sqrt(l/(1.+l)); }
      /* A pressure wave bends the picture: uWave is its middle, radius and strength. Clear air has no colour of its own, so the wave shows
         only as a shift of what is behind it: sudden at its front, easing off behind, with the faintest light and shade. */
      vec2 bend(out float lit){ lit=0.; if(uWave.w<=0.) return vUv; float asp=uPx.y/uPx.x; vec2 q=(vUv-uWave.xy)*vec2(asp,1.), dir=q/(length(q)+1e-4); float l=length(q), wd=.030+.10*uWave.z, e=(uWave.z-l)/wd;
        float k=smoothstep(-.10,.06,e)*exp(-max(e,0.)*2.2)-.35*exp(-(e-1.5)*(e-1.5)*3.); lit=k*uWave.w*.05; vec2 s=dir*k*wd*.42*uWave.w; return vUv-s/vec2(asp,1.); }
      void main(){ float lit; vec2 u=bend(lit); vec3 dr=vec3(0.); if(uDrop>.5){ dr=texture2D(tDrop,vUv).rgb; u=clamp(u+dr.rg,0.,1.); } vec2 d=u-.5; float r=dot(d,d), o=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.2)))*43758.5); vec3 c=S(u); if(uWave.w>.02){ vec2 k=(u-vUv)*.16; c.r=S(u+k).r; c.b=S(u-k).b; }
        if(uBlur*r>.012){ vec3 b=vec3(0.); for(int i=0;i<6;i++){ float q=(float(i)+o)/6.; b+=S(u-d*q*uBlur*r*.55)*(1.+uWarp*vec3(q-.5,0.,.5-q)*1.5); } c=b/6.; }
        else if(uEdge>.5&&uWave.w<=0.&&dot(dr.rg,dr.rg)<1e-7){ float m=L(c), a=L(S(vUv+vec2(-.5,-.5)*uPx)), b=L(S(vUv+vec2(.5,-.5)*uPx)), e=L(S(vUv+vec2(-.5,.5)*uPx)), f=L(S(vUv+vec2(.5,.5)*uPx)); float lo=min(m,min(min(a,b),min(e,f))), hi=max(m,max(max(a,b),max(e,f)));
          if(hi-lo>max(.025,hi*.09)){ vec2 g=vec2(-((a+b)-(e+f)),(a+e)-(b+f)); g=clamp(g/(min(abs(g.x),abs(g.y))+max((a+b+e+f)*.03,.008)),-8.,8.)*uPx;
            vec3 p=.5*(S(vUv+g*(-1./6.))+S(vUv+g*(1./6.))), q=p*.5+.25*(S(vUv-g*.5)+S(vUv+g*.5)); float k=L(q); c=k<lo||k>hi?p:q; }
          c*=1.+uSharp*clamp((m-(a+b+e+f)*.25)/max(m,.06),-.3,.3)*(hi-lo>.25?.4:1.); } // phones: small detail stands out against its surroundings
        else if(uTen>.5&&uWave.w<=0.&&dot(dr.rg,dr.rg)<1e-7){ vec3 m=texture2D(t,vUv).rgb, a=texture2D(t,vUv+vec2(0.,uPx.y)).rgb, b=texture2D(t,vUv-vec2(0.,uPx.y)).rgb, e=texture2D(t,vUv+vec2(uPx.x,0.)).rgb, f=texture2D(t,vUv-vec2(uPx.x,0.)).rgb; vec3 lo=min(m,min(min(a,b),min(e,f))), hi=max(m,max(max(a,b),max(e,f)));
          vec3 am=sqrt(clamp(min(lo,1.-hi)/max(hi,1e-3),0.,1.)); float w_=-am.g*(.09+.09*uSharp); m=clamp((m+(a+b+e+f)*w_)/(1.+4.*w_),lo*.9,min(hi*1.08,vec3(.995))); m*=m; c=min(m/max(1.-max(m.r,max(m.g,m.b)),.02),vec3(9.)); } // sharpen what the frames built up, without halos
        c+=(c*1.1+vec3(.02))*dr.b; c+=(c*1.1+vec3(.05,.06,.07))*lit; c+=vec3(.10,.17,.25)*uWarp*exp(-r*26.);
        if(uOn>.5){ vec2 s=texture2D(tAO,vUv).rg; c*=mix(s.r,1.,smoothstep(1.,3.,dot(c,vec3(.3,.6,.1)))); c+=uSunCol*s.g*uRay; }
        c+=texture2D(tGlow,vUv).rgb*.42; gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        c=gl_FragColor.rgb*(1.-r*.30); c=max(mix(vec3(dot(c,vec3(.25,.65,.10))),c,1.16),0.); c=mix(c,c*c*(3.-2.*c),.32); /* a little more colour and contrast, like a graded film */ c=mix(c,vec3(.75,.06,.10),uHurt*smoothstep(.12,.5,r)*.7); c+=(fract(o+uTime*7.13)-.5)*.007; gl_FragColor=vec4(c,1.); }`);
    this.u = this.final.material.uniforms;
    /* Each frame is drawn a little shifted, by less than a dot, and laid over the last one, which is moved along with the view first. So a
       smaller drawing grows into a full, sharp picture, and edges stand still. What does not fit the new frame (something moved or came
       into view) is pulled to the colours around it. */
    const TEN = 'UNSIGNED_INT_2_10_10_10_REV', past = () => { const t = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: TEN, internalFormat: 'RGB10_A2' }); t.texture.generateMipmaps = false; return t; };
    this.past = [past(), past()]; this.taa = false; this.live = false; this.n = 0; this.cam = null; this.eye = new THREE.Vector3(); this.m = new THREE.Matrix4(); this.m2 = new THREE.Matrix4(); this.j = new THREE.Vector2(); this.fresh = true; this.move = new THREE.Vector3();
    this.blend = pass({ tC: { value: this.scene.texture }, tD: { value: this.scene.depthTexture }, tH: tex(), uIn: v2(), uOut: v2(), uJ: v2(), uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uGo: { value: new THREE.Vector3() }, uWith: { value: new THREE.Vector3() }, uClose: { value: 0 }, uKeep: { value: 0 }, uSeed: { value: 0 } }, `
      uniform sampler2D tC,tH; uniform highp sampler2D tD; uniform vec2 uIn,uOut,uJ; uniform highp mat4 uInv,uPrev; uniform vec3 uGo,uWith; uniform float uClose,uKeep,uSeed;
      vec3 T(vec3 c){ if(!(c.r>=0.&&c.g>=0.&&c.b>=0.)) c=vec3(0.); c=min(c,vec3(60.)); return sqrt(c/(1.+max(c.r,max(c.g,c.b)))); }
      void main(){ vec2 pos=vUv*uIn+uJ; ivec2 I=ivec2(floor(pos)), top=ivec2(uIn)-1; vec3 sum=vec3(0.), a=vec3(0.), b=vec3(0.), lo=vec3(9.), hi=vec3(0.); float w=0., best=0., z=1., go=0.; vec2 sc=uOut/uIn;
        for(int j=0;j<5;j++){ int x=j==1?-1:j==2?1:0, y=j==3?-1:j==4?1:0; ivec2 i=clamp(I+ivec2(x,y),ivec2(0),top); vec4 s=texelFetch(tC,i,0); vec3 c=T(s.rgb); if(s.a<.5||s.a>1.02) go=1.; vec2 d=(vec2(I+ivec2(x,y))+.5-pos)*mix(1.,sc.x,.55); float k=exp(-2.1*dot(d,d)); sum+=c*k; w+=k; best=max(best,k); a+=c; b+=c*c; lo=min(lo,c); hi=max(hi,c); z=min(z,texelFetch(tD,i,0).r); }
        vec3 now=sum/w; a/=5.; vec3 dev=sqrt(max(b/5.-a*a,0.));
        vec4 r=uInv*vec4(vUv*2.-1.,z*2.-1.,1.); vec3 rel=r.xyz/r.w; vec3 was=rel+uGo; if(length(rel)<uClose) was-=uWith; // the suit flies along with the camera
        vec4 q=uPrev*vec4(was,1.); vec2 u=q.xy/q.w*.5+.5; float keep=uKeep*step(0.,q.w)*step(max(abs(u.x-.5),abs(u.y-.5)),.5);
        if(keep<=0.){ gl_FragColor=vec4(now,1.-go); return; }
        vec2 p=u*uOut, c1=floor(p-.5)+.5, f=p-c1; vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w12=w1+w2; vec2 t0=(c1-1.)/uOut, t3=(c1+2.)/uOut, t12=(c1+w2/w12)/uOut; // the old picture read with a sharp filter
        vec3 h=texture2D(tH,vec2(t12.x,t0.y)).rgb*w12.x*w0.y+texture2D(tH,vec2(t0.x,t12.y)).rgb*w0.x*w12.y+texture2D(tH,t12).rgb*w12.x*w12.y+texture2D(tH,vec2(t3.x,t12.y)).rgb*w3.x*w12.y+texture2D(tH,vec2(t12.x,t3.y)).rgb*w12.x*w3.y; h/=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;
        float mv=length((u-vUv)*uOut); float went=max(go,step(texture2D(tH,u).a,.9)), still=(1.-min(mv*2.,1.))*(1.-went); vec3 e=dev*mix(1.35,1.,min(mv*.1,1.))+.004, mn=mix(max(a-e,lo-.004),a-dev*3.-.008,still), mx=mix(min(a+e,hi+.004),a+dev*3.+.008,still); mn=min(mn,now); mx=max(mx,now); vec3 mid=(mn+mx)*.5, half_=(mx-mn)*.5+1e-4, v=(h-mid)/half_; float m=max(abs(v.x),max(abs(v.y),abs(v.z))); if(m>1.) h=mid+(h-mid)*mix(1./m,1.,still*(dot(h-mid,vec3(1.))>0.?.35:.7)); // a glint on something still may stay a little, a dark railing longer
        float al=mix(.055,.13,min(mv*.05,1.))*mix(.35,1.,best)+.10*smoothstep(1.,4.,m); al=max(al,1.-keep);
        float o=fract(52.9829189*fract(dot(gl_FragCoord.xy+uSeed*5.588,vec2(.06711056,.00583715))))-.5; gl_FragColor=vec4(mix(h,now,al)+o/1023.,1.-go); }`);
  }

  /* Called right before the scene is drawn. move: how far the thing the camera follows has gone since the last frame; near: how close it is. */
  begin(cam, move, near = 0) {
    this.live = this.taa; if (!this.taa) return; const e = cam.projectionMatrix.elements, u = this.blend.material.uniforms, s = this.scene, i = this.n++ % 16 + 1, h = (n, b) => { let f = 1, r = 0; while (n) { f /= b; r += f * (n % b); n = n / b | 0; } return r - 0.5; };
    this.m.copy(cam.matrixWorldInverse).setPosition(0, 0, 0); this.m.premultiply(cam.projectionMatrix); u.uInv.value.copy(this.m).invert(); const at = cam.getWorldPosition(this.move); u.uGo.value.copy(at).sub(this.eye);
    if (this.fresh || this.cam !== cam || u.uGo.value.lengthSq() > 90000) { u.uKeep.value = 0; } else u.uKeep.value = 1; u.uPrev.value.copy(this.m2); this.m2.copy(this.m); this.eye.copy(at); this.cam = cam; this.fresh = false; move ? u.uWith.value.copy(move) : u.uWith.value.set(0, 0, 0); u.uClose.value = near;
    u.uJ.value.set(h(i, 2), h(i, 3)); u.uSeed.value = this.n % 64; e[8] -= 2 * u.uJ.value.x / s.width; e[9] -= 2 * u.uJ.value.y / s.height; this.old = [e[8] + 2 * u.uJ.value.x / s.width, e[9] + 2 * u.uJ.value.y / s.height];
  }

  /* W, H: the finished picture. part: how much of its width and height is really drawn; below 1 needs taa. */
  size(W, H, samples, ao, part = 1, taa = false) {
    const OW = W, OH = H; W = Math.max(1, Math.round(W * part)); H = Math.max(1, Math.round(H * part)); this.taa = taa; this.fresh = true; for (const t of this.past) taa ? t.setSize(OW, OH) : t.setSize(1, 1); this.blend.material.uniforms.uIn.value.set(W, H); this.blend.material.uniforms.uOut.value.set(OW, OH); U.uBias.value = taa ? Math.log2(part) - 0.35 : 0;
    const s = this.scene, h = x => Math.max(1, x >> 1); if (s.samples !== samples) { s.samples = samples; s.dispose(); } s.setSize(W, H); this.ao = ao;
    this.tDrop.setSize(Math.max(1, Math.round(W * Math.min(0.5, 480 / H))), Math.max(1, Math.round(H * Math.min(0.5, 480 / H)))); this.dropPass.material.uniforms.uAsp.value = W / H; this.aoA.setSize(h(W), h(H)); this.aoB.setSize(h(W), h(H)); this.glow.forEach((g, i) => g.setSize(Math.max(1, W >> (i + 2)), Math.max(1, H >> (i + 2))));
    this.aoPass.material.uniforms.uPx.value.set(1 / W, 1 / H); this.bright.material.uniforms.uPx.value.set(1 / W, 1 / H); this.u.uPx.value.set(1 / OW, 1 / OH); this.u.uOn.value = ao ? 1 : 0; this.u.uEdge.value = samples || taa ? 0 : 1;
  }

  /* k: how many drops, s: 0 they run down, 1 the wind of flight drives them outwards. */
  drops(k, s) { const u = this.dropPass.material.uniforms; this.u.uDrop.value = k > 0.02 ? 1 : 0; u.uK.value = k; u.uS.value = s; }

  /* `sun` is where the sun stands in the picture: x, y, and how much it is in view. */
  render(camera, sun) {
    const r = this.r, go = (p, to) => { r.setRenderTarget(to); p.render(r); };
    if (this.live) { const e = camera.projectionMatrix.elements; e[8] = this.old[0]; e[9] = this.old[1]; const [to, from] = this.past; this.blend.material.uniforms.tH.value = from.texture; go(this.blend, to); this.past.reverse(); this.u.t.value = to.texture; this.u.uTen.value = 1; this.live = false; } else { this.u.t.value = this.scene.texture; this.u.uTen.value = 0; this.fresh = true; }
    if (this.ao) {
      const a = this.aoPass.material.uniforms, e = camera.projectionMatrix.elements; a.uP.value.set(2 / e[0], 2 / e[5], (e[8] - 1) / e[0], (e[9] - 1) / e[5]); a.uC.value.set(e[0] / 2, e[5] / 2); a.uNF.value.set(camera.near, camera.far); a.uSun.value.copy(sun); this.u.uRay.value = 0.16 + U.uGlow.value * 0.4;
      go(this.aoPass, this.aoA); const b = this.aoBlur.material.uniforms; b.t.value = this.aoA.texture; b.uD.value.set(1 / this.aoA.width, 0); go(this.aoBlur, this.aoB); b.t.value = this.aoB.texture; b.uD.value.set(0, 1 / this.aoA.height); go(this.aoBlur, this.aoA); this.u.tAO.value = this.aoA.texture;
    }
    const G = this.glow, d = this.down.material.uniforms, u = this.up.material.uniforms; go(this.bright, G[0]);
    for (let i = 1; i < G.length; i++) { d.t.value = G[i - 1].texture; d.uPx.value.set(1 / G[i - 1].width, 1 / G[i - 1].height); go(this.down, G[i]); }
    const auto = r.autoClear; r.autoClear = false; for (let i = G.length - 1; i > 0; i--) { u.t.value = G[i].texture; u.uPx.value.set(0.5 / G[i].width, 0.5 / G[i].height); u.uK.value = 0.9; go(this.up, G[i - 1]); } r.autoClear = auto;
    if (this.u.uDrop.value) go(this.dropPass, this.tDrop); go(this.final, null);
  }
}
