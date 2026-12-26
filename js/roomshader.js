import * as THREE from 'three';
import { GLSL_NOISE } from './util.js';
import { U } from './sky.js';

/* One material for everything inside the tower. The light in a room was worked out beforehand and is stored in the corner points,
   so nothing here has to look at lamps. Shine comes from a small picture of the room itself, and polished floors also mirror it live. */
export const R = {
  uEnv: { value: null }, uEnvP: { value: new THREE.Vector3() }, uB0: { value: new THREE.Vector3() }, uB1: { value: new THREE.Vector3() }, uEnvK: { value: 0 }, uFloorY: { value: 0 },
  uFlat: { value: null }, uFlatM: { value: new THREE.Matrix4() }, uFlatK: { value: 0 }, uAtlas: { value: null }, uMood: { value: new THREE.Color(1, 1, 1) }, uDay: { value: new THREE.Color(0, 0, 0) },
  uSuit: { value: new THREE.Vector3(0, -99, 0) }, uSuitCol: { value: new THREE.Color(0, 0, 0) }, uShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, uShadowK: { value: 0 }, uTime: U.uTime, uNoise: U.uNoise, uTalk: { value: 0 },
};
const VERT = /* glsl */`
attribute vec4 aC,aM,aL; varying vec3 vW,vN,vC,vL; varying vec2 vU; varying vec4 vM; flat varying int vP; uniform float uBaked;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; vC=pow(aC.rgb/255.,vec3(2.2)); vP=int(aC.a+.5); vM=vec4(aM.rgb/255.,aM.a/8.); vU=uv; vL=aL.rgb*aL.rgb; vM.w=aM.a/8.; vL*=8.; gl_Position=projectionMatrix*viewMatrix*w; vDay=aL.a*aL.a*4.; }`.replace('varying vec2 vU;', 'varying vec2 vU; varying float vDay;');
const HEAD = GLSL_NOISE + /* glsl */`
varying vec3 vW,vN,vC,vL; varying vec2 vU; varying float vDay; varying vec4 vM; flat varying int vP;
uniform float uTime,uBaked,uEnvK,uFlatK,uFloorY,uShadowK,uTalk; uniform vec3 uEnvP,uB0,uB1,uMood,uDay,uSuit,uSuitCol; uniform samplerCube uEnv; uniform sampler2D uFlat,uAtlas; uniform mat4 uFlatM,uShadowM; uniform highp sampler2DShadow uShadow;
vec3 room(vec3 d,float lod){ vec3 a=(uB1-vW)/d,b=(uB0-vW)/d,f=max(a,b); float t=min(min(f.x,f.y),f.z); return textureLod(uEnv,vW+d*max(t,0.)-uEnvP,lod).rgb; }
float suitShade(vec3 N){ // the suit's own shadow, straight from its shadow picture, softened
  if(uShadowK<.01||N.y<.2) return 0.; vec3 p=(uShadowM*vec4(vW+N*.02,1.)).xyz; vec2 e=abs(p.xy-.5); if(max(e.x,e.y)>.48) return 0.; float s=0.,k=0.; p.z-=.0006;
  for(int i=0;i<8;i++){ float a=float(i)*2.4+.3,r=.0025+.011*sqrt(float(i)/8.); s+=1.-texture(uShadow,p+vec3(cos(a)*r,sin(a)*r,0.)); } return s/8.*uShadowK*smoothstep(.48,.38,max(e.x,e.y)); }
`;
const BODY = /* glsl */`
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vW); if(dot(N,V)<0.&&vP==13) N=-N; float dist=length(cameraPosition-vW);
  vec3 alb=vC, em=vec3(0.); float rough=vM.x, metal=vM.y, q=vM.w, coat=0., mir=0.;
  vec3 aN=abs(N); vec2 t=aN.y>.6?vW.xz:aN.x>aN.z?vW.zy:vW.xy; float px=max(length(dFdx(vW)),length(dFdy(vW)))+1e-5; float near_=1.-smoothstep(4.,16.,dist); vec2 bump=vec2(0.);
  if(vP==0){ rough*=.9+.2*vnoise(t*3.); }
  else if(vP==1){ vec2 c=vW.xz/2.4, f=min(fract(c),1.-fract(c))*2.4; float j=max(thin(f.x,.012,px),thin(f.y,.012,px)); float n=fbm(t*.9), h=h21(floor(c)+3.); alb*=(.82+.32*n)*(.94+.12*h); alb=mix(alb,alb*.35,j); float sp=smoothstep(.66,.8,vnoise(t*85.))*(1.-smoothstep(2.,7.,dist)); alb*=1.+.22*sp; rough=rough*(.9+.25*fbm(t*.7+h*9.))+j*.3; mir=1.-j; }
  else if(vP==2){ float w=q>0.?q*.12:.16; vec2 u=aN.y>.6?vW.xz:(aN.x>aN.z?vec2(vW.y,vW.z):vec2(vW.y,vW.x)); float id=floor(u.x/w); float len=1.9; float y=u.y/len+h21(vec2(id,2.))*7.; vec2 f=vec2(fract(u.x/w),fract(y)); float j=max(thin(min(f.x,1.-f.x)*w,.003,px),thin(min(f.y,1.-f.y)*len,.003,px)); float h=h21(vec2(id,floor(y))); float g=fbm(vec2(u.x*9.+h*50.,u.y*.55))+.5*(vnoise(vec2(u.x*60.+h*9.,u.y*1.4))-.5)*near_; alb*=(.62+.75*g)*(.78+.42*h); alb=mix(alb,alb*.3,j*.8); rough*=.8+.5*g; mir=aN.y>.6?.8:0.; bump=vec2(0.); }
  else if(vP==3){ vec2 c=t/1.2; float j=aN.y>.6?max(thin(min(fract(c.x),1.-fract(c.x))*1.2,.004,px),thin(min(fract(c.y),1.-fract(c.y))*1.2,.004,px)):0.; vec2 h=aN.y>.6?floor(c)*3.7:vec2(0.); vec2 s=t+h+vec2(fbm(t*.8+h),fbm(t*.8+h+9.))*1.6; float v1=abs(vnoise(s*1.3)-.5), v2=abs(vnoise(s*3.1+4.)-.5); float vein=smoothstep(.055,.0,v1)*.8+smoothstep(.04,.0,v2)*.35; vein*=.35+.65*fbm(s*.7); alb=q>.5?mix(alb*(.7+.6*fbm(s)),vec3(.62,.50,.34),vein*.75):mix(alb*(.9+.14*fbm(s)),vec3(.36,.36,.38),vein*.55); alb=mix(alb,alb*.5,j); mir=aN.y>.6?1.:0.; coat=.3; }
  else if(vP==4){ float n=vnoise(t*90.), n2=vnoise(t*31.); alb*=mix(1.,.62+.76*n,near_)*(.86+.28*fbm(t*2.)); if(q>.4){ vec2 d=abs(fract(t*vec2(1.1,1.1)+.5)-.5); float l=thin(abs(d.x+d.y-.5),.03,px*1.6)+thin(max(d.x,d.y)-.12,.02,px*1.6); alb=mix(alb,vec3(.55,.40,.22),clamp(l,0.,1.)*.55); } alb+=vC*.25*pow(1.-max(dot(N,V),0.),3.); }
  else if(vP==5){ vec2 u=aN.y>.6?vW.xz:vec2(vW.y,aN.x>aN.z?vW.z:vW.x); float s=vnoise(vec2(u.x*170.,u.y*2.)); rough*=mix(1.,.75+.5*s,near_); alb*=mix(1.,.88+.24*s,near_); }
  else if(vP==6){ float fr=pow(1.-max(dot(N,V),0.),2.5); alb*=1.-.45*fr; coat=1.; float fl=vnoise(vW.xy*260.+vW.z*190.); alb*=1.+.25*(fl-.5)*near_; }
  else if(vP==7){ vec2 s=aN.y>.6?vec2(2.4,1.2):vec2(1.6,1.35), c=t/s, f=min(fract(c),1.-fract(c))*s; float j=max(thin(f.x,.018,px),thin(f.y,.018,px)); alb*=.93+.12*h21(floor(c)); alb*=1.-.72*j; rough+=j*.3; }
  else if(vP==8){ float u=(aN.x>aN.z?vW.z:vW.x)/.09; if(aN.y>.6) u=vW.x/.09; float f=abs(fract(u)-.5), w=px/.09; float gap=smoothstep(.32-w,.32+w,f)*(1.-smoothstep(.4,1.2,w))+.36*smoothstep(.4,1.2,w); alb*=.8+.5*fbm(vec2(floor(u)*3.1,(aN.y>.6?vW.z:vW.y)*.7)); alb*=1.-.86*gap; rough+=.3*gap; bump=vec2((fract(u)-.5)*.5*(1.-smoothstep(.3,.8,w)),0.); }
  else if(vP==9){ vec2 b=texture2D(uNoise,t*.9).ba+texture2D(uNoise,t*2.3).ba*.6; bump=b*.035*near_; alb*=.86+.24*fbm(t*5.); }
  else if(vP==10||vP==18){ vec2 u=clamp(vU,.004,.996);
    if(vP==10){ float id=floor(q+.5); vec2 tile=vec2(mod(id,4.),floor(id/4.)); vec3 s=texture2D(uAtlas,(vec2(tile.x,3.-tile.y)+u)*.25).rgb; float bar=smoothstep(.0,.04,fract(u.y-uTime*.13+id*.37))*.12+.9; em=s*vM.z*vM.z*12.*bar; alb=vec3(.01); }
    else { // the film: a lone light crossing a sea of clouds under a slow aurora
      vec2 p=(u-vec2(.5,.42))*vec2(2.35,1.); float T=uTime*.35; vec3 c=mix(vec3(.02,.03,.09),vec3(.42,.20,.16),exp(-max(p.y,0.)*5.)); c+=vec3(.05,.5,.36)*pow(fbm(vec2(p.x*1.6+T*.12,p.y*.5-T*.05)),2.4)*smoothstep(.0,.4,p.y)*2.2; c+=step(.996,h21(floor(p*190.)))*smoothstep(.05,.3,p.y);
      if(p.y<0.){ float z=.16/(-p.y+.015); vec2 g=vec2(p.x*z*2.,z+T*2.); float n=fbm(g*.9)+.35*fbm(g*2.7); c=mix(vec3(.08,.07,.16),vec3(1.1,.62,.42),smoothstep(.45,1.0,n)); c=mix(c,vec3(.42,.20,.16),exp(-(-p.y)*14.)); }
      vec2 s=vec2(sin(T*.6)*.55,.08+.05*sin(T*.9)); float d=length((p-s)*vec2(1.,1.)); c+=vec3(1.,.85,.6)*(.0022/(d*d+.0006)); float tr=p.x-s.x, sg=-sign(cos(T*.6)); c+=vec3(.5,.9,.8)*exp(-abs(p.y-s.y-.03*tr*tr)*120.)*smoothstep(.0,.05,tr*sg)*exp(-abs(tr)*3.)*.9; float bar=step(abs(u.y-.5),.445); em=c*bar*1.5; alb=vec3(.01); } }
  else if(vP==11){ float T=uTime; vec2 a=texture2D(uNoise,t*.06+T*.006).ba, b=texture2D(uNoise,t*.17-T*.011).ba; bump=(a*.10+b*.07); float ca=pow(1.-abs(vnoise(t*3.+a*1.5+T*.35)-vnoise(t*3.3-b*1.5-T*.3+7.)),14.); alb=mix(vC*.55,vC,.5+.5*fbm(t*.4)); em=vC*(.16+.9*ca)*uMood; mir=1.; rough=.03; vec2 c=(t+bump*1.2)/.32; float j=max(thin(min(fract(c.x),1.-fract(c.x)),.05,px/.32),thin(min(fract(c.y),1.-fract(c.y)),.05,px/.32)); em*=1.-.35*j; }
  else if(vP==12){ float s=vnoise(t*60.), s2=vnoise(t*47.+9.); alb=mix(alb,vec3(.30,.34,.34),smoothstep(.72,.8,s)*near_*.8); alb=mix(alb,vec3(.5,.36,.2),smoothstep(.77,.83,s2)*near_*.7); alb*=.85+.3*fbm(t); vec2 c=t, f=min(fract(c),1.-fract(c)); alb*=1.-.4*max(thin(f.x,.008,px),thin(f.y,.008,px)); }
  else if(vP==13){ float n=vnoise(vW.xz*9.+vW.y*7.); alb*=.6+.9*n; alb+=vC*vec3(.5,.7,.1)*pow(max(dot(-V,normalize(vec3(.3,.8,.2))),0.),2.)*.4; }
  else if(vP==14){ em=vC*vM.z*vM.z*12.; alb=vec3(.02); }
  else if(vP==15){ vec2 c=t/.11, f=min(fract(c),1.-fract(c)), w=vec2(px/.11); float k=1.-smoothstep(.3,.8,w.x), j=max(thin(f.x,.07,w.x),thin(f.y,.07,w.x)), h=mix(.5,h21(floor(c)),k); alb*=(.65+.7*h); alb=mix(alb,vec3(.5,.52,.5),j*.6*k); rough=.12+.2*j; mir=.6; }
  else if(vP==16){ vec2 c=t/.012; float k=1.-smoothstep(.3,.9,px/.012), a=mod(floor(c.x)+floor(c.y),2.); alb*=mix(1.,.6+.9*a,k); rough=mix(rough,.22+.16*a,k); coat=.8; }
  else if(vP==17){ vec2 c=vec2(t.x/.62,t.y/.24); c.x+=.5*mod(floor(c.y),2.)+.2*h21(vec2(floor(c.y),1.)); vec2 f=min(fract(c),1.-fract(c))*vec2(.62,.24); float j=max(thin(f.x,.014,px),thin(f.y,.014,px)), h=h21(floor(c)); alb*=(.62+.55*h)*(.75+.5*fbm(t*3.+h*20.)); alb*=1.-.75*j; bump=texture2D(uNoise,t*.16+h).ba*.16*near_; }
  else if(vP==19){ float w=.045, u=vW.x/w; float j=thin(min(fract(u),1.-fract(u)),.05,px/w)*(1.-smoothstep(.3,.8,px/w)); float h=h21(vec2(floor(u),floor(vW.z/1.3+h21(vec2(floor(u),3.))*4.))); alb*=(.8+.35*h)*(.8+.4*fbm(vec2(vW.x*16.,vW.z*.7))); alb*=1.-.5*j; rough=.06; mir=1.; coat=.5; }
  if(bump.x!=0.||bump.y!=0.){ vec3 X=aN.y>.6?vec3(1.,0.,0.):aN.x>aN.z?vec3(0.,0.,1.):vec3(1.,0.,0.), Y=aN.y>.6?vec3(0.,0.,1.):vec3(0.,1.,0.); N=normalize(N-X*bump.x-Y*bump.y); }
  rough=clamp(rough,.03,1.);
  // light that reaches this point
  vec3 E; float open=1.; if(uBaked>.5){ E=vL*uMood+vDay*uDay; open=clamp(dot(E,vec3(.4))*1.8+.12,0.,1.); } else { E=textureLod(uEnv,vec3(N.x,N.y,N.z),6.2).rgb*1.5+textureLod(uEnv,vec3(N.x*.3,1.,N.z*.3),5.5).rgb*1.5*max(N.y*.5+.5,0.); E+=.05; }
  float sh=suitShade(N); E*=1.-.62*sh; open*=1.-.3*sh;
  { vec3 L=uSuit-vW; float d2=dot(L,L); E+=uSuitCol*max(dot(N,L)/sqrt(d2)*.7+.3,0.)/(d2+.35); }
  vec3 Rf=reflect(-V,N); float nv=max(dot(N,V),0.); vec3 F0=mix(vec3(.04),alb,metal);
  float lod=rough*rough*3.2+rough*4.2; vec3 sp=uEnvK>.01?room(Rf,lod)*uEnvK:E*.5;
  if(mir>.01&&uFlatK>.01&&N.y>.5&&abs(vW.y-uFloorY)<.12){ vec4 c=uFlatM*vec4(vW,1.); vec2 u=c.xy/c.w+(N.xz-vN.xz)*.35; float l=1.+rough*16., b=.0011*exp2(l*.8); vec3 s=textureLod(uFlat,u+vec2(b,b*.6),l).rgb+textureLod(uFlat,u+vec2(-b,b*1.1),l).rgb+textureLod(uFlat,u+vec2(b*.7,-b),l).rgb+textureLod(uFlat,u+vec2(-b*.8,-b*.7),l).rgb; s*=.25; sp=mix(sp,min(s,vec3(6.)),uFlatK*mir); }
  vec4 a1=rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a4=min(a1.x*a1.x,exp2(-9.28*nv))*a1.x+a1.y; vec2 ab=vec2(-1.04,1.04)*a4+a1.zw;
  vec3 c=alb*(1.-metal)*E+sp*(F0*ab.x+ab.y)*mix(1.,open,.75);
  if(coat>0.){ float f=(.04+.96*pow(1.-nv,5.))*coat; c=c*(1.-f)+(uEnvK>.01?room(Rf,.6)*uEnvK:E)*f*mix(1.,open,.6); }
  gl_FragColor=vec4(c+em,1.); }`;
export function roomMaterial(baked = true) { return new THREE.ShaderMaterial({ uniforms: { ...R, uBaked: { value: baked ? 1 : 0 } }, vertexShader: VERT, fragmentShader: HEAD + BODY, side: baked ? THREE.FrontSide : THREE.FrontSide }); }
/* Clear glass: only what it mirrors and a breath of colour. */
export const glassMaterial = () => new THREE.ShaderMaterial({ uniforms: R, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: 'attribute vec4 aG; varying vec4 vG; varying vec3 vW,vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; vG=aG; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: `varying vec4 vG; varying vec3 vW,vN; uniform vec3 uEnvP,uB0,uB1; uniform samplerCube uEnv; uniform float uEnvK; void main(){ vec3 V=normalize(cameraPosition-vW), N=normalize(vN); if(dot(N,V)<0.) N=-N; vec3 d=reflect(-V,N), f=max((uB1-vW)/d,(uB0-vW)/d); float t=min(min(f.x,f.y),f.z); vec3 s=textureLod(uEnv,vW+d*max(t,0.)-uEnvP,1.2).rgb*uEnvK; float F=.05+.95*pow(1.-max(dot(N,V),0.),5.); gl_FragColor=vec4(min(s,vec3(3.))*F*.8+vG.rgb*vG.a*.25,vG.a+F*.35); }` });
/* The view outside the windows: a picture of the city taken once from this height. */
export const viewMaterial = tex => new THREE.ShaderMaterial({ uniforms: { t: { value: tex }, uAt: { value: new THREE.Vector3() } }, side: THREE.BackSide, depthWrite: true, vertexShader: 'varying vec3 vD; uniform vec3 uAt; void main(){ vec4 w=modelMatrix*vec4(position,1.); vD=w.xyz-uAt; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying vec3 vD; uniform samplerCube t; void main(){ gl_FragColor=vec4(min(textureLod(t,vD,0.).rgb,vec3(6.)),1.); }' });
/* Light drawn in the air: ALMA, plans and maps. Points and lines with their own colour and a little shimmer. */
export const airMaterial = () => new THREE.ShaderMaterial({ uniforms: { ...R, uSize: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, side: THREE.DoubleSide,
  vertexShader: 'varying vec3 vC; varying vec3 vW; uniform float uSize; void main(){ vC=color; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 p=viewMatrix*w; gl_Position=projectionMatrix*p; gl_PointSize=clamp(uSize/-p.z,1.,14.); }', fragmentShader: 'varying vec3 vC; varying vec3 vW; uniform float uTime,uTalk; void main(){ float s=.8+.2*sin(vW.y*160.-uTime*9.); gl_FragColor=vec4(vC*s*(1.+uTalk*.7),1.); }' });
