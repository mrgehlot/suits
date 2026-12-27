/* Rain and storms. This file decides what the weather does and draws what falls: rain, splashes, umbrellas and lightning.
   What the weather does to everything else is in the shared shaders: sky.js (clouds, haze, wet surfaces, street reflections),
   city.js (puddles) and post.js (drops on the visor). They all read the uniforms uWet, uRain, uCover and uFlash, set here once a frame.
   Keep it cheap: rain is moved entirely by the graphics card, and nothing here runs while the sky is clear. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, haze, STREET } from './sky.js';
import { clamp, damp, lerp, smooth, rng } from './util.js';
import * as CITY from './city.js';

export const WEATHER = { clear: 'Clear', rain: 'Rain', storm: 'Storm', change: 'Changing' };
const [LA, LB] = CITY.LAMP_AT; // where street lamps stand
const GOAL = { clear: [0, 0, 0], rain: [1, 0.55, 0], storm: [1, 1, 1] }; // clouds, rain, storm
const FALL = 9.5, R = Math.random, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* Streaks: each drop is drawn as the line it travels while the shutter is open, as seen from the moving camera. So rain falls
   straight when he stands, and rushes at him in flight. Three boxes of drops of different size travel along with the camera. */
function makeRain(n) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(77), A = new Float32Array(n * 4), K = [18, 46, 120];
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < n; i++) A.set([r(), r(), r(), K[i % 20 < 9 ? 0 : i % 20 < 16 ? 1 : 2]], i * 4);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uOff: { value: V() }, uRel: { value: V() }, uPx: { value: 0.002 }, uK: { value: 0 }, uAsp: { value: 1.6 }, uLamp: { value: 1 }, uGlowP: { value: V() }, uGlowC: { value: new THREE.Color() }, uHorizon: U.uHorizon, uZenith: U.uZenith, uNight: U.uNight, uFlash: U.uFlash },
    vertexShader: `attribute vec4 aP; uniform vec3 uOff,uRel,uGlowP,uGlowC,uHorizon,uZenith; uniform float uPx,uK,uNight,uAsp,uLamp; uniform vec4 uFlash; varying vec4 vC; varying float vX,vY;
      void main(){ float B=aP.w; vec3 c=cameraPosition, p=mod(aP.xyz*B+uOff-c,B)-B*.5+c, s=uRel*min(1.,B*.16/max(length(uRel),.001));
        vec4 a=viewMatrix*vec4(p,1.), b=viewMatrix*vec4(p-s,1.); float zn=-.12; vX=position.x; vY=position.y;
        if(a.z>zn&&b.z>zn){ gl_Position=vec4(2.,2.,2.,1.); vC=vec4(0.); return; }
        if(a.z>zn) a=mix(a,b,(a.z-zn)/(a.z-b.z)); if(b.z>zn) b=mix(b,a,(b.z-zn)/(b.z-a.z));
        vec4 v=mix(a,b,position.y), A=projectionMatrix*a, C=projectionMatrix*b; vec2 d=(C.xy/C.w-A.xy/A.w)*vec2(uAsp,1.); float l=length(d); vec2 n=l>1e-5?vec2(-d.y,d.x)/l:vec2(1.,0.);
        float z=max(-v.z,.12), real=.0021+.0016*B/46., w=max(real,uPx*z*.75); v.xy+=n*position.x*w; gl_Position=projectionMatrix*v;
        float D=length(p-c), fade=smoothstep(.35,1.6,D)*(1.-smoothstep(B*.30,B*.5,D));
        vec3 light=uHorizon*.75+uZenith*.35+vec3(.055,.06,.068)+vec3(.6,.7,1.)*uFlash.w*1.2;
        { vec3 g=p-uGlowP; light+=uGlowC*exp(-dot(g,g)*.06)/(1.+dot(g,g)*.7); } // the light of his thrusters
        if(p.y<13.&&p.y>-1.){ vec2 q=p.xz, e=abs(fract(q/110.)-.5)*110., f=vec2(abs(fract((q.x-${LB}.)/28.+.5)-.5),abs(fract((q.y-${LA}.)/28.+.5)-.5))*28.; float h=abs(p.y-6.); // and of the street lamps
          light+=uLamp*vec3(1.,.66,.36)*1.1*smoothstep(.2,.6,uNight)*(exp(-(pow(e.x-7.9,2.)+f.y*f.y+h*h*.5)*.06)+exp(-(pow(e.y-7.9,2.)+f.x*f.x+h*h*.5)*.06)); }
        vC=vec4(light,uK*fade*min(1.,real/w*1.9)*(B<20.?.42:B<50.?.55:.62)); }`,
    fragmentShader: 'varying vec4 vC; varying float vX,vY; void main(){ float a=vC.a*(1.-vX*vX)*smoothstep(0.,.25,vY)*smoothstep(1.,.6,vY); if(a<.003) discard; gl_FragColor=vec4(vC.rgb,a); }' });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 8; o.visible = false; return o;
}

/* A splash is a small crown and a ring, shown for a fifth of a second where a drop really lands: streets, roofs, bridges. */
function makeSplash(n) {
  const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)), P = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-99), 4); P.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', P); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uHorizon: U.uHorizon, uZenith: U.uZenith, uNight: U.uNight, uFlash: U.uFlash },
    vertexShader: `attribute vec4 aP; uniform float uTime; varying vec2 vQ; varying float vT,vS; void main(){ vT=(uTime-aP.w)/.22; vS=fract(aP.x*7.31+aP.z*3.17); vQ=position.xy; if(vT<0.||vT>1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
      vec4 v=viewMatrix*vec4(aP.xyz,1.); v.xyz+=(viewMatrix*vec4(0.,1.,0.,0.)).xyz*position.y*.11*(.6+.8*vS)+vec3(position.x*.15*(.6+.8*vS),0.,0.); gl_Position=projectionMatrix*v; }`,
    fragmentShader: `varying vec2 vQ; varying float vT,vS; uniform vec3 uHorizon,uZenith; uniform float uNight; uniform vec4 uFlash; void main(){ float a=0.;
      for(int i=0;i<6;i++){ float k=fract(vS*13.7+float(i)*.618), x=(k-.5)*1.7; vec2 p=vec2(x*.5*(.25+vT),(1.5+k)*vT*(1.-vT)*1.25+.03); vec2 d=(vQ-p)*vec2(1.3,1.); a+=smoothstep(.065,.015,length(d)); }
      a+=smoothstep(.09,.0,abs(length(vec2(vQ.x,vQ.y*5.))-vT*.48))*.55; a*=(1.-vT)*.55; if(a<.01) discard; gl_FragColor=vec4(uHorizon*.8+uZenith*.4+vec3(.05,.055,.06)+vec3(.06,.05,.035)*uNight+vec3(.6,.7,1.)*uFlash.w,min(a,.8)); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 7; o.visible = false; o.userData = { P, i: 0, n }; return o;
}

function makeUmbrellas(n) {
  const dome = new THREE.SphereGeometry(0.62, 16, 5, 0, Math.PI * 2, 0, 1.02).scale(1, 0.72, 1).translate(0, -0.12, 0), P = dome.attributes.position; // eight ribs pull the cloth down between them
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x); P.setY(i, P.getY(i) + 0.05 * (r / 0.53) ** 2 * (0.5 - 0.5 * Math.cos(a * 8))); } dome.computeVertexNormals();
  const pole = new THREE.CylinderGeometry(0.011, 0.011, 0.95, 5).translate(0, -0.15, 0), tip = new THREE.CylinderGeometry(0.006, 0.012, 0.08, 5).translate(0, 0.36, 0);
  const o = new THREE.InstancedMesh(mergeGeometries([dome, pole, tip]), haze(new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }), 'plain'), n);
  o.setColorAt(0, new THREE.Color()); o.count = 0; o.frustumCulled = false; o.receiveShadow = true; return o;
}

/* Lightning: a jagged line, halved again and again with ever smaller side steps, with a few branches. */
function makeBolt(n) {
  const g = new THREE.InstancedBufferGeometry(), at = () => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; }, A = at(), B = at();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aA', A); g.setAttribute('aB', B); g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uK: { value: 0 }, uPx: { value: 0.002 }, uAsp: { value: 1.6 }, uFog: U.uFog },
    vertexShader: `attribute vec4 aA,aB; uniform float uPx,uAsp; varying float vX,vK,vL; void main(){ vec4 a=viewMatrix*vec4(aA.xyz,1.), b=viewMatrix*vec4(aB.xyz,1.); vX=position.x; vK=aB.w; vL=length(a.xyz); if(a.z>-2.||b.z>-2.){ gl_Position=vec4(2.,2.,2.,1.); return; }
      vec4 v=mix(a,b,position.y); vec2 d=normalize((b.xy/b.z-a.xy/a.z)*-1.+1e-6); v.xy+=vec2(-d.y,d.x)*position.x*max(aA.w,uPx*-v.z*1.5)*3.; v.xy+=d*(position.y*2.-1.)*aA.w*.5; gl_Position=projectionMatrix*v; }`,
    fragmentShader: 'varying float vX,vK,vL; uniform float uK,uFog; void main(){ float x=abs(vX), c=smoothstep(.36,.14,x)*9.+pow(1.-x,3.)*1.1; gl_FragColor=vec4(vec3(.78,.86,1.)*c*uK*vK*exp(-vL*uFog*.9),1.); }' });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; o.visible = false;
  o.userData.make = (from, to) => {
    let k = 0; const line = (p, q, w, b, depth) => {
      let L = [p, q], amp = p.distanceTo(q) * 0.13; const gens = depth ? 4 : 6; for (let i = 0; i < gens; i++) { const M = []; for (let j = 0; j < L.length - 1; j++) M.push(L[j], L[j].clone().lerp(L[j + 1], 0.35 + R() * 0.3).add(V(R() - 0.5, (R() - 0.5) * 0.5, R() - 0.5).multiplyScalar(amp * 2))); M.push(L[L.length - 1]); L = M; amp *= 0.52; }
      const N = L.length - 1; for (let j = 0; j < N && k < n; j++) { const f = depth ? 1 - j / N * 0.85 : 1; A.setXYZW(k, L[j].x, L[j].y, L[j].z, w * f); B.setXYZW(k, L[j + 1].x, L[j + 1].y, L[j + 1].z, b * f); k++; }
      if (depth < 2) for (let j = 4; j < N * 0.8; j++) if (R() < (depth ? 0.05 : 0.09)) { const d = q.clone().sub(p).multiplyScalar(0.12 + R() * 0.22), s = d.length(); d.add(V(R() - 0.5, -0.1 * R(), R() - 0.5).multiplyScalar(s * 1.7)); line(L[j], L[j].clone().add(d), w * 0.45, b * 0.4, depth + 1); }
    };
    line(from, to, 0.9, 1, 0); g.instanceCount = k; A.needsUpdate = B.needsUpdate = true;
  };
  return o;
}

export default kit => {
  const { G, me, camera, scene, sky, save, store, people, touch, calm, sfx, audio, cast, surface, HOME, SEA } = kit, $ = id => document.getElementById(id), post = () => G.post;
  if (!WEATHER[save.weather] || (save.weather === 'change' && !save.weatherPicked)) save.weather = 'clear'; /* dry unless the player chose otherwise; older saves held 'change' without anyone choosing it */
  const rain = makeRain(touch ? 5000 : 14000), full = rain.geometry.attributes.aP.count, splash = makeSplash(touch ? 90 : 220), umb = makeUmbrellas(70), bolt = makeBolt(420), mine = [rain, splash, umb, bolt];
  scene.add(...mine); { const p = post(); G.renderer.setRenderTarget(p.tDrop); p.dropPass.render(G.renderer); G.renderer.setRenderTarget(null); } // prepared now, not at the first look through a wet visor
  const now = { cover: 0, rain: 0, storm: 0, wet: 0, open: 1, gust: 0 }, was = camera.position.clone(), vel = V(), wind = V(), drop = V(), off = rain.material.uniforms.uOff.value, UP = V(0, 1, 0), DOWN = V(0, -1, 0), a = V(), b = V();
  let plan = 'clear', left = 45, baked = 0, tick = 0, strike = null, next = 5, thunder = [], shown = '', seen = 0;
  /* Is there a street with lamps around here? The larger city says so itself. */
  const lamps = p => CITY.street ? [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]].some(([x, z]) => CITY.street(p.x + x, p.z + z)) : Math.hypot(p.x, p.z) < 1460;
  const goal = () => GOAL[save.weather === 'change' ? plan : save.weather];
  const apply = () => { sky.weather(now.cover, now.storm); U.uCover.value = now.cover; };
  /* The light that surfaces reflect is a picture of the sky, taken again when the weather has really changed. */
  const retake = () => { baked = now.cover + now.storm * 0.5; kit.rebake?.(); };
  function snap() { const [c, r, s] = goal(); now.cover = c; now.rain = r; now.storm = s; now.wet = r ? 1 : 0; apply(); if (Math.abs(now.cover + now.storm * 0.5 - baked) > 0.1) retake(); }
  function restart() { plan = 'clear'; left = 35 + R() * 20; next = 4 + R() * 4; }

  /* ---------- choosing ---------- */
  const draw = () => { const w = $('weather'); if (w) w.value = save.weather; const q = $('q-weather'); if (q) q.textContent = `Weather: ${WEATHER[save.weather]}`; };
  const pick = id => { save.weather = id; save.weatherPicked = true; store(); restart(); if (id === 'change' && now.rain > 0.1) plan = 'rain'; snap(); draw(); if (G.state === 'pause') G.render(); };
  const cycle = () => { const k = Object.keys(WEATHER); pick(k[(k.indexOf(save.weather) + 1) % k.length]); };
  if ($('weather')) { $('weather').innerHTML = Object.entries(WEATHER).map(([id, n]) => `<option value="${id}">${n}</option>`).join(''); $('weather').onchange = e => pick(e.target.value); }
  $('q-weather')?.addEventListener('click', cycle);
  draw();

  /* ---------- lightning ---------- */
  function flash() {
    const c = camera.position, look = camera.getWorldDirection(a).clone(), ahead = Math.atan2(look.x, look.z), th = ahead + (R() < 0.75 ? (R() - 0.5) * 1.9 : R() * 6.283), D = 420 + R() ** 1.5 * 2300, tower = R() < 0.22 && c.distanceTo(HOME) > 260 && G.state === 'play';
    const p = tower ? V(HOME.x, 0, 0) : V(c.x + Math.sin(th) * D, 0, c.z + Math.cos(th) * D); const h = cast(b.set(p.x, 1150, p.z), DOWN, 1200); p.y = h ? 1150 - h.t : SEA; if (p.y < SEA) p.y = SEA;
    const far = Math.hypot(p.x - c.x, p.z - c.z), sheet = !tower && R() < 0.3, top = V(p.x + (R() - 0.5) * 500, 760 + R() * 200, p.z + (R() - 0.5) * 500);
    if (!sheet) bolt.userData.make(top, p); const pulses = [[0, 1], [0.075 + R() * 0.05, 0.5 + R() * 0.3]]; if (R() < 0.5) pulses.push([0.21 + R() * 0.12, 0.6 + R() * 0.4]);
    strike = { t: 0, p, far, sheet, pulses, k: (sheet ? 0.32 : 1) * lerp(1.15, 0.3, clamp(far / 2600)) }; U.uFlash.value.set(top.x - c.x, Math.max(120, top.y - c.y), top.z - c.z, 0).normalize();
    thunder.push({ at: Math.min(7, far / 343), far, soft: sheet });
  }
  function lightning(dt) {
    if (now.storm > 0.6 && now.rain > 0.5) { next -= dt; if (next <= 0) { flash(); next = 5 + R() * 11; } }
    for (const q of thunder) if ((q.at -= dt) <= 0) { const f = clamp(1 - q.far / 3200, 0.16, 1); sfx.thunder?.(f, q.far < 900 && !q.soft); if (q.far < 500 && !q.soft && !calm) kit.jolt(0.16); } thunder = thunder.filter(q => q.at > 0);
    const F = U.uFlash.value; if (!strike) { F.w = 0; bolt.visible = false; return; }
    strike.t += dt; const t = strike.t; let j = 0; if (calm) j = 0.3 * Math.sin(Math.PI * clamp(t / 0.7)); else for (const [at, k] of strike.pulses) if (t >= at) j = Math.max(j, k * Math.exp(-(t - at) / 0.06), k * 0.22 * Math.exp(-(t - at) / 0.22));
    F.w = j * strike.k; bolt.visible = !strike.sheet && j > 0.02; bolt.material.uniforms.uK.value = j; if (t > 1.1) { strike = null; F.w = 0; bolt.visible = false; }
  }

  /* ---------- umbrellas ---------- */
  const o3 = new THREE.Object3D(), col = new THREE.Color(), CLOTH = ['#17191c', '#1d2430', '#22262a', '#7d2b2b', '#2c4a5e', '#b98a35', '#8d9698', '#3c4f3a'];
  function umbrellas() {
    let i = 0; const k = smooth(0.12, 0.4, now.rain); if (k > 0) for (const x of people.list) {
      if (i >= umb.instanceMatrix.count) break; if (x.id < 0.3 || x.st !== 'walk' || x.arm > 0.4 || x.film > 0.3) continue; const d = x.p.distanceTo(camera.position); if (d > 95) continue;
      const s = clamp(k * 1.6 - x.id * 0.6), y = x.yaw; if (s < 0.05) continue; o3.position.set(x.p.x + Math.sin(y) * 0.12 - Math.cos(y) * 0.1, x.p.y + 1.92 * x.h + Math.abs(Math.sin(x.ph)) * 0.02, x.p.z + Math.cos(y) * 0.12 + Math.sin(y) * 0.1);
      o3.rotation.set(0.1 + wind.z * 0.02, y, wind.x * -0.02); o3.scale.set(s, 1, s); o3.updateMatrix(); umb.setMatrixAt(i, o3.matrix); umb.setColorAt(i, col.set(CLOTH[x.id * 997 % CLOTH.length | 0])); i++; }
    umb.count = i; if (i) { umb.instanceMatrix.needsUpdate = true; umb.instanceColor.needsUpdate = true; }
  }

  return {
    id: 'weather', actors: () => mine,
    state: () => ({ ...now, plan, left }), snap, flash, pick,
    frame(dt) {
      const room = G.room, inn = room?.on || room?.busy, play = G.state === 'play'; tick++;
      if (G.state === 'menu') { if (shown !== 'menu') { shown = 'menu'; restart(); snap(); draw(); } } else if (shown !== 'play') { shown = 'play'; if (save.weather === 'change') restart(); snap(); }
      if (save.weather === 'change' && play && !inn && (left -= dt) <= 0) { plan = plan === 'clear' ? (R() < 0.6 ? 'rain' : 'storm') : plan === 'rain' && R() < 0.6 ? 'storm' : 'clear'; left = (plan === 'clear' ? 70 : 60) + R() * 45; }
      // clouds come first, then the rain; the streets take a while to get wet and longer to dry
      const [c, r, s] = goal(), go = (x, to, sec) => { const d = to - x, m = dt / sec; return Math.abs(d) <= m ? to : x + Math.sign(d) * m; }, old = now.cover + now.storm;
      now.cover = go(now.cover, r ? c : now.rain > 0.15 ? 1 : c, 9); now.storm = go(now.storm, s, 7); now.rain = go(now.rain, now.cover > 0.6 ? r : 0, 7); now.wet = now.rain > 0.05 ? go(now.wet, 1, 14) : go(now.wet, 0, 50);
      if (inn) { U.uWet.value = U.uRain.value = 0; U.uFlash.value.w = 0; audio.weather?.(now.rain * (room.on ? 0.12 : 0.4), 0); mine.forEach(o => { o.visible = false; }); post().drops(0, 0); was.copy(camera.position); strike = null; return; }
      if (now.cover + now.storm !== old) apply(); const want = now.cover + now.storm * 0.5; if (Math.abs(want - baked) > 0.2 && now.cover === (r ? c : now.cover) && now.storm === s && (r || !now.cover)) retake();
      U.uWet.value = now.wet; U.uRain.value = now.rain; lightning(dt); const wet = now.rain > 0.01; rain.visible = wet; splash.visible = wet; umb.visible = wet; seen = Math.max(0, seen - dt);
      if (!wet) { post().drops(0, 0); audio.weather?.(0, 0); was.copy(camera.position); umb.count = 0; return; }

      // wind: a slow swing, with gusts in a storm
      now.gust = Math.sin(G.t * 0.7) * Math.sin(G.t * 0.31 + 2); wind.set(1.4 + 4.2 * now.storm + now.gust * (0.8 + 3.4 * now.storm), 0, 0.6 + 2 * now.storm * Math.sin(G.t * 0.23)); drop.copy(wind).setY(-FALL);
      a.subVectors(camera.position, was); if (dt > 0) { a.divideScalar(dt); if (a.length() > 1500 || a.length() > 60 && a.length() > me.v.length() * 3 + 60) a.copy(me.v); vel.lerp(a, damp(14, dt)); } was.copy(camera.position);
      if (tick % 9 === 0) { const h = cast(camera.position, UP, 70); now.roof = h && h.t > 0.5 ? 0 : 1; now.lit = lamps(camera.position) ? 1 : 0; } now.open = lerp(now.open, now.roof ?? 1, damp(4, dt));
      off.addScaledVector(drop, dt); for (const q of ['x', 'y', 'z']) off[q] %= 18 * 46 * 120; // a whole number of every box, so nothing jumps
      const u = rain.material.uniforms, h = G.renderer.domElement.height, px = 2 * Math.tan(camera.fov * Math.PI / 360) / h; u.uRel.value.copy(drop).sub(vel).multiplyScalar(calm ? 0.012 : 1 / 42); u.uPx.value = px; u.uLamp.value = lerp(u.uLamp.value, now.lit ?? 1, damp(3, dt)); u.uAsp.value = camera.aspect; u.uK.value = now.open * smooth(0, 0.2, now.rain) * (1 - 0.45 * smooth(60, 220, vel.length())); /* at great speed the streaks are long and fill the picture, so they grow fainter */ rain.geometry.instanceCount = Math.round(full * (0.25 + 0.75 * now.rain) * Math.min(1, (1 + G.quality()) / 4)); // fewer drops at the low picture levels
      u.uGlowP.value.copy(me.p); u.uGlowC.value.copy(kit.suit.glowCol || col.set('#8ff5dc')).multiplyScalar(0.05 + 1.6 * clamp(me.thrust || 0) + 2 * (me.beam || 0)); bolt.material.uniforms.uPx.value = px;
      // splashes near the camera, on whatever is really there
      const D = splash.userData; if (vel.length() < 70 && now.open > 0.5) { const n = Math.min(12, Math.ceil(D.n * dt / 0.24 * now.rain)); camera.getWorldDirection(a); const l = Math.hypot(a.x, a.z) || 1; for (let i = 0; i < n; i++) { const d = 1.5 + R() ** 1.4 * 17, w = (R() - 0.5) * (4 + d * 1.3); b.set(camera.position.x + a.x / l * d - a.z / l * w, camera.position.y + 3, camera.position.z + a.z / l * d + a.x / l * w); const q = cast(b, DOWN, 26); if (!q || q.n.y < 0.9) continue; const y = b.y - q.t; if (y < SEA + 0.3) continue; D.i = (D.i + 1) % D.n; D.P.setXYZW(D.i, b.x, y + 0.01, b.z, G.t + R() * 0.03); } D.P.needsUpdate = true; }
      umbrellas();
      // drops on the visor, only when looking through it
      const sp = me.v.length(); post().drops(play && save.view === 2 ? (0.3 + 0.45 * now.rain) * lerp(0.4, 1, now.open) : 0, smooth(16, 60, sp));
      audio.weather?.(now.rain * lerp(0.45, 1, now.open), smooth(0, 1, now.storm), smooth(40, 160, sp));
    },
    on: { wear() { seen = 0; } },
    /* What the wet street shows besides buildings: him, the cars and the traffic lights. main.js calls this before each street reflection. */
    street() { if (seen > 0) return; seen = 3; const add = o => o?.traverse(q => { q.layers.enable(STREET); }); add(kit.suit.root); add(kit.traffic.m); add(kit.traffic.far); if (!this.once) { this.once = true; scene.traverse(o => { if (o.isMesh && /^signal/.test(o.material.customProgramCacheKey?.() || '')) o.layers.enable(STREET); }); add(kit.fx.glow?.mesh); } },
  };
};
