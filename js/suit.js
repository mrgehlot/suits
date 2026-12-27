import * as THREE from 'three';
import { loft, rng, damp, smooth, clamp, lerp, D, GLSL_NOISE, simplify } from './util.js';
import { haze, U } from './sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { skin, panel, tube, spike, shatter, ribbon, block } from './armour.js';
import { SHEET, SHEET_BOX } from './sheets.js';
import { BLENDER, model, loadModel, armour } from './blend.js';
import { RIG, nightshade } from './rigs.js';
import { palm, light, screen, show } from './palm.js';

const DESIGN = { nightshade }; // drawn in code, worn only by the boss Goshawk

export const SUITS = {
  heron: {
    name: 'Heron', role: 'All-rounder', text: 'Black plates over teal, with a dark glass visor and a swept crest. Steady in a hover, quick to turn.',
    main: '#1d2224', second: '#0f8f9c', glow: '#6dffc4', finish: 'gunmetal',
    bulk: 1, speed: 235, armour: 100, blast: 12, missiles: 6, turn: 1,
  },
  tracer: {
    name: 'Tracer', role: 'Striker', text: 'Black plates edged in burnt orange, drawn in lines of orange light. The fastest suit of all: hold boost and it reaches Mach 10. Thin armour.',
    main: '#232428', second: '#b8440d', glow: '#ff5a14', finish: 'gunmetal',
    bulk: 0.96, speed: 285, top: 3480, armour: 80, blast: 10, missiles: 4, turn: 1.25,
  },
  classic: {
    name: 'Classic', role: 'Fighter', text: 'Deep red plates over gold, worn bright at the edges, with nothing on it that is not needed. Hits hard with the palms and takes a lot of punishment.',
    main: '#700d15', second: '#b5893a', glow: '#ffc070', finish: 'gunmetal',
    bulk: 1.08, speed: 225, armour: 130, blast: 16, missiles: 6, turn: 0.95,
  },
  bulwark: {
    name: 'Bulwark', role: 'Heavy', text: 'Black plates, thick and overlapping, over old gold, with a full face of black glass. Twelve missiles. Slower, and hard to knock down.',
    main: '#212226', second: '#a8843f', glow: '#ffd48a', finish: 'gunmetal',
    bulk: 1.16, speed: 185, armour: 170, blast: 18, missiles: 12, turn: 0.78,
  },
  stealth: {
    name: 'Stealth', role: 'Hunter', text: 'Slim black plates over dark red, a triangle of red light on the chest and one thin line over the helmet. Ten missiles and a sharp turn.',
    main: '#1b1c20', second: '#8a0f1c', glow: '#ff3a30', finish: 'gunmetal',
    bulk: 0.95, speed: 250, armour: 95, blast: 11, missiles: 10, turn: 1.15,
  },
};
/* Ready-made paint, one tap each. */
export const SCHEMES = {
  heron: { 'Black and teal': ['#1d2224', '#0f8f9c', '#6dffc4', 'gunmetal'], 'Titanium and teal': ['#97918a', '#1b7484', '#6dffc4', 'gunmetal'], 'Black and orange': ['#4a4c50', '#c8551c', '#ff9a2e', 'gunmetal'], 'Slate and lime': ['#6d767c', '#33383b', '#a8f56a', 'gunmetal'] },
  tracer: { 'Black and orange': ['#232428', '#b8440d', '#ff5a14', 'gunmetal'], 'Black and cyan': ['#4b4d51', '#26272a', '#12c8ff', 'gunmetal'], 'Silver and magenta': ['#9a9da5', '#3c3e46', '#f0007c', 'gunmetal'] },
  classic: { 'Red and gold': ['#700d15', '#b5893a', '#ffc070', 'gunmetal'], 'Gunmetal': ['#8f9195', '#45474a', '#dcefff', 'gunmetal'], 'Sand': ['#9a8a6c', '#3d3a35', '#ffe2b0', 'gunmetal'], 'Deep green': ['#34463d', '#171c1a', '#c8ffe0', 'gunmetal'] },
  bulwark: { 'Black and gold': ['#212226', '#a8843f', '#ffd48a', 'gunmetal'], 'Gunmetal': ['#8f9195', '#45474a', '#dcefff', 'gunmetal'], 'Desert': ['#8a7657', '#4a4032', '#ffd9a0', 'gunmetal'], 'Midnight': ['#27303f', '#15191f', '#9fc8ff', 'gunmetal'] },
  stealth: { 'Black and red': ['#1b1c20', '#8a0f1c', '#ff3a30', 'gunmetal'], 'Night grey': ['#5f6267', '#2e3034', '#dcefff', 'gunmetal'], 'Blackout': ['#2c2e32', '#17181a', '#ff5a3c', 'gunmetal'], 'Deep blue': ['#35435c', '#1a1f29', '#8fd0ff', 'gunmetal'] },
};
export const FINISH = {
  gunmetal: { label: 'Gunmetal', roughness: 0.62, metalness: 0.92, clearcoat: 0, clearcoatRoughness: 0.4 },
  gloss: { label: 'Gloss', roughness: 0.28, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06 },
  satin: { label: 'Satin', roughness: 0.42, metalness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.35 },
  matte: { label: 'Matte', roughness: 0.72, metalness: 0.1, clearcoat: 0, clearcoatRoughness: 0.5 },
  metal: { label: 'Bare metal', roughness: 0.26, metalness: 1, clearcoat: 0.2, clearcoatRoughness: 0.2 },
  titanium: { label: 'Titanium', roughness: 0.46, metalness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.3 },
  stone: { label: 'Stone', roughness: 0.46, metalness: 0.05, clearcoat: 0.14, clearcoatRoughness: 0.35 },
  pearl: { label: 'Pearl', roughness: 0.36, metalness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.14, iridescence: 1 },
};

/* Panel seams, scuffs and fasteners as a height map, turned into a normal map, plus a roughness map. */
function detail() {
  const n = 512, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d'), r = rng(21);
  g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 9000; i++) { const v = 118 + r() * 20 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.beginPath(); g.arc(r() * n, r() * n, 1 + r() * 4, 0, 7); g.fill(); } // cast grain
  for (let i = 0; i < 26; i++) { const x = r() * n, y = r() * n, a = r() * 6.3, l = 6 + r() * 26; g.strokeStyle = `rgba(70,70,70,${0.2 + r() * 0.5})`; g.lineWidth = 0.7 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } // nicks
  const h = g.getImageData(0, 0, n, n).data, H = (x, y) => h[(((y + n) % n) * n + (x + n) % n) * 4] / 255;
  const out = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * 2.2, dy = (H(x, y - 1) - H(x, y + 1)) * 2.2, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
    out.data[i] = (dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const tex = c => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2.4, 2.4); t.anisotropy = 8; return t; };
  const normal = tex(cv), c2 = document.createElement('canvas'); c2.width = c2.height = n;
  const q = c2.getContext('2d'); q.fillStyle = '#c4c4c4'; q.fillRect(0, 0, n, n);
  for (let i = 0; i < 500; i++) { q.strokeStyle = `rgba(${r() < 0.5 ? '255,255,255' : '90,90,90'},${0.05 + r() * 0.16})`; q.lineWidth = 0.5 + r() * 1.4; const x = r() * n, y = r() * n, a = r() * 6.3, l = 4 + r() * 50; q.beginPath(); q.moveTo(x, y); q.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); q.stroke(); }
  for (let i = 0; i < 60; i++) { const x = r() * n, y = r() * n, s = 20 + r() * 70, G = q.createRadialGradient(x, y, 0, x, y, s); G.addColorStop(0, `rgba(255,255,255,${r() * 0.2})`); G.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = G; q.fillRect(0, 0, n, n); }
  const rough = tex(c2);
  const c3 = document.createElement('canvas'); c3.width = c3.height = 32; const w = c3.getContext('2d');
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = (x + y) % 4 < 2 ? 90 : 200; w.fillStyle = `rgb(${v},${v},${v})`; w.fillRect(x * 8, y * 8, 8, 8); }
  const weave = tex(c3); weave.repeat.set(120, 120);
  return { normal, rough, weave };
}

/* Light from the sky and the sun that grazes the outline of the suit and lifts it off the background. */
const RIM = `{ float rf=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),4.); vec3 V=normalize(cameraPosition-vHazeW); totalEmissiveRadiance+=mix(uHorizon*.35,uSunCol*.75,pow(max(dot(-V,uSunDir)*.5+.5,0.),3.))*rf*(uNight>.8?.6:1.)*.55; }`;
export const WEAR = { 0: 'Factory new', 1: 'Used', 2: 'Battle-worn' };
/* Paint chips to bare metal along plate edges, with grime settling into the seams. */
const worn = (mat, wear) => haze(mat, 'armour', sh => {
  sh.uniforms.uWear = wear;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aE; varying float vE; varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE=aE; vP=position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vE; varying vec3 vP; uniform float uWear; float gW,gD;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 q=vP.xy*31.+vP.zx*23.; float n=fbm(q), m=fbm(q*4.3+5.); gW=smoothstep(.60,.72,vE*.62+n*.42+m*.22-.35+uWear*.085)*min(uWear,1.);
        gW=max(gW,smoothstep(.76,.78,m+(uWear-1.)*.045)*step(.55,n)*step(1.5,uWear)*.8); gD=smoothstep(.35,.8,fbm(q*.35+9.))*uWear*.22+smoothstep(.75,1.,vE)*.25*uWear;
        diffuseColor.rgb=mix(diffuseColor.rgb*(1.-gD),vec3(.34,.33,.31),gW); }
      vec3 wb=clamp(vec3(dot(uSunCol,vec3(.3333)))/max(uSunCol,vec3(.02)),.5,2.2); wb=mix(vec3(1.),wb/max(wb.g,.01),.6*smoothstep(.25,.45,1.-uSunCol.b/max(uSunCol.r,.01))); diffuseColor.rgb*=wb;`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(min(1.,roughnessFactor+gD*.5),.6,gW);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor*(1.-gD),1.,gW);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + RIM);
});

/* Armour painted from a design sheet. The picture holds three layers, not colours: glow (blue), zone (green: 0 main, 1 second)
   and shading with seams (red, near black is fabric), so paint schemes still apply. Front, side and back pictures blend by the way the surface faces. */
const sheetTex = {}, sheetPix = {};
/* Each suit's picture is fetched the first time that suit is shown, and kept. */
const sheetJob = {};
export const hasSheet = id => BLENDER.includes(id) ? !!model(id) : !SHEET[id] || sheetJob[id] === true;
export const loadSheets = (ids = Object.keys(SUITS)) => Promise.all(ids.filter(id => !hasSheet(id)).map(id => BLENDER.includes(id) ? loadModel(id) : sheetJob[id] ||= new Promise(done => { const ok = () => { sheetJob[id] = true; done(); }; const t = sheetTex[id] = new THREE.TextureLoader().load(`tex/${id}.webp`, () => {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = 1470; c.height = 1060; g.drawImage(t.image, 0, 0, 1470, 1060); g.filter = 'blur(3px)'; g.drawImage(t.image, 0, 0, 1470, 1060); sheetPix[id] = g.getImageData(0, 0, 1470, 1060).data; ok(); }, undefined, () => ok()); t.anisotropy = 8; })));
const sheeted = (mat, u) => haze(mat, 'sheet', sh => {
  Object.assign(sh.uniforms, u); sh.uniforms.uFine = u.uFine ||= { value: 1 };
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFB; attribute vec3 aSd,aLn; varying vec4 vFB; varying vec3 vSd,vLn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFB=aFB; vSd=aSd; vLn=aLn;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vFB; varying vec3 vSd,vLn; uniform sampler2D uSheet; uniform vec3 uSecond,uHot; uniform float uHeat,uRelief,uInk,uFine; float gZone,gDark,gLit,gRub,gWeave;`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 ln=normalize(vLn); float sF=smoothstep(-.12,.12,ln.z), sS=vSd.z*smoothstep(.68,.88,abs(ln.x)); vec2 uvF=ln.z>0.?vFB.xy:vFB.zw;
      vec4 dF=vec4(dFdx(uvF),dFdy(uvF)), dS=vec4(dFdx(vSd.xy),dFdy(vSd.xy)); if(max(abs(dF.x)+abs(dF.y),abs(dF.z)+abs(dF.w))>.02) dF=vec4(0.);
      vec3 tx=mix(texture2D(uSheet,vFB.zw).rgb,texture2D(uSheet,vFB.xy).rgb,sF); tx=mix(tx,texture2D(uSheet,vSd.xy).rgb,sS);
      float gInk=tx.r*tx.r*4.; gZone=smoothstep(.3,.7,tx.g); gDark=(1.-smoothstep(.14,.4,gInk))*(1.-gZone); gLit=smoothstep(.06,.75,tx.b);
      diffuseColor.rgb=mix(mix(diffuseColor.rgb,uSecond,gZone),vec3(.09,.125,.19),gDark)*mix(1.,pow(gInk,uInk),.96)*(1.-gLit*.7);
      float gH=min(gInk,1.25), gX=dFdx(gH), gY=dFdy(gH); vec3 gT=vec3(gH,gH+gX,gH+gY)*uRelief; // from afar the relief comes from neighbouring pixels, which is free
      if(vViewPosition.z<3.2){ vec2 q=sS>.5?vSd.xy:uvF; vec4 dq=sS>.5?dS:dF; gT=vec3(tx.r,textureGrad(uSheet,q+dq.xy,dq.xy,dq.zw).r,textureGrad(uSheet,q+dq.zw,dq.xy,dq.zw).r); if(abs(sS-.5)<.49||abs(sF-.5)<.49) gT.x=textureGrad(uSheet,q,dq.xy,dq.zw).r; gT=min(gT*gT*4.,1.25)*uRelief; }
      /* Up close only: brushing along the metal, and carbon weave in the dark parts. p is in metres; the weave fades out before it is finer than a pixel. */
      gRub=gWeave=0.; { vec2 p=mix(uvF,vSd.xy,step(.5,sS))*vec2(2.894,2.087); vec4 dp=mix(dF,dS,step(.5,sS))*vec4(2.894,2.087,2.894,2.087); float nr=uFine*(1.-smoothstep(2.,3.2,vViewPosition.z));
        if(nr>0.){ vec2 b=vec2(24.,.9); gRub=(textureGrad(uNoise,p*b,dp.xy*b,dp.zw*b).r-.5)*nr*(1.-gDark); vec2 c=p*620.; float f=620.*max(length(dp.xy),length(dp.zw)); vec2 w=fract(c); gWeave=sin(3.1416*(mod(floor(c.x)+floor(c.y),4.)<2.?w.x:w.y))*gDark*nr*(1.-smoothstep(.2,.5,f)); }
        diffuseColor.rgb*=1.+gRub*.13; diffuseColor.rgb+=gWeave*.022; }
      vec3 wb=clamp(vec3(dot(uSunCol,vec3(.3333)))/max(uSunCol,vec3(.02)),.5,2.2); wb=mix(vec3(1.),wb/max(wb.g,.01),.6*smoothstep(.25,.45,1.-uSunCol.b/max(uSunCol.r,.01))); diffuseColor.rgb*=wb;`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor+gZone*.07*uFine+gRub*.4,.62-gWeave*.3,gDark); roughnessFactor=clamp(roughnessFactor+(1.-min(gInk,1.))*.35,0.05,1.);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-gDark*.6;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1); vec3 gr=sign(dt)*((gT.y-gT.x)*r1+(gT.z-gT.x)*r2); float ad=abs(dt), gl=length(gr); if(ad>1e-14&&gl>0.) normal=normalize(ad*normal-gr*min(1.,.4*ad/gl)); }`)
    .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal=normalize(mix(nonPerturbedNormal,normal,.7));')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=(1.-gDark)*min(1.2,gInk);\n#endif\n material.specularColor*=clamp(gInk,.15,1.4)*(1.-gDark*.7)*wb;\n#ifdef USE_IRIDESCENCE\nmaterial.iridescence*=(1.-gDark)*(1.-gZone);\n#endif')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=mix(uHot,uHot*.3+vec3(.7,.62,.55),pow(gLit,5.)*.5)*gLit*uHeat;\n' + RIM);
});

/* Where every point of a plate sits on the front, back and side pictures of its sheet. */
const clipAt = (T, y) => { let i = 1; while (i < T.length - 1 && y > T[i][0]) i++; const [a, u] = T[i - 1], [b, v] = T[i]; return u + (v - u) * clamp((y - a) / (b - a)); };
function project(geo, id, name, relief) {
  const S = SHEET[id];
  const limb = /[RL]$/.test(name), s = name.endsWith('L') ? -1 : 1, n = limb ? name.slice(0, -1) : name, [bx, by, bw, bh] = SHEET_BOX, P = geo.attributes.position, fb = new Float32Array(P.count * 4), sd = new Float32Array(P.count * 3);
  const map = ([ox, oy, ex, ey, L]) => { const dx = ex - ox, dy = ey - oy, l = Math.hypot(dx, dy); return (y, a) => [ox - dx * y / L + dy / l * a * S.s, oy - dy * y / L - dx / l * a * S.s]; }, F = map(S.front[n]), Q = S.side[n] && !(S.oneSide?.includes(name)) ? map(S.side[n]) : null, flat = n === 'chest' || n === 'hips';
  /* The pictures also carve the surface: fabric sits below the plates, seams and light lines are cut into them. */
  const D = relief && sheetPix[id], N = geo.attributes.normal, look = (u, v) => { const X = clamp(Math.round(u * 1469), 0, 1469), Y = clamp(Math.round((1 - v) * 1059), 0, 1059), i = (Y * 1470 + X) * 4, r = D[i] / 127.5, g = D[i + 1] / 255; return -0.002 * smooth(0.3, 0.7, g) - 0.0035 * smooth(0.05, 0.6, D[i + 2] / 255) - 0.004 * (1 - smooth(0.35, 0.8, r * r)); };
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), toe = n === 'an' ? z * 0.19 : 0, [u, v] = F(y, x * s + toe), a = (u - S.cx) * s, q = [(S.cx + a - bx) / bw, 1 - (v - by) / bh, (S.bx - a - bx) / bw, 1 - (v - by) / bh]; fb.set(q, i * 4);
    let w = 0; if (Q) { let [p, q] = Q(y, -z); if (flat) p = Math.min(p, clipAt(S.clip, q)); sd.set([(p - bx) / bw, 1 - (q - by) / bh, w = flat ? 1 - smooth(0.02, 0.07, z) : 1], i * 3); }
    if (D) { const nz = smooth(-0.12, 0.12, N.getZ(i)), sw = w * smooth(0.68, 0.88, Math.abs(N.getX(i))), h = (nz * look(q[0], q[1]) + (1 - nz) * look(q[2], q[3])) * (1 - sw) + (sw ? sw * look(sd[i * 3], sd[i * 3 + 1]) : 0); P.setXYZ(i, x + N.getX(i) * h, y + N.getY(i) * h, z + N.getZ(i) * h); }
  }
  if (D) { const ln = N.array.slice(); reNormal(geo); geo.setAttribute('aLn', new THREE.BufferAttribute(ln, 3)); } else geo.setAttribute('aLn', new THREE.BufferAttribute(N.array.slice(), 3));
  geo.setAttribute('aFB', new THREE.BufferAttribute(fb, 4)); geo.setAttribute('aSd', new THREE.BufferAttribute(sd, 3));
}
/* Smooth normals for a triangle soup: corners at the same place share one normal. */
function reNormal(geo) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, m = new Map(), key = i => Math.round(P[i] * 2e4) + ',' + Math.round(P[i + 1] * 2e4) + ',' + Math.round(P[i + 2] * 2e4), K = [];
  for (let i = 0; i < P.length; i += 9) {
    const ax = P[i + 3] - P[i], ay = P[i + 4] - P[i + 1], az = P[i + 5] - P[i + 2], bx = P[i + 6] - P[i], by = P[i + 7] - P[i + 1], bz = P[i + 8] - P[i + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    for (let c = 0; c < 9; c += 3) { const k = key(i + c); let v = m.get(k); if (!v) m.set(k, v = [0, 0, 0]); v[0] += x; v[1] += y; v[2] += z; K.push(v); }
  }
  K.forEach((v, i) => { const l = Math.hypot(...v) || 1; const x = N[i * 3] * 0.45 + v[0] / l * 0.55, y = N[i * 3 + 1] * 0.45 + v[1] / l * 0.55, z = N[i * 3 + 2] * 0.45 + v[2] / l * 0.55, m = Math.hypot(x, y, z) || 1; N[i * 3] = x / m; N[i * 3 + 1] = y / m; N[i * 3 + 2] = z / m; });
}

/* Hip and knee angles of a person over one stride, in degrees, every 5% from the moment the heel touches. */
const ZERO2 = [0, 0], X1 = new THREE.Vector3(1, 0, 0);
const GAIT = {
  hip: [30, 29, 26, 21, 16, 11, 6, 1, -4, -8, -11, -10, -4, 6, 16, 25, 31, 34, 34, 32], knee: [5, 11, 17, 18, 16, 12, 9, 6, 5, 6, 10, 19, 34, 50, 60, 62, 55, 40, 22, 8],
  runHip: [42, 40, 35, 27, 17, 7, -2, -8, -8, -2, 9, 22, 35, 46, 54, 58, 58, 55, 50, 45], runKnee: [18, 30, 40, 43, 39, 31, 23, 20, 30, 50, 72, 92, 104, 108, 104, 92, 72, 48, 28, 17],
  // a sprinter at top speed, from measured athletes: thigh 30 forward at the touch, 25 behind at the push, 76 at its highest; the knees pass each other as the other foot lands, the heel folded under the hip
  topHip: [28, 19, 6, -9, -21, -27, -25, -18, -8, 4, 17, 33, 50, 62, 69, 69, 63, 53, 42, 34], topKnee: [17, 23, 26, 23, 20, 30, 50, 76, 101, 121, 130, 128, 118, 103, 86, 72, 59, 44, 29, 19],
};
export class Suit {
  constructor(cfg) {
    const d = detail(); this.wear = { value: 1 };
    this.sheet = { uSheet: { value: null }, uSecond: { value: new THREE.Color() }, uHot: { value: new THREE.Color() }, uHeat: { value: 3 }, uRelief: { value: 0.0016 }, uInk: { value: 1 } };
    this.mats = {
      armour: armour(),
      skin: sheeted(new THREE.MeshPhysicalMaterial({ roughnessMap: d.rough }), this.sheet),
      main: worn(new THREE.MeshPhysicalMaterial({ normalMap: d.normal, normalScale: new THREE.Vector2(0.55, 0.55), roughnessMap: d.rough }), this.wear),
      second: worn(new THREE.MeshPhysicalMaterial({ normalMap: d.normal, normalScale: new THREE.Vector2(0.55, 0.55), roughnessMap: d.rough }), this.wear),
      metal: haze(new THREE.MeshStandardMaterial({ color: '#8b9296', roughness: 0.32, metalness: 1, roughnessMap: d.rough }), 'plain'),
      under: haze(new THREE.MeshStandardMaterial({ color: '#17191b', roughness: 0.62, metalness: 0.25, roughnessMap: d.weave, bumpMap: d.weave, bumpScale: 0.15 }), 'plain'),
      glow: haze(new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.2 }), 'plain'),
      visor: haze(new THREE.MeshPhysicalMaterial({ color: '#05080a', roughness: 0.06, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.3 }), 'plain'),
      trim: haze(new THREE.MeshStandardMaterial({ color: '#a8895c', roughness: 0.34, metalness: 1 }), 'plain'),
      steel: haze(new THREE.MeshStandardMaterial({ color: '#4c4f50', roughness: 0.46, metalness: 1, roughnessMap: d.rough }), 'plain'),
      film: haze(new THREE.MeshPhysicalMaterial({ color: '#7fa6bd', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.4, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }), 'plain'),
      ember: haze(new THREE.MeshStandardMaterial({ color: '#0a0a0a', roughness: 0.4 }), 'plain'),
    };
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    this.core = new THREE.PointLight('#fff', 1.2, 6, 2); this.wash = new THREE.PointLight('#fff', 0, 16, 1.8); this.wash.position.y = -0.25; this.root.add(this.wash); this.core.layers.enable(1); this.wash.layers.enable(1); this.stride = 0; this.k = {}; this.fire = [0, 0]; this.build(cfg, cfg.id);
  }

  build(cfg, id) {
    this.cfg = cfg; this.id = id; this.plates = []; this.jets = [];
    this.body.clear(); this.J = {};
    const J = this.J, M = this.mats, B = cfg.bulk, self = this;
    const joint = (n, par, x, y, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); (par || this.body).add(g); g.name = n; return J[n] = g; };
    this.geos?.forEach(g => g.dispose()); this.geos = []; this.bin = new Map(); this.lods = []; this.near = true;
    const mesh = (j, geo, mat, anim, flat) => {
      const carve = mat === 'skin'; if (mat === 'shell') mat = 'skin';
      if (flat) geo.computeVertexNormals(); if (geo.index) geo = geo.toNonIndexed(); const n = geo.attributes.position.count;
      if (!geo.attributes.aE) geo.setAttribute('aE', new THREE.Float32BufferAttribute(new Float32Array(n), 1)); for (const k in geo.attributes) if (!['position', 'normal', 'uv', 'aE'].includes(k)) geo.deleteAttribute(k); if (mat === 'skin') project(geo, id, j.name, carve);
      const b = this.bin.get(j) || this.bin.set(j, {}).get(j); (b[mat] ||= []).push(geo); return geo;
    };
    // sections are [y, half width, front, back, x, z, squareness, a0, a1]
    const S = rows => rows.map(([y, w, f, b = f, x = 0, z = 0, p = 2.3, a0 = 0, a1 = 360]) => ({ y, w, f, b, x, z, p, a0, a1 }));
    const under = (j, rows, side = 1) => mesh(j, loft(S(rows), { side, nu: 24, nv: 14, caps: true }), 'under');
    const plate = (j, mat, rows, t = 0.012, side = 1, o = {}) => mesh(j, loft(S(rows), { t, side, nu: 22, nv: 14, ...o }), mat);
    const solid = (j, mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) => mesh(j, geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), mat);
    const ring = (r, t, seg = 28) => new THREE.TorusGeometry(r, t, 10, seg);
    /* A thruster port: a flat vent set into the plate, `sx` times as wide as it is deep. Exhaust leaves along local -y. */
    const port = (par, id, x, y, z, r, len, rz = 0, sx = 1, sides = 28) => {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.z = rz; par.add(g);
      if (this.made && this.id !== 'classic' && /^palm/.test(id)) { /* a smooth palm (palm.js) */ } else if (rig.metal) { // a machined nozzle: bezel, dark throat, light ring, guide vanes and a glowing core round a centre body
        const turn = (m, p, n = sides) => mesh(g, new THREE.LatheGeometry(p.map(([a, y]) => new THREE.Vector2(a * r, y * r)), n).scale(sx, 1, 1), m);
        turn('metal', [[0.84, -0.02], [0.92, -0.2], [1.02, -0.2], [1.12, -0.06], [1.1, 0.12]]); turn('under', [[0.62, 0], [0.7, -0.03], [0.85, -0.03]]); turn('ember', [[0.54, -0.05], [0.63, -0.05]]); turn('metal', [[0.42, 0], [0.45, -0.12], [0.51, -0.12], [0.55, 0]]); turn('ember', [[0.001, -0.02], [0.43, -0.02]]); turn('metal', [[0.001, -0.17], [0.08, -0.14], [0.15, 0]], 12);
        for (let i = 0; i < 12; i++) mesh(g, new THREE.BoxGeometry(r * 0.035, r * 0.13, r * 0.24).translate(0, -r * 0.06, r * 0.72).rotateY(i * Math.PI / 6).scale(sx, 1, 1), 'metal');
      } else {
      const rim = new THREE.TorusGeometry(r, r * 0.16, 8, sides).rotateX(Math.PI / 2).scale(sx, 1, 1), vane = [];
      mesh(g, rim, 'metal'); mesh(g, new THREE.CircleGeometry(r * 0.92, sides).rotateX(Math.PI / 2).scale(sx, 1, 1), 'ember');
      for (let i = -1; i <= 1; i++) vane.push(new THREE.BoxGeometry(r * 0.09, r * 0.2, r * 1.8).translate(i * r * 0.5 * sx, -r * 0.08, 0)); vane.forEach(v => mesh(g, v, 'metal')); }
      const f = new THREE.Mesh(FLAME_GEO, flameMat(this.glowCol)); f.position.y = -r * 0.1; f.frustumCulled = false; f.renderOrder = 8; g.add(f);
      const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex(), color: '#fff', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); h.position.y = -r * 0.5; h.renderOrder = 8; g.add(h);
      f.userData = { id, r, len, sx, g, h, k: 0, seed: this.jets.length * 1.7 }; this.jets.push(f); return g;
    };

    /* ---- designed suits: skeleton first, then the design hangs plates on it ---- */
    const made = this.made = BLENDER.includes(id) ? model(id) : null, P = made?.points || {}, rig = this.rig = made ? { ...made.rig, port: [P.palmR?.r ?? 0.028, P.ballR?.r ?? 0.032, P.heelR?.r ?? 0.026], ballZ: P.ballR?.at[2] ?? 0.12, heelZ: P.heelR?.at[2] ?? -0.03 } : RIG[id]; {
      const hips = joint('hips', null, 0, rig.hipY), chest = joint('chest', hips, 0, rig.chest), neck = joint('neck', chest, 0, rig.neck); joint('head', neck, 0, rig.head, 0.01);
      J.core = new THREE.Object3D(); J.core.position.set(...(P.core?.at || [0, 0.25, 0.2])); chest.add(J.core, this.core); this.core.position.copy(J.core.position).z += 0.12;
      const each = f => { f(1, 'R'); f(-1, 'L'); };
      each((s, n) => {
        const sh = joint('sh' + n, chest, s * rig.shX, rig.shY, rig.shZ || 0); joint('cap' + n, sh, 0, 0); joint('wr' + n, joint('el' + n, sh, 0, -rig.upper), 0, -rig.fore);
        const an = joint('an' + n, joint('kn' + n, joint('hp' + n, hips, s * rig.hipX, -rig.hipDrop), 0, -rig.thigh), 0, -rig.shin);
        const [, r1, r2] = rig.port; port(an, 'sole' + n, s * (P.ballR?.at[0] || 0), -rig.sole - 0.002, rig.ballZ, r1, r1 * 40, 0, 1.12); port(an, 'heel' + n, s * (P.heelR?.at[0] || 0), -rig.sole - 0.002, rig.heelZ, r2, r2 * 36, 0, 1);
        J['sole' + n] = new THREE.Object3D(); J['sole' + n].position.y = -rig.sole; an.add(J['sole' + n]); J['tip' + n] = new THREE.Object3D(); J['tip' + n].position.set(s * 0.05, -0.05, -0.04); J['wr' + n].add(J['tip' + n]);
      });
      const v = new THREE.Vector3(), q = new THREE.Quaternion(), X = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), m4 = new THREE.Matrix4();
      const onSkin = (S, a, y, lift, side, geo, mat, j) => { S.at(a, y, v); S.normal(a, y, nrm); v.addScaledVector(nrm, lift); if (side < 0) { v.x *= -1; nrm.x *= -1; } mesh(j, geo.applyMatrix4(m4.compose(v, q.setFromUnitVectors(X, nrm), new THREE.Vector3(1, 1, 1))), mat); };
      const plate2 = (j, mat, S, pts, o) => [panel(S, pts, o)].flat().forEach(g => mesh(j, g, mat));
      if (made) this.dress(made, port, rig); else DESIGN[id]({
        J, sheet: SHEET[id], pair: each, plate: plate2,
        both: (j, mat, S, pts, o) => { plate2(j, mat, S, pts, { ...o, side: 1 }); plate2(j, mat, S, pts, { ...o, side: -1 }); },
        body: (j, S, { mat = 'under', ...o } = {}) => mesh(j, tube(S, o), mat),
        raw: (j, mat, geo) => mesh(j, geo, mat),
        spike: (j, mat, p0, p1, w, h, o) => mesh(j, spike(p0, p1, w, h, o), mat),
        disc: (j, mat, r, l, x, y, z, s) => { const b = Math.min(0.006, r * 0.2), p = [[0, -l / 2], [r - b, -l / 2], [r, -l / 2 + b], [r, l / 2 - b], [r - b, l / 2], [0, l / 2]].map(a => new THREE.Vector2(...a)); mesh(j, new THREE.LatheGeometry(p, 28).toNonIndexed().rotateZ(-Math.PI / 2).translate(x, y, z), mat, true, true); },
        box: (j, mat, a, b, c, x, y, z) => solid(j, mat, new THREE.BoxGeometry(a, b, c), x, y, z),
        bolts: (j, S, pts, r, lift, side = 1) => pts.forEach(([a, y]) => { onSkin(S, a, y, lift, side, new THREE.CylinderGeometry(r * 1.45, r * 1.6, r * 0.5, 14), 'under', j); onSkin(S, a, y, lift + r * 0.4, side, new THREE.CylinderGeometry(r * 0.85, r, r * 0.8, 6), 'steel', j); }),
        pivot: (j, S, a, y, r, side, lift = 0.006) => { for (const [q, h, m] of [[1, 0, 'under'], [0.86, 0.004, 'steel'], [0.66, 0.007, 'under'], [0.5, 0.01, 'second'], [0.18, 0.013, 'steel']]) onSkin(S, a, y, lift + h, side, new THREE.CylinderGeometry(r * q, r * q * 1.06, 0.012, 28), m, j); },
        slots: (j, S, a, y, w, h, n, side, lift) => { for (let i = 0; i < n; i++) onSkin(S, a, y - i * h * 2.6, lift, side, new THREE.BoxGeometry(w, 0.004, h).rotateY(0), 'under', j); },
        dots: (j, S, pts, n, r, lift, side) => { const L = pts.map((p, i) => i ? S.at(...p).distanceTo(S.at(...pts[i - 1])) : 0), T = L.reduce((x, y) => x + y); for (let q = 0; q < n; q++) { let d = T * (q + 0.5) / n, i = 1; while (i < L.length - 1 && d > L[i]) d -= L[i++]; const f = d / L[i], [a0, y0] = pts[i - 1], [a1, y1] = pts[i]; onSkin(S, a0 + (a1 - a0) * f, y0 + (y1 - y0) * f, lift, side, new THREE.CylinderGeometry(r * 0.7, r, 0.003, 8), 'glow', j); } },
        ribbon: (j, mat, S, pts, w, lift, side) => mesh(j, ribbon(S, pts, w, lift, side), mat),
        /* Irregular stone blocks; `hot(a, y)` says where the seams between them glow. */
        stones: (j, S, region, n, { seed, mats, t = 0.016, side = 1, hot }) => { const { blocks, seams, r } = shatter(S, region, n, seed, 0.0026); blocks.forEach(p => mesh(j, block(S, p, { side, r, t: t * (0.7 + r() * 0.7), b: 0.004, peak: 0.003 + r() * 0.009 }), mats[r() * mats.length | 0])); seams.forEach(([a, b]) => { if (hot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) mesh(j, ribbon(S, [a, b], 0.0066, t * 0.6, side), 'glow'); }); },
        /* A hexagonal stone column: from a base point, along `dir`, shifted sideways by u and w. */
        column: (j, mat, p, dir, u, w, r, len, back = 0, flat) => { const d = new THREE.Vector3(...dir).normalize(), x = new THREE.Vector3(0, 0, 1).cross(d).normalize(), z = x.clone().cross(d), at = new THREE.Vector3(...p).addScaledVector(x, u).addScaledVector(z, w), b = 0.003, geo = new THREE.LatheGeometry([[0, 0], [r - b, 0], [r, b], [r * 0.985, len - b], [r - b * 1.6, len], [0, len * 0.997]].map(a => new THREE.Vector2(...a)), 6).toNonIndexed(); mesh(j, geo.applyMatrix4(m4.compose(at, q.setFromUnitVectors(X, d), new THREE.Vector3(1, 1, 1))), mat, true, true); },
        fin: (j, pts, x, z, s, turn = 0.5) => { const sh = new THREE.Shape(new THREE.SplineCurve([...pts, pts[0]].map(([a, y]) => new THREE.Vector2(a, y))).getPoints(48)), g = new THREE.ExtrudeGeometry(sh, { depth: 0.002, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0012, bevelSegments: 2 }).rotateY(turn).translate(x, 0, z); if (s < 0) { g.scale(-1, 1, 1); const P = g.attributes.position, N = g.attributes.normal; for (const A of [P, N, g.attributes.uv]) for (let i = 0; i < A.count; i += 3) for (let c = 0; c < A.itemSize; c++) { const o = A.array, a = (i + 1) * A.itemSize + c, b = (i + 2) * A.itemSize + c; [o[a], o[b]] = [o[b], o[a]]; } g.computeVertexNormals(); } mesh(j, g, 'film'); },
        hatch: (j, S, a, y, r, side) => { onSkin(S, a, y, 0.028, side, new THREE.CylinderGeometry(r, r * 1.08, 0.016, 24), 'second', j); onSkin(S, a, y, 0.034, side, new THREE.CylinderGeometry(r * 0.72, r * 0.8, 0.016, 24), 'main', j); onSkin(S, a, y, 0.043, side, new THREE.BoxGeometry(r * 1.1, 0.006, r * 0.22), 'steel', j); },
        hand: (wr, s, n, mA, mB) => {
          const k = rig.hand, heavy = k > 1.2, sc = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z).scale(k, k, k), R = (j, mat, g) => mesh(j, g, mat);
          const HS = skin([[-0.1, 0.015, 0.04, 0.04], [-0.06, 0.02, 0.046, 0.042], [-0.02, 0.022, 0.036, 0.034], [0.02, 0.026, 0.028, 0.028]].map(r => [...r.map(v => v * k), 0, 0, 2.8]));
          mesh(wr, tube(HS, { side: s }), 'under'); const cf = skin([[-0.012, 0.03, 0.032], [0.02, 0.034, 0.036]].map(r => r.map(v => v * k))); mesh(wr, tube(cf, { side: s, ribs: [[-0.012 * k, 0.02 * k, 3, 0.003 * k]] }), 'under');
          const K = p => p.map(([a, y]) => [a, y * k]), o = { side: s, t: 0.007 * k, b: 0.005 * k, crown: 0.005 * k, cw: 0.014 * k, dx: 0.008 * k };
          if (!rig.metal) { plate2(wr, mA, HS, K([[-58, -0.03], [58, -0.03], [66, -0.07], [60, -0.098], [-60, -0.098], [-66, -0.07]]), o); plate2(wr, mB, HS, K([[-50, -0.002], [50, -0.002], [54, -0.025], [-54, -0.025]]), o); }
          // round thruster in the palm
          const pr = rig.port[0] / 0.027 * 0.0215 * (heavy ? 1 / 0.96 : 1) * k; R(wr, 'steel', new THREE.CylinderGeometry(pr * 1.25, pr * 1.45, 0.012 * k, 28).rotateZ(Math.PI / 2).translate(-s * 0.021 * k, -0.055 * k, 0));
          port(wr, 'palm' + n, -s * 0.0285 * k, -0.055 * k, 0, pr, pr * 29, -s * Math.PI / 2, 1, 28); J['palm' + n] = new THREE.Object3D(); J['palm' + n].position.set(-s * 0.03 * k, -0.055 * k, 0); wr.add(J['palm' + n]);
          const f = new THREE.Group(); f.position.set(0, -0.097 * k, 0); wr.add(f); J['fing' + n] = f; const w = heavy ? 0.0105 : 0.0082;
          if (rig.metal) { // machined fingers: bevelled plates over dark joints
            const bar = (a, b, c, q = 0.0022) => new THREE.ExtrudeGeometry(new THREE.Shape([[-a / 2 + q, -b / 2], [a / 2 - q, -b / 2], [a / 2, -b / 2 + q], [a / 2, b / 2 - q], [a / 2 - q, b / 2], [-a / 2 + q, b / 2], [-a / 2, b / 2 - q], [-a / 2, -b / 2 + q]].map(p => new THREE.Vector2(...p))), { depth: c - 2 * q, bevelThickness: q, bevelSize: q, bevelOffset: -q, bevelSegments: 1 }).translate(0, 0, -c / 2 + q);
            for (let i = 0; i < 4; i++) {
              const z = 0.031 - i * 0.0205, L = [0.03, 0.033, 0.028, 0.022][i], y1 = -L, x2 = -s * 0.007, y2 = y1 - L * 0.42, x3 = -s * 0.02, y3 = y2 - L * 0.66;
              R(f, 'under', sc(new THREE.CapsuleGeometry(0.0078, L * 1.1, 4, 10), 0, -L * 0.5, z)); R(f, 'under', sc(new THREE.CapsuleGeometry(0.0074, L * 0.5, 4, 10), x2, y2 + 0.001, z, 0, 0, -s * 0.36)); R(f, 'under', sc(new THREE.CapsuleGeometry(0.0068, L * 0.42, 4, 10), x3, y3, z, 0, 0, -s * 0.72));
              R(f, mA, sc(bar(0.0135, L * 0.74, 0.0178), s * 0.0032, -L * 0.52, z)); R(f, mA, sc(bar(0.0125, L * 0.6, 0.0165), x2 + s * 0.003, y2, z, 0, 0, -s * 0.36)); R(f, mA, sc(bar(0.0115, L * 0.56, 0.0152), x3 + s * 0.002, y3 - 0.001, z, 0, 0, -s * 0.72));
              R(f, 'steel', sc(new THREE.CylinderGeometry(0.0068, 0.0068, 0.0186, 12), 0, y1, z, Math.PI / 2)); R(wr, 'second', sc(bar(0.012, 0.016, 0.0172), s * 0.0135, -0.09, z)); // knuckle
            }
            R(wr, 'under', sc(new THREE.CapsuleGeometry(0.01, 0.03, 4, 10), -s * 0.012, -0.04, 0.046, -0.75, 0, -s * 0.2)); R(wr, mA, sc(bar(0.018, 0.028, 0.021), -s * 0.009, -0.04, 0.049, -0.75, 0, -s * 0.2)); R(wr, 'under', sc(new THREE.CapsuleGeometry(0.0085, 0.024, 4, 10), -s * 0.02, -0.07, 0.062, -0.25, 0, -s * 0.25)); R(wr, mA, sc(bar(0.0155, 0.025, 0.018), -s * 0.018, -0.072, 0.0635, -0.25, 0, -s * 0.25));
            for (const z of [-0.0225, 0, 0.0225]) R(wr, mA, sc(bar(z ? 0.009 : 0.011, 0.034, 0.0175, 0.0025), s * 0.0235, -0.034, z)); R(wr, mA, sc(bar(0.009, 0.024, 0.074, 0.003), s * 0.0235, -0.067, 0)); R(wr, mA, sc(bar(0.005, 0.013, 0.036, 0.002), s * 0.0285, -0.067, 0)); // back of the hand
            for (const z of [-0.0113, 0.0113]) { R(wr, 'steel', sc(new THREE.CylinderGeometry(0.0021, 0.0021, 0.044, 10), s * 0.0245, -0.036, z)); R(wr, 'steel', sc(new THREE.CylinderGeometry(0.0031, 0.0031, 0.006, 10), s * 0.0245, -0.0195, z)); } // tendon rods
            for (const [y, z] of [[-0.067, 0.029], [-0.067, -0.029], [-0.024, 0.0225], [-0.024, -0.0225], [-0.044, 0.0225], [-0.044, -0.0225]]) { R(wr, 'under', sc(new THREE.CylinderGeometry(0.0034, 0.0034, 0.004, 14), s * 0.0267, y, z, 0, 0, Math.PI / 2)); R(wr, 'metal', sc(new THREE.CylinderGeometry(0.0022, 0.0022, 0.004, 6), s * 0.0274, y, z, 0, 0, Math.PI / 2)); } R(wr, 'glow', sc(new THREE.BoxGeometry(0.002, 0.0025, 0.046), s * 0.0245, -0.0505, 0)); R(wr, 'second', sc(bar(0.012, 0.018, 0.058, 0.003), s * 0.0275, -0.006, 0)); return;
          }
          for (let i = 0; i < 4; i++) { // three segments a finger, each curling a little more
            const z = 0.031 - i * 0.0205, L = [0.03, 0.033, 0.028, 0.022][i], y1 = -L, x2 = -s * 0.007, y2 = y1 - L * 0.42, x3 = -s * 0.02, y3 = y2 - L * 0.66;
            R(f, mB, sc(new THREE.CapsuleGeometry(w * 1.1, L * 0.72, 4, 10), 0, -L * 0.45, z)); R(f, 'under', sc(new THREE.SphereGeometry(w, 10, 8), 0, y1, z)); R(f, mB, sc(new THREE.CapsuleGeometry(w, L * 0.42, 4, 10), x2, y2 + 0.001, z, 0, 0, -s * 0.36)); R(f, 'under', sc(new THREE.CapsuleGeometry(w * 0.9, L * 0.4, 4, 10), x3, y3, z, 0, 0, -s * 0.72));
            R(f, mA, sc(new THREE.SphereGeometry(w * 1.25, 10, 8).scale(0.7, 1, 1), s * 0.004, -0.001, z)); if (heavy) R(f, mB, sc(new THREE.BoxGeometry(0.009, L * 0.8, 0.017), s * 0.009, -L * 0.45, z));
          }
          R(wr, mB, sc(new THREE.CapsuleGeometry(w * 1.25, 0.022, 4, 10), -s * 0.012, -0.04, 0.046, -0.75, 0, -s * 0.2)); R(wr, 'under', sc(new THREE.CapsuleGeometry(w * 1.05, 0.022, 4, 10), -s * 0.02, -0.07, 0.062, -0.25, 0, -s * 0.25));
        },
      });
      each((s, n) => this.gauntlet(s, n, rig)); this.close(cfg, hips);
    }
  }

  /* Hangs the pieces of a Blender suit on the joints: the near copy, with the far one ready to take its place. */
  dress(made, port, rig) {
    const J = this.J, k = rig.hand; for (const [s, n] of [[1, 'R'], [-1, 'L']]) {
      const at = made.points['palm' + n]?.at || [-s * 0.0285 * k, -0.055 * k, 0], r = rig.port[0]; if (this.id !== 'classic') (this.lens ||= {})[n] = palm(this, J['wr' + n], n, s, at, made); port(J['wr' + n], 'palm' + n, ...at, r, r * 29, -s * Math.PI / 2, 1, 28);
      const p = J['palm' + n] = new THREE.Object3D(); p.position.set(...at); J['wr' + n].add(p); const f = J['fing' + n] = new THREE.Group(); f.name = 'fing' + n; f.position.set(0, -0.097 * k, 0); J['wr' + n].add(f);
    }
    for (const [key, near] of Object.entries(made.near)) {
      const [j, mat] = key.split('|'), m = new THREE.Mesh(near, this.mats[mat === 'metal' && /^(wr|fing)/.test(j) ? 'steel' : mat]); /* calmer metal on the hands */ m.castShadow = m.receiveShadow = true; m.renderOrder = -1; J[j].add(m); this.lods.push([m, near, made.far[key] || near]);
      if (mat !== 'under') { const c = near.boundingSphere.center; m.userData.out = c.clone().setY(c.y * 0.3).add(new THREE.Vector3(0, 0, 0.0001)).normalize(); this.plates.push(m); }
    }
  }

  /* The machinery inside each forearm: two covers that swing up, three pistons, a turning dial and a small floating screen.
     It stays folded away until he checks it. */
  gauntlet(s, n, rig) {
    const M = this.mats, g = new THREE.Group(), add = (geo, mat, x = 0, y = 0, z = 0, par = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); par.add(m); this.geos.push(geo); return m; };
    this.made?.points.screenR ? g.position.set(...this.made.points['screen' + n].at) : g.position.set(s * 0.03, -rig.fore * 0.56, 0); g.visible = false; this.J['el' + n].add(g); const deck = new THREE.Group(); g.add(deck);
    add(new THREE.BoxGeometry(0.012, 0.13, 0.062), M.under, 0, 0, 0, deck); add(new THREE.BoxGeometry(0.003, 0.11, 0.004), M.glow, s * 0.007, 0, 0.024, deck); add(new THREE.BoxGeometry(0.003, 0.11, 0.004), M.glow, s * 0.007, 0, -0.024, deck);
    const dial = add(new THREE.CylinderGeometry(0.014, 0.016, 0.008, 20).rotateZ(Math.PI / 2), M.metal, s * 0.01, 0.036, 0, deck); add(new THREE.BoxGeometry(0.003, 0.02, 0.004), M.glow, s * 0.005, 0, 0, dial); const rods = [-0.013, 0, 0.013].map(z => add(new THREE.CapsuleGeometry(0.0042, 0.034, 4, 10), M.metal, s * 0.011, -0.022, z, deck));
    const flap = [1, -1].map(q => { const h = new THREE.Group(); h.position.set(s * 0.004, 0, q * 0.034); g.add(h); add(new THREE.BoxGeometry(0.005, 0.125, 0.033), M.main || M.metal, s * 0.004, 0, -q * 0.0165, h); return h; });
    const scr = screen(); g.add(scr); this.geos.push(scr.geometry);
    scr.renderOrder = 9; (this.arms ||= {})[n] = { g, deck, dial, rods, flap, scr, s };
  }
  openArm(n, k, t, d) { const A = this.arms?.[n]; if (!A) return; A.g.visible = k > 0.01; if (!A.g.visible) return; const e = smooth(0, 0.45, k), r = smooth(0.35, 0.8, k); A.deck.position.x = A.s * lerp(-0.012, 0.017, r); A.flap.forEach((h, i) => { h.rotation.y = (i ? 1 : -1) * A.s * e * 1.9; h.position.x = A.s * lerp(-0.004, 0.02, e); }); A.dial.rotation.x = t * 2.2; A.rods.forEach((m, i) => { m.position.y = -0.022 - 0.012 * r * (0.5 + 0.5 * Math.sin(t * 5 + i * 2.1)); }); A.scr.material.uniforms.uK.value = smooth(0.6, 1, k); A.scr.material.uniforms.uCol.value.copy(this.glowCol); A.scr.visible = k > 0.6; if (A.scr.visible) show(A.scr, d, t); }
  /* Puts a hand at a place in front of the chest: `p` the wrist, `fin` where the fingers point, `pal` where the palm faces. */
  handTo(n, p, fin, pal, k, pole, roll = 0) { // `pole`: where the elbow points; `roll`: the turn of the forearm about its own length
    const J = this.J, R = this.rig, sg = n === 'R' ? 1 : -1, L = this.hq ||= { q: Array.from({ length: 5 }, () => new THREE.Quaternion()), m: new THREE.Matrix4(), v: Array.from({ length: 8 }, () => new THREE.Vector3()) }, [D, f1, f2, f3, g1, g2, g3, h1] = L.v, a = R.upper, b = R.fore, sh = J['sh' + n], el = J['el' + n], basis = (q, x, y, z) => q.setFromRotationMatrix(L.m.makeBasis(x, y, z));
    D.copy(p).sub(sh.position); const len = clamp(D.length(), Math.abs(a - b) + 0.03, (a + b) * 0.99), B = Math.PI - Math.acos(clamp((a * a + b * b - len * len) / (2 * a * b), -1, 1));
    f1.copy(D).normalize(); f2.set(sg * 0.55, -1, -0.1); if (pole) f2.copy(pole); f2.addScaledVector(f1, -f2.dot(f1)).normalize(); f3.crossVectors(f1, f2); basis(L.q[0], f1, f2, f3); g1.set(0, -a - b * Math.cos(B), b * Math.sin(B)).normalize(); g2.set(0, -a, 0); g2.addScaledVector(g1, -g2.dot(g1)).normalize(); g3.crossVectors(g1, g2); basis(L.q[1], g1, g2, g3);
    const S = L.q[0].multiply(L.q[1].invert()); sh.quaternion.slerp(S, k); el.rotation.x = lerp(el.rotation.x, -B, k); if (roll) { el.rotation.y = roll * k; this.rolled = true; }
    fin.normalize(); h1.copy(pal).addScaledVector(fin, -pal.dot(fin)).normalize(); f3.crossVectors(h1, fin); basis(L.q[2], h1, fin, f3); g1.set(-sg, 0, 0); g2.set(0, -1, 0); g3.crossVectors(g1, g2); basis(L.q[3], g1, g2, g3);
    const W = L.q[2].multiply(L.q[3].invert()), F = L.q[4].copy(S).multiply(roll ? L.q[1].copy(el.quaternion) : L.q[1].setFromAxisAngle(X1, -B)).invert().multiply(W); J['wr' + n].quaternion.slerp(F, k); this.wq?.[n]?.identity();
  }
  /* Looking down at himself through his own eyes, standing still: the hands come up into view and turn over slowly. */
  behold(k, t) {
    const p = V3(), f = V3(), l = V3(), J = this.J, e = smooth(0, 0.8, k), a = Math.sin(t * 0.8) * 1.1;
    for (const [n, s] of [['L', -1], ['R', 1]]) { this.handTo(n, p.set(s * 0.2, -0.02 + 0.008 * Math.sin(t * 1.6 + s), 0.4), f.set(-s * 0.18, 0.1, 1), l.set(-s * Math.cos(a) * 0.9, Math.sin(a), 0), e); J['fing' + n].rotation.z = lerp(J['fing' + n].rotation.z, -s * (0.25 + 0.3 * Math.max(0, Math.sin(t * 1.9))), e); }
  }
  /* What he does when left standing: 0 opens the left gauntlet and tries its controls, 1 looks into his palm thruster and
     tests it, 2 loosens his shoulders and closes his fists. t runs from 0, k is how far into the pose he is. */
  idling(m, t, k, view, I) {
    const J = this.J, R = this.rig, H = J.head.rotation, C = J.chest.rotation, p = V3(), f = V3(), l = V3(), up = view ? 0.17 : 0, out = view ? 0.09 : 0, look = (x, y) => { H.x += x * k; H.y += y * k; };
    if (m === 0) {
      const tap = smooth(1.9, 2.5, t) * (1 - smooth(5.2, 5.8, t)), open = smooth(0.9, 1.9, t) * (1 - smooth(5.7, 6.4, t));
      look(0.44, 0.08); C.y -= 0.06 * k;
      this.handTo('L', p.set(0.09, 0.06 + up + (view ? 0.18 : 0), 0.31 + out + (view ? 0.05 : 0)), f.set(1, 0.1, 0.16), l.set(0, -0.75, 0.66), k, V3(-1, -0.55, 0.1), 0.5);
      const S = this.readScreen(k); // where the display floats, turned to his eyes; the other hand taps its three keys
      const hits = [2.75, 3.45, 4.2, 4.85], i = hits.findIndex(h => t < h + 0.35), h = hits[i < 0 ? 3 : i], q = Math.exp(-(((t - h) / 0.1) ** 2)) * tap, key = [0, 2, 1, 2][i < 0 ? 3 : i], was = [0, 0, 2, 1][i < 0 ? 3 : i], u = lerp(was, key, smooth(h - 0.42, h - 0.12, t));
      f.copy(S.x).multiplyScalar(0.72).addScaledVector(S.y, 0.62).addScaledVector(S.n, -0.42).normalize(); l.copy(S.n).negate().addScaledVector(S.x, 0.25);
      p.copy(S.c).addScaledVector(S.x, -0.0776 + 0.0178 * u).addScaledVector(S.y, -0.043).addScaledVector(S.n, 0.026 * (1 - q) + 0.004).addScaledVector(f, -0.17 * R.hand);
      this.handTo('R', p, f, l, k * tap); J.fingR.rotation.z = lerp(J.fingR.rotation.z, 0.12, k * tap);
      this.openArm('L', k * open, t, I?.info && { ...I.info, key, press: q });
    } else if (m === 1) {
      const turn = smooth(2.5, 3.2, t) * (1 - smooth(5.2, 5.8, t)), wob = Math.sin(t * 2.1) * 0.22 * (1 - turn);
      this.handTo('R', p.set(0.14 + 0.1 * turn - (view ? 0.1 : 0), 0.17 + up + 0.03 * turn, 0.33 + out + 0.09 * turn), f.set(-0.25 + wob, 1, 0.1), l.set(-0.15 + wob, 0.12, lerp(-1, 1, turn)).addScaledVector(X1, -0.9 * Math.sin(Math.PI * turn)), k);
      J.fingR.rotation.z = lerp(J.fingR.rotation.z, (0.5 + 0.5 * Math.sin(t * 3.2)) * (1 - turn) * smooth(0.8, 1.2, t) * -0.75 + 0.2 * turn, k); look(0.34 - 0.1 * turn, -0.14); C.y += 0.07 * k;
    } else {
      const e = smooth(0.2, 0.9, t) * (1 - smooth(4.2, 4.8, t)), r = Math.sin(t * 2.6) * e, grip = 0.5 + 0.5 * Math.sin(t * 3.4 - 1);
      for (const [n, s] of [['L', -1], ['R', 1]]) { this.handTo(n, p.set(s * 0.21, 0.02 + up + 0.012 * r * s, 0.3 + out), f.set(-s * 0.25, 0.22, 1), l.set(-s * 0.15, 1, -0.2), k * e); J['fing' + n].rotation.z = lerp(J['fing' + n].rotation.z, -s * grip * 1.15, k * e); J['cap' + n].rotation.z += -s * 0.12 * r * k; }
      C.z += 0.05 * r * k; H.z += Math.sin(t * 1.7) * 0.13 * k; look(0.28 * e, Math.sin(t * 0.9) * 0.18);
    }
  }
  /* Floats the display between the left forearm and his eyes, square to his look and upright for him. Returns its middle and axes, measured from the chest. */
  readScreen(k) {
    const J = this.J, A = this.arms.L, L = this.rs ||= { c: V3(), x: V3(), y: V3(), n: V3(), q: new THREE.Quaternion(), e: V3(), m: new THREE.Matrix4() }, { c, x, y, n, q, e, m } = L;
    q.copy(J.shL.quaternion).multiply(J.elL.quaternion); c.copy(A.g.position).applyQuaternion(q).add(e.copy(J.elL.position).applyQuaternion(J.shL.quaternion)).add(J.shL.position);
    e.set(0, 0.09, 0.09).applyQuaternion(J.head.quaternion).add(J.head.position).applyQuaternion(J.neck.quaternion).add(J.neck.position); n.copy(e).sub(c).normalize(); c.addScaledVector(n, 0.085); c.addScaledVector(y.set(0, 1, 0.6).addScaledVector(n, -(n.y + 0.6 * n.z)).normalize(), 0.055);
    n.copy(e).sub(c).normalize(); x.set(-1, 0, 0).applyQuaternion(J.head.quaternion).applyQuaternion(J.neck.quaternion).addScaledVector(n, -x.dot(n)).normalize(); y.crossVectors(n, x); // level with his own head
    q.invert(); A.scr.quaternion.setFromRotationMatrix(m.makeBasis(x, y, n)).premultiply(q); A.scr.position.copy(c).sub(e.copy(J.elL.position).applyQuaternion(J.shL.quaternion)).sub(J.shL.position).applyQuaternion(q).sub(A.g.position); return L;
  }
  /* Joins everything of one material on one joint into a single mesh, so a detailed suit stays cheap to draw. */
  close(cfg, hips) {
    for (const [j, mats] of this.bin) for (const [mat, list] of Object.entries(mats)) {
      const raw = list.length > 1 ? mergeGeometries(list) : list[0], geo = simplify(raw, 0.0012), low = simplify(raw, 0.01), m = new THREE.Mesh(geo, this.mats[mat]); list.forEach(g => g.dispose()); raw.dispose(); this.geos.push(low); low.computeBoundingSphere(); this.lods.push([m, geo, low]); m.castShadow = m.receiveShadow = true; m.renderOrder = -1; j.add(m); this.geos.push(geo); geo.computeBoundingSphere();
      if (mat !== 'under') { const c = geo.boundingSphere.center; m.userData.out = c.clone().setY(c.y * 0.3).add(new THREE.Vector3(0, 0, 0.0001)).normalize(); this.plates.push(m); }
    }
    this.hipY = hips.position.y; this.assembleT = 0; this.paint(cfg);
    this.plates.forEach(m => { m.updateWorldMatrix(true, false); m.userData.d = clamp(m.getWorldPosition(new THREE.Vector3()).y * 0.25 + m.geometry.boundingSphere.center.y * 0.4 + Math.random() * 0.25); });
  }

  paint(cfg) {
    const f = FINISH[cfg.finish], M = this.mats; this.glowCol = new THREE.Color(cfg.glow);
    for (const k of ['main', 'second']) { const { label, iridescence = 0, ...v } = f; Object.assign(M[k], v); M[k].iridescence = k === 'main' ? iridescence : 0; M[k].iridescenceIOR = 1.5; M[k].iridescenceThicknessMinimum = 260; M[k].iridescenceThicknessMaximum = 420; M[k].color.set(cfg[k]); M[k].normalScale.setScalar(cfg.finish === 'matte' || cfg.finish === 'stone' ? 0.7 : cfg.finish === 'metal' ? 0.3 : 0.1); }
    { const { label, ...v } = f, K = M.skin, U = this.sheet; Object.assign(K, v); K.iridescence = f.iridescence || 0; K.iridescenceIOR = 1.5; K.iridescenceThicknessMinimum = 260; K.iridescenceThicknessMaximum = 420; K.color.set(cfg.main); U.uSecond.value.set(cfg.second); U.uHot.value.copy(this.glowCol); if (SHEET[this.id]) U.uSheet.value = sheetTex[this.id]; U.uInk.value = 1.35; (U.uFine ||= { value: 1 }).value = this.rig.metal ? 1 : 0; }
    { const { label, iridescence = 0, ...v } = f, K = M.armour, U = K.userData.u; Object.assign(K, v); K.iridescence = iridescence; K.iridescenceIOR = 1.5; K.iridescenceThicknessMinimum = 260; K.iridescenceThicknessMaximum = 420; K.color.set(cfg.main); U.uSecond.value.set(cfg.second); U.uHot.value.copy(this.glowCol); U.uWear.value = +(cfg.wear ?? 1); if (this.made) { U.uMask.value = this.made.mask; U.uRelief2.value = this.made.normal; U.uBare.value = this.made.wear; U.uHasBare.value = this.made.wear ? 1 : 0; } }
    this.wear.value = +(cfg.wear ?? 1); M.glow.emissive.copy(this.glowCol); M.glow.emissiveIntensity = 3.2;
    this.core.color.copy(this.glowCol); this.wash.color.copy(this.glowCol).lerp(new THREE.Color('#fff'), 0.35);
    M.ember.emissive.copy(this.glowCol); M.film.emissive.copy(this.glowCol); M.film.emissiveIntensity = 0.06; this.jets.forEach(j => { j.material.uniforms.uCol.value.copy(this.glowCol); j.userData.h.material.color.copy(this.glowCol); });
  }

  /* Full detail for the hangar, a lighter copy in flight, where the difference is smaller than a pixel. */
  detail(near) { if (this.near === near) return; this.near = near; for (const [m, a, b] of this.lods) m.geometry = near ? a : b; }

  /* Plates fly in and lock on, from the feet upwards. */
  assemble(dt) {
    if (this.assembleT >= 1.6) return;
    this.assembleT += dt;
    for (const m of this.plates) {
      const t = smooth(0, 0.55, this.assembleT - m.userData.d), k = 1 - t;
      m.position.copy(m.userData.out).multiplyScalar(k * 0.55); m.rotation.set(k * 1.6, k * 1.1, 0); m.scale.setScalar(Math.max(0.001, smooth(0, 0.25, t)));
    }
  }

  /* ---- on the ground ----
     The feet are placed first and the legs are bent to reach them, so a foot that carries weight stays exactly where
     it stands while the body rolls over it. The swinging leg follows the hip and knee angles of real people walking and
     running (tables GAIT), and the hips ride as high as the standing leg lets them. Standing still, each foot keeps its
     place on the ground and only steps when the body has turned or moved away from it. */
  ground(dt, s, g) {
    if (g < 0.002) return; const J = this.J, R = this.rig, k = this.k, t = s.t, TAU = Math.PI * 2, T = this.gt ||= { q: Array.from({ length: 9 }, () => new THREE.Quaternion()), v: Array.from({ length: 9 }, () => new THREE.Vector3()), e: new THREE.Euler(), m: new THREE.Matrix4() };
    const ease = (n, v, r) => k[n] = lerp(k[n] ?? v, v, damp(r, dt)), [q0, q1, q2, q3] = T.q, [v0, v1, v2, v3, v4] = T.v, eul = (q, x, y, z) => q.setFromEuler(T.e.set(x, y, z));
    const kn = s.kneel || 0, up = 1 - kn, tk = s.takeoff || 0, moving = s.ground && s.run > 0.25 && !kn && !s.slide, bra = k.bra || 0, kick2 = k.kick || 0, chg = k.chg || 0, v = ease('gv', s.ground ? s.run : s.hop ? k.gv ?? 0 : 0, 12), rn = smooth(2.3, 3.5, v), fast = smooth(3.4, 7, v), top = smooth(5.5, 11.5, v), pw = smooth(14, 40, v), leg = R.thigh + R.shin;
    // pace: steps get longer and quicker with speed; when running, both feet leave the ground between steps
    // at a sprint the feet touch for less than a tenth of a second and most of the step is flight
    const f = lerp(lerp(0.5 + 0.28 * v, 1.36 + 0.045 * (v - 2), rn), 2.02 + 0.042 * (Math.min(v, 18) - 7) + 0.026 * clamp(v - 18, 0, 24) + 0.008 * Math.max(0, v - 42), top) * (1 + 0.018 * Math.sin(this.stride * 0.23) * (1 - rn)), duty = lerp(clamp(0.63 - 0.035 * v, 0.54, 0.62), clamp(lerp(0.84, 0.94 * leg, top) * f / Math.max(v, 0.1), lerp(0.2, 0.05, top), 0.42), rn), trav = v * duty / f, h = R.sole, B = R.thigh, S = R.shin;
    if (moving && !this.moving) { const i = this.foot?.[0].b > (this.foot?.[1].b ?? 0) ? 1 : 0; this.stride = TAU * (Math.ceil(this.stride / TAU - 1e-6) + (s.landed ? i * 0.5 : duty + i * 0.5)); } this.moving = moving; // the foot behind goes first
    const W = ease('amp', moving ? 1 : 0, moving ? 11 : 16) * up; if (moving) this.stride += TAU * f * dt; const ph = this.stride / TAU, cyc = (a, m = 1) => Math.cos(TAU * m * (ph - a));
    // no two steps are the same: length of the swing and the turn of the chest wander a little
    const vary = 1 + 0.07 * Math.sin(this.stride * 0.31) + 0.04 * Math.sin(this.stride * 0.137 + 1);
    const dx = ease('gdx', s.run > 0.3 ? s.dir?.x ?? 0 : 0, 9), dz = ease('gdz', s.run > 0.3 ? s.dir?.z ?? 1 : 1, 9), acc = ease('gac', clamp((s.pull || 0) * 0.022, -0.2, 0.24), 7), idle = up * (1 - W);
    // leaning into a turn, and the eyes going there first
    const fc = s.face ?? 0; let df = fc - (this.fc ?? fc); this.fc = fc; df = Math.atan2(Math.sin(df), Math.cos(df)); const rate = ease('grt', clamp(df / Math.max(dt, 1e-3), -5, 5), 8), bank = clamp(-rate * v * 0.016, -0.2 - 0.16 * top, 0.2 + 0.16 * top) * W;
    // take-off: palms down, then the knees load
    const ready = smooth(0.26, 0.72, tk), load = tk ? smooth(0.86, 1.3, tk) * 0.5 * (1 - smooth(0, 0.75, s.rise || 0)) : 0, kick = tk > 0.92 ? Math.exp(-(tk - 0.92) * 7) * Math.sin((tk - 0.92) * 21) : 0, strain = tk > 0.92 ? Math.sin(t * 47) * 0.007 * smooth(0.92, 1.2, tk) : 0, crouch = Math.max(load, (s.crouch || 0) * up) + up * idle * (bra * 0.42 + Math.abs(kick2) * 0.12), prep = ease('prep', s.prep ? 1 : 0, 18);
    const hit = kn ? Math.exp(-s.since * 5.5) * Math.cos(s.since * 10) : 0; // the weight sinks in and comes back once
    /* where a foot is while it stands (u 0..1 from the first touch to the last), measured from the ground under the body */
    const zero = lerp(lerp(-0.065, -0.05, rn), -0.2 * leg, top) - 0.22 * (k.drv || 0) * rn * (1 - top), stand = (u, o) => { const e = lerp(-0.32 * (1 - rn * 0.8), 0.1, top) * (1 - smooth(0, lerp(0.22, 0.5, top), u)) + lerp(0.92 * clamp((u - 0.48) / 0.52) ** 2.4, 0.85 * smooth(0.4, 1, u) ** lerp(1.35, 1.8, top), rn) + 0.07 * top, piv = e > 0 ? R.ballZ : R.heelZ, st = Math.sin(e), ct = Math.cos(e); o.toe = e; o.y = h * ct + piv * st; o.z = trav * (0.5 - u) + zero + piv - piv * ct + h * st; return o; };
    const table = (A, B0, C0, x) => { const n = 20, y = (((x % 1) + 1) % 1) * n, i = y | 0, w = y - i, at = j => lerp(lerp(A[(j + n) % n], B0[(j + n) % n], rn), C0[(j + n) % n], top), p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2); return (p1 + 0.5 * w * (p2 - p0 + w * (2 * p0 - 5 * p1 + 4 * p2 - p3 + w * (3 * (p1 - p2) + p3 - p0)))) * Math.PI / 180; };
    const hipA = x => table(GAIT.hip, GAIT.runHip, GAIT.topHip, x) * lerp(lerp(0.85, 1, clamp(v / 1.5)), lerp(0.78, 1, fast) * (1 + 0.08 * pw), rn), kneeA = x => table(GAIT.knee, GAIT.runKnee, GAIT.topKnee, x) * lerp(1, lerp(0.8, 1, fast), rn), off = lerp(lerp(0.61, 0.34, rn), 0.21, top);
    const O = this.go ||= [{}, {}, {}, {}], from = stand(1, O[0]), to = stand(0, O[1]), fk = (x, o) => { const a = hipA(x), b = a - kneeA(x); o.b = b; o.z = B * Math.sin(a) + S * Math.sin(b); o.y = -B * Math.cos(a) - S * Math.cos(b); return o; }, F0 = fk(off, { }), F1 = fk(1, { });
    // hips: as high as the leg that carries the weight allows, smoothed over the step (walking); a bounce with the low point under the load (running)
    const hipRun = this.hipY - 0.07 - 0.012 * fast + 0.058 * top + cyc(duty / 2, 2) * lerp(lerp(-0.034, -0.045, fast), -0.026, top), long = R.thigh - 0.44; // suits with longer thighs kneel a little higher
    let hipW = hipRun; if (rn < 1) { let m = 0, c2 = 0, s2 = 0; const n = 12, o = O[2]; for (let i = 0; i < n; i++) { const x = i / n * 0.5; let sum = 0, w = 0; for (const j of [0, 0.5]) { const p = x + j; if (p >= duty) continue; const u = p / duty, l = smooth(-0.02, 0.2, u) * (1 - smooth(0.84, 1.04, u)) + 1e-3, K = kneeA(u * off) * 0.85, D2 = B * B + S * S + 2 * B * S * Math.cos(K); stand(u, o); sum += l * (o.y + Math.sqrt(Math.max(0.2, D2 - o.z * o.z))); w += l; } const H = w ? sum / w : hipRun - R.hipDrop; m += H / n; c2 += H * Math.cos(TAU * 2 * x) * 2 / n; s2 += H * Math.sin(TAU * 2 * x) * 2 / n; } hipW = m + 0.002 + 1.05 * (c2 * Math.cos(TAU * 2 * ph) + s2 * Math.sin(TAU * 2 * ph)) + R.hipDrop; }
    const rest = Math.tanh(2.4 * Math.sin(t * 0.33)) * idle * (1 - ready) * (1 - Math.min(1, crouch * 3)), sway = Math.sin(t * 0.55) * 0.008 * idle + rest * 0.03, breath = Math.sin(t * 1.7);
    v0.set(-0.04 * cyc(duty / 2) * W * (1 - rn * 0.6) + sway + bank * -0.35, lerp(this.hipY - 0.006 - Math.abs(rest) * 0.006, lerp(hipW, hipRun, rn), W) - crouch * 0.27, -crouch * 0.07 + W * rn * 0.03 + 0.011 * W * (1 - rn) * Math.sin(TAU * 2 * (ph - 0.05)) - kick2 * 0.07 * up);
    v0.lerp(v1.set(0.02, 0.475 + long + hit * 0.1, -0.03), kn); J.hips.position.lerp(v0, g);
    /* The chain. Walking, hips and arms are at their furthest when the heel touches. Running, that moment moves to the push-off, when the
       thighs are furthest apart: the hip of the rising knee goes forward with it, the chest turns the other way a moment earlier, and the
       arm, forearm and hand follow the shoulder one after another. Phases are parts of a stride from the touch of the left foot. */
    const push = lerp(-0.2, -0.27, top), pelT = lerp(-0.02, push, rn), cheT = lerp(0.05, push - 0.04, rn), armT = lerp(0.035, push, rn);
    const drv = ease('drv', (s.drive || 0) * 0.62, 5) * W * rn; // driving low out of the start, upright at full speed
    const lean = W * (0.03 + 0.03 * smooth(1.5, 2.3, v) + rn * lerp(lerp(0.06, 0.13, fast), 0.06 + 0.07 * pw, top)) + acc * (acc < 0 ? 1.3 : 1 - 0.5 * top) + drv, hy = lerp(lerp(0.1, 0.11, rn), 0.13 + 0.05 * pw, top) * cyc(pelT) * W * vary, hz = lerp(0.078, 0.045, rn) * cyc(lerp(0.67, 0.54, rn)) * W + rest * 0.05 + bank * 0.6;
    eul(q0, lean * 0.55 + crouch * 0.38 + lerp(0.014, 0.035, rn) * W * cyc(lerp(0.4, 0.28, rn), 2), hy, hz).slerp(eul(q1, 0.58 - hit * 0.08, 0.1, -0.12), kn); J.hips.quaternion.slerp(q0, g); const hipsQ = T.q[4].copy(J.hips.quaternion);
    // chest and head work against the hips, a little later than them, so the eyes stay level
    const open = ready * 0.1 * (1 - load), cy = -(hy + (lerp(lerp(0.12, 0.18, rn), 0.27 + 0.05 * pw, top) * cyc(cheT) + 0.02 * Math.sin(this.stride * 0.21)) * W * vary) + rest * 0.05, cx = lean * 0.6 + crouch * 0.26 + breath * 0.011 * idle - open + cyc(lerp(0.1, 0.15, rn), 2) * lerp(0.014, 0.035, rn) * W + strain + bra * 0.1 - kick2 * 0.2 - chg * 0.2, cz = -hz * lerp(1.25, 1.1, rn) + bank * 0.7;
    eul(q0, cx, cy, cz).slerp(eul(q1, 0.78 + long * 3.8 - hit * 0.14, -0.22, -0.16), kn); J.chest.quaternion.slerp(q0, g);
    const lookUp = smooth(0.45, 1.05, s.since ?? 9), glance = bump(0.38, 1.02, tk) * 0.3; J.neck.rotation.x = lerp(J.neck.rotation.x, ((-lean * 0.4 - crouch * 0.3 + glance * 0.5) * up + kn * lerp(-0.1, -0.55, lookUp)) * R.headMove, g);
    eul(q0, (-lean * 0.6 - crouch * 0.3 + glance * 0.6 + Math.sin(t * 0.8) * 0.012 * idle) * R.headMove, (-(cy + hy) * 0.9 + Math.sin(t * 0.37) * 0.09 * idle * (1 - ready) + (Math.sin(t * 0.31) + 0.6 * Math.sin(t * 0.73 + 2)) * 0.05 * W * (1 - rn)) * R.headMove, hz * 0.5).slerp(eul(q1, lerp(0.05, -0.7, lookUp) * R.headMove, 0.16, 0), kn); J.head.quaternion.slerp(q0, g);
    for (const [i, n, sg] of [[0, 'L', -1], [1, 'R', 1]]) {
      const p = ((ph + i * 0.5) % 1 + 1) % 1, Q = O[2], bodyF = (this.foot ||= [{}, {}])[i]; // foot: where the ankle is and how far the toes point down
      if (p < duty) stand(p / duty, Q); else {
        const u = (p - duty) / (1 - duty), e = smooth(0, 1, u), o = fk(lerp(lerp(off, 1, u), p + (off - duty) * clamp((0.5 - p) / (0.5 - duty)) ** 2, top), O[3]); Q.z = o.z + lerp(from.z - F0.z, to.z - F1.z, e); Q.y = o.y + lerp(from.y - F0.y, to.y - F1.y, e);
        const peak = lerp(0.62, 1.15, rn); Q.toe = u < 0.3 ? lerp(from.toe, peak, smooth(0, 0.3, u)) : lerp(peak, to.toe, smooth(0.3, 0.88, u)); if (top) Q.toe = lerp(Q.toe, -o.b + 0.35 * (1 - smooth(0.05, 0.4, u)) - 0.12 * smooth(0.4, 0.7, u), top * smooth(0, 0.22, u) * (1 - smooth(0.74, 1, u))); Q.y = Math.max(Q.y, h * Math.cos(Q.toe) + (Q.toe > 0 ? R.ballZ : R.heelZ) * Math.sin(Q.toe) + 0.022 * Math.sin(Math.PI * u)); }
      const sx = sg * (R.hipX + 0.05), rx = sx + sg * (ready * 0.035 + bra * 0.06), rz = sg * (0.03 - bra * 0.24) - 0.03; v1.set(sx - sg * (lerp(0.068, 0.08, rn) + top * 0.022) * (1 - Math.abs(dx) * 0.8) + Q.z * dx * 0.8, Q.y, Q.z * dz); let yaw = sg * 0.1 * (1 - rn * 0.7), tip = Q.toe;
      bodyF.b = (bodyF.lz ?? 0) * 1; // how far ahead the foot is, for choosing which one starts
      if (s.face !== undefined && !kn && g > 0.5) { // on the ground in play: standing feet are held in the world
        const wx = Math.cos(fc), wz = Math.sin(fc), P = this.root.position, out = (x, z) => [P.x + x * wx + z * wz, P.z - x * wz + z * wx], inn = (x, z) => { x -= P.x; z -= P.z; return [x * wx - z * wz, x * wz + z * wx]; }, L = bodyF, other = this.foot[1 - i], turn = a => Math.atan2(Math.sin(a), Math.cos(a));
        if (s.slide && !L.st && L.x !== undefined) { L.x += P.x - this.px; L.z += P.z - this.pz; } if (i) { this.px = P.x; this.pz = P.z; } // boots pushed back over the ground
        if (L.x === undefined || Math.hypot(L.x - P.x, L.z - P.z) > 1.4) { [L.x, L.z] = out(rx, rz); L.y = h; L.toe = 0; L.yaw = fc + sg * 0.14; L.st = 0; }
        if (moving) { L.st = 0; L.hold = (L.hold ?? 0) * Math.exp(-13 * dt); if (L.hold > 0.01) { const [x, z] = inn(L.x, L.z); v1.x = lerp(v1.x, x, L.hold); v1.z = lerp(v1.z, z, L.hold); v1.y = lerp(v1.y, L.y, L.hold); tip = lerp(tip, L.toe, L.hold); yaw += turn(L.yaw - fc - yaw) * L.hold; } else { [L.x, L.z] = out(v1.x, v1.z); L.y = v1.y; L.toe = tip; L.yaw = fc + yaw; } }
        else {
          L.hold = 1; let [x, z] = inn(L.x, L.z), y = L.y, a = turn(L.yaw - fc); const far = Math.hypot(x - rx, z - rz) + Math.abs(a - sg * 0.14) * 0.22;
          if (!L.st && (far > (this.settled ? 0.12 : 0.045) || L.y > h + 0.02) && (!other.st || other.st > 0.75) && (L.y > h + 0.02 || !(other.y > h + 0.02 && !other.st) && !(other.far > far + 0.01 && !other.st))) { L.st = 1e-3; L.fx = x; L.fz = z; L.fy = L.y; L.ft = L.toe; L.fa = a; L.up = 0.03 + Math.min(0.07, far * 0.16); }
          if (L.st) { L.st = Math.min(1, L.st + dt / 0.32); const e = smooth(0, 1, L.st), q = Math.sin(Math.PI * L.st); x = lerp(L.fx, rx, e); z = lerp(L.fz, rz, e); a = lerp(L.fa, sg * 0.14, e); y = lerp(L.fy, h, e) + L.up * q; L.toe = lerp(L.ft, 0, e) + q * 0.22 * (1 - L.st); [L.x, L.z] = out(x, z); L.y = y; L.yaw = fc + a; if (L.st >= 1) { L.st = 0; L.y = h; L.toe = 0; } }
          L.far = far; v1.set(x, L.y, z); tip = L.toe; yaw = a; if (i) this.settled = !this.foot[0].st && !L.st && this.foot[0].far < 0.05 && far < 0.05 || this.settled && !(this.foot[0].st || L.st);
        }
        L.lz = v1.z;
      } else { bodyF.x = undefined; v1.lerp(v2.set(rx, h, rz), 1 - W); tip *= W; yaw = lerp(sg * 0.14, yaw, W); }
      if (kn) { const e = smooth(0, 1, kn), step = Math.sin(Math.PI * e) * 0.09 * (sg > 0 ? 1 : 0.35) * (s.since > 0.5 ? 1 : 0); v2.set(sg > 0 ? 0.14 : -0.25, sg > 0 ? 0.155 + long * 0.7 : h, sg > 0 ? -0.42 : 0.3); v1.lerp(v2, e).y += step; tip = lerp(tip, sg > 0 ? 1.12 : 0, e); yaw = lerp(yaw, sg > 0 ? 0.05 : -0.2, e); }
      this.reach(n, v1, eul(q3, tip, yaw, 0), hipsQ, g);
      /* arm: swings against the leg on its own side, the elbow folding as it comes forward */
      const at = armT + i * 0.015 - i * 0.5, a = cyc(at) * (vary + W * (1 - rn) * ((i ? -0.07 : 0.04) + 0.07 * Math.sin(this.stride * 0.19 + i * 2.3))), late = cyc(at + 0.068), arm = Math.max(top, clamp((k.drv || 0) * 1.9) * rn), F = this.fire[i], w = g * (1 - F), roll = tk - (sg > 0 ? 0 : 0.07), r1 = clamp(roll / 0.62), turn = TAU * r1, env = Math.sin(Math.PI * r1);
      const gird = cyc(at - 0.03) * W * g * (1 - F); J['sh' + n].position.set(sg * (R.shX - 0.012 * env * Math.sin(turn)), R.shY + g * (0.006 * W * Math.abs(late) * (1 + arm) + 0.034 * env * Math.sin(turn + 0.5) + breath * 0.0025 * idle), (R.shZ || 0) - gird * lerp(0.012, 0.024, arm) - g * 0.034 * env * (0.5 - 0.5 * Math.cos(turn)) * 1.4); J['cap' + n].rotation.z += -sg * 0.24 * env * Math.sin(turn) * g;
      // walking: loose, from the shoulder, the forearm arriving late. Running: elbows folded, driven back, hands to chest height.
      const brisk = smooth(1.6, 2.4, v), swing = lerp(lerp(0.03 + (0.15 + 0.13 * Math.min(v, 2.4)) * a, 0.2 + lerp(0.42, 0.66, fast) * a, rn), -0.02 + (0.98 + 0.08 * pw) * a, arm), pump = crouch * (1 - prep) * (1 - ready);
      eul(q0, (swing * W + 0.05 * idle - env * 0.1 + prep * 0.75 - pump * 0.35) * (1 - ready) + ready * (0.24 + crouch * 0.5 - kick * 0.16), sg * W * (lerp(lerp(0.12, 0.16, rn), -0.04, top) - a * lerp(lerp(0.1, 0.2, rn), -0.1, top)) * -1, sg * (R.arm + 0.05 - 0.03 * W * (1 - rn) + 0.06 * rn * W + 0.1 * env + ready * 0.34 + breath * 0.008 * idle + pump * 0.3 + prep * 0.08));
      let el = -(0.24 * (1 - W) + W * lerp(lerp(0.2 + 0.12 * brisk - (0.12 + 0.08 * brisk) * late, lerp(1.35, 1.5, fast) - 0.24 * late, rn), 1.36 - 0.34 * a + 0.14 * cyc(at + 0.25) + 0.24 * (2 * a * a - 1) - 0.5 * (k.drv || 0) * Math.max(0, a), arm) + pump * 0.5 + prep * 0.25) * (1 - ready) - ready * (0.72 - crouch * 0.35 + kick * 0.22) + strain;
      J['wr' + n].quaternion.slerp(eul(q1, -0.1 * W * cyc(at + 0.145) * (1 - rn * 0.5) - 0.05 + W * (1 - rn) * (0.16 - 0.12 * a), -sg * 0.45 * W * (1 - rn), 0), w * (1 - ready)); let fing = -sg * lerp(0.36 + 0.16 * W * (1 - rn) + 0.05 * late * W * (1 - rn) + rn * W * lerp(0.4, -0.22, top), 0.02, ready);
      if (kn) {
        if (sg > 0) { // the planted arm: solved to put the palm flat on the ground
          J.chest.updateWorldMatrix(true, false); const cq = q1.copy(hipsQ).multiply(J.chest.quaternion), S = v2.set(sg * R.shX, R.shY, R.shZ || 0).applyQuaternion(J.chest.quaternion).add(v3.set(0, R.chest, 0)).applyQuaternion(hipsQ).add(J.hips.position);
          const U = R.upper, Fo = R.fore, to = v3.set(0.27, 0.052 * R.hand + 0.012, 0.4).sub(S), d = clamp(to.length(), 0.1, (U + Fo) * 0.995), fx = Math.PI - Math.acos(clamp((U * U + Fo * Fo - d * d) / (2 * U * Fo), -1, 1)); to.normalize();
          const ly = -(U + Fo * Math.cos(fx)), lz = Fo * Math.sin(fx), A0 = T.v[5].set(0, ly, lz).normalize(), X0 = T.v[6].set(1, 0, 0), P0 = T.v[7].crossVectors(X0, A0).negate(); if (P0.z > 0) P0.negate(); const N0 = X0.crossVectors(A0, P0);
          const P1 = T.v[8].set(0.55, 0.1, -0.8); P1.addScaledVector(to, -P1.dot(to)).normalize(); const N1 = v4.crossVectors(to, P1); T.m.makeBasis(A0, P0, N0); q2.setFromRotationMatrix(T.m).invert(); T.m.makeBasis(to, P1, N1); q3.setFromRotationMatrix(T.m).multiply(q2);
          const armW = smooth(0.25, 0.85, kn), aq = T.q[5].copy(q3); q0.slerp(q2.copy(cq).invert().multiply(q3), armW); el = lerp(el, -fx, armW);
          T.m.makeBasis(v2.set(0, sg, 0), v3.set(0.18, 0, -0.98).normalize(), v4.crossVectors(v2, v3)); q3.setFromRotationMatrix(T.m); q2.copy(aq).multiply(eul(T.q[6], -fx, 0, 0)).invert().multiply(q3); J['wr' + n].quaternion.slerp(q2, w * armW); fing = lerp(fing, sg * 0.1, armW);
        } else { q0.slerp(eul(q1, 0.95 + hit * 0.25, 0, sg * 0.75), kn); el = lerp(el, -0.38, kn); fing = lerp(fing, -sg * 0.1, kn); }
      }
      J['sh' + n].quaternion.slerp(q0, w); J['el' + n].rotation.x = lerp(J['el' + n].rotation.x, el, w); J['fing' + n].rotation.z = lerp(J['fing' + n].rotation.z, fing, w);
      if (ready > 0.01 && !kn) { // palms turn to face the ground
        q1.copy(hipsQ).multiply(J.chest.quaternion).multiply(J['sh' + n].quaternion).multiply(J['el' + n].quaternion).invert(); T.m.makeBasis(v2.set(0, sg, 0), v3.set(-sg * 0.42, 0, -0.9).normalize(), v4.crossVectors(v2, v3)); J['wr' + n].quaternion.slerp(q1.multiply(q3.setFromRotationMatrix(T.m)), w * ready); this.wq?.[n]?.copy(J['wr' + n].quaternion);
      }
    }
  }
  /* Bends one leg so its ankle arrives at `p` with the foot turned to `foot`, both measured from the root. */
  reach(n, p, foot, hipsQ, g) {
    const J = this.J, R = this.rig, T = this.gt, inv = T.q[6].copy(hipsQ).invert(), d = T.v[5].copy(p).sub(J.hips.position).applyQuaternion(inv).sub(J['hp' + n].position), a = R.thigh, b = R.shin, full = a + b, soft = full * 0.03; let D = Math.max(0.15, d.length()); if (D > full - soft) D = full * 0.9985 - soft * 0.95 * Math.exp(-(D - full + soft) / soft); d.setLength(D); // the knee never snaps straight
    const kn = Math.PI - Math.acos(clamp((a * a + b * b - D * D) / (2 * a * b), -1, 1)), A = a + b * Math.cos(kn), B = b * Math.sin(kn), side = Math.asin(clamp(d.x / A, -0.9, 0.9)), y0 = -A * Math.cos(side); let hip = Math.atan2(d.z, d.y) - Math.atan2(-B, y0); hip = Math.atan2(Math.sin(hip), Math.cos(hip));
    const q = T.q[7].setFromEuler(T.e.set(hip, 0, side)); J['hp' + n].quaternion.slerp(q, g); J['kn' + n].rotation.x = lerp(J['kn' + n].rotation.x, kn, g);
    const w = T.q[8].copy(hipsQ).multiply(J['hp' + n].quaternion).multiply(J['kn' + n].quaternion).invert().multiply(foot); J['an' + n].quaternion.slerp(w, g);
  }
  /* The lotus: both arms go straight out towards the target with the heels of the hands together and the fingers open like
     petals (e = 1); a shot pushes them back a little (e below 1). `aim` is a direction in the chest's own axes, k the strength of the pose. */
  lotus(k, e, aim, t) {
    const J = this.J, R = this.rig, L = this.lq ||= { q: Array.from({ length: 5 }, () => new THREE.Quaternion()), m: new THREE.Matrix4(), v: Array.from({ length: 12 }, () => new THREE.Vector3()) }, [d, up, side, p, f1, f2, f3, g1, g2, g3, fin, pal] = L.v, h = R.hand;
    d.copy(aim); up.set(0, 1, -0.7); up.addScaledVector(d, -up.dot(d)).normalize(); side.crossVectors(up, d); // side points to the left hand of the body's +x when aiming ahead
    const basis = (q, a, b, c) => q.setFromRotationMatrix(L.m.makeBasis(a, b, c)), shake = Math.sin(t * 47) * 0.004 * e, a = R.upper, b = R.fore;
    for (const [n, sg] of [['L', -1], ['R', 1]]) {
      p.set(0, R.shY * 0.72, 0.1).addScaledVector(d, lerp(0.27, (a + b) * 0.98, e)).addScaledVector(side, sg * lerp(0.085, 0.034, e) * h).addScaledVector(up, lerp(-0.03, 0.01, e) + shake);
      const sh = J['sh' + n], el = J['el' + n]; sh.position.set(sg * (R.shX - 0.035 * k), R.shY, (R.shZ || 0) + 0.06 * k * e); const D = g1.copy(p).sub(sh.position), len = clamp(D.length(), Math.abs(a - b) + 0.02, (a + b) * 0.995), bendA = Math.PI - Math.acos(clamp((a * a + b * b - len * len) / (2 * a * b), -1, 1));
      f1.copy(D).normalize(); f2.set(sg * 0.8, -1, -0.15); f2.addScaledVector(f1, -f2.dot(f1)).normalize(); f3.crossVectors(f1, f2); basis(L.q[0], f1, f2, f3);
      g1.set(0, -a - b * Math.cos(bendA), b * Math.sin(bendA)).normalize(); g2.set(0, -a, 0); g2.addScaledVector(g1, -g2.dot(g1)).normalize(); g3.crossVectors(g1, g2); basis(L.q[1], g1, g2, g3);
      const S = L.q[0].multiply(L.q[1].invert()); sh.quaternion.slerp(S, k); el.rotation.x = lerp(el.rotation.x, -bendA, k);
      // the hand: cupped palms face each other, open palms face the target with the fingers up and out
      fin.copy(d).multiplyScalar(1 - e).addScaledVector(up, 0.35 + 0.65 * e).addScaledVector(side, sg * 0.62 * e).normalize(); pal.copy(side).multiplyScalar(-sg * (1 - e)).addScaledVector(d, e); pal.addScaledVector(fin, -pal.dot(fin)).normalize();
      f1.copy(pal); f2.copy(fin); f3.crossVectors(f1, f2); basis(L.q[2], f1, f2, f3); g1.set(-sg, 0, 0); g2.set(0, -1, 0); g3.crossVectors(g1, g2); basis(L.q[3], g1, g2, g3);
      const W = L.q[2].multiply(L.q[3].invert()), F = L.q[4].copy(S).multiply(L.q[1].setFromAxisAngle(g3.set(1, 0, 0), -bendA)).invert().multiply(W); J['wr' + n].quaternion.slerp(F, k); J['fing' + n].rotation.z = lerp(J['fing' + n].rotation.z, sg * lerp(-0.45, 0.3, e), k); J['cap' + n].rotation.z = -sg * 0.1;
    }
    J.chest.rotation.x = lerp(J.chest.rotation.x, J.chest.rotation.x + 0.08 - 0.16 * e, k);
  }
  /* What firing does to the body: the chest opens and the arms draw back while the chest beam loads, the shot throws the
     trunk back, and each palm shot drives its own arm and shoulder back. Standing legs are handled in ground(). */
  brace(s, g) {
    const J = this.J, k = this.k, R = this.rig, q = this.fq ||= new THREE.Quaternion(), e = this.fe ||= new THREE.Euler(), air = 1 - g, kick = k.kick, load = Math.max(k.chg, s.beam * 0.75) * (1 - (s.lotus || 0)) * (1 - (s.kneel || 0)), rc = s.recoil || ZERO2;
    if (air > 0.01) { J.hips.rotation.x -= kick * 0.22 * air; J.chest.rotation.x -= (kick * 0.2 + k.chg * 0.2) * air; for (const n of 'LR') { J['hp' + n].rotation.x -= kick * 0.3 * air; J['kn' + n].rotation.x += Math.max(0, kick) * 0.25 * air; } }
    J.head.rotation.x += kick * 0.16 + k.chg * 0.16; const tw = (rc[1] - rc[0]) * 0.09; if (tw) { J.chest.rotation.y += tw; J.head.rotation.y -= tw * 0.8; }
    for (const [i, n, sg] of [[0, 'L', -1], [1, 'R', 1]]) {
      const w = load * (1 - this.fire[i]), r = rc[i]; if (w > 0.01) { J['sh' + n].quaternion.slerp(q.setFromEuler(e.set(0.42 + kick * 0.25, 0, sg * (R.arm + 0.42))), w); J['el' + n].rotation.x = lerp(J['el' + n].rotation.x, -0.95, w); J['fing' + n].rotation.z = lerp(J['fing' + n].rotation.z, -sg * 0.95, w); J['wr' + n].quaternion.slerp(q.identity(), w * g); }
      if (r > 0.005) { J['sh' + n].position.z -= 0.055 * r; J['el' + n].rotation.x -= 0.62 * r; J['sh' + n].quaternion.premultiply(q.setFromAxisAngle(X1, 0.2 * r)); J['wr' + n].quaternion.multiply(q.setFromAxisAngle(X1, 0.42 * r)); }
      else if (g < 0.02) J['sh' + n].position.set(sg * R.shX, R.shY, R.shZ || 0);
    }
  }
  /* A jump: pushed off at full stretch, knees drawn up at the top, legs reaching for the ground on the way down.
     On the run it is a leap from one foot, the other knee leading. k is the strength of the pose. */
  jump(k, s) {
    const J = this.J, q = this.fq ||= new THREE.Quaternion(), e = this.fe ||= new THREE.Euler(), to = (n, x, y, z) => J[n].quaternion.slerp(q.setFromEuler(e.set(x, y, z)), k), y = s.vel?.y ?? 0, r = smooth(2.2, 4.5, this.k.gv ?? 0), A = this.jl ??= 1;
    const off = smooth(2.6, 6.4, y), low = smooth(-0.8, -5.2, y), top = 1 - off - low, mix = (a, b, c) => a * off + b * top + c * low;
    to('hips', mix(0.02, 0.24, 0.1) + r * 0.06, 0, 0); to('chest', mix(-0.04, 0.2, 0.14), r * -A * mix(0.2, 0.16, 0.05), 0);
    for (const n of 'LR') {
      const sg = n === 'R' ? 1 : -1, lead = sg === A, hs = mix(0.06, -0.86 - sg * 0.07, -0.34), ks = mix(0.1, 1.3 + sg * 0.1, 0.4), as = mix(0.65, 0.35, -0.1), hr = lead ? mix(-1.15, -1.2, -0.62) : mix(0.42, 0.5, 0.2), kr = lead ? mix(1.5, 1.05, 0.32) : mix(0.35, 0.95, 1.0), ar = lead ? mix(0.35, 0.1, -0.12) : mix(0.75, 0.7, 0.5);
      to('hp' + n, lerp(hs, hr, r), 0, sg * lerp(mix(0.05, 0.12, 0.09), 0.03, r)); to('kn' + n, lerp(ks, kr, r), 0, 0); to('an' + n, lerp(as, ar, r), 0, 0);
      if (this.fire[sg > 0 ? 1 : 0] > 0.05) continue; const f = lead ? 1 : -1; // the arm opposite the leading knee goes forward
      to('sh' + n, lerp(mix(-0.8, -0.7, -0.3), mix(0.62, 0.5, 0.2) * f - 0.1, r), 0, sg * lerp(mix(0.42, 0.6, 0.62), mix(0.3, 0.5, 0.5), r)); to('el' + n, lerp(mix(-0.55, -0.75, -0.6), -1.1, r), 0, 0); to('wr' + n, 0, 0, 0); this.wq?.[n]?.identity();
    }
    J.neck.rotation.x = lerp(J.neck.rotation.x, -0.1, k); J.head.rotation.x = lerp(J.head.rotation.x, mix(-0.12, -0.02, 0.28), k);
  }
  /* Free fall with the engines cut: arms thrown out and up, one knee drawn in. */
  falling(k, t) {
    const J = this.J, q = this.fq ||= new THREE.Quaternion(), e = this.fe ||= new THREE.Euler(), to = (n, x, y, z) => J[n].quaternion.slerp(q.setFromEuler(e.set(x, y, z)), k), w = a => Math.sin(t * 6.1 + a) * 0.05;
    to('hips', 0.1, 0.12, 0); to('chest', 0.16, -0.16, 0); to('hpR', -0.5 + w(1), 0, 0.12); to('knR', 1.25, 0, 0); to('anR', 0.45, 0, 0); to('hpL', -0.95 + w(2), 0, -0.16); to('knL', 1.05, 0, 0); to('anL', 0.2, 0, 0);
    to('shR', -0.5 + w(3), 0, 1.35 + w(0)); to('elR', -0.6, 0, 0); to('shL', 0.35 + w(4), 0, -1.5 + w(5)); to('elL', -0.5, 0, 0); for (const n of 'LR') { to('wr' + n, 0, 0, 0); this.wq?.[n]?.identity(); } J.head.rotation.x = lerp(J.head.rotation.x, 0.3, k); J.neck.rotation.x = lerp(J.neck.rotation.x, 0.15, k);
  }

  /* s: {fly 0..1, ground, run speed, thrust, bank, aim:Vector3|null (world), arms:[l,r], beam, t} */
  pose(dt, s) {
    const J = this.J, a = damp(9, dt), k = this.k, t = s.t;
    const ease = (n, v, rate = a) => k[n] = lerp(k[n] ?? v, v, rate);
    const fly = ease('fly', s.fly), gr = ease('gr', s.ground ? 1 : 0, damp(s.kneel ? 40 : s.ground ? 12 : s.hop ? 11 : 3.6, dt)), run = 0, hov = 1 - Math.max(fly, gr);
    const c = 0, c2 = 1, br = Math.sin(t * 1.7), walk = 0; // on the ground the whole body is posed by ground() below
    J.hips.position.y = this.hipY + gr * (Math.abs(c2) * 0.05 * walk - 0.03 * walk) + hov * Math.sin(t * 1.3) * 0.03;
    J.hips.rotation.set(gr * run * 0.16 + hov * 0.06, gr * c * 0.12 * walk, hov * Math.sin(t * 0.9) * 0.03);
    J.chest.rotation.set(gr * (run * 0.12 + br * 0.008) - fly * 0.1 - hov * 0.03 - s.beam * 0.12, -gr * c * 0.2 * walk, 0);
    const R = this.rig; J.neck.rotation.x = (-fly * 0.5 + gr * br * 0.01) * R.headMove; J.head.rotation.set((-fly * 0.55 - gr * run * 0.2) * R.headMove, (s.look ?? 0) * R.headMove, 0);
    // ctl is where the pilot wants to go, in the body's own axes. Hands and feet reach the other way to push there.
    const ct = s.ctl || ZERO, cx = ease('cx', ct.x, damp(8, dt)), cy = ease('cy', ct.y, damp(8, dt)), cz = ease('cz', ct.z, damp(8, dt)), yw = ease('yw', s.yaw || 0, damp(7, dt)), air = 1 - gr;
    const steer = air * (1 - fly * 0.55), Q = this.tmpQ ||= [0, 1, 2, 3].map(() => new THREE.Quaternion()), push = s.push;
    J.hips.rotation.z += -cx * 0.14 * steer; J.chest.rotation.y += yw * 0.22 * air; J.chest.rotation.z += cx * 0.1 * steer;
    for (const [i, n, sg] of [[0, 'L', -1], [1, 'R', 1]]) {
      const w = c * sg, w2 = c2 * sg;
      const hx = gr * (-w * 0.75 * walk) + hov * (sg > 0 ? -0.34 : 0.1) + fly * 0.05 + hov * Math.sin(t * 1.1 + i) * 0.05;
      J['hp' + n].rotation.set(hx, 0, sg * (gr * (0.06 * (1 - walk) + R.splay * (1 - walk * 0.6)) + hov * (0.1 + R.splay * 0.5) + fly * (0.035 + R.splay * 0.3)));
      J['kn' + n].rotation.x = gr * walk * (0.35 + Math.max(0, -w2) * 1.0) + hov * (sg > 0 ? 0.62 : 0.26) + fly * 0.07;
      const out = Math.max(0, -cx * sg), inn = Math.max(0, cx * sg), tuck = Math.max(0, -cy) * hov, wob = Math.sin(t * 2.3 + i * 2.1) * 0.03 + Math.sin(t * 3.7 + i) * 0.018; // small constant corrections
      const L = J['hp' + n].rotation, kn = J['kn' + n].rotation;
      L.x += steer * (cz * 0.42 * (sg > 0 ? 0.8 : 1.1) + wob - tuck * 0.5 + yw * sg * 0.3) + Math.max(0, cy) * hov * (sg > 0 ? 0.28 : -0.06); L.z += sg * steer * (out * 0.42 - inn * 0.12 + tuck * 0.12);
      kn.x = Math.max(0.03, kn.x + steer * (Math.max(0, cz) * 0.25 + tuck * 0.8 + wob) - Math.max(0, cy) * hov * (sg > 0 ? 0.45 : 0.16));
      J['an' + n].rotation.x = gr * walk * (-w * 0.25 - 0.1) + hov * 0.3 + fly * 0.35;
      // arms: rest pose first, then swing towards the aim point when firing
      const e = new THREE.Euler(gr * w * 0.7 * walk + hov * 0.12 + fly * 0.22 + steer * (cz * 0.75 + wob * 1.6 + yw * sg * 0.45) + fly * s.bank * sg * -0.16, hov * -sg * 0.3,
        sg * (R.arm + gr * 0.16 + hov * (0.62 + wob * 2 - Math.max(0, cy) * 0.22 + tuck * 0.55) + fly * (0.26 + clamp(-s.bank * sg, -0.12, 0.5) * 0.5) + steer * (out * 0.75 - inn * 0.3)));
      const q = new THREE.Quaternion().setFromEuler(e), f = this.fire[i] = lerp(this.fire[i], s.arms[i], damp(s.arms[i] > this.fire[i] ? 24 : 6, dt));
      if (s.aim && f > 0.01) {
        const inv = J.chest.getWorldQuaternion(new THREE.Quaternion()).invert(), dir = s.aim.clone().sub(J['sh' + n].getWorldPosition(new THREE.Vector3())).normalize().applyQuaternion(inv);
        q.slerp(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir), f);
      }
      J['sh' + n].quaternion.copy(q); J['cap' + n].rotation.z = -sg * (0.1 + hov * 0.12);
      J['el' + n].rotation.x = (1 - f) * -(gr * (0.25 + run * 1.1) + hov * 0.42 + fly * 0.08);
      // wrist: palm towards the target when firing, otherwise turned so its exhaust pushes the right way
      const W = J['wr' + n], live = (air + (s.charge || 0) * gr) * (push ? 1 : 0); Q[0].copy(FIRE[n]);
      if (live > 0.01) { J['sh' + n].updateMatrixWorld(true); J['el' + n].getWorldQuaternion(Q[1]).invert(); const d = push.clone().addScaledVector(V3(-sg * 0.22, 0, 0).applyQuaternion(this.root.quaternion), -hov).normalize().applyQuaternion(Q[1]); Q[2].setFromUnitVectors(V3(-sg, 0, 0), d); const ang = 2 * Math.acos(clamp(Math.abs(Q[2].w), 0, 1)); Q[3].identity().slerp(Q[2], Math.min(1, 1.45 / Math.max(ang, 1e-3)) * Math.min(1, live)); } else Q[3].identity();
      this.wq ||= {}; const wq = this.wq[n] ||= new THREE.Quaternion(); wq.slerp(Q[3], damp(13, dt)); W.quaternion.copy(wq).slerp(Q[0], f);
      J['fing' + n].rotation.z = f * sg * -0.25 + (1 - f) * -sg * (0.35 * gr + run * 0.9 * gr + air * -0.12);
    }
    const cr = (s.crouch || 0) * (1 - gr), sw = s.sway;
    if (cr) { J.hips.position.y -= cr * 0.2; J.hips.rotation.x += cr * 0.3; for (const n of 'LR') { J['hp' + n].rotation.x -= cr * 1.0; J['kn' + n].rotation.x += cr * 1.4; J['an' + n].rotation.x -= cr * 0.65; J['sh' + n].rotation.x += cr * 0.5; } }
    if (sw) for (const [n, k] of [['L', 1], ['R', 0.8]]) { // loose limbs trail behind what the body does
      J['hp' + n].rotation.x += clamp(sw.z * 0.011 * k, -0.5, 0.5); J['hp' + n].rotation.z += clamp(-sw.x * 0.007 * k, -0.25, 0.25); J['kn' + n].rotation.x = Math.max(0, J['kn' + n].rotation.x + clamp(sw.y * 0.01 * k, -0.2, 0.5));
      if (this.fire[n === 'L' ? 0 : 1] < 0.05) { J['sh' + n].rotation.x += clamp(sw.z * 0.012, -0.5, 0.5); J['sh' + n].rotation.z += clamp(-sw.x * 0.006, -0.3, 0.3); }
      J.head.rotation.x = clamp(J.head.rotation.x + clamp(sw.z * -0.003, -0.1, 0.1), -1.2, 0.5);
    }
    if (push && (gr < 0.98)) for (const n of 'LR') { const A = J['an' + n]; J['hp' + n].updateMatrixWorld(true); J['kn' + n].getWorldQuaternion(Q[1]).invert(); const d = push.clone().applyQuaternion(Q[1]); const want = clamp(Math.atan2(-d.z, -d.y), -0.65, 0.75), roll = clamp(Math.atan2(d.x, -d.y), -0.4, 0.4); A.rotation.x = lerp(A.rotation.x, want, 0.75 * air); A.rotation.z = ease('ar' + n, roll * air, damp(10, dt)); }
    if (s.drop > 0.001) this.falling(s.drop, t);
    { const h = k.hop = lerp(k.hop ?? 0, s.hop ? 1 : 0, damp(s.hop ? 14 : s.ground ? 14 : 8, dt)); if (s.hop && !this.hopped) this.jl = Math.floor(this.stride / Math.PI) & 1 ? -1 : 1; if (s.ground && this.hopped) { s.landed = true; this.moving = false; this.foot = [{ b: this.jl > 0 ? 0 : 1 }, { b: this.jl > 0 ? 1 : 0 }]; } this.hopped = !!s.hop; if (h > 0.002) this.jump(h, s); }
    k.kick = s.kick || 0; ease('bra', s.brace || 0, damp(7, dt)); ease('chg', s.beam > 0.2 ? 0 : smooth(0.05, 0.85, s.spin || 0), damp(s.beam > 0.2 ? 26 : 9, dt));
    this.ground(dt, s, Math.max(gr, s.kneel || 0));
    this.brace(s, Math.max(gr, s.kneel || 0));
    if (this.rolled) { J.elL.rotation.y = J.elR.rotation.y = 0; this.rolled = false; }
    { const I = s.idle, d = k.idl = lerp(k.idl ?? 0, I ? 1 : 0, damp(I ? 2.6 : s.rest ? 3 : 9, dt)); if (I) this.im = I; if (d > 0.004 && this.im) this.idling(this.im.m, this.im.t, smooth(0, 1, d), this.im.view, this.im); if (d < 0.02 || this.im?.m !== 0) this.openArm('L', 0, t); }
    k.see = lerp(k.see ?? 0, s.see || 0, damp(5, dt)); if (k.see > 0.004) this.behold(k.see, s.t);
    if (s.lotus > 0.002) { const inv = J.chest.getWorldQuaternion(Q[1]).invert(); this.lotus(s.lotus, 1 - 0.3 * clamp(k.kick, 0, 1), s.aim.clone().sub(J.chest.getWorldPosition(new THREE.Vector3())).normalize().applyQuaternion(inv), t); }
    /* Every port gets its own throttle: boots carry the weight, hands trim, and the side that has to push works harder. */
    const th = s.thrust, jt = s.jets = {}; let sum = 0; this.root.updateMatrixWorld(true);
    for (const n of 'LR') {
      const sg = n === 'R' ? 1 : -1, i = sg > 0 ? 1 : 0, side = clamp(-cx * sg, -1, 1), trim = Math.sin(t * 5.1 + i * 2.4) * 0.05 + Math.sin(t * 8.3 + i) * 0.03, r = clamp((s.roll || 0) * sg * 0.12, -0.3, 0.3);
      jt['palm' + n] = th * clamp(0.62 + side * 0.5 + trim + r + Math.abs(cz) * hov * 0.25 - fly * 0.08, 0.12, 1.25) * (1 - this.fire[i]) * (1 - (s.lotus || 0));
      if (s.ground) { jt['palm' + n] = (s.palms?.[i] ?? 0) * (1 + trim * 2); const pk = smooth(13, 30, s.run) * (s.kneel ? 0 : 1), u = (((this.stride / 6.2832 + i * 0.5 - 0.09) % 1) + 1) % 1; jt['sole' + n] = jt['heel' + n] = Math.max((s.boots || 0) * (1 + trim), pk * 0.75 * Math.exp(-u * 13) * (u < 0.4 ? 1 : 0)); continue; }
      jt['sole' + n] = th * clamp(0.95 + side * 0.3 + cz * hov * 0.12 - trim * 0.6 + r, 0.2, 1.3); jt['heel' + n] = th * clamp(0.8 + side * 0.25 - cz * hov * 0.2 + trim * 0.5 + r, 0.15, 1.2);
    }
    if (this.made) for (const n in this.lens) light(this.lens[n], jt['palm' + n] || 0, Math.max(this.fire[n === 'L' ? 0 : 1], s.lotus || 0), this.glowCol, dt);
    for (const j of this.jets) {
      const u = j.userData, m = j.material.uniforms, want = jt[u.id] || 0; u.k = lerp(u.k, want, damp(s.ground && s.run > 13 ? 60 : want > u.k ? 15 : 8, dt)); const k = u.k, on = k > 0.02; j.visible = u.h.visible = on; sum += k; if (!on) continue;
      const wide = 0.8 + 0.22 * k; j.scale.set(u.r * wide * u.sx, u.len * (0.22 + 0.95 * k) * (1 + 0.02 * Math.sin(t * 13 + u.seed)), u.r * wide); m.uK.value = k; m.uSeed.value = u.seed;
      // the plume trails in the airflow
      if (s.vel) { u.g.getWorldQuaternion(Q[1]).invert(); const w = s.vel.clone().applyQuaternion(Q[1]).multiplyScalar(-0.0045 * u.len / u.r); m.uBend.value.set(clamp(w.x, -6, 6), clamp(w.z, -6, 6)); }
      const q = u.r * (2.6 + k * 3.6); u.h.scale.set(q, q, 1); u.h.material.opacity = Math.min(0.4, 0.08 + k * 0.22);
    }
    this.mats.ember.emissiveIntensity = 0.5 + Math.min(1.4, sum / this.jets.length) * 2.6; this.wash.intensity = sum * 0.42;
    this.mats.glow.emissiveIntensity = 2.1 + Math.sin(t * 2.2) * 0.2 + s.beam * 1.5 - 1.5 * bump(0.02, 0.5, s.spin || 0) + smooth(0.4, 1, s.spin || 0) ** 2 * 5 * (0.9 + 0.1 * Math.sin(t * 60));
    this.sheet.uHeat.value = this.mats.glow.emissiveIntensity * 0.6; if (this.made) this.mats.armour.userData.u.uHeat.value = this.sheet.uHeat.value; this.core.intensity = s.beam * 2.2 + (s.spin || 0) ** 2 * 4;
  }
}

/* The hand when it fires: bent back at the wrist, palm towards the target, fingers up. */
const FIRE = Object.fromEntries([['L', -1], ['R', 1]].map(([n, s]) => { const v = (x, y, z) => new THREE.Vector3(x, y, z).normalize(), m = (a, b) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, a.clone().cross(b))); return [n, m(v(0, -1, -0.14), v(0, -0.14, 1)).multiply(m(v(-s, 0, 0), v(0, -1, 0)).invert())]; }));
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), ZERO = V3(0, 0, 0);
/* a curve through two values with a given slope at each end, u from 0 to 1 */
const bend = (a, b, m0, m1, u) => { const q = u * u, c = q * u; return (2 * c - 3 * q + 1) * a + (c - 2 * q + u) * m0 + (3 * q - 2 * c) * b + (c - q) * m1; };
const bump = (a, b, x) => { const u = clamp((x - a) / (b - a)); return Math.sin(Math.PI * u) ** 2; };
const FLAME_GEO = (() => { const p = []; for (let i = 0; i <= 26; i++) { const y = i / 26; p.push(new THREE.Vector2((1 + 0.55 * Math.sin(Math.min(1, y * 2.2) * Math.PI * 0.5)) * Math.pow(1 - y, 0.55) + 0.02, -y)); } return new THREE.LatheGeometry(p, 24); })();
let flare; const flareTex = () => { if (flare) return flare; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), G = g.createRadialGradient(32, 32, 0, 32, 32, 32); G.addColorStop(0, 'rgba(255,255,255,1)'); G.addColorStop(0.18, 'rgba(255,255,255,.5)'); G.addColorStop(0.5, 'rgba(255,255,255,.1)'); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(0, 0, 64, 64); return flare = new THREE.CanvasTexture(c); };
/* Exhaust: a white-hot core with standing shock diamonds, inside a thinner coloured sheath that breaks up towards the tail. */
const flameMat = col => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uNoise: U.uNoise, uCol: { value: new THREE.Color(col || '#fff') }, uK: { value: 1 }, uSeed: { value: 0 }, uBend: { value: new THREE.Vector2() } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `varying float vY; varying vec3 vN,vP,vA; varying vec2 vC; uniform float uTime,uSeed,uK; uniform vec2 uBend;
    void main(){ vY=-position.y; vec3 p=position; vC=normalize(position.xz+1e-5); float t=uTime*9.+uSeed; p.x+=(sin(vY*7.-t)*.16+uBend.x*vY)*vY; p.z+=(cos(vY*6.-t*1.1)*.16+uBend.y*vY)*vY;
      vec4 m=modelViewMatrix*vec4(p,1.); vN=normalMatrix*vec3(normal.x,0.,normal.z); vA=mat3(modelViewMatrix)*vec3(0.,1.,0.); vP=-m.xyz; gl_Position=projectionMatrix*m; }`,
  fragmentShader: GLSL_NOISE + `varying float vY; varying vec3 vN,vP,vA; varying vec2 vC; uniform vec3 uCol; uniform float uK,uTime,uSeed;
    void main(){ vec3 ax=normalize(vA), V=normalize(vP), pv=V-ax*dot(V,ax); float f=clamp(abs(dot(normalize(vN+1e-5),normalize(pv+1e-5))),0.,1.); float fade=pow(max(1.-vY,0.),1.4);
      float n=vnoise(vec2(vC.x*1.6+vC.y*1.1+uSeed,vY*5.-uTime*7.)), tear=smoothstep(.0,.55,n+.75-vY*1.05);
      float dia=.5+.5*cos(vY*(30.-uK*7.)), core=pow(f,5.)*pow(max(1.-vY*1.35,0.),1.5)*(.65+.55*dia*(1.-vY));
      float sheath=f*f*fade*tear*.42; vec3 hot=mix(uCol,vec3(1.),.82), cool=mix(uCol,uCol*uCol,vY);
      gl_FragColor=vec4((hot*core*1.75+cool*sheath*1.5)*(.45+.75*uK)*smoothstep(0.,.03,vY+.01),1.); }`,
});
