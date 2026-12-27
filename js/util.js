import * as THREE from 'three';
import { WEAK } from './weak.js';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const D = Math.PI / 180;

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  const u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
export function fbm(x, y, n = 5) {
  let s = 0, a = 0.5;
  for (let i = 0; i < n; i++) { s += a * noise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; }
  return s;
}

/* Noise, worked out once into a repeating picture, so shaders look it up instead of summing it for every pixel.
   Red: five layers of cloud noise, 32 units wide. Green: one smooth layer, 64 units wide. Blue and alpha: the slope of green. */
export function noisePixels(n = 1024) {
  const out = new Float32Array(n * n * 4), r = rng(4242), layer = (cells, amp, slope) => {
    const T = Float32Array.from({ length: cells * cells }, r), k = cells / n;
    for (let y = 0; y < n; y++) {
      const fy = y * k, j = Math.floor(fy), b = fy - j, v = b * b * (3 - 2 * b), dv = 6 * b * (1 - b), j0 = j * cells, j1 = (j + 1) % cells * cells;
      for (let x = 0; x < n; x++) {
        const fx = x * k, i = Math.floor(fx), a = fx - i, u = a * a * (3 - 2 * a), i1 = (i + 1) % cells, A = T[j0 + i], B = T[j0 + i1], C = T[j1 + i], E = T[j1 + i1], q = (y * n + x) * 4;
        const lo = A + (B - A) * u, hi = C + (E - C) * u;
        if (slope) { out[q + 1] = lo + (hi - lo) * v; out[q + 2] = 6 * a * (1 - a) * ((B - A) * (1 - v) + (E - C) * v); out[q + 3] = dv * (hi - lo); } else out[q] += (lo + (hi - lo) * v) * amp;
      }
    }
  };
  for (let o = 0; o < 5; o++) layer(32 << o, 0.5 ** (o + 1)); layer(64, 1, true);
  return out;
}

export const GLSL_NOISE = /* glsl */`
uniform sampler2D uNoise;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
/* A thin line that never breaks up: when it is thinner than a pixel it is drawn one pixel wide and fainter instead.
   d: distance from its middle, w: its width, f: the size of a pixel, all in the same unit. */
float thin(float d,float w,float f){ float W=max(w,f*1.6); return (1.-smoothstep(W*.5-f*.5,W*.5+f*.5,abs(d)))*w/W; }
float vnoise(vec2 p){ return texture2D(uNoise,p*.015625).g; }
float fbm(vec2 p){ return texture2D(uNoise,mat2(.8,.6,-.6,.8)*p*.03125).r; }
`;

export const GLSL_SURF = /* glsl */`
uniform highp sampler2DArray uSurf; uniform float uBias;
/* m: metres along the surface, size: metres the picture covers. */
vec4 surf(float l,vec2 m,float size){ return texture(uSurf,vec3(m/size,l),uBias); }
/* The same without an obvious repeat: two sizes, mixed by soft patches. */
${WEAK ? 'vec4 surf2(float l,vec2 m,float size){ return surf(l,m,size); }' : `vec4 surf2(float l,vec2 m,float size){ return mix(surf(l,m,size),surf(l,mat2(.8,.6,-.6,.8)*m+7.3,size*1.37),smoothstep(.38,.62,texture2D(uNoise,m*.0031).r)); }`}
`;

/* A lighter copy of a mesh: points closer together than `cell` become one, and triangles that vanish are dropped. */
export function simplify(geo, cell) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, n = P.length / 3, I = geo.index?.array, m = I ? I.length : n, at = new Map(), sum = [], vert = new Map(), keep = [], home = [], idx = [];
  const f = 1 / cell, id = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i * 3, k = (Math.round(P[a] * f) + 4096) * 67108864 + (Math.round(P[a + 1] * f) + 4096) * 8192 + Math.round(P[a + 2] * f) + 4096;
    let c = at.get(k); if (c === undefined) { at.set(k, c = sum.length / 4); sum.push(0, 0, 0, 0); } sum[c * 4] += P[a]; sum[c * 4 + 1] += P[a + 1]; sum[c * 4 + 2] += P[a + 2]; sum[c * 4 + 3]++;
    const q = c * 512 + Math.round(N[a] * 2.4 + 3) * 64 + Math.round(N[a + 1] * 2.4 + 3) * 8 + Math.round(N[a + 2] * 2.4 + 3); let v = vert.get(q); if (v === undefined) { vert.set(q, v = keep.length); keep.push(i); home.push(c); } id[i] = v;
  }
  for (let t = 0; t < m; t += 3) { const a = id[I ? I[t] : t], b = id[I ? I[t + 1] : t + 1], c = id[I ? I[t + 2] : t + 2]; if (home[a] !== home[b] && home[b] !== home[c] && home[a] !== home[c]) idx.push(a, b, c); }
  const g = new THREE.BufferGeometry();
  for (const [name, A] of Object.entries(geo.attributes)) { const z = A.itemSize, o = new Float32Array(keep.length * z); keep.forEach((s, d) => { for (let c = 0; c < z; c++) o[d * z + c] = A.array[s * z + c]; }); if (name === 'position') home.forEach((c, d) => { for (let e = 0; e < 3; e++) o[d * 3 + e] = sum[c * 4 + e] / sum[c * 4 + 3]; }); g.setAttribute(name, new THREE.BufferAttribute(o, z)); }
  g.setIndex(keep.length > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1)); return g;
}

/* Lofted surface: a stack of super-ellipse cross-sections, smoothly interpolated.
   A section is {y,w,f,b,x,z,p,a0,a1}: half width, front depth, back depth, centre offset,
   squareness, and the start and end angle in degrees (90 is the front).
   With `t` the surface becomes a raised armour plate with bevelled edges. */
const KEYS = { y: 0, w: 1, f: 1, b: 1, x: 0, z: 0, p: 2, a0: 0, a1: 360 };
export function loft(secs, { t = 0, nu = 28, nv = 20, side = 1, bevel = 0.045, warp = null, caps = false, uv = 1 } = {}) {
  const S = secs.map(s => ({ ...KEYS, ...s, b: s.b ?? s.f ?? 1 }));
  const at = v => {
    const q = v * (S.length - 1), i = Math.min(S.length - 2, Math.floor(q)), k = q - i;
    const A = S[Math.max(0, i - 1)], B = S[i], C = S[i + 1], E = S[Math.min(S.length - 1, i + 2)], o = {};
    for (const n in KEYS) o[n] = 0.5 * (2 * B[n] + (C[n] - A[n]) * k + (2 * A[n] - 5 * B[n] + 4 * C[n] - E[n]) * k * k + (3 * B[n] - A[n] - 3 * C[n] + E[n]) * k * k * k);
    return o;
  };
  const line = (n) => {
    if (!t) return Array.from({ length: n + 1 }, (_, i) => [i / n, 0]);
    const out = [[0, -0.6], [0.004, 0.55], [bevel, 1]];
    for (let i = 1; i < n; i++) out.push([bevel + (1 - 2 * bevel) * i / n, 1]);
    return out.concat([[1 - bevel, 1], [0.996, 0.55], [1, -0.6]]);
  };
  const U = line(nu), V = line(nv), pos = [], uvs = [], idx = [], edge = [];
  const pw = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);
  for (const [v, ov] of V) {
    const s = at(v);
    for (const [u, ou] of U) {
      let a0 = s.a0, a1 = s.a1;
      if (side < 0) [a0, a1] = [180 - a1, 180 - a0];
      const a = (a0 + (a1 - a0) * u) * D, c = Math.cos(a), n = Math.sin(a), e = 2 / Math.max(0.5, s.p);
      let x = Math.max(0, s.w) * pw(c, e), z = Math.max(0, n > 0 ? s.f : s.b) * pw(n, e);
      if (t) { const L = Math.hypot(x, z) || 1, o = t * Math.min(ou, ov); x += x / L * o; z += z / L * o; }
      let P = [x + s.x * side, s.y, z + s.z];
      if (warp) P = warp(P, side < 0 ? Math.PI - a : a, v);
      pos.push(...P); edge.push(t ? 1 - Math.max(0, Math.min(ou, ov)) : 0);
      uvs.push(a * (s.w + s.f) * 0.5 * uv, s.y * uv);
    }
  }
  const W = U.length, flip = S[S.length - 1].y < S[0].y;
  for (let j = 0; j < V.length - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    flip ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
  }
  if (caps) for (const [j, up] of [[0, flip], [V.length - 1, !flip]]) {
    const s = at(j ? 1 : 0), base = pos.length / 3;
    pos.push(s.x * side, s.y, s.z); uvs.push(0, 0); edge.push(0);
    for (let i = 0; i < W; i++) { const k = (j * W + i) * 3; pos.push(pos[k], pos[k + 1], pos[k + 2]); uvs.push(pos[k] * uv, pos[k + 2] * uv); edge.push(0); }
    for (let i = 1; i < W; i++) up ? idx.push(base, base + i + 1, base + i) : idx.push(base, base + i, base + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (t) g.setAttribute('aE', new THREE.Float32BufferAttribute(edge, 1)); // 1 along plate edges, where paint wears off
  g.setIndex(idx);
  g.computeVertexNormals();
  if (S[0].a1 - S[0].a0 >= 359.9) { // hide the seam of closed shapes
    const N = g.attributes.normal;
    for (let j = 0; j < V.length; j++) {
      const a = j * W, b = a + W - 1, v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
      N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
    }
  }
  return g;
}
