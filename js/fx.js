import * as THREE from 'three';
import { WEAK } from './weak.js';
import { U, haze } from './sky.js';
import { GLSL_NOISE, smooth } from './util.js';

const lerp2 = (a, b, k) => a + (b - a) * k, V = () => new THREE.Vector3(), T0 = new THREE.Vector3();
class Points {
  constructor(scene, n, add) {
    this.n = n; this.i = 0; this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.s = new Float32Array(n * 2);
    this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1); this.size = new Float32Array(n * 2); this.a = new Float32Array(n); this.drag = new Float32Array(n); this.grav = new Float32Array(n);
    const g = this.g = new THREE.BufferGeometry(), at = (k, a, z) => { const b = new THREE.BufferAttribute(a, z); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); };
    at('position', this.p, 3); at('aC', this.c, 4); at('aS', this.s, 2);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uH: { value: 500 }, uSunCol: U.uSunCol, uZenith: U.uZenith, uNight: U.uNight, uNoise: U.uNoise }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec4 aC; attribute vec2 aS; varying vec4 vC; varying float vR; uniform float uH; void main(){ vC=aC; vR=aS.y; vec4 m=modelViewMatrix*vec4(position,1.); vC.a*=smoothstep(.6,${add ? '2.' : '7.'},-m.z); gl_Position=projectionMatrix*m; gl_PointSize=aC.a>0.?min(uH*aS.x*projectionMatrix[1][1]/max(-m.z,.3),420.):0.; }`,
      fragmentShader: GLSL_NOISE + `varying vec4 vC; varying float vR; uniform vec3 uSunCol,uZenith; uniform float uNight; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=length(q); if(d>1.) discard;
        ${add ? 'gl_FragColor=vec4(vC.rgb*pow(1.-d,1.6)*vC.a,1.);' : 'float s=sin(vR),k=cos(vR); float n=vnoise(mat2(k,-s,s,k)*q*2.2+vR*9.); float a=smoothstep(1.,.15,d+n*.45)*vC.a; vec3 l=vC.rgb*(mix(uZenith,vec3(dot(uZenith,vec3(.3,.5,.2))),.65)*1.3+uSunCol*(.35-.3*q.y)*(1.-uNight*.6)+.08); gl_FragColor=vec4(l,a);'} }`,
    });
    this.mesh = new THREE.Points(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = add ? 8 : 7; scene.add(this.mesh);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a = 1, drag = 1, grav = 0) {
    const i = this.i = (this.i + 1) % this.n, j = i * 3;
    this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz;
    this.life[i] = this.max[i] = life; this.size[i * 2] = s0; this.size[i * 2 + 1] = s1; this.c[i * 4] = r; this.c[i * 4 + 1] = g; this.c[i * 4 + 2] = b; this.a[i] = a; this.drag[i] = drag; this.grav[i] = grav; this.s[i * 2 + 1] = Math.random() * 6.28;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.c[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt; const t = 1 - this.life[i] / this.max[i], k = Math.exp(-this.drag[i] * dt), j = i * 3;
      for (let q = 0; q < 3; q++) { this.v[j + q] *= k; this.p[j + q] += this.v[j + q] * dt; } this.v[j + 1] -= this.grav[i] * dt;
      this.s[i * 2] = this.size[i * 2] + (this.size[i * 2 + 1] - this.size[i * 2]) * Math.sqrt(Math.max(0, t));
      this.c[i * 4 + 3] = Math.max(0, this.a[i] * Math.min(1, t * 12) * (1 - t) * (1 - t * 0.4));
    }
    for (const k in this.g.attributes) this.g.attributes[k].needsUpdate = true;
  }
}

const WHITE = new THREE.Color('#fff'), METAL = ['#3a2830', '#2b2529', '#4a3a3c'];
class Trail {
  constructor(scene, n = 46) {
    this.n = n; this.pts = []; const g = this.g = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 6); const u = new Float32Array(n * 4), idx = [];
    for (let i = 0; i < n; i++) { u.set([i / (n - 1), 0, i / (n - 1), 1], i * 4); if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 }, uCol: { value: new THREE.Color() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; uniform float uA; uniform vec3 uCol; void main(){ float e=1.-abs(vU.y*2.-1.); gl_FragColor=vec4(uCol*e*pow(1.-vU.x,1.5)*uA,1.); }' });
    this.m = new THREE.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 8; scene.add(this.m);
  }
  push(p, a, cam, col) {
    this.pts.unshift(p.clone()); if (this.pts.length > this.n) this.pts.pop();
    this.mat.uniforms.uA.value = a; this.mat.uniforms.uCol.value.copy(col).multiplyScalar(0.4).addScalar(0.15); this.m.visible = a > 0.01; if (!this.m.visible) return;
    const d = V(), s = V();
    for (let i = 0; i < this.n; i++) { const q = this.pts[Math.min(i, this.pts.length - 1)], r = this.pts[Math.min(i + 1, this.pts.length - 1)]; d.subVectors(q, r); s.subVectors(cam, q).cross(d).normalize().multiplyScalar(0.02 + i * 0.0018); this.pos.set([q.x + s.x, q.y + s.y, q.z + s.z, q.x - s.x, q.y - s.y, q.z - s.z], i * 6); }
    this.g.attributes.position.needsUpdate = true;
  }
  clear() { this.pts.length = 0; }
}

export class FX {
  constructor(scene) {
    this.scene = scene; this.glow = new Points(scene, 2600, true); this.smoke = new Points(scene, 2200, false); this.trails = [new Trail(scene), new Trail(scene)];
    this.lights = [0, 1, 2].map(i => { const l = new THREE.PointLight('#fff', 0, 160, 1.6); l.layers.enable(1); if (!i || !WEAK) scene.add(l); return l; }); this.li = 0; this.shake = 0;
    this.rings = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { uT: { value: 1 }, uCol: { value: new THREE.Color() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; uniform float uT; uniform vec3 uCol; void main(){ float d=length(vU); float r=smoothstep(.62,.93,d)*smoothstep(1.,.95,d); gl_FragColor=vec4(uCol*r*(1.-uT)*(1.-uT),1.); }' })); m.visible = false; m.renderOrder = 9; scene.add(m); return m; }); this.ri = 0;
    // scorch marks
    const g = new THREE.PlaneGeometry(1, 1); this.dn = 150; this.di = 0; this.owner = []; this.heat = new Float32Array(this.dn);
    this.hAttr = new THREE.InstancedBufferAttribute(this.heat, 1); g.setAttribute('aH', this.hAttr);
    this.decals = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: { uNoise: U.uNoise }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'attribute float aH; varying vec2 vU; varying float vH; void main(){ vU=uv*2.-1.; vH=aH; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: GLSL_NOISE + 'varying vec2 vU; varying float vH; void main(){ float d=length(vU)+(fbm(vU*4.)-.5)*.7; float a=smoothstep(.9,.25,d)*.88; vec3 c=vec3(.012)+vec3(4.,1.2,.25)*vH*smoothstep(.45,.0,d)*(.5+fbm(vU*9.)); if(vH<0.){ float r=length(vU), px=fwidth(vU.x)+fwidth(vU.y), w=atan(vU.y,vU.x)*1.43239+(fbm(vU*2.5)-.5)*2.6, s=abs(fract(w)-.5)/1.43239*r, q=abs(r-.34-(fbm(vU*3.+7.)-.5)*.5), t=.018*(1.-r); a=max((1.-smoothstep(t,t+px,s))*smoothstep(.95,.5,r+(fbm(vU*5.)-.5)*.6), (1.-smoothstep(t*.7,t*.7+px,q))*.7); a=max(a*min(1.,t*3./px),smoothstep(.34,.05,d)*.55)*.85*smoothstep(1.,.8,r); c=vec3(.02,.019,.018); } gl_FragColor=vec4(c,a); }' }), this.dn);
    this.decals.count = 0; this.decals.frustumCulled = false; this.decals.renderOrder = 2; scene.add(this.decals);
    // beam
    const bm = (r, k) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20, k.t ? 160 : 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uCol: { value: new THREE.Color() }, uL: { value: 1 }, uT: { value: k.t || 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float vZ; varying vec3 vN,vP,vA; uniform float uL,uT; void main(){ vA=mat3(modelViewMatrix)*vec3(0.,0.,1.); vZ=position.z*uL; vec3 p=position; p.xy*=mix(1.,mix(.12,1.,smoothstep(0.,uT+.01,vZ)),step(.01,uT)); vec4 m=modelViewMatrix*vec4(p,1.); vN=normalMatrix*vec3(normal.xy,0.); vP=-m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: `varying float vZ; varying vec3 vN,vP,vA; uniform vec3 uCol; uniform float uTime; void main(){ vec3 ax=normalize(vA), pv=vP-ax*dot(vP,ax); float f=pow(abs(dot(normalize(vN),normalize(pv))),${k.p || k}); float w=.86+.14*sin(vZ*1.1-uTime*22.); gl_FragColor=vec4(uCol*f*w,1.); }` })); m.scale.set(r, r, 1); m.userData.r = r; m.visible = false; m.frustumCulled = false; m.renderOrder = 9; scene.add(m); return m; };
    this.beams = [bm(0.09, '1.5'), bm(0.42, '3.0')]; this.big = [bm(0.26, { p: '1.3', t: 5 }), bm(0.75, { p: '2.2', t: 9 }), bm(1.7, { p: '4.0', t: 14 })];
    // the ball of light between the hands
    this.orb = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNoise: U.uNoise, uCol: { value: new THREE.Color() } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 vN,vP,vL; void main(){ vL=position; vN=normalMatrix*normal; vec4 m=modelViewMatrix*vec4(position,1.); vP=-m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: GLSL_NOISE + 'varying vec3 vN,vP,vL; uniform vec3 uCol; uniform float uTime; void main(){ float f=max(dot(normalize(vN),normalize(vP)),0.), n=vnoise(vL.xy*3.+vec2(uTime*3.,-uTime*2.)+vL.z*2.); gl_FragColor=vec4(uCol*pow(f,1.6)*(.5+n)+vec3(2.4)*pow(f,7.),1.); }' })); this.orb.visible = false; this.orb.renderOrder = 9; scene.add(this.orb);
    // light streaks: points of the air left behind, stretched by speed
    { const N = 520, a = new Float32Array(N * 6), e = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const p = [Math.random(), Math.random(), Math.random()]; a.set([...p, ...p], i * 6); e[i * 2 + 1] = 1; } const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(a, 3)); sg.setAttribute('aE', new THREE.BufferAttribute(e, 1));
      this.air = new THREE.LineSegments(sg, new THREE.ShaderMaterial({ uniforms: { uOff: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uA: { value: 0 }, uCol: { value: new THREE.Color() } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute float aE; uniform vec3 uOff,uV; varying float vA; void main(){ vec3 b=vec3(150.), q=mod(position*b-uOff,b)-b*.5; vA=(1.-aE)*smoothstep(75.,30.,length(q))*smoothstep(3.,14.,length(q)); vec3 p=cameraPosition+q-uV*aE; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: 'varying float vA; uniform float uA; uniform vec3 uCol; void main(){ gl_FragColor=vec4(uCol*vA*uA,1.); }' })); this.air.frustumCulled = false; this.air.visible = false; this.air.renderOrder = 9; scene.add(this.air); }
  }
  /* Flying near and past the speed of sound. `bell` is the cloud of squeezed air round the body just before the barrier: a real
     volume, soft in front and cut off sharply at the back where the shock wave stands; `cap` is the small one behind the helmet.
     When it breaks, the same cloud opens into a ring and rushes back past the camera, while the picture itself is bent by a
     pressure wave (see post.js; `lens` holds it). `cone` is the faint shock that trails behind him after that, `bow` the glowing
     air in front at many times the speed of sound. */
  makeAir() {
    const N = GLSL_NOISE, vs = 'varying vec2 vU; varying vec3 vN,vP,vL; void main(){ vU=uv; vL=position; vN=normalMatrix*normal; vec4 m=modelViewMatrix*vec4(position,1.); vP=-m.xyz; gl_Position=projectionMatrix*m; }', head = N + 'varying vec2 vU; varying vec3 vN,vP,vL; uniform float uK,uTime,uM; uniform vec3 uCol; float rim(){ return 1.-abs(dot(normalize(vN),normalize(vP))); } ';
    const lathe = f => { const p = []; for (let i = 0; i <= 28; i++) { const s = i / 28, [r, z] = f(s); p.push(new THREE.Vector2(r, z)); } return new THREE.LatheGeometry(p, 48).rotateX(Math.PI / 2); };
    const own = (m, order) => { m.visible = false; m.frustumCulled = false; m.renderOrder = order; this.scene.add(m); return m; };
    const mk = (geo, frag) => own(new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { uNoise: U.uNoise, uTime: U.uTime, uK: { value: 0 }, uM: { value: 0 }, uCol: { value: new THREE.Color() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: vs, fragmentShader: head + frag })), 8);
    /* The cloud, as it looks on real jets: a thin, smooth bell of mist, clear in the middle, thickest at its rim and cut off by the
       shock behind. Its own space is in metres: z runs forward, the shock stands at z = 0, uR wide there and uL long. uO opens it
       into a ring, uB says where the body is (so that cloud behind the suit is not drawn over it), uS is its age, which thins it
       out into threads that dry up. Mist close to the eye is left out, so that it never whites out the picture. */
    const steps = matchMedia('(pointer:coarse)').matches ? 10 : 16, box = new THREE.BoxGeometry(2, 2, 1).translate(0, 0, 0.5);
    const cloud = () => own(new THREE.Mesh(box, new THREE.ShaderMaterial({ uniforms: { uNoise: U.uNoise, uTime: U.uTime, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uZenith: U.uZenith, uHorizon: U.uHorizon, uK: { value: 0 }, uR: { value: 1 }, uL: { value: 1 }, uO: { value: 0 }, uB: { value: 0 }, uS: { value: 0 }, uSeed: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide,
      vertexShader: 'varying vec3 vL,vC,vSun; uniform vec3 uSunDir; uniform float uR,uL; void main(){ vec3 h=vec3(uR*1.15,uR*1.15,uL); vL=position*h; vec3 d=cameraPosition-modelMatrix[3].xyz; mat3 R=mat3(modelMatrix); vC=d*R; vSun=uSunDir*R; gl_Position=projectionMatrix*modelViewMatrix*vec4(vL,1.); }',
      fragmentShader: N + `varying vec3 vL,vC,vSun; uniform vec3 uSunCol,uZenith,uHorizon; uniform float uTime,uK,uR,uL,uO,uB,uS,uSeed;
        /* how wide the bell is at s (0 the shock, 1 the front), not quite round because the air is not the same everywhere */
        float wide(float s,vec2 e){ return uR*(.10+.90*pow(max(1.-s,0.),.72))*(.93+.14*vnoise(e*1.7+vec2(uTime*2.3,uSeed*5.))); }
        /* damp and dry patches of air going by, and a little more mist over the back than under the belly */
        float damp(vec2 e){ return smoothstep(.12,.72,vnoise(e*1.25+vec2(uSeed*3.,-uTime*1.7))+.14*e.y); }
        float shell(float q,float s){ return smoothstep(1.,.945,q)*(.07+.93*smoothstep(.40,.93,q))*smoothstep(0.,.05,s)*(.10+.90*pow(1.-s,1.3)); }
        float den(vec3 p){ float s=p.z/uL, r=length(p.xy)+1e-4; if(s<0.||s>1.||r>uR*1.1||r<uO*.75*uR) return 0.; vec2 e=p.xy/r; float n=vnoise(e*5.+vec2(p.z*.5-uTime*5.,uSeed*7.)), m=vnoise(e*19.+vec2(uSeed*4.,p.z*.9-uTime*9.)), k=n*.72+m*.28, q=r/wide(s,e)*(1.035-.07*k); if(q>1.) return 0.;
          float ring=smoothstep(uO*.75,uO*.75+.14,r/uR), tear=smoothstep(uS*1.05-.10,uS*1.05+.30,k+.1);
          return shell(q,s)*ring*mix(1.,tear,step(.001,uS))*(.30+.85*damp(e))*(.38+2.0*k*k)*3.1; }
        /* the same cloud without its fine threads, for how much sun gets through */
        float thick(vec3 p){ float s=p.z/uL, r=length(p.xy)+1e-4; if(s<0.||s>1.) return 0.; return shell(r/wide(s,p.xy/r),s)*smoothstep(uO*.75,uO*.75+.14,r/uR)*2.4; }
        void main(){ vec3 rd=normalize(vL-vC), ro=vC; vec3 iv=1./(rd+vec3(1e-6)); vec2 z=(vec2(0.,uL)-ro.z)*iv.z; float t0=max(min(z.x,z.y),.05), t1=max(z.x,z.y);
          float a=dot(rd.xy,rd.xy)+1e-6, b=dot(ro.xy,rd.xy), W=uR*1.12, c=dot(ro.xy,ro.xy)-W*W, h=b*b-a*c; if(h<=0.) discard; h=sqrt(h); t0=max(t0,(-b-h)/a); t1=min(t1,(-b+h)/a);
          { float g=b*b-a*(dot(ro.xy,ro.xy)-.045); if(g>0.){ float t=(-b-sqrt(g))/a, zz=ro.z+rd.z*t-uB; if(t>0.&&zz>-1.&&zz<.9) t1=min(t1,t); else { float zc=rd.z>0.?-1.:.9, k=(zc+uB-ro.z)*iv.z; vec2 f=ro.xy+rd.xy*k; if(k>0.&&dot(f,f)<.045) t1=min(t1,k); } } }
          if(t1<=t0) discard; float dt=(t1-t0)/${steps}., o=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))), T=1.; vec3 C=vec3(0.), amb=mix(uHorizon,uZenith,.35)*.95+.03; float cs=dot(rd,vSun), ph=.55+.75*pow(max(cs,0.),5.)+.2*cs*cs;
          for(int i=0;i<${steps};i++){ vec3 p=ro+rd*(t0+(float(i)+o)*dt); float d=den(p)*uK*smoothstep(1.2,4.5,length(p-ro)); if(d<.004) continue; float L=thick(p+vSun*.22*uR)*uK*uR; float side=.62+.38*dot(normalize(vec3(p.xy/(length(p.xy)+1e-4),.45)),vSun); vec3 lit=uSunCol*ph*side*(.12+.88*exp(-L*1.3))*1.25+amb*(.45+.4*exp(-L*.6)); float x=1.-exp(-d*dt*1.6); C+=T*x*lit; T*=1.-x; if(T<.03) break; }
          float A=1.-T; if(A<.004) discard; gl_FragColor=vec4(C/A,A*.96); }` })), 8);
    this.sound = { bell: cloud(), cap: cloud(),
      cone: mk(lathe(s => [s, -s]), 'void main(){ float s=vU.y, a=atan(vL.y,vL.x); float n=fbm(vec2(cos(a),sin(a))*1.4+vec2(0.,s*5.-uTime*6.)), e=pow(rim(),5.); float k=smoothstep(0.,.03,s)*pow(1.-s,2.2)*(.012+e*.8)*(.15+1.2*n); gl_FragColor=vec4(uCol*k*uK,1.); }'),
      bow: mk(lathe(s => [1.15 * Math.sqrt(s) + 0.5 * s, 1.75 - 6.5 * s * s]), 'void main(){ float s=vU.y, a=atan(vL.y,vL.x); float n=fbm(vec2(cos(a)*2.,sin(a)*2.)+vec2(-uTime*3.,s*7.-uTime*11.)); float k=pow(1.-s,1.6)*(.22+1.25*pow(rim(),2.2))*(.35+1.1*n); vec3 hot=mix(vec3(1.5,.42,.1),vec3(1.5,1.15,.95),smoothstep(.45,.0,s)*uM); gl_FragColor=vec4(hot*k*uK*2.2,1.); }'),
    }; this.sound.t = 1; this.sound.power = 1; this.sound.at = V(); this.lens = { on: false, p: V(), r: 0, k: 0 };
  }
  /* The moment itself; power 1 for the barrier, a little more at Mach 10; below 0.9 only the air shivers, without a cloud. */
  crack(power = 1) { if (!this.sound) this.makeAir(); this.sound.t = 0; this.sound.power = power; this.sound.bell.material.uniforms.uSeed.value = Math.random() * 9; }
  soundwave(dt, p, dir, mach, near, col) {
    if (!this.sound) this.makeAir(); const S = this.sound, look = (m, z = 0) => { m.position.copy(p).addScaledVector(dir, z); m.up.set(0, 1, 0); m.lookAt(T0.copy(m.position).add(dir)); }, put = (m, k, x, y, z, M = 0) => { m.visible = k > 0.01; if (!m.visible) return; look(m); m.scale.set(x, y, z); m.material.uniforms.uK.value = k; m.material.uniforms.uM.value = M; };
    const cloud = (m, k, z, R, L, O = 0, age = 0) => { m.visible = k > 0.01; if (!m.visible) return; look(m, z); const u = m.material.uniforms; u.uK.value = k; u.uR.value = R; u.uL.value = L; u.uO.value = O; u.uB.value = -z; u.uS.value = age; };
    if (S.t < 1) S.t = Math.min(1, S.t + dt / 0.8); const t = S.t, live = t < 1, T = U.uTime.value;
    // before: it comes in flashes, then stands, grows and slides back along the body as he nears the barrier
    const g = smooth(0.76, 1, mach), shy = smooth(0.35 * (1 - g), 0.35 * (1 - g) + 0.3, 0.5 + 0.3 * Math.sin(T * 23) + 0.25 * Math.sin(T * 37.7 + 1)), pre = live || mach > 1.02 ? 0 : smooth(0.74, 0.9, mach) * lerp2(shy, 1, g);
    if (live) { // after: the shock lets go, the bell opens into a thin ring, slides back over the legs and dries up in threads
      const e = 1 - (1 - t) ** 3; cloud(S.bell, S.power < 0.9 ? 0 : (1 - smooth(0.12, 0.62, t)) * near, -0.65 - 9 * t ** 1.35, 1.9 + 4.6 * e * S.power, 1.35 - 0.5 * e, Math.min(0.88, 2.6 * t), t * 1.15); cloud(S.cap, 0, 0, 1, 1);
    } else { cloud(S.bell, pre * near, 0.2 - 0.85 * g, 0.7 + 1.2 * g, 0.65 + 0.65 * g); cloud(S.cap, smooth(0.86, 0.96, mach) * pre * near * 0.7, 0.6 - 0.1 * g, 0.34 + 0.16 * g, 0.34); }
    const L = 26, w = L * Math.min(0.9, 1 / Math.sqrt(Math.max(0.25, mach * mach - 1))); S.cone.material.uniforms.uCol.value.set('#dcebf5'); put(S.cone, smooth(1.02, 1.2, mach) * (0.5 - 0.3 * smooth(2, 6, mach)) * near, w, w, L);
    const h = smooth(3.2, 9.8, mach); put(S.bow, h * near, 1, 1, 1 + 0.6 * h, h);
    const l = this.lens; l.on = live || pre > 0.02; l.p.copy(p).addScaledVector(dir, live ? -1.5 * t : 0.1); l.r = live ? 0.03 + 1.25 * (1 - (1 - t) ** 1.9) : 0.09 + 0.05 * g; l.k = live ? (1 - t) ** 1.7 * S.power * (near < 1 ? 0.7 : 1) : pre * 0.06;
    void col;
  }
  /* k 0..1 how much of the light tunnel shows, v the speed */
  streak(cam, v, k, col) { const u = this.air.material.uniforms; this.air.visible = k > 0.01; if (!this.air.visible) return; const b = 150, m = x => ((x % b) + b) % b; u.uOff.value.set(m(cam.x), m(cam.y), m(cam.z)); u.uV.value.copy(v).multiplyScalar(-0.012 - 0.075 * k); u.uA.value = 0.25 + 2.2 * k; u.uCol.value.copy(col).lerp(WHITE, 0.55); }
  ball(p, r, col, k = 1) { this.orb.visible = r > 0.004; if (!this.orb.visible) return; this.orb.position.copy(p); this.orb.scale.setScalar(r); this.orb.material.uniforms.uCol.value.copy(col).multiplyScalar(1.6 * k); }
  /* specks pulled in towards a point while a beam winds up */
  gather(p, r, col, n) { for (let i = 0; i < n; i++) { const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), t = 0.22 + Math.random() * 0.12; this.glow.emit(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r, -d.x * r / t, -d.y * r / t, -d.z * r / t, t, 0.02, 0.09, col.r * 3, col.g * 3, col.b * 3, 1, 0); } }
  /* a thread of light running along the armour from one place to another, carried with the body */
  flow(a, b, col, v) { const t = 0.2 + Math.random() * 0.14, x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, j = () => (Math.random() - 0.5) * 0.08; this.glow.emit(a.x + j(), a.y + j(), a.z + j(), x / t + v.x, y / t + v.y, z / t + v.z, t, 0.05, 0.02, col.r * 3, col.g * 3, col.b * 3, 1, 0); }
  beam(a, b, col, pow, set = this.beams, dim = 1) {
    for (const [i, m] of set.entries()) { m.visible = pow > 0.02; if (!m.visible) continue; const L = a.distanceTo(b); m.position.copy(a); m.lookAt(b); const r = m.userData.r * pow * (1 + 0.05 * Math.sin(U.uTime.value * 27)); m.scale.set(r, r, L); m.material.uniforms.uL.value = L; m.material.uniforms.uCol.value.copy(col).multiplyScalar((i ? 0.7 : 1) * dim).addScalar(i ? 0 : 1.8 * dim); }
  }
  light(p, col, I) { const l = this.lights[this.li = WEAK ? 0 : (this.li + 1) % 3]; l.position.copy(p); l.color.set(col); l.intensity = I; }
  ring(p, dir, size, life, col, k = 1) { const m = this.rings[this.ri = (this.ri + 1) % this.rings.length]; m.position.copy(p); m.lookAt(p.clone().add(dir)); m.userData = { t: 0, life, size }; m.material.uniforms.uCol.value.set(col).multiplyScalar(k); m.visible = true; }
  decal(p, n, size, heat = 1, owner = null) { // heat -1 draws cracked ground instead of a scorch mark
    const o = new THREE.Object3D(); o.position.copy(p).addScaledVector(n, 0.06); o.lookAt(o.position.clone().add(n)); o.rotateZ(Math.random() * 6); o.scale.setScalar(size); o.updateMatrix();
    this.di = (this.di + 1) % this.dn; this.decals.setMatrixAt(this.di, o.matrix); this.heat[this.di] = heat; this.owner[this.di] = owner; this.decals.count = Math.max(this.decals.count, this.di + 1); this.decals.instanceMatrix.needsUpdate = true;
  }
  /* take the marks off a wall that is no longer there, or off everything */
  unmark(b) { const m = new THREE.Matrix4().makeScale(0, 0, 0); this.owner.forEach((o, i) => { if (o === b) this.decals.setMatrixAt(i, m); }); this.decals.instanceMatrix.needsUpdate = true; }
  wipe() { this.decals.count = 0; this.di = 0; this.owner = []; if (this.chunks) this.chunks = []; }
  spark(p, n, col, count, speed) { const c = new THREE.Color(col); for (let i = 0; i < count; i++) { const s = speed * (0.2 + Math.random()); this.glow.emit(p.x, p.y, p.z, (n.x + (Math.random() - 0.5) * 1.8) * s, (n.y + (Math.random() - 0.5) * 1.8) * s, (n.z + (Math.random() - 0.5) * 1.8) * s, 0.25 + Math.random() * 0.5, 0.22, 0.04, c.r * 4, c.g * 4, c.b * 4, 1, 1.5, 14); } }
  boom(p, s, cam) {
    const R = () => Math.random() - 0.5;
    for (let i = 0; i < 26; i++) this.glow.emit(p.x + R() * s, p.y + R() * s, p.z + R() * s, R() * s * 7, R() * s * 7, R() * s * 7, 0.25 + Math.random() * 0.45, s * 0.8, s * 2.6, 3.2, 1.15 + Math.random() * 0.5, 0.28, 0.75, 3);
    for (let i = 0; i < 22; i++) this.smoke.emit(p.x + R() * s, p.y + R() * s, p.z + R() * s, R() * s * 4, R() * s * 4 + 1.5, R() * s * 4, 1.4 + Math.random() * 1.8, s * 0.7, s * 3.4, 0.16, 0.15, 0.15, 0.75, 1.6, -0.8);
    this.spark(p, new THREE.Vector3(), '#ffb45e', 34, s * 9); this.light(p, '#ff9a4a', 900 * s); this.ring(p, V().subVectors(cam, p), s * 6, 0.5, '#ffd0a0', 1.4);
    this.shake = Math.min(1.2, this.shake + s * 14 / (12 + p.distanceTo(cam)));
  }
  /* tumbling wreckage with real gravity, bounce and friction */
  debris(p, v, n, size, collide, cols = METAL) {
    if (!this.dm) { this.chunks = []; this.hitWorld = collide; const g = new THREE.TetrahedronGeometry(1, 1), q = g.attributes.position; for (let i = 0; i < q.count; i++) q.setY(i, q.getY(i) * 0.35); g.computeVertexNormals();
      this.dm = new THREE.InstancedMesh(g, haze(new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.7, metalness: 0.2, flatShading: true }), 'plainflat'), 180); this.dm.setColorAt(0, new THREE.Color()); this.dm.frustumCulled = false; this.dm.count = 0; this.scene.add(this.dm); }
    for (let i = 0; i < n; i++) { if (this.chunks.length > 178) this.chunks.shift(); const R = () => Math.random() - 0.5; this.chunks.push({ p: p.clone().add(V().set(R(), R(), R()).multiplyScalar(size)), v: v.clone().multiplyScalar(0.8).add(V().set(R(), R() + 0.25, R()).multiplyScalar(26)), w: V().set(R(), R(), R()).multiplyScalar(18), q: new THREE.Quaternion(), s: size * (0.12 + Math.random() * 0.26), t: 0, life: 5 + Math.random() * 4, hot: cols === METAL && Math.random() < 0.45, col: new THREE.Color(cols[Math.random() * cols.length | 0]) }); }
  }
  wreckage(dt) {
    if (!this.dm) return; const n = V(), o = new THREE.Object3D(), dq = new THREE.Quaternion();
    this.chunks = this.chunks.filter(c => c.t < c.life);
    this.chunks.forEach((c, i) => {
      c.t += dt; c.v.y -= 9.81 * dt; c.v.multiplyScalar(Math.exp(-0.12 * dt)); c.p.addScaledVector(c.v, dt);
      if (this.hitWorld(c.p, c.s, n)) { const k = c.v.dot(n); if (k < 0) { c.v.addScaledVector(n, -1.35 * k); c.v.multiplyScalar(0.72); c.w.multiplyScalar(0.6); } }
      const w = c.w.length(); if (w > 0.01) c.q.premultiply(dq.setFromAxisAngle(n.copy(c.w).divideScalar(w), w * dt));
      if (c.hot && c.t < 2.4) this.smoke.emit(c.p.x, c.p.y, c.p.z, 0, 0.8, 0, 1.1, c.s, c.s * 4, 0.12, 0.11, 0.11, 0.4 * (1 - c.t / 2.4));
      o.position.copy(c.p); o.quaternion.copy(c.q); o.scale.setScalar(c.s * Math.min(1, (c.life - c.t) * 2)); o.updateMatrix(); this.dm.setMatrixAt(i, o.matrix); this.dm.setColorAt(i, c.col);
    }); this.dm.count = this.chunks.length; this.dm.instanceMatrix.needsUpdate = this.dm.instanceColor.needsUpdate = true;
  }
  update(dt, H) {
    this.wreckage(dt);
    this.glow.mat.uniforms.uH.value = this.smoke.mat.uniforms.uH.value = H; this.glow.update(dt); this.smoke.update(dt); this.shake *= Math.exp(-4 * dt);
    for (const l of this.lights) l.intensity *= Math.exp(-7 * dt);
    for (const m of this.rings) if (m.visible) { const u = m.userData; u.t += dt / u.life; if (u.t >= 1) { m.visible = false; continue; } m.scale.setScalar(u.size * (0.15 + 0.85 * (1 - (1 - u.t) ** 3))); m.material.uniforms.uT.value = u.t; }
    if (this.decals.count) { for (let i = 0; i < this.dn; i++) if (this.heat[i] > 0) this.heat[i] *= Math.exp(-0.9 * dt); this.hAttr.needsUpdate = true; }
  }
}
