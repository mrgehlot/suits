/* Surfaces with real detail and nothing to download: asphalt, paving, grass, brick, plaster, roofing, stone and bark are worked
   out once while the game loads, into one stack of repeating pictures. Shaders then only look them up, which costs a phone far
   less than calculating them for every pixel, and distant walls stay calm because the pictures carry their own smaller copies.
   Red: lighter or darker than the base colour (0.5 is unchanged). Green and blue: the slope. Alpha: roughness. */
import * as THREE from 'three';
import { rng, clamp, smooth, lerp } from './util.js';
import { U } from './sky.js';
import { CITY, MAP } from './place.js';
import { bazaar } from './look-india.js';

export const LAYER = { asphalt: 0, paving: 1, grass: 2, brick: 3, plaster: 4, roof: 5, stone: 6, bark: 7 };
const N = 512;
/* Repeating noise: `c` cells across the picture. */
function field(c, seed) {
  const r = rng(seed), T = Float32Array.from({ length: c * c }, r), k = c / N, ix = new Int16Array(N), jx = new Int16Array(N), w = new Float32Array(N);
  for (let x = 0; x < N; x++) { const f = x * k, i = Math.floor(f), a = f - i; ix[x] = i; jx[x] = (i + 1) % c; w[x] = a * a * (3 - 2 * a); }
  return (x, y) => { const p = ix[y] * c, q = jx[y] * c, i = ix[x], j = jx[x], u = w[x], v = w[y], a = T[p + i], b = T[p + j], d = T[q + i], e = T[q + j]; return a + (b - a) * u + (d + (e - d) * u - a - (b - a) * u) * v; };
}
const cloud = (c, n, seed) => { const L = Array.from({ length: n }, (_, i) => field(c << i, seed + i * 7)); return (x, y) => { let s = 0, a = 0.5; for (const f of L) { s += a * f(x, y); a *= 0.5; } return s / (1 - 0.5 ** n); }; };
/* Nearest and second nearest of scattered points: pebbles and cracks. */
function cells(c, seed) {
  const r = rng(seed), P = Float32Array.from({ length: c * c * 3 }, r), k = c / N, o = [0, 0, 0];
  return (x, y) => { const fx = x * k, fy = y * k, i = fx | 0, j = fy | 0; let a = 9, b = 9, id = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const q = (((j + v + c) % c) * c + (i + u + c) % c) * 3, dx = i + u + P[q] - fx, dy = j + v + P[q + 1] - fy, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; id = P[q + 2]; } else if (d < b) b = d; } o[0] = Math.sqrt(a); o[1] = Math.sqrt(b); o[2] = id; return o; };
}
/* A wall of blocks, every second row moved by half: 0 in the joint, 1 on the block, and a number for each block. */
const bond = (cols, rows, jx, jy) => { const o = [0, 0]; return (x, y) => { const fy = y / N * rows, j = Math.floor(fy), fx = (x / N * cols + (j & 1) * 0.5) % cols, i = Math.floor(fx), u = fx - i, v = fy - j, e = Math.min(Math.min(u, 1 - u) / jx, Math.min(v, 1 - v) / jy); o[0] = clamp(e - 0.6); const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; o[1] = h - Math.floor(h); return o; }; };

/* Each returns [height, shade, roughness] for a pixel; the slope comes from the height. */
const MAKE = [
  () => { const peb = cells(150, 3), big = cloud(4, 4, 11), crack = cells(5, 21), wob = cloud(16, 3, 31), at = v => ((v | 0) % N + N) % N; return [2.2, (x, y) => { const p = peb(x, y), a = p[0], id = p[2], b = big(x, y), c = crack(at(x + (wob(x, y) - 0.5) * 70), at(y + (wob(y, x) - 0.5) * 70)), g = c[1] - c[0], open = (1 - smooth(0.006, 0.022, g)) * smooth(0.5, 0.62, b), tar = (1 - smooth(0.02, 0.032, g)) * smooth(0.52, 0.4, b) * smooth(0.36, 0.3, b); return [(0.5 - a) * 0.5 - open * 0.8 + tar * 0.2, 0.36 + id * 0.24 + (b - 0.5) * 0.24 - open * 0.3 - tar * 0.2, 0.9 - tar * 0.35 - id * 0.1]; }]; },
  () => { const b = bond(4, 8, 0.012, 0.024), n = cloud(8, 5, 5), s = cloud(3, 3, 8), g = cells(9, 77); return [1.7, (x, y) => { const [e, id] = b(x, y), k = n(x, y), q = g(x, y), gum = q[2] > 0.62 ? 1 - smooth(0.045, 0.06, q[0]) : 0; return [e * 0.6 + k * 0.35, (0.38 + id * 0.12 + (k - 0.5) * 0.3 + (s(x, y) - 0.5) * 0.22) * (0.5 + 0.5 * e) - gum * 0.1, 0.86 - 0.1 * id]; }]; },
  null, // grass is painted blade by blade below
  () => { const b = bond(10, 32, 0.035, 0.1), n = cloud(32, 4, 9), s = cloud(4, 3, 19); return [1.9, (x, y) => { const [e, id] = b(x, y), k = n(x, y); return [e * 0.8 + k * 0.4, lerp(0.62 + (k - 0.5) * 0.2, 0.3 + id * 0.3 + (k - 0.5) * 0.25, e) + (s(x, y) - 0.5) * 0.14, 0.9]; }]; },
  () => { const n = cloud(16, 5, 13), s = cloud(3, 4, 23), pit = cells(46, 41), st = cloud(24, 2, 51); return [1.3, (x, y) => { const k = n(x, y), p = pit(x, y), hole = p[2] > 0.72 && !CITY.india ? 1 - smooth(0.05, 0.14, p[0]) : 0; return [k * 0.55 - hole * 0.45, 0.5 + (k - 0.5) * 0.18 + (s(x, y) - 0.5) * 0.34 + (st(x, (y >> 4) + 7) - 0.5) * 0.12 - hole * 0.12, 0.84 + (k - 0.5) * 0.2]; }]; },
  () => { const p = cells(92, 61), n = cloud(4, 5, 63); return [2.2, (x, y) => { const q = p(x, y), k = n(x, y), seam = y % 256 < 5 ? 1 : 0, wet = smooth(0.6, 0.68, k); return [(0.6 - q[0]) * (1 - seam) * (1 - wet * 0.8) + seam * 0.4, 0.34 + q[2] * 0.28 + (k - 0.5) * 0.3 - seam * 0.12 - wet * 0.14, 0.95 - wet * 0.5]; }]; },
  () => { const b = bond(4, 8, 0.014, 0.028), n = cloud(16, 5, 71), s = cloud(4, 3, 73); return [1.9, (x, y) => { const [e, id] = b(x, y), k = n(x, y); return [e * 0.9 + k * 0.5, (0.42 + id * 0.12 + (k - 0.5) * 0.28 + (s(x, y) - 0.5) * 0.2) * (0.55 + 0.45 * e), 0.84]; }]; },
  () => { const n = cloud(16, 4, 81), c = cells(12, 83); return [3, (x, y) => { const k = n((x * 3) % N, y), q = c((x * 2 + ((k - 0.5) * 60 | 0) + N) % N, (y >> 1)), g = smooth(0.02, 0.3, q[1] - q[0]); return [g + k * 0.3, 0.2 + g * 0.3 + k * 0.2, 0.95]; }]; },
];
function lawn(H, C) { // thousands of short strokes, later ones on top
  const r = rng(91); H.fill(0); C.fill(0.2); for (let i = 0; i < 15000; i++) { let x = r() * N, y = r() * N; const a = r() * 6.283, l = 9 + r() * 15, bend = (r() - 0.5) * 0.12, tone = 0.32 + r() * 0.34, w = r() < 0.05 ? 0.24 : 0; let d = a; for (let k = 0; k < l; k++) { d += bend; x += Math.cos(d); y += Math.sin(d); const t = k / l, q = ((y | 0) & N - 1) * N + ((x | 0) & N - 1), q1 = ((y | 0) & N - 1) * N + ((x + 1 | 0) & N - 1), h = i / 15000 * 0.6 + t * 0.8; H[q] = H[q1] = h; C[q] = tone * (0.55 + 0.6 * t) + w; C[q1] = C[q] * 0.86; } }
}
export async function makeSurfaces(renderer, rest = async () => {}) {
  const D = new Uint8Array(N * N * 4 * MAKE.length), H = new Float32Array(N * N), C = new Float32Array(N * N), S = new Float32Array(N * N);
  for (let l = 0; l < MAKE.length; l++) {
    let steep = 1.6; if (!MAKE[l]) { lawn(H, C); S.fill(0.9); } else { const [k, f] = MAKE[l](); steep = k; for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const o = f(x, y); H[i] = o[0]; C[i] = o[1]; S[i] = o[2]; } }
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const u = (y + N - 1) % N * N, d = (y + 1) % N * N, dx = H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N], dy = H[d + x] - H[u + x], q = (l * N * N + i) * 4; D[q] = clamp(C[i]) * 255; D[q + 1] = clamp(0.5 - dx * steep * 0.5) * 255; D[q + 2] = clamp(0.5 - dy * steep * 0.5) * 255; D[q + 3] = clamp(S[i]) * 255; }
    await rest();
  }
  const t = new THREE.DataArrayTexture(D, N, N, MAKE.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; U.uSurf.value = t;
  U.uLeaf.value = leaves(renderer); U.uShop.value = CITY.india ? bazaar(MAP) : shops(); await rest();
}

/* Four sprigs of leaves in one picture. The smaller copies are made here, each keeping the same share of leaf to gap, so crowns do not thin out far away. */
function leaves(renderer) {
  const n = 512, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d', { willReadFrequently: true }), r = rng(17), h = n / 2;
  const leaf = (x, y, a, s, l) => { g.save(); g.translate(x, y); g.rotate(a); const c = v => Math.round(clamp(v) * 255); g.fillStyle = `rgb(${c(l)},${c(l)},${c(l)})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.45, -s * 0.42, s, 0); g.quadraticCurveTo(s * 0.45, s * 0.42, 0, 0); g.fill(); g.fillStyle = `rgba(255,255,255,.13)`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.45, -s * 0.42, s, 0); g.fill(); g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 0.9, 0); g.stroke(); g.restore(); };
  for (let q = 0; q < 4; q++) { g.save(); g.beginPath(); g.rect((q & 1) * h, (q >> 1) * h, h, h); g.clip(); const cx = (q & 1) * h + h / 2, cy = (q >> 1) * h + h / 2; for (let pass = 0; pass < 3; pass++) for (let i = 0; i < 74; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * h * (0.37 - pass * 0.03) * (0.78 + 0.22 * Math.sin(a * 3 + q)); leaf(cx + Math.cos(a) * d, cy + Math.sin(a) * d, a + (r() - 0.5) * 1.9, 17 + r() * 14, 0.3 + pass * 0.17 + r() * 0.24); } g.restore(); }
  const mips = []; let w = n, src = new Uint8Array(g.getImageData(0, 0, n, n).data.buffer); { let s = 0, k = 0; for (let i = 0; i < src.length; i += 4) if (src[i + 3] > 8) { s += src[i]; k++; } const m = s / k; for (let i = 0; i < src.length; i += 4) if (src[i + 3] < 9) src[i] = src[i + 1] = src[i + 2] = m; }
  const share = (d, cut) => { let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] >= cut) k++; return k * 4 / d.length; }, want = share(src, 128); mips.push({ data: src, width: w, height: w }); let raw = src;
  while (w > 1) { const v = w >> 1, o = new Uint8Array(v * v * 4); for (let y = 0; y < v; y++) for (let x = 0; x < v; x++) for (let c = 0; c < 4; c++) { const a = (y * 2 * w + x * 2) * 4 + c; o[(y * v + x) * 4 + c] = (raw[a] + raw[a + 4] + raw[a + w * 4] + raw[a + w * 4 + 4]) / 4; } raw = o; w = v; const f = o.slice(); let cut = 128; while (cut > 6 && share(o, cut) < want) cut -= 2; for (let i = 3; i < f.length; i += 4) f[i] = Math.min(255, f[i] * 128 / cut); mips.push({ data: f, width: w, height: w }); }
  const t = new THREE.DataTexture(src, n, n); t.mipmaps = mips; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t;
}

/* Shops: eight painted back walls on top, thirty-two signs below. All names are made up. */
export const SHOPS = 8;
function shops() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const g = cv.getContext('2d'), r = rng(29), R = (a, b) => a + r() * (b - a), pick = a => a[r() * a.length | 0], box = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, hue = (s, l) => `hsl(${r() * 360 | 0} ${s}% ${l}%)`;
  const wall = (i, top, low, f) => { g.save(); g.translate(i % 4 * 256, (i >> 2) * 256); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); const G = g.createLinearGradient(0, 0, 0, 256); G.addColorStop(0, top); G.addColorStop(1, low); box(G, 0, 0, 256, 256); f(); g.restore(); };
  const shelf = (x, y, w, rows, gap, fill) => { for (let k = 0; k < rows; k++) { const Y = y + (k + 1) * gap; fill(x, Y, w); box('#3b2f26', x, Y, w, 5); box('rgba(255,235,200,.25)', x, Y - 1, w, 2); } };
  const goods = (h0, h1, w0, w1, s = 55, l = 52) => (x, Y, w) => { for (let u = x + 3; u < x + w - w1;) { const a = R(w0, w1), h = R(h0, h1), c = hue(s, l + R(-14, 14)); box(c, u, Y - h, a - 2, h); box('rgba(255,255,255,.28)', u, Y - h, a * 0.25, h); box('rgba(0,0,0,.2)', u, Y - h * 0.4, a - 2, h * 0.14); u += a; } };
  const lamps = (n, y) => { for (let k = 0; k < n; k++) { const x = (k + 0.5) * 256 / n, G = g.createRadialGradient(x, y, 1, x, y, 46); G.addColorStop(0, 'rgba(255,240,205,.95)'); G.addColorStop(0.15, 'rgba(255,226,170,.45)'); G.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = G; g.fillRect(x - 46, y - 46, 92, 92); box('#201c18', x - 1, 0, 2, y - 5); } };
  const dress = (x, y, s, c) => { box('#8d8378', x - 1, y - 12 * s, 2, 8 * s); g.fillStyle = c; g.beginPath(); g.moveTo(x - 9 * s, y - 4 * s); g.lineTo(x + 9 * s, y - 4 * s); g.lineTo(x + 7 * s, y + 14 * s); g.lineTo(x + 12 * s, y + 40 * s); g.lineTo(x - 12 * s, y + 40 * s); g.lineTo(x - 7 * s, y + 14 * s); g.fill(); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x + 2 * s, y, 5 * s, 38 * s); };
  wall(0, '#e8d9c0', '#b89a74', () => { shelf(8, 24, 240, 4, 42, goods(16, 32, 8, 18)); box('#6d4a2f', 0, 206, 256, 50); goods(14, 24, 16, 26)(0, 206, 256); lamps(4, 14); });
  wall(1, '#f1ece4', '#cbc3b8', () => { for (let k = 0; k < 9; k++) dress(26 + k * 25.5, 74, 1.05, hue(34, R(28, 68))); box('#9a9084', 8, 60, 240, 3); for (let k = 0; k < 8; k++) { box(hue(30, R(35, 70)), 14 + k * 29, 176 + R(0, 10), 24, 24); } box('#a68a68', 0, 206, 256, 10); lamps(3, 16); });
  wall(2, '#3d2a20', '#241914', () => { box('#15100d', 18, 22, 142, 74); g.fillStyle = '#e9dfc9'; g.font = '700 15px Georgia,serif'; ['Espresso', 'Flat white', 'Iced tea', 'Lemon cake'].forEach((t, i) => g.fillText(t, 28, 42 + i * 15)); shelf(172, 14, 76, 3, 34, goods(12, 22, 8, 14, 30, 60)); box('#7a5236', 0, 150, 256, 106); box('#c9b79c', 0, 146, 256, 7); for (let k = 0; k < 6; k++) { box('rgba(210,225,225,.5)', 14 + k * 40, 116, 32, 30); box(hue(50, 58), 19 + k * 40, 132, 22, 12); } lamps(4, 24); });
  wall(3, '#d9d2c4', '#8c7e6c', () => { shelf(4, 6, 122, 6, 34, goods(18, 29, 4, 10, 45, 40)); shelf(132, 6, 120, 6, 34, goods(18, 29, 4, 10, 45, 40)); lamps(2, 12); });
  wall(4, '#eef6f5', '#c4d6d4', () => { shelf(6, 20, 244, 5, 38, goods(13, 27, 7, 15, 48, 66)); g.fillStyle = '#1f9a68'; g.fillRect(116, 6, 24, 8); g.fillRect(124, -2, 8, 24); lamps(5, 8); });
  wall(5, '#252a31', '#14171b', () => { for (let j = 0; j < 2; j++) for (let k = 0; k < 4; k++) { const x = 12 + k * 60, y = 22 + j * 62, G = g.createLinearGradient(x, y, x + 52, y + 44); G.addColorStop(0, hue(70, 60)); G.addColorStop(1, hue(70, 30)); box('#000', x - 2, y - 2, 54, 46); box(G, x, y, 50, 42); } box('#d8dde0', 0, 176, 256, 8); for (let k = 0; k < 7; k++) box('#0b0d10', 14 + k * 35, 166, 22, 10); box('#5b636b', 0, 184, 256, 72); lamps(6, 6); });
  wall(6, '#dfe5cf', '#8f9c78', () => { for (let k = 0; k < 90; k++) { const x = R(0, 256), y = R(70, 220), s = R(7, 20); g.fillStyle = `hsl(${R(85, 140) | 0} ${R(30, 55) | 0}% ${R(20, 42) | 0}%)`; g.beginPath(); g.ellipse(x, y, s, s * 0.6, r() * 3, 0, 7); g.fill(); if (r() < 0.45) { g.fillStyle = hue(75, 64); g.beginPath(); g.arc(x, y - 4, R(3, 7), 0, 7); g.fill(); } } for (let k = 0; k < 7; k++) box('#a8623f', 10 + k * 36, 212, 24, 26); lamps(3, 14); });
  wall(7, '#cdb8a4', '#7d6551', () => { for (let k = 0; k < 5; k++) { const x = 8 + k * 50, y = R(26, 40); box('#2b2019', x, y, 42, 54); box(hue(38, R(45, 72)), x + 4, y + 4, 34, 46); g.fillStyle = hue(45, R(30, 60)); g.beginPath(); g.arc(x + R(14, 28), y + R(18, 34), R(7, 14), 0, 7); g.fill(); } for (const [x, c] of [[24, '#365158'], [142, '#8a4a36']]) { box(c, x, 162, 92, 26); box(c, x, 138, 92, 26); box('rgba(255,255,255,.12)', x + 4, 160, 40, 5); box(c, x - 8, 152, 12, 40); box(c, x + 88, 152, 12, 40); } lamps(2, 20); });
  const NAMES = ['Marlow Bakery', 'Tide & Thread', 'Halden Books', 'Kite Coffee', 'Fern Market', 'Osterly', 'Blue Lantern', 'Pico Records', 'North Pier', 'Saffron Hall', 'Lumen Optics', 'Wren & Sons', 'Harbour Deli', 'Oak Pharmacy', 'Mira Flowers', 'Volta Audio', 'Cobble Shoes', 'Juniper', 'Atlas Travel', 'Red Kettle', 'Sundry', 'Golden Fig', 'Moss Florist', 'Quill Paper', 'Rosa Pizza', 'Bao Corner', 'Drift Surf', 'Ember Grill', 'Loom', 'Station Bar', 'Pearl Dental', 'City Cycles'], INK = ['#f4ead6', '#1c1b19', '#ffd47e', '#f2f5f4'], BG = ['#23302f', '#e9e2d3', '#4c1f22', '#1f3550', '#e6b34a', '#2d2b2a', '#51634a', '#d9dcd9'], FONT = ['700 30px Georgia,serif', '600 28px "Trebuchet MS",sans-serif', 'italic 700 30px Georgia,serif', '800 27px Arial,sans-serif'];
  NAMES.forEach((t, i) => { const x = i % 4 * 256, y = 512 + (i >> 2) * 64, bg = BG[i * 5 % 8], dark = '#e9e2d3#e6b34a#d9dcd9'.includes(bg); box(bg, x, y, 256, 64); g.fillStyle = dark ? INK[1] : INK[[0, 2, 3][i % 3]]; g.font = FONT[i % 4]; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 128, y + 34, 232); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; return t;
}
