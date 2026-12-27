import * as THREE from 'three';
import { WEAK } from './weak.js';
import { GLSL_NOISE, GLSL_SURF, noisePixels, rng } from './util.js';

const C = h => new THREE.Color(h);
export const TIMES = {
  dawn:  { label: 'Dawn',  sun: [-62, 9],  zenith: '#3d6596', horizon: '#f2b8a0', ground: '#4d4a55', sunCol: '#ffb98a', sunI: 3.2, glow: 0.5, night: 0.35, fog: 0.00013, env: 1.1, cloud: '#ffe2d6', shade: '#8d86a6', exp: 0.95 },
  day:   { label: 'Day',   sun: [17, 40],  zenith: '#1a58ad', horizon: '#b4d2e6', ground: '#59636a', sunCol: '#ffe9c8', sunI: 7.3, glow: 0.2, night: 0.0, fog: 0.00006, env: 0.80, cloud: '#ffffff', shade: '#8fa3b8', exp: 0.86 },
  dusk:  { label: 'Dusk',  sun: [5, 16],  zenith: '#2f65a8', horizon: '#e2b48c', ground: '#43414b', sunCol: '#ffb673', sunI: 8.6, glow: 0.3, night: 0.32, fog: 0.00009, env: 1.0, cloud: '#ffc79a', shade: '#7a7490', exp: 0.92 },
  night: { label: 'Night', sun: [40, 38],  zenith: '#060b1a', horizon: '#1d2c46', ground: '#0b0f18', sunCol: '#9db8e8', sunI: 0.75, glow: 0.12, night: 1.0, fog: 0.00013, env: 1.0, cloud: '#33425e', shade: '#0e1524', exp: 1.25 },
};

/* The same hours under a closed sky. Night here means how far lamps and windows are switched on. */
const GREY = {
  dawn:  { zenith: '#49545f', horizon: '#8b9097', ground: '#3b3e42', sunCol: '#c9c3c0', cloud: '#a3a6ab', shade: '#4d545d', night: 0.62, exp: 0.98 },
  day:   { zenith: '#5d6a76', horizon: '#a3adb4', ground: '#4b5257', sunCol: '#d9dfe4', cloud: '#c3cacf', shade: '#66717b', night: 0.42, exp: 0.86 },
  dusk:  { zenith: '#343d4a', horizon: '#6b6c74', ground: '#2e3036', sunCol: '#b5a9a4', cloud: '#7e7f87', shade: '#383f4a', night: 0.75, exp: 1.06 },
  night: { zenith: '#0d1119', horizon: '#282d36', ground: '#0a0c10', sunCol: '#8fa3c4', cloud: '#2b303a', shade: '#0c1017', night: 1, exp: 1.5 },
};

/* Uniforms shared by every material, so one change re-lights the whole world. */
export const U = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: C('#fff') },
  uZenith: { value: C('#fff') }, uHorizon: { value: C('#fff') }, uGround: { value: C('#fff') },
  uCloud: { value: C('#fff') }, uShade: { value: C('#fff') },
  uGlow: { value: 1 }, uNight: { value: 0 }, uFog: { value: 0.0002 },
  uTops: { value: null }, uTopsK: { value: new THREE.Vector4() }, uGlassK: { value: 1 }, uBias: { value: 0 }, uMirror: { value: null }, uMirrorM: { value: new THREE.Matrix4() }, uMirrorK: { value: 0 }, uPark: { value: null }, uSurf: { value: null }, uLeaf: { value: null }, uShop: { value: null },
  uWet: { value: 0 }, uRain: { value: 0 }, uCover: { value: 0 }, uFlash: { value: new THREE.Vector4(0, 1, 0, 0) }, // weather.js: how wet, how much rain, how closed the sky is, and lightning (where from, how bright)
  uStreet: { value: null }, uStreetM: { value: new THREE.Matrix4() }, uStreetK: { value: 0 },
  uCityMap: { value: null }, uCityM: { value: new THREE.Matrix4() }, uMidMap: { value: null }, uMidM: { value: new THREE.Matrix4() }, uMidT: { value: 0.3 },
  uNoise: { value: (() => {
    const px = noisePixels(), h = new Uint16Array(px.length); for (let i = 0; i < px.length; i++) h[i] = THREE.DataUtils.toHalfFloat(px[i]);
    const t = new THREE.DataTexture(h, 1024, 1024, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
  })() },
};
export const STATIC = 1; // layer of the things that throw building shadows
export const MIRROR = 3; // layer of the things the bay reflects
export const STREET = 4; // layer of the things only a wet street reflects: the suit, cars, traffic lights

/* Buildings never move, so their shadows are drawn once into two maps and then only looked up: a wide one
   for the whole city, and a finer one around the player that is redrawn after they have flown some way.
   Only the suit's own small shadow is drawn every frame. */
const CITY_SUN = /* glsl */`
uniform highp sampler2DShadow uCityMap,uMidMap; uniform mat4 uCityM,uMidM; uniform float uMidT;
float citySun(){
  vec3 n=normalize(cross(dFdx(vHazeW),dFdy(vHazeW))); if(dot(n,cameraPosition-vHazeW)<0.) n=-n;
  vec3 c=(uMidM*vec4(vHazeW+(n+uSunDir)*uMidT,1.)).xyz; vec2 e=abs(c.xy-.5); float k=smoothstep(.5,.44,max(e.x,e.y)), s=1.; c.z=min(c.z,.99999);
  if(k>0.) s=(texture(uMidMap,c+vec3(.0002,.0005,0.))+texture(uMidMap,c+vec3(-.0005,.0002,0.))+texture(uMidMap,c+vec3(.0003,-.0005,0.)))/3.;
  if(k<1.){ vec3 f=(uCityM*vec4(vHazeW+(n+uSunDir)*4.,1.)).xyz; float w=any(lessThan(f,vec3(0.)))||any(greaterThan(f,vec3(1.)))?1.:texture(uCityMap,f); s=mix(w,s,k); }
  return s; }`;
/* Slow phones: one look into the shadow map instead of three, no drifting mist, and rough surfaces take their shine from the light all round. */
const LITE = WEAK ? s => s.replace(/if\(k>0\.\) s=\(texture\(uMidMap[^;]*;/, 'if(k>0.) s=texture(uMidMap,c);').replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', 'vec3 iblRadiance = material.roughness < .5 ? getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) : iblIrradiance * .3183;')) : s => s;
/* Streets are lit by more than the sky: sunlit walls and paving throw warm light into the shade. */
const BOUNCE = 'uSunCol*vec3(1.,.95,.87)*.42*(1.-.85*uNight)*(1.-smoothstep(10.,110.,vHazeW.y))*step(-3.,vHazeW.y)';
/* Lightning lights everything from its side for a moment. */
const FLASH = 'uFlash.w*vec3(.62,.72,1.)*(.5+2.6*max(dot((vec4(normal,0.)*viewMatrix).xyz,uFlash.xyz),0.))';
/* Rain makes a surface darker and smoother, most of all where it faces up. Metal keeps its colour. */
const WET = `if(uWet>.01){ float up_=(vec4(normal,0.)*viewMatrix).y, w_=uWet*mix(.45,1.,smoothstep(.1,.85,up_))*step(-.25,up_); diffuseColor.rgb*=1.-.40*w_*(1.-metalnessFactor)*smoothstep(.2,.6,roughnessFactor); roughnessFactor=mix(roughnessFactor,min(roughnessFactor,.30),w_*.75); }
#include <lights_physical_fragment>`;
/* Lamps that do not reach a pixel are skipped instead of being worked out and multiplied by nothing. */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('getAmbientLightIrradiance( ambientLightColor );', `getAmbientLightIrradiance( ambientLightColor )+${BOUNCE}*(1.-.8*uCover)+${FLASH};`).replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;)/, '$1\n\t\tdirectLight.color *= citySun();')
  .replace(/(getPointLightInfo\([^;]*;[\s\S]*?)(RE_Direct\([^;]*;)/, '$1if(directLight.color.r+directLight.color.g+directLight.color.b>.0005){ $2 }');

/* Mist that lies low over the ground and drifts: how much of it stands between the camera and a point. */
const MIST = /* glsl */`
float mist(vec3 w,float L){ float low=1.-smoothstep(5.,130.,w.y); if(low<=0.||L<150.) return 0.;
  float n=fbm(w.xz*.0052+vec2(uTime*.012,uTime*.005)+w.y*.004);
  return (1.-exp(-(L-150.)*uFog*2.6))*low*smoothstep(.34,.74,n)*.62; }`;

export const GLSL_SKY = /* glsl */`
uniform vec3 uSunDir,uSunCol,uZenith,uHorizon,uGround; uniform float uGlow,uNight,uFog,uTime,uWet,uRain,uCover; uniform vec4 uFlash;
vec3 skyBase(vec3 d){
  float y=max(d.y,0.); float m=max(dot(d,uSunDir),0.);
  vec3 c=mix(uHorizon,uZenith,1.-exp(-y*4.2));
  c+=uSunCol*uGlow*(.32*pow(m,5.)*exp(-y*3.)+.5*pow(m,48.));
  if(uFlash.w>0.) c+=vec3(.42,.52,.85)*uFlash.w*(.16+.75*pow(max(dot(d,uFlash.xyz),0.),5.));
  return d.y<0.?mix(c,uGround,smoothstep(0.,-.25,d.y)):c;
}
` + (WEAK ? 'float mist(vec3 w,float L){ return 0.; }' : MIST);

/* Distance haze that thins with height and warms towards the sun. */
const FOG = /* glsl */`
{ vec3 rd=vHazeW-cameraPosition; float L=length(rd); rd/=max(L,.001);
  float a=max(cameraPosition.y,0.)*.0016,b=max(vHazeW.y,0.)*.0016;
  float dens=abs(b-a)>.001?(exp(-a)-exp(-b))/(b-a):exp(-a);
  float f=1.-exp(-L*uFog*max(dens,0.)*1.9*(.55+.45*smoothstep(300.,3500.,L)));
  f=1.-(1.-clamp(f,0.,1.))*(1.-mist(vHazeW,L));
  gl_FragColor.rgb=mix(gl_FragColor.rgb,skyBase(normalize(vec3(rd.x,max(rd.y,0.02),rd.z))),f); }`;

/* The eye gets used to blue light in the shade, a picture does not: most of the blue is taken out of the light from the sky. */
const SHADE = 'reflectedLight.indirectDiffuse*=mix(vec3(1.62,1.30,1.02),vec3(1.08,1.,.96),uNight);';
const MOVES = new Set(['cars', 'people', 'armour', 'sheet', 'blend', 'gear', 'giant', 'flesh', 'cloth', 'rubble', 'mover']), END = '#include <dithering_fragment>';
export const moving = mat => { mat.customProgramCacheKey = () => 'moving'; mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace(END, END + '\ngl_FragColor.a=0.;'); }; return mat; };
export function haze(mat, key, extra) {
  mat.fog = false;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHazeW;')
      .replace('#include <fog_vertex>', 'vHazeW=cameraPosition+transpose(mat3(viewMatrix))*mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHazeW;\n' + GLSL_NOISE + GLSL_SURF + GLSL_SKY + CITY_SUN)
      .replace('#include <lights_physical_fragment>', WET)
      .replace('#include <lights_fragment_begin>', LIGHTS).replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + SHADE)
      .replace('#include <fog_fragment>', FOG);
    extra?.(sh); sh.fragmentShader = LITE(sh.fragmentShader);
    if (MOVES.has(key) && !mat.transparent) sh.fragmentShader = sh.fragmentShader.replace(END, END + (key === 'cars' ? '\ngl_FragColor.a=1.-vRun;' : '\ngl_FragColor.a=0.;')); // a parked car stands still
  };
  return mat;
}

const GC = new THREE.Color(), HALF = new THREE.Vector3(0.5, 0.5, 0.5), T1 = new THREE.Vector3(), T2 = new THREE.Vector3(), T3 = new THREE.Vector3();

export class Sky {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uDetail: { value: 1 } }, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: GLSL_NOISE + GLSL_SKY + /* glsl */`
        varying vec3 vD; uniform vec3 uCloud,uShade; uniform float uDetail;
        void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d); float m=dot(d,uSunDir);
          float hide=0.;
          if(d.y>.015){
            vec2 p=d.xz/(d.y+.09)*1.15+uTime*.0035;
            float n=fbm(p), k=smoothstep(mix(.47,.10,uCover),mix(.76,.46,uCover),n);
            float lit=clamp((n-fbm(p+uSunDir.xz*.16))*3.2+.55,0.,1.);
            vec3 cc=mix(uShade,uCloud,lit)+uSunCol*uGlow*pow(max(m,0.),10.)*.55*(1.-k);
            if(uCover>.01){ float b=fbm(p*.62+uTime*.004+5.), e=fbm(p*2.1-uTime*.006); cc=mix(cc,mix(uShade,uCloud,smoothstep(.28,.74,b*.65+e*.35))*(.72+.5*e),uCover); cc+=vec3(.5,.6,.95)*uFlash.w*(.2+2.6*pow(max(dot(d,uFlash.xyz),0.),7.))*(.35+1.3*e); }
            float wisp=smoothstep(.45,.85,fbm(p*vec2(.35,1.7)+11.))*.28;
            hide=(k*mix(.86,1.,uCover)+wisp*(1.-k))*smoothstep(.015,.16,d.y);
            if(uNight>.8){ vec2 s=d.xz/(d.y+.4)*190.; float r=h21(floor(s)); vec2 q=fract(s)-.5;
              c+=vec3(.8,.88,1.)*step(.985,r)*smoothstep(.22,.0,length(q))*(.4+.6*fract(r*77.))*uDetail; }
            c=mix(c,cc,hide);
          }
          float disc=smoothstep(.99955,.9998,m);
          c+=uSunCol*disc*(uNight>.8?1.6:14.)*(1.-hide*.9)*uDetail*(1.-uCover);
          gl_FragColor=vec4(c,1.); }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.mat);
    this.dome.frustumCulled = false; this.dome.renderOrder = 3; // after the city, so hidden sky costs nothing
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight('#fff', 4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(WEAK ? 512 : 1024);
    this.sun.shadow.bias = -0.0004;
    scene.add(this.sun, this.sun.target);
    this.sun.layers.enable(STATIC); this.setShadow(3); this.mid = { half: 45, at: new THREE.Vector3(1e9, 0, 0) };

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(this.dome.geometry, this.mat));
    this.envScene.children[0].frustumCulled = false;
    this.makeClouds();
    const map = n => { const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(n, n, { depthTexture: d, format: THREE.RedFormat, generateMipmaps: false }); };
    this.cityRT = map(WEAK ? 2048 : matchMedia('(pointer:coarse)').matches ? 3072 : 4096); this.midRT = map(WEAK ? 1024 : 2048); U.uCityMap.value = this.cityRT.depthTexture; U.uMidMap.value = this.midRT.depthTexture;
    for (const t of [this.cityRT, this.midRT]) { renderer.setRenderTarget(t); renderer.clear(); } renderer.setRenderTarget(null);
    this.sunCam = new THREE.OrthographicCamera(); this.sunCam.layers.set(STATIC);
    this.depthMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false, colorWrite: false });
  }

  /* Draw everything that stands still, as seen from the sun, into a shadow map around `at`. */
  drawMap(rt, m, at, half, back) {
    const r = this.renderer, cam = this.sunCam, auto = r.shadowMap.autoUpdate, old = r.getRenderTarget(); cam.left = cam.bottom = -half; cam.right = cam.top = half; cam.near = 10; cam.far = back * 2; cam.updateProjectionMatrix();
    cam.position.copy(at).addScaledVector(U.uSunDir.value, back); cam.lookAt(at); cam.updateMatrixWorld();
    r.shadowMap.autoUpdate = false; this.scene.overrideMaterial = this.depthMat; r.setRenderTarget(rt); r.clear(); r.render(this.scene, cam); r.setRenderTarget(old); this.scene.overrideMaterial = null; r.shadowMap.autoUpdate = auto;
    m.makeTranslation(0.5, 0.5, 0.5).scale(HALF).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }

  /* Something that stood still has moved: draw the building shadows again. */
  /* The wide map covers the whole of the game's own city; in New York it goes along with the player. */
  all() { this.before?.(); this.drawMap(this.cityRT, U.uCityM.value, this.wide, 2600, 7600); }
  wide = new THREE.Vector3();
  renew() { this.all(); this.mid.at.set(1e9, 0, 0); }

  /* Draw the static world once from the sun, then once around the skyline for reflections. */
  bake(hide = [], shadows = true) { this.lum0 = this.lum();
    const r = this.renderer, auto = r.shadowMap.autoUpdate, old = this.scene.children.map(o => o.visible); if (shadows) { this.all(); this.drawMap(this.midRT, U.uMidM.value, T3.set(0, 330, 40), 45, 1600); this.mid.at.set(1e9, 0, 0); } else this.before?.();
    r.shadowMap.autoUpdate = false; this.scene.children.forEach((o, i) => { o.visible = old[i] && !hide.includes(o); });
    this.mat.uniforms.uDetail.value = 0.12; const mid = U.uMidM.value.clone(); U.uMidM.value.makeTranslation(9, 9, 0);
    const next = this.pmrem.fromScene(this.scene, 0, 1, 14000, { size: 256, position: new THREE.Vector3(0, 210, 560) });
    this.mat.uniforms.uDetail.value = 1; U.uMidM.value.copy(mid); this.scene.environment = next.texture; this.light(); this.cityEnv?.dispose(); this.cityEnv = next;
    this.scene.children.forEach((o, i) => { o.visible = old[i]; }); r.shadowMap.autoUpdate = auto;
  }

  /* What the bay reflects: the skyline and the sky once more, small, from below the surface. Trees, cars, lamps and the suit are left out.
     Uses the same prepared surfaces and lamps as the main picture, so nothing new has to be prepared for it. */
  mirror(camera, y, rt, street = false) {
    const r = this.renderer, cam = this.mirCam ||= new THREE.PerspectiveCamera(), e = camera.matrixWorld.elements, V3 = THREE.Vector3; cam.layers.set(MIRROR); if (street) cam.layers.enable(STREET);
    const p = new V3(e[12], 2 * y - e[13], e[14]), look = new V3(e[12] - e[8], 2 * y - e[13] + e[9], e[14] - e[10]); cam.up.set(e[4], -e[5], e[6]); cam.position.copy(p); cam.lookAt(look); cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix); (street ? U.uStreetM : U.uMirrorM).value.makeTranslation(0.5, 0.5, 0.5).scale(HALF).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // move the near plane onto the water, so nothing below it gets in the way
    const pl = new THREE.Plane(new V3(0, 1, 0), -(y - 0.5)).applyMatrix4(cam.matrixWorldInverse), c = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), m = cam.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(c.x) + m[8]) / m[0], (Math.sign(c.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]); c.multiplyScalar(2 / c.dot(q)); m[2] = c.x; m[6] = c.y; m[10] = c.z + 1; m[14] = c.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const auto = r.shadowMap.autoUpdate, old = r.getRenderTarget(); r.shadowMap.autoUpdate = false; this.mat.uniforms.uDetail.value = 0; U.uStreet.value = U.uMirror.value = null; if (street) U.uStreetK.value = 0; /* never read from the picture being drawn */ r.setRenderTarget(rt); r.clear(); r.render(this.scene, cam); r.setRenderTarget(old); this.mat.uniforms.uDetail.value = 1; r.shadowMap.autoUpdate = auto; (street ? U.uStreet : U.uMirror).value = rt.texture;
  }

  /* The weather over the present hour: `cover` closes the sky, `storm` darkens it further. Cheap enough for every frame. */
  weather(cover, storm) { this.cover = cover; this.storm = storm; if (this.time) { this.tone(); this.light(); } }
  tone() {
    const t = TIMES[this.time], g = GREY[this.time], k = this.cover || 0, s = this.storm || 0, m = (a, b) => a + (b - a) * k, dark = 1 - (this.time === 'night' ? 0.15 : 0.38) * s;
    for (const [n, q] of [['uSunCol', 'sunCol'], ['uZenith', 'zenith'], ['uHorizon', 'horizon'], ['uGround', 'ground'], ['uCloud', 'cloud'], ['uShade', 'shade']]) { const c = U[n].value.set(t[q]); if (k) c.lerp(GC.set(g[q]).multiplyScalar(q === 'sunCol' ? 1 : dark), k); }
    U.uGlow.value = m(t.glow, 0.05); U.uNight.value = t.night > 0.8 ? 1 : Math.min(0.79, m(t.night, g.night) + 0.12 * s * (1 - t.night)); U.uFog.value = (t.fog + k * 0.00021 + s * 0.00013) * (this.thin || 1);
    this.sun.color.copy(U.uSunCol.value); this.sun.intensity = t.sunI * m(1, 0.13) * (1 - 0.45 * s); this.exp = m(t.exp, g.exp);
  }
  /* The picture of the sky that lights the world is only taken now and then; between two, its strength follows the sky. */
  lum() { const a = U.uHorizon.value, b = U.uZenith.value; return (a.r + b.r) * 0.3 + (a.g + b.g) * 0.55 + (a.b + b.b) * 0.15 + 1e-3; }
  light() { const t = TIMES[this.time]; this.scene.environmentIntensity = (t.env + (Math.max(t.env, 1) - t.env) * (this.cover || 0)) * Math.min(3, this.lum() / (this.lum0 || this.lum())) * (this.time === 'night' ? 1 + 0.5 * (this.cover || 0) : 1); }

  setShadow(range) {
    this.range = range; const c = this.sun.shadow.camera;
    c.left = c.bottom = -range; c.right = c.top = range; c.near = 1; c.far = 2400; c.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.008; this.sun.shadow.radius = 2;
  }

  /* Keep the suit's shadow window on the suit, snapped to whole texels so edges do not crawl, and renew
     the building shadows around the player once they have left the middle of the last drawing. */
  follow(p, ahead, half) {
    const q = this.range * 2 / this.sun.shadow.mapSize.x, s = U.uSunDir.value, right = T1.set(0, 1, 0).cross(s).normalize(), up = T2.copy(s).cross(right), t = this.sun.target.position;
    const a = Math.round(p.dot(right) / q) * q, b = Math.round(p.dot(up) / q) * q, d = p.dot(s);
    t.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(s, d); this.sun.position.copy(t).addScaledVector(s, 1200);
    if (Math.hypot(p.x - this.wide.x, p.z - this.wide.z) > 900) { this.wide.set(Math.round((p.x + (ahead?.x || 0) * 500) / 100) * 100, 0, Math.round((p.z + (ahead?.z || 0) * 500) / 100) * 100); this.all(); }
    T3.copy(p); if (ahead) T3.addScaledVector(ahead, half * 0.4);
    if (this.mid.half !== half || T3.distanceToSquared(this.mid.at) > (half * (WEAK ? 0.3 : 0.17)) ** 2) { this.mid.half = half; this.mid.at.copy(T3); U.uMidT.value = Math.max(0.05, half * 2 / this.midRT.width * 1.4); this.drawMap(this.midRT, U.uMidM.value, T3, half, 1600); }
  }

  makeClouds() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'), r = rng(5);
    for (let i = 0; i < 46; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * 30, x = 64 + Math.cos(a) * d, y = 66 + Math.sin(a) * d * 0.7, s = 9 + r() * 22;
      const G = g.createRadialGradient(x, y, 0, x, y, s);
      G.addColorStop(0, 'rgba(255,255,255,.26)'); G.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = G; g.fillRect(0, 0, 128, 128);
    }
    const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
    const P = [], S = [], n = 34, m = 11;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, d = 700 + r() * 4200, y = 640 + r() * 330, w = 130 + r() * 190;
      for (let k = 0; k < m; k++) {
        const s = w * (0.6 + r() * 0.9);
        P.push(Math.cos(a) * d + (r() - 0.5) * w * 2.4, y + (r() - 0.3) * w * 0.35, Math.sin(a) * d + (r() - 0.5) * w * 1.3);
        S.push(s, r() * 6.28);
      }
    }
    geo.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 3));
    geo.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(S), 2));
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, map: { value: new THREE.CanvasTexture(cv) } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 aP; attribute vec2 aS; varying vec2 vU,vR; varying vec3 vW; uniform float uTime;
        void main(){ vec3 c=aP; vec2 cc=floor(cameraPosition.xz/1.); c.x=mod(c.x+uTime*3.-cc.x+5500.,11000.)-5500.+cc.x; c.z=mod(c.z-cc.y+5500.,11000.)-5500.+cc.y; float s=sin(aS.y),k=cos(aS.y);
          vU=uv; vR=mat2(k,-s,s,k)*(uv-.5)+.5; vec4 v=viewMatrix*vec4(c,1.); v.xy+=position.xy*aS.x*vec2(1.5,.9);
          vW=c+vec3(0.,position.y*aS.x,0.); gl_Position=projectionMatrix*v; }`,
      fragmentShader: GLSL_NOISE + GLSL_SKY + `varying vec2 vU,vR; varying vec3 vW; uniform sampler2D map; uniform vec3 uCloud,uShade;
        void main(){ float e=fbm(vR*3.6+floor(vW.y)*.0+vR.yx*1.3); float a=smoothstep(.16,.62,texture2D(map,vR).a*1.25+(e-.5)*1.15-.12); a*=smoothstep(.5,.2,length(vU-.5));
          vec3 rd=vW-cameraPosition; float L=length(rd); rd/=L;
          vec3 c=mix(uShade,uCloud,smoothstep(.15,.8,vU.y+(e-.5)*.7))+uSunCol*uGlow*pow(max(dot(rd,uSunDir),0.),8.)*.5;
          c=mix(c,skyBase(normalize(vec3(rd.x,max(rd.y,.02),rd.z))),1.-exp(-L*uFog*.9));
          a*=smoothstep(25.,200.,L)*.62*(1.-.85*uCover); if(a<.004) discard; gl_FragColor=vec4(c,a); }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    geo.instanceCount = n * m; mesh.frustumCulled = false; mesh.renderOrder = 5;
    this.scene.add(mesh);
  }

  set(name) {
    const t = TIMES[name], [az, el] = t.sun.map(v => v * Math.PI / 180);
    U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    this.time = name; this.tone(); this.lum0 = this.lum(); this.renderer.toneMappingExposure = this.exp;
    this.mat.uniforms.uDetail.value = 0.12;
    this.env?.dispose();
    this.env = this.pmrem.fromScene(this.envScene, 0.01, 0.1, 10);
    this.mat.uniforms.uDetail.value = 1;
    this.scene.environment = this.env.texture;
    this.light();
  }
}
