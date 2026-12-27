/* The palm thruster and the forearm display.
   The palm is one shaped shell: it rises gently from the edges of the hand, then sinks in a smooth dish to a glass lens
   that lies below its crest, so nothing stands out of the hand. The light in the lens is drawn by a shader with depth:
   curved vanes that open as the power rises, and a core behind them. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smooth } from './util.js';
import { U } from './sky.js';

const LENS = 0.0165; // radius of the glass, metres at hand scale 1.1
/* The shell from the lens (t = 0) to the edge under the hand's own plates (t = 1): height in mm above the wrist's axis. */
const HEIGHT = [[0, 23.2], [0.05, 23.9], [0.2, 24.9], [0.4, 27.3], [0.56, 28.7], [0.7, 28.9], [0.84, 27.6], [0.94, 24.8], [1, 20]];
const height = t => { let i = 1; while (i < HEIGHT.length - 1 && t > HEIGHT[i][0]) i++; const P = j => HEIGHT[clamp(j, 0, HEIGHT.length - 1)], [a, b] = [P(i - 1), P(i)], h = b[0] - a[0], u = clamp((t - a[0]) / h), sl = (p, q) => (q[1] - p[1]) / Math.max(1e-6, q[0] - p[0]), m0 = i > 1 ? (sl(P(i - 2), a) + sl(a, b)) / 2 : sl(a, b), m1 = i < HEIGHT.length - 1 ? (sl(a, b) + sl(b, P(i + 1))) / 2 : sl(a, b), q = u * u, c = q * u; return (2 * c - 3 * q + 1) * a[1] + (c - 2 * q + u) * h * m0 + (3 * q - 2 * c) * b[1] + (c - q) * h * m1; };

/* One band of the shell between t0 and t1, its rims turned down so that a fine dark joint is left between two bands. */
function band(at, s, k, t0, t1, rows, cols) {
  const P = [], uv = [], I = [], e = 0.0005; const ts = [t0, ...Array.from({ length: rows + 1 }, (_, i) => lerp(t0, t1, i / rows)), t1];
  ts.forEach((t, i) => { const lip = i === 0 || i === ts.length - 1 ? 1 : 0; for (let j = 0; j < cols; j++) {
    const a = j / cols * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), p = 2.7, R = 1 / Math.pow(Math.pow(Math.abs(c) / (0.0335 * k), p) + Math.pow(Math.abs(n) / (0.0272 * k), p), 1 / p), w = smooth(0, 1, t) * 0.35 + t * 0.65, r = lerp(LENS * k / 1.1, R, w);
    const y = r * c, z = r * n; let h = height(t) - (cols > 100 ? 0.42 * smooth(0.07, 0.14, t) * (1 - smooth(0.26, 0.4, t)) * (0.5 + 0.5 * Math.cos(a * 24)) ** 2 : 0); // fine flutes in the dish
    h -= 0.9 * Math.exp(-(((y + 0.0265 * k + 9 * z * z) / 0.0011) ** 2)) + 0.7 * Math.exp(-(((y - 0.0275 * k - 6 * z * z) / 0.0010) ** 2)); // the two creases where the palm bends
    P.push(-s * (h / 1000 * k / 1.1 - lip * 0.0022), at[1] + y, at[2] + z); uv.push(y * 9, z * 9); } });
  for (let i = 0; i < ts.length - 1; i++) for (let j = 0; j < cols; j++) { const a = i * cols + j, b = i * cols + (j + 1) % cols, c = a + cols, d = b + cols; s > 0 ? I.push(a, b, c, b, d, c) : I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aE', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3), 1)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
/* The raised ring that the suit's model has round its palm goes: the shell takes its place. Done once for each shape. */
function clear(g, at, s) {
  if (!g || g.userData.cleared) return; g.userData.cleared = true; const p = g.attributes.position, I = g.index.array, out = [], bare = i => -s * p.getX(i) > 0.0212 && Math.hypot(p.getY(i) - at[1], p.getZ(i) - at[2]) < 0.032;
  for (let i = 0; i < I.length; i += 3) if (!(bare(I[i]) && bare(I[i + 1]) && bare(I[i + 2]))) out.push(I[i], I[i + 1], I[i + 2]);
  g.setIndex(new THREE.BufferAttribute(new I.constructor(out), 1));
}
const lens = () => new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uCol: { value: new THREE.Color() }, uK: { value: 0 }, uOpen: { value: 0 } },
  vertexShader: 'varying vec2 vQ; varying vec3 vV,vN; void main(){ vQ=uv*2.-1.; vec4 m=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; mat3 M=mat3(normalMatrix); vec3 v=normalize(-m.xyz); vV=vec3(dot(v,normalize(M*vec3(0.,1.,0.))),dot(v,normalize(M*vec3(0.,0.,1.))),dot(v,normalize(vN))); gl_Position=projectionMatrix*m; }',
  fragmentShader: `varying vec2 vQ; varying vec3 vV,vN; uniform float uTime,uK,uOpen; uniform vec3 uCol;
    float ring(float r,float c,float w){ float p=fwidth(r); return smoothstep(w+p,w-p*.5,abs(r-c)); }
    void main(){ float r=length(vQ); vec2 sl=vV.xy/max(vV.z,.35); vec3 c=vec3(0.);
      vec2 q=vQ-sl*.42; float d=length(q); // deepest: the core and its fine windings
      float core=exp(-d*d*9.); c+=uCol*(core*(.22+3.2*uK)+exp(-d*d*2.2)*(.04+.7*uK)); c+=vec3(1.)*exp(-d*d*26.)*uK*2.4;
      float w=d*17., wf=fwidth(w); c+=uCol*(.5+.5*sin(w*6.2832*.5))*smoothstep(1.2,.3,wf)*.10*(1.+3.*uK)*smoothstep(.95,.5,d);
      q=vQ-sl*.2; d=length(q); float a=atan(q.y,q.x)+d*1.5+uOpen*.9, s=a*9./6.2832, f=abs(fract(s)-.5), fw=min(fwidth(d)*2.+.02,.2); // the curved vanes, half way down
      float hole=mix(.24,.70,uOpen), leaf=smoothstep(hole-fwidth(d),hole+fwidth(d)*1.5,d), gap=smoothstep(.07+fw,.03,.5-f);
      vec3 vane=vec3(.030,.033,.036)*(.6+1.5*smoothstep(.5,.0,f))+vec3(.10)*pow(max(0.,1.-abs(fract(s)-.22)*5.),2.)*smoothstep(1.,.6,d)+uCol*smoothstep(.22,.0,d-hole)*(.05+.55*uK);
      c=mix(c,mix(vane,uCol*(.16+1.1*uK),gap*.8),leaf);
      q=vQ-sl*.06; d=length(q); c+=uCol*ring(d,.885,.022)*(.55+1.6*uK); c*=1.-.75*smoothstep(.93,.99,r); // a thin light at the edge of the glass
      vec3 n=normalize(vN); float fr=pow(1.-clamp(vV.z,0.,1.),4.); c+=vec3(.55,.62,.68)*fr*.35+vec3(.5)*smoothstep(.965,.995,dot(n,normalize(vec3(-.25,.42,.87))))*.35;
      gl_FragColor=vec4(c,1.); }` });

/* Puts the shell and the lens on a hand. Returns the lens, for light(). */
export function palm(suit, wr, n, s, at, made) {
  const k = suit.rig.hand, M = suit.mats; for (const set of [made.near, made.far]) for (const m of ['metal', 'under', 'glow']) clear(set[`wr${n}|${m}`], at, s);
  const hang = (mat, t0, t1, rows) => { const near = band(at, s, k, t0, t1, rows, 144), far = band(at, s, k, t0, t1, Math.max(3, rows >> 2), 20), m = new THREE.Mesh(near, M[mat]); m.castShadow = m.receiveShadow = true; m.renderOrder = -1; m.name = 'palm'; wr.add(m); suit.geos.push(near, far); suit.lods.push([m, near, far]); m.userData.out = new THREE.Vector3(-s, 0, 0); suit.plates.push(m); };
  hang('metal', 0, 0.44, 12); hang('second', 0.475, 0.56, 4); hang('main', 0.585, 1, 14);
  { const dots = [], far = []; for (const a of [0.62, 0.95, -0.62, -0.95]) for (const [L, seg] of [[dots, 14], [far, 6]]) L.push(new THREE.CylinderGeometry(0.00085 * k, 0.001 * k, 0.0014 * k, seg).rotateZ(Math.PI / 2).translate(-s * 0.02865 * k / 1.1, at[1] - Math.cos(a) * 0.0268 * k, at[2] + Math.sin(a) * 0.0232 * k)); // four small lights on the crest
    const near = mergeGeometries(dots), low = mergeGeometries(far), m = new THREE.Mesh(near, M.glow); [near, low].forEach(g => g.computeBoundingSphere()); m.name = 'palm'; wr.add(m); suit.geos.push(near, low); suit.lods.push([m, near, low]); m.userData.out = new THREE.Vector3(-s, 0, 0); suit.plates.push(m); }
  const R = LENS * k / 1.1, P = [], N = [], uv = [], I = []; for (let i = 0; i <= 6; i++) for (let j = 0; j < 40; j++) { const q = i / 6, a = j / 40 * Math.PI * 2, y = Math.cos(a) * q, z = Math.sin(a) * q, e = 0.24, l = Math.hypot(1, e * q); P.push(-s * ((23.0 + 2.0 * (1 - q * q)) / 1000 * k / 1.1), at[1] + y * R * 1.02, at[2] + z * R * 1.02); N.push(-s / l, y * e / l, z * e / l); uv.push(y / 2 + 0.5, z / 2 + 0.5); }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 40; j++) { const a = i * 40 + j, b = i * 40 + (j + 1) % 40, c = a + 40, d = b + 40; s > 0 ? I.push(a, b, c, b, d, c) : I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, lens()); m.name = 'lens'; m.renderOrder = -1; wr.add(m); suit.geos.push(g); return m;
}
/* Classic's own chest light: a shaped plate over the lamp leaves three slanted bars of light. */
export function bars(suit, chest, at) {
  const O = new THREE.Shape(); [[-0.05, 0.034], [-0.03, 0.054], [0.03, 0.054], [0.05, 0.034], [0.044, -0.03], [0.018, -0.056], [-0.018, -0.056], [-0.044, -0.03]].forEach(([x, y], i) => i ? O.lineTo(x, y) : O.moveTo(x, y)); O.closePath();
  for (const [x, h] of [[-0.024, 0.024], [0, 0.036], [0.024, 0.024]]) { const H = new THREE.Path(); [[-0.005, -h], [0.005, -h + 0.006], [0.005, h], [-0.005, h - 0.006]].forEach(([a, y], i) => i ? H.lineTo(x + a, y) : H.moveTo(x + a, y)); H.closePath(); O.holes.push(H); }
  const g = new THREE.ExtrudeGeometry(O, { depth: 0.006, bevelThickness: 0.002, bevelSize: 0.0018, bevelSegments: 2 }); g.setAttribute('aE', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count), 1)); g.rotateX(-0.34).translate(at[0], at[1], at[2] + 0.002); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, suit.mats.main); m.name = 'bars'; m.castShadow = m.receiveShadow = true; m.renderOrder = -1; chest.add(m); suit.geos.push(g); m.userData.out = new THREE.Vector3(0, 0, 1); suit.plates.push(m);
}
/* The light follows the thruster's power; the vanes open a little behind it. `arm` is 1 while the hand is raised to fire. */
export function light(m, k, arm, col, dt) { const u = m.material.uniforms, e = 1 - Math.exp(-dt * 5); u.uCol.value.copy(col); u.uK.value = lerp(u.uK.value, Math.min(1, Math.max(k, arm * 0.7)), 1 - Math.exp(-dt * 12)); u.uOpen.value = lerp(u.uOpen.value, smooth(0.02, 0.5, Math.max(k, arm)), e); }

/* ---- the display that opens above the left forearm ---- */
const W = 896, H = 576; let page;
function sheet() { if (page) return page; const c = document.createElement('canvas'); c.width = W; c.height = H; const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return page = { c: c.getContext('2d'), t, at: -1 }; }
const plain = v => Math.round(v).toString();
/* Drawn in white; the colour is the suit's own light. `d`: name, energy and armour 0 to 1, height, missiles, taps. */
function draw(d, t) {
  const { c, t: tex } = sheet(), F = (w, s) => { c.font = `${w} ${s}px Saira, "Avenir Next", system-ui, sans-serif`; }, T = (s, x, y, al = 'left', a = 1) => { c.textAlign = al; c.globalAlpha = a; c.fillText(s, x, y); c.globalAlpha = 1; }, line = (w, a, f) => { c.lineWidth = w; c.globalAlpha = a; c.beginPath(); f(); c.stroke(); c.globalAlpha = 1; };
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.fillStyle = c.strokeStyle = '#fff'; c.lineCap = c.lineJoin = 'round';
  c.globalAlpha = 0.1; c.beginPath(); c.roundRect(8, 8, W - 16, H - 16, 44); c.fill(); c.globalAlpha = 1; line(4, 0.9, () => c.roundRect(8, 8, W - 16, H - 16, 44));
  F(600, 46); T(d.name || 'Suit', 46, 74); F(500, 28); T('Systems check', W - 46, 72, 'right', 0.75); line(2, 0.5, () => { c.moveTo(46, 98); c.lineTo(W - 46, 98); });
  // energy: a ring that fills, with fine marks round it
  const x = W - 208, y = 296, R = 128, A = -Math.PI / 2; line(16, 0.18, () => c.arc(x, y, R, 0, 7)); line(16, 1, () => c.arc(x, y, R, A, A + Math.PI * 2 * clamp(d.energy) * smooth(0.2, 1.4, t))); line(3, 0.6, () => { for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, r = i % 4 ? 152 : 146; c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.lineTo(x + Math.cos(a) * 160, y + Math.sin(a) * 160); } });
  line(3, 0.8, () => { for (let q = 0; q < 3; q++) { const a = t * 0.7 + q * 2.094; c.moveTo(x + Math.cos(a) * 104, y + Math.sin(a) * 104); c.arc(x, y, 104, a, a + 1.2); } }); F(700, 76); T(plain(d.energy * 100), x, y + 20, 'center'); F(500, 26); T('Energy', x, y + 56, 'center', 0.8);
  // the suit itself, with the part being checked lit
  const step = Math.floor(t * 1.1) % 5, X = W - 470, part = (i, f) => { c.beginPath(); f(); c.globalAlpha = i === step ? 0.85 : 0.2; c.fill(); c.lineWidth = 3; c.globalAlpha = 0.95; c.stroke(); c.globalAlpha = 1; }, rr = (a, b, w, h, r) => c.roundRect(X + a - w / 2, b, w, h, r);
  part(0, () => rr(0, 122, 38, 46, 16)); part(1, () => { c.moveTo(X - 46, 178); c.lineTo(X + 46, 178); c.lineTo(X + 30, 270); c.lineTo(X - 30, 270); c.closePath(); }); for (const s of [-1, 1]) { part(2, () => { rr(s * 64, 182, 24, 62, 11); rr(s * 70, 250, 20, 66, 9); }); part(3, () => { rr(s * 19, 280, 30, 82, 12); }); part(4, () => { rr(s * 20, 368, 24, 88, 10); }); }
  F(500, 26); T(['Helmet', 'Chest', 'Arms', 'Legs', 'Boots'][step], X, 500, 'center', 0.9);
  // left side, where the other hand reaches: armour, height, missiles
  const bx = 46, bw = 240, bar = (yy, name, val, k) => { F(500, 26); T(name, bx, yy, 'left', 0.8); F(700, 32); T(val, bx + bw, yy, 'right'); c.globalAlpha = 0.2; c.beginPath(); c.roundRect(bx, yy + 14, bw, 14, 7); c.fill(); c.globalAlpha = 1; c.beginPath(); c.roundRect(bx, yy + 14, Math.max(14, bw * clamp(k)), 14, 7); c.fill(); };
  bar(152, 'Armour', plain(d.armour * 100) + '%', d.armour); bar(236, 'Height', plain(d.height) + ' m', d.height / 1000); F(500, 26); T('Missiles', bx, 320, 'left', 0.8); const n = Math.max(1, d.max | 0), g = bw / n; for (let i = 0; i < n; i++) { c.globalAlpha = i < Math.floor(d.missiles) ? 1 : 0.2; c.beginPath(); c.roundRect(bx + i * g, 336, g - 7, 34, 6); c.fill(); } c.globalAlpha = 1;
  // a heartbeat of the power line, and the keys he presses
  line(4, 0.95, () => { for (let i = 0; i <= 60; i++) { const u = i / 60, v = (u * 3 - t * 1.4) % 1, z = (v + 1) % 1, h = 26 * Math.exp(-(((z - 0.5) / 0.05) ** 2)) - 10 * Math.exp(-(((z - 0.62) / 0.05) ** 2)); i ? c.lineTo(bx + u * bw, 420 - h) : c.moveTo(bx, 420 - h); } });
  for (let i = 0; i < 3; i++) { const w = (bw - 24) / 3, on = d.key === i ? d.press : 0; c.globalAlpha = 0.16 + 0.8 * on; c.beginPath(); c.roundRect(bx + i * (w + 12), 462, w, 62, 16); c.fill(); line(3, 0.9, () => c.roundRect(bx + i * (w + 12), 462, w, 62, 16)); }
  tex.needsUpdate = true;
}
export const screen = () => new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.19 * H / W), new THREE.ShaderMaterial({ uniforms: { uMap: { value: null }, uCol: { value: new THREE.Color() }, uTime: U.uTime, uK: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec2 vU; uniform sampler2D uMap; uniform vec3 uCol; uniform float uTime,uK; void main(){ if(uK<.003) discard; float k=smoothstep(0.,.75,uK), y=abs(vU.y-.5)*2.; if(y>k) discard; float v=texture2D(uMap,vU).r; float l=vU.y*150., f=fwidth(l); v*=1.-.16*(.5+.5*sin(l*6.2832))*smoothstep(.9,.3,f); v+=smoothstep(.05,.0,abs(y-k))*(1.-k)*2.; v+=.05*smoothstep(.12,.0,abs(fract(vU.y+uTime*.13)-.5)); gl_FragColor=vec4((uCol*1.25+.12)*v*smoothstep(0.,.25,uK),1.); }' }));
/* New numbers 15 times a second, only while the display is open. */
export function show(m, d, t) { const p = sheet(); m.material.uniforms.uMap.value = p.t; if (d && (t < p.at || t - p.at > 0.066)) { p.at = t; draw(d, t); } }
