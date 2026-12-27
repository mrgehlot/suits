/* Ahmedabad's famous buildings, each where the map has it. Published sizes are used where there are any (court of the Jama Masjid
   75 by 66 m, Atal Bridge 300 m long and 10 to 14 m wide, Jain column 24 m); the rest is judged from the outline in the map and from
   how the building looks. yaw turns the front (+z) to (sin, cos). clear: outlines [x, z, ...] of what they replace. */
import { draw, ring, inside } from './shapes.js';
const D = Math.PI / 180, SAND = '#c39c64', PALE = '#d9b983', DARK = '#8f6b40';

/* carved stump of a minaret, as they stand since the earthquakes */
const stump = (d, x, z, r, h, c = SAND) => { d.cyl(c, r, r * 0.88, h, x, 0, z, 12); d.round(r, h, x, 0, z, 6); if (d.fine) for (let y = 1.4; y < h; y += h / 7) { d.cyl(PALE, r * 1.12, r * 1.12, 0.4, x, y, z, 12); d.cyl(DARK, r * 1.03, r * 1.03, 0.25, x, y + 0.7, z, 12); } };

/* Jama Masjid: hall with fifteen domes on the west side of a marble court, arcades round the other three */
function jama(k, fine) {
  const d = draw(k, fine), S = SAND, T = PALE;
  d.block('#d8d2c4', 70, 0.6, 88, 0, 0, 20); // local +z is east; the hall is at z -44 to -14
  d.at(0, 0.6, -28, 0, () => {
    const side = (e) => { d.block(S, 22, 0.7, 28, e * 21, 9, 0); if (fine) { d.arches(S, 22, 9.6, 1, e * 21, 0, 13.6, [[-6.6, 3.4, 6.6], [0, 4.4, 7.6], [6.6, 3.4, 6.6]]); d.teeth(T, 22, e * 21, 9.7, 13.8, { s: 0.7, h: 0.9, dp: 0.3 }); for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) d.box(S, 0.5, 9, 0.5, e * (12 + i * 3.6), 0, -12 + j * 3.6); d.box(T, 22.4, 0.5, 1.6, e * 21, 8.6, 13.8); } else d.box(S, 22, 9, 26, e * 21, 0, 0); d.block(S, 1, 9.7, 28, e * 32, 0, 0); for (let j = 0; j < 3; j++) { d.cyl(S, 3.4, 3.3, 0.9, e * 21, 9.7, -9 + j * 9, 16); d.dome(T, 3.2, 2.7, e * 21, 10.6, -9 + j * 9, { n: 18, tip: 1.1 }); d.round(3, 3, e * 21, 9.7, -9 + j * 9); } };
    side(-1); side(1); d.block(S, 64, 9.7, 1, 0, 0, -14); d.block(S, 20, 0.8, 28, 0, 14, 0); for (const e of [-1, 1]) { d.block(S, 1, 5, 28, e * 10, 9.2, 0); d.at(e * 10.5, 0, 0, e * Math.PI / 2, () => d.panes(8, 1, 3.2, 1, 2, 2.6, 0, 10.6, 0, { c: '#6b4f2f', kind: 'wall' })); }
    if (fine) { d.arches(S, 20, 16, 1.6, 0, 0, 14, [[0, 6.6, 12.2], [-7.2, 3, 7], [7.2, 3, 7]]); d.teeth(T, 20, 0, 16, 14, { s: 0.8, h: 1, dp: 0.4 }); d.box(T, 20.4, 0.5, 2.2, 0, 14.6, 14); d.at(0, 0, 14.8, 0, () => { for (const e of [-1, 1]) d.panes(1, 2, 1, 3.6, 1.4, 2.4, e * 7.2, 7.8, 0, { point: 1, c: '#7a5a36', kind: 'wall' }); }); for (const e of [-1, 1]) for (let j = 0; j < 7; j++) for (const x of [2.4, 6]) d.box(S, 0.55, 14, 0.55, e * x, 0, -12 + j * 3.6); } else d.box(S, 20, 15.4, 27, 0, 0, 0);
    for (let j = 0; j < 3; j++) { const m = j === 1; d.cyl(S, m ? 5 : 3.6, m ? 4.8 : 3.5, m ? 1.6 : 0.8, 0, 14.8, -8.6 + j * 8.8, 16); d.dome(T, m ? 4.6 : 3.4, m ? 4 : 2.8, 0, m ? 16.4 : 15.6, -8.6 + j * 8.8, { n: 20, tip: 1.6 }); }
    for (const e of [-1, 1]) stump(d, e * 5.3, 15.4, 1.5, 17.5);
  });
  const row = (n, x, z, ry) => d.at(x, 0.6, z, ry, () => { d.block(S, n * 4, 5.6, 0.6, 0, 0, -2.4); d.block(T, n * 4, 0.6, 5, 0, 4.6, 0); if (fine) for (let i = 0; i <= n; i++) d.box(S, 0.5, 4.6, 0.5, (i - n / 2) * 4, 0, 2.2); });
  row(17, 0, 60, Math.PI); row(18, -31, 24, Math.PI / 2); row(18, 31, 24, -Math.PI / 2);
  d.box('#8fa9ab', 13, 0.4, 13, 0, 0.6, 24); if (fine) d.around(13, 13, 0, 24, (w, h) => d.box('#eae5d8', w + 0.8, 0.7, 0.6, 0, 0.6, h));
  for (const [x, z, r] of [[35, 24, Math.PI / 2], [-35, 24, -Math.PI / 2], [0, 64, 0]]) d.at(x, 0, z, r, () => { d.arches(S, 9, 8, 3, 0, 0.6, 0, [[0, 3.6, 5.6]]); d.solid(2.6, 8, 3, 3.2, 0.6, 0); d.solid(2.6, 8, 3, -3.2, 0.6, 0); d.teeth(T, 9, 0, 8.6, 1.2, { s: 0.7, h: 0.8, dp: 0.3 }); for (let i = 0; i < 4; i++) d.block('#c9bfa8', 7, 0.6 - i * 0.15, 0.6, 0, 0, 1.8 + i * 0.6); });
}

/* tomb of Ahmad Shah: square, one large dome and four small ones, open galleries all round */
function tomb(k, fine) {
  const d = draw(k, fine), S = SAND, T = PALE; d.block('#cfc4ab', 32, 0.9, 32, 0, 0, 0); d.block(S, 16, 9, 16, 0, 0.9, 0); d.block(S, 27, 0.7, 27, 0, 5.8, 0); if (fine) d.around(26, 26, 0, 0, (w, h) => { for (let i = 0; i < 8; i++) d.box(S, 0.5, 5, 0.5, (i - 3.5) * 3.6, 0.9, h - 0.3); d.box(T, w + 1.4, 0.35, 1.3, 0, 5.5, h + 0.4); d.teeth(T, w, 0, 6.5, h + 0.2, { s: 0.7, h: 0.8, dp: 0.3 }); d.at(0, 0, -5, 0, () => d.panes(3, 1, 4.6, 1, 2.2, 3.6, 0, 1.4, h, { point: 1, c: '#5d4529', kind: 'wall' })); });
  d.cyl(S, 6.8, 6.6, 1.6, 0, 9.9, 0, 16); d.dome(T, 6.4, 5.6, 0, 11.5, 0, { n: 24, tip: 2 }); d.round(6, 6, 0, 9.9, 0); for (const e of [-1, 1]) for (const f of [-1, 1]) { d.cyl(S, 2.6, 2.6, 0.7, e * 10, 6.5, f * 10, 12); d.dome(T, 2.4, 2.1, e * 10, 7.2, f * 10, { n: 14, tip: 1 }); }
}

/* Bhadra Fort: brick gate between two round towers, the clock tower beside it, old ranges round the yard behind */
function bhadra(k, fine) {
  const d = draw(k, fine, 0.1), B = '#a8704c', T = '#c79a6c', P = '#d3b489', R = '#8a5a42'; // +z is east, towards Teen Darwaza
  const wall = (w, h, dp, x, z, n = Math.round(w / 5)) => { d.block(B, w, h, dp, x, 0, z); if (fine) for (const r of [0, Math.PI]) d.at(x, 0, z, r, () => { d.box(T, w, 0.5, 0.6, 0, h - 1.4, dp / 2 + 0.1); d.teeth(B, w, 0, h, dp / 2 - 0.3, { s: 1.2, h: 1.3 }); if (h > 7) d.panes(n, 1, w / n, 1, 1.4, 2.4, 0, h - 5, dp / 2, { point: 1, c: '#5b3a28' }); }); };
  wall(30, 13, 7, -21, 33); wall(26, 13, 7, 27, 33); d.arches(B, 13, 17, 8, 4, 0, 33, [[0, 5.4, 9]]); d.solid(3.8, 17, 8, -0.6, 0, 33); d.solid(3.8, 17, 8, 8.6, 0, 33); d.solid(5.4, 8, 8, 4, 9, 33); if (fine) { d.teeth(B, 13, 4, 17, 36.6, { s: 1.2, h: 1.3 }); d.box(T, 13, 0.6, 8.6, 4, 15, 33); d.at(4, 0, 37, 0, () => d.panes(3, 1, 3.4, 1, 1.6, 2.8, 0, 11, 0, { point: 1, c: '#5b3a28' })); }
  for (const x of [-6, 14]) { d.cyl(B, 6, 5.4, 17, x, 0, 36, 20); d.round(5.6, 17, x, 0, 36); d.cyl(T, 5.9, 5.9, 0.6, x, 14.8, 36, 20); if (fine) for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832; d.at(x + Math.sin(a) * 5.2, 17, 36 + Math.cos(a) * 5.2, a, () => d.box(B, 1.3, 1.4, 0.6, 0, 0, 0)); } if (fine) for (let i = -2; i <= 2; i++) d.at(x, 0, 36, i * 0.55, () => d.panes(1, 2, 1, 5, 1.1, 2.2, 0, 6, 5.5, { point: 1, c: '#5b3a28' })); }
  d.at(-29, 0, 34, 0, () => { d.block(P, 7, 22, 7, 0, 0, 0); if (fine) d.around(7, 7, 0, 0, (w, h) => { for (const y of [6.6, 13, 21.4]) d.box('#efe2c6', w + 0.7, 0.6, 0.8, 0, y, h + 0.1); d.panes(1, 2, 1, 6.6, 2, 3.8, 0, 2, h, { point: 1 }); const Q = []; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.2832, b = (i + 1) / 18 * 6.2832; Q.push(0, 17.4, h + 0.2, Math.cos(a) * 1.9, 17.4 + Math.sin(a) * 1.9, h + 0.2, Math.cos(b) * 1.9, 17.4 + Math.sin(b) * 1.9, h + 0.2); } d.skin('#f7f1df', Q, false, 'glow'); d.box('#2a2622', 0.2, 1.5, 0.1, 0, 17.4, h + 0.26); d.box('#2a2622', 1, 0.2, 0.1, 0.4, 17.3, h + 0.26); }); d.cyl(P, 3.4, 3.2, 3, 0, 22, 0, 8); d.dome('#b5603f', 3.2, 3, 0, 25, 0, { n: 12, tip: 1.8 }); });
  for (const [w, h, dp, x, z] of [[84, 10, 10, 0, -31], [10, 10, 52, -38, 0], [10, 9, 40, 38, 6]]) { d.block('#bd8a62', w, h, dp, x, 0, z); d.at(x, h, z, dp > w ? Math.PI / 2 : 0, () => d.roof(R, Math.max(w, dp) + 1, 3, Math.min(w, dp) + 1, 0, 0, 0, Math.abs(w - dp))); if (fine) d.around(w, dp, x, z, (a, b) => d.panes(Math.max(2, Math.round(a / 4)), 2, 4, 4.4, 1.7, 2.9, 0, 0.9, b, { point: 1, c: '#5b3a28' })); }
  d.block('#efe6d2', 12, 5, 12, 12, 0, -2); d.spire('#f0c25a', 3, 9, 12, 5, -2); // Bhadrakali temple in the yard
}

/* Teen Darwaza: three pointed arches across the royal road */
function teen(k, fine) { // middle arch 17 ft wide, side arches 13 ft, 25 ft high
  const d = draw(k, fine), S = '#bd9763', T = PALE, w = 21; d.arches(S, w, 11, 6, 0, 0, 0, [[0, 5.2, 7.8], [-6.6, 4, 7.2], [6.6, 4, 7.2]]); for (const x of [-9.55, -3.6, 3.6, 9.55]) d.solid(1.9, 11, Math.abs(x) < 5 ? 8 : 6, x, 0, 0); d.solid(w, 3.2, 6, 0, 7.8, 0);
  for (const f of [-1, 1]) d.at(0, 0, 0, f > 0 ? 0 : Math.PI, () => { for (const x of [-3.6, 3.6]) { d.cyl(S, 1.1, 0.85, 11, x, 0, 3.2, 8); if (fine) for (const y of [2, 4.4, 6.8, 9]) d.cyl(T, 1.25, 1.25, 0.3, x, y, 3.2, 8); } if (fine) { d.box(T, w, 0.4, 0.7, 0, 9.4, 3.1); d.teeth(S, w, 0, 11, 2.7, { s: 0.9, h: 1.1 }); for (const x of [-6.6, 6.6, 0]) d.box(T, 3.2, 0.7, 0.5, x, 8.5, 3.2); } });
}

/* Sidi Saiyad Mosque: five open arches in front, round-headed stone lace at the back and sides */
function sidi(k, fine) {
  const d = draw(k, fine), S = '#c8a26a', T = PALE, w = 20.6, dp = 13; d.block('#cabfa6', w + 4, 0.9, dp + 6, 0, 0, 1);
  d.at(0, 0.9, 0, 0, () => { d.arches(S, w, 8, 0.9, 0, 0, dp / 2, [-8, -4, 0, 4, 8].map(x => [x, 3, 5.2])); for (const x of [-10, -6, -2, 2, 6, 10]) d.solid(0.9, 8, 0.9, x, 0, dp / 2); d.block(S, w + 0.6, 0.7, dp + 1, 0, 7.4, 0); d.teeth(T, w, 0, 8.1, dp / 2 + 0.2, { s: 0.6, h: 0.8, dp: 0.3 });
    d.at(0, 0, -dp / 2, 0, () => d.block(S, w, 7.4, 0.8, 0, 0, 0)); for (const e of [-1, 1]) d.block(S, 0.8, 7.4, dp, e * w / 2, 0, 0);
    if (fine) { const lace = (x, z, r) => d.at(x, 0, z, r, () => { d.panes(1, 1, 1, 1, 3.3, 2.7, 0, 3.6, 0.36, { round: 1, c: '#4b3519' }); d.at(0, 3.7, 0.55, 0, () => { d.bar(T, [0, 0, 0], [0, 1.2, 0], 0.1, 5); for (let i = -3; i <= 3; i++) { const a = i * 0.42; let o = [0, 0.7, 0]; for (let j = 1; j <= 4; j++) { const t = j / 4, q = [Math.sin(a) * 1.5 * t + Math.sin(a * 2) * 0.12 * t * t, 0.7 + Math.cos(a) * 1.8 * t - Math.abs(a) * 0.3 * t * t, 0]; d.bar(T, o, q, 0.055, 4); if (j > 1) d.bar(T, q, [q[0] + 0.28 * Math.cos(a), q[1] + 0.05, 0], 0.045, 4); if (j > 1) d.bar(T, q, [q[0] - 0.28 * Math.cos(a), q[1] + 0.05, 0], 0.045, 4); o = q; } } }); }); for (const x of [-8, -4, 4, 8]) lace(x, -dp / 2, Math.PI); for (const e of [-1, 1]) for (const z of [-4.2, 0, 4.2]) lace(e * w / 2, z, e * Math.PI / 2); for (let i = 0; i < 4; i++) for (const z of [-2, 2]) d.box(S, 0.5, 7.4, 0.5, (i - 1.5) * 4, 0, z); } });
  for (const e of [-1, 1]) stump(d, e * (w / 2 + 0.6), dp / 2, 1, 10.4, S);
}

/* Swaminarayan Mandir Kalupur: painted wooden temple in its court and the many-coloured gate on the street */
function kalupur(k, fine) {
  const d = draw(k, fine, 0.1, 0.92), C = ['#e0b04a', '#c4553d', '#4f8f74', '#3f6fa8', '#e8d9b8'];
  // wooden mansions round the two courts, three storeys with carved galleries
  const range = (w, dp, x, z, h = 11) => { d.block('#d9c39a', w, h, dp, x, 0, z); d.at(x, h, z, dp > w ? Math.PI / 2 : 0, () => d.roof('#8f563f', Math.max(w, dp) + 1.4, 2.8, Math.min(w, dp) + 1.4, 0, 0, 0, Math.abs(w - dp))); if (fine) d.around(w, dp, x, z, (a, b, i) => { const n = Math.max(2, Math.round(a / 3.4)); d.panes(n, 3, a / n, 3.6, 1.5, 2.3, 0, 0.8, b, { round: 1, c: '#4a3a2a' }); for (let j = 1; j < 3; j++) { d.box(C[(j + i) % 4], a, 0.3, 1.3, 0, j * 3.6, b + 0.5); d.box('#7a5236', a, 0.9, 0.12, 0, j * 3.6 + 0.3, b + 1.1); } for (let j = 0; j <= n; j += 2) d.box('#7a5236', 0.28, h, 0.28, (j - n / 2) * a / n, 0, b + 1); }); };
  range(100, 13, -3, -31); range(12, 60, 44, 6); range(12, 62, -1, 6); range(42, 12, -32, 13); range(12, 26, -48, -10); range(32, 12, 22, 40); range(14, 12, 9, 52, 9); range(14, 12, -9.5, 52, 9);
  d.at(23, 0, -2, 0, () => { d.block('#ddd2bd', 26, 1.4, 26, 0, 0, 0); d.block('#e6cf9f', 20, 7, 16, 0, 1.4, -2); if (fine) { d.around(23, 20, 0, 0, (w, h, i) => { const n = Math.round(w / 2.9); for (let j = 0; j <= n; j++) { d.cyl(C[j % 4], 0.3, 0.26, 5.4, (j - n / 2) * w / n, 1.4, h, 8); d.box(C[(j + 1) % 4], 0.8, 0.8, 0.6, (j - n / 2) * w / n, 6.4, h); } for (let j = 0; j < n; j++) d.box(C[(j + i) % 5], w / n - 0.1, 0.8, 0.7, (j + 0.5 - n / 2) * w / n, 7.2, h); }); } d.block('#d99a52', 24.6, 0.6, 21.6, 0, 8, 0); d.box('#4f8f74', 25.2, 0.3, 22.2, 0, 8.6, 0);
    for (const x of [-7.4, 0, 7.4]) { d.spire(x ? '#e8c987' : '#efd595', x ? 2.6 : 3.1, x ? 8.4 : 10.6, x, 8.9, -5); d.dome('#c4553d', 2.7, 2.5, x, 9.2, 4.6, { n: 14, tip: 1.6 }); d.cyl('#e0b04a', 3, 2.8, 0.7, x, 8.8, 4.6, 14); if (fine) d.bar('#8a6a2a', [x, 19, -5], [x, 23, -5], 0.07, 4), d.skin('#e25a2b', [x, 23, -5, x, 21.6, -5, x + 2.2, 22.3, -5], true); } });
  d.at(0, 0, 60, 0, () => { d.arches('#e9d2a2', 13, 13, 4, 0, 0, 0, [[0, 5, 7.6]]); d.solid(4, 13, 4, 4.5, 0, 0); d.solid(4, 13, 4, -4.5, 0, 0); d.solid(13, 5, 4, 0, 8, 0); for (const e of [-1, 1]) { d.cyl('#4f8f74', 1.1, 1, 13, e * 6.6, 0, 1.6, 8); d.chhatri('#c4553d', 1.3, e * 5.2, 13, 0, { top: '#e0b04a', tip: 1.2 }); } d.chhatri('#3f6fa8', 1.9, 0, 13, 0, { top: '#e0b04a', tip: 1.8 }); if (fine) for (const f of [1, -1]) d.at(0, 0, 0, f > 0 ? 0 : Math.PI, () => { for (let j = 0; j < 12; j++) d.box(C[j % 5], 1, 0.7, 0.5, (j - 5.5) * 1.05, 8.4, 2.1); for (let j = 0; j < 12; j++) d.box(C[(j + 2) % 5], 1, 0.6, 0.6, (j - 5.5) * 1.05, 12.4, 2.1); for (const x of [-4.6, 4.6]) { d.panes(1, 2, 1, 5.4, 1.5, 2.8, x, 2, 2, { round: 1, c: '#8c3d2e', kind: 'wall' }); d.box('#e0b04a', 2.2, 0.4, 0.7, x, 1.4, 2.1); d.turn('#f0ead8', [[0.5, 0], [0.38, 0.8], [0.4, 1.3], [0.14, 1.6], [0.2, 1.9], [0.02, 2.2]], x, 9.4, 2.4, 6); } d.panes(3, 1, 1.6, 1, 1.1, 2, 0, 9.6, 2, { round: 1, c: '#2f5a48' }); }); });
}

/* Gandhi Memorial Museum at the ashram: small open brick rooms, each under its own tiled pyramid */
const GM = [[203, -4367], [176, -4393], [173, -4389], [169, -4393], [164, -4388], [168, -4384], [159, -4375], [155, -4380], [151, -4376], [162, -4366], [170, -4375], [182, -4363], [174, -4355], [164, -4365], [154, -4354], [163, -4345], [161, -4342], [174, -4329], [176, -4331], [185, -4323], [194, -4332], [198, -4328], [203, -4333], [199, -4336], [208, -4345], [212, -4341], [220, -4350], [212, -4357], [208, -4354], [199, -4363]];
function ashram(k, fine) {
  const d = draw(k, fine), s = 6.2, c = Math.cos(45 * D), q = Math.sin(45 * D); d.at(0, 0, 0, 45 * D, () => { for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const x = i * s, z = j * s, X = 185.5 + x * c + z * q, Z = -4358 - x * q + z * c; if (!inside(GM, X, Z)) continue; d.block('#b9b2a4', s, 0.5, s, x, 0, z); d.roof('#9c5236', s + 0.5, 2.1, s + 0.5, x, 3.5, z, 0); d.box('#d8d2c4', s, 0.4, s, x, 3.1, z); d.solid(s, 1, s, x, 3.1, z); for (const e of [-1, 1]) for (const f of [-1, 1]) if (fine) d.block('#a55d40', 0.7, 2.7, 0.7, x + e * (s / 2 - 0.4), 0.5, z + f * (s / 2 - 0.4)); if ((i * 5 + j * 3 + 40) % 4 === 0) d.block('#a55d40', s - 0.6, 2.6, 0.3, x, 0.5, z - s / 2 + 0.2); else if (fine && (i + j * 2 + 40) % 3 === 0) d.box('#6e4a2c', s - 1.6, 2.4, 0.12, x, 0.6, z + s / 2 - 0.2); } });
}

/* Atal Bridge: footbridge in a cage of steel tubes shaped like a kite, with coloured cloth */
function atal(k, fine) {
  const d = draw(k, fine, 0, 1), L = 306, n = 24, st = '#eceae4', C = ['#e2572b', '#f0a52c', '#f4d03f', '#d43a57', '#7cb342', '#2f9bb5'], at = i => { const t = i / n, u = Math.sin(t * Math.PI), h = 4.6 + 7.4 * u, w = 5 + 2 * u; return { x: (t - 0.5) * L, top: 1.6 + h, w, side: 1.6 + h * 0.36 + 0.6, low: 1.6 - 1.2 - 2.2 * u }; };
  for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1), m = (a.x + b.x) / 2, W = (a.w + b.w); d.block('#a88d6b', L / n + 0.05, 0.5, W, m, 1.1, 0); if (fine) for (const e of [-1, 1]) { d.box('#a9c7cf', L / n, 1, 0.08, m, 1.6, e * (W / 2 - 0.3), 'glass'); d.bar(st, [a.x, a.top, 0], [b.x, b.side, e * b.w * 1.18], 0.16); d.bar(st, [a.x, a.side, e * a.w * 1.18], [b.x, b.top, 0], 0.16); d.bar(st, [a.x, a.side, e * a.w * 1.18], [b.x, b.low, 0], 0.16); d.bar(st, [a.x, a.low, 0], [b.x, b.side, e * b.w * 1.18], 0.16); }
    for (const e of [-1, 1]) d.bar(st, [a.x, a.side, e * a.w * 1.18], [b.x, b.side, e * b.w * 1.18], 0.3, 8); d.bar(st, [a.x, a.top, 0], [b.x, b.top, 0], 0.34, 8); d.bar(st, [a.x, a.low, 0], [b.x, b.low, 0], 0.34, 8);
    for (const e of [-1, 1]) if ((i + (e > 0)) % 3 !== 2) { const A = [a.x, a.top, 0], B = [b.x, b.top, 0], P = [a.x, a.side, e * a.w * 1.18], Q = [b.x, b.side, e * b.w * 1.18], y = (p, q, t) => p.map((v, j) => v + (q[j] - v) * t), lo = y(A, P, 0.86), hi = y(A, P, 0.06), lo2 = y(B, Q, 0.86), hi2 = y(B, Q, 0.06), md = y(y(hi, lo2, 0.5), y(lo, hi2, 0.5), 0.5); d.skin(C[(i * 2 + (e > 0)) % 6], [...hi, ...md, ...hi2, ...hi, ...lo, ...md], true); d.skin(C[(i * 2 + 3 + (e > 0)) % 6], [...hi2, ...md, ...lo2, ...lo, ...lo2, ...md], true); } }
  if (fine) for (let i = 0; i <= n; i++) { const a = at(i); for (const e of [-1, 1]) { d.bar(st, [a.x, a.top, 0], [a.x, a.side, e * a.w * 1.18], 0.18); d.bar(st, [a.x, a.side, e * a.w * 1.18], [a.x, a.low, 0], 0.18); } }
  for (const x of [-100, -50, 50, 100]) { d.block('#b8b2a6', 3, 7.6, 9, x, -7, 0); }
}

/* Sardar Patel Stadium: raw concrete ring, folded roof over the western stand */
const SO = [[-1617, -2305], [-1611, -2272], [-1595, -2243], [-1572, -2220], [-1542, -2204], [-1506, -2198], [-1470, -2204], [-1438, -2221], [-1420, -2237], [-1403, -2265], [-1394, -2297], [-1395, -2331], [-1407, -2362], [-1427, -2389], [-1453, -2408], [-1485, -2419], [-1518, -2420], [-1551, -2411], [-1579, -2394], [-1600, -2368], [-1614, -2338]], SI = [[-1587, -2315], [-1579, -2345], [-1561, -2370], [-1534, -2387], [-1503, -2392], [-1472, -2385], [-1446, -2367], [-1429, -2340], [-1424, -2310], [-1430, -2279], [-1447, -2253], [-1473, -2235], [-1504, -2229], [-1535, -2234], [-1562, -2251], [-1583, -2284]];
function stadium(k, fine) {
  const d = draw(k, fine), n = 48, A = ring(SO, -1505, -2309, n), B = ring(SI, -1505, -2309, n), C = '#aaa497'; d.bowl(A, B, { h: 13, low: 1.6, c: C, seat: ['#b7b1a3', '#a9a294', '#c0b9aa'] }); const g = []; for (let i = 0; i < n; i++) { const a = B[i], b = B[(i + 1) % n]; g.push(0, 0.25, 0, b[0], 0.25, b[1], a[0], 0.25, a[1]); } d.skin('#7d9a4c', g); d.box('#c2a878', 3.4, 0.1, 22, 0, 0.26, 0);
  if (fine) for (let i = 0; i < n; i++) { const a = A[i], r = Math.atan2(a[0], a[1]); d.at(a[0], 0, a[1], r, () => d.box(C, 0.8, 13, 3, 0, 0, 0.9)); }
  for (let i = 17; i < 31; i++) { const j = (i + 1) % n, e = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], a = e(B[i], A[i], 0.3), b = e(B[j], A[j], 0.3), c = e(B[j], A[j], 1.12), f = e(B[i], A[i], 1.12), m = e(a, b, 0.5), o = e(f, c, 0.5); d.skin('#b4ada0', [a[0], 21, a[1], m[0], 23.6, m[1], o[0], 21, o[1], a[0], 21, a[1], o[0], 21, o[1], f[0], 17.8, f[1], m[0], 23.6, m[1], b[0], 21, b[1], c[0], 17.8, c[1], m[0], 23.6, m[1], c[0], 17.8, c[1], o[0], 21, o[1]], true); if (fine) d.bar(C, [f[0], 0, f[1]], [f[0], 18, f[1]], 0.7, 6); }
}

/* Sanskar Kendra by Le Corbusier: a closed brick box on concrete legs, open in the middle */
function sanskar(k, fine) { const d = draw(k, fine), B = '#a2583e', C = '#b3ada0', w = 45; for (const [a, b, x, z] of [[w, 14, 0, 15.5], [w, 14, 0, -15.5], [14, 17, 15.5, 0], [14, 17, -15.5, 0]]) d.block(B, a, 8, b, x, 3.6, z); if (fine) { d.around(w, w, 0, 0, (a, h) => { d.box(C, a + 0.5, 0.7, 0.7, 0, 3.4, h); d.box(C, a + 0.5, 0.5, 0.7, 0, 11.2, h); d.box(C, a - 6, 0.7, 1.6, 0, 11.7, h - 2); }); for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) if (i < 2 || i > 4 || j < 2 || j > 4) d.block(C, 0.6, 3.6, 0.6, (i - 3) * 7, 0, (j - 3) * 7); } d.block(C, 4, 0.5, 26, 0, 3, 0); d.roof(C, 3, 3.4, 20, 0, 0, 0, 0); }

/* Hutheesing Jain temple: white marble, spires at the back, domed halls before them, fifty-two small spires round the court */
function hutheesing(k, fine) {
  const d = draw(k, fine), W = '#ece7dc', T = '#d8d1c2'; d.block(T, 38, 1.6, 48, 0, 0, 0); // +z looks west to the street
  const cell = (x, z) => { d.block(W, 2.7, 3, 2.7, x, 1.6, z); d.spire(W, 1.1, 3, x, 4.6, z); }; for (let i = 0; i < 16; i++) for (const e of [-1, 1]) cell(e * 17.4, -22 + i * 2.9); for (let i = 0; i < 11; i++) cell((i - 5) * 2.9, -22.2); for (let i = 0; i < 4; i++) for (const e of [-1, 1]) cell(e * (5.8 + i * 2.9), 22.2);
  d.block(W, 16, 6, 9, 0, 1.6, -11); d.spire(W, 4.2, 13, 0, 7.6, -11); for (const e of [-1, 1]) d.spire(W, 2.9, 9, e * 5.8, 7.6, -11); d.block(W, 15, 6.6, 11, 0, 1.6, -1); d.cyl(T, 5.6, 5.4, 1, 0, 8.2, -1, 16); d.dome(W, 5.2, 4, 0, 9.2, -1, { n: 20, tip: 1.6 });
  d.block(W, 17, 0.7, 9, 0, 6.4, 9); if (fine) for (let i = 0; i < 6; i++) for (const z of [5.4, 9, 12.8]) d.cyl(W, 0.36, 0.3, 4.8, (i - 2.5) * 3.2, 1.6, z, 8); else d.box(W, 16, 4.8, 8, 0, 1.6, 9); for (const x of [-5.6, 0, 5.6]) d.dome(W, 2.4, 1.9, x, 7.1, 9, { n: 14, tip: 1 });
  d.at(0, 0, 26, 0, () => { d.arches(W, 11, 9, 4, 0, 0, 0, [[0, 3.4, 5.6]]); d.solid(3.8, 9, 4, 3.6, 0, 0); d.solid(3.8, 9, 4, -3.6, 0, 0); for (const x of [-3.8, 0, 3.8]) d.chhatri(W, x ? 1.1 : 1.5, x, 9, 0, { tip: 1 }); if (fine) { d.panes(2, 1, 7.4, 1, 1.5, 3.4, 0, 2, 2, { point: 1, c: '#a59a86', kind: 'wall' }); d.box(T, 11.6, 0.5, 5, 0, 8.4, 0); } });
}
/* the marble column in front of it, six storeys with balconies */
function stambha(k, fine) { const d = draw(k, fine), W = '#ece7dc', T = '#d5cdbd'; d.block(T, 9, 1.4, 9, 0, 0, 0); for (let i = 0; i < 6; i++) { const w = 4.6 - (i < 5 ? i * 0.22 : -0.5), y = 1.4 + i * 3.3; d.block(W, w, 3.3, w, 0, y, 0); d.box(T, w + 1.2, 0.4, w + 1.2, 0, y + 2.9, 0); if (fine) d.around(w, w, 0, 0, (a, h) => { d.panes(1, 1, 1, 1, 1.4, 2.2, 0, y + 0.4, h, { point: 1, c: '#7f7564' }); d.box(W, 2, 0.7, 0.8, 0, y, h + 0.3); }); } d.dome(W, 2.6, 2.4, 0, 21.2, 0, { n: 12, tip: 1.6 }); }

/* the Patang hotel: a concrete stem with a round restaurant that turns, by Nehru Bridge */
function patang(k, fine) { const d = draw(k, fine), C = '#cbc5b7'; d.cyl(C, 3.8, 3.8, 58, 0, 0, 0, 14); d.round(3.8, 58, 0, 0, 0); if (fine) for (let i = 0; i < 6; i++) d.at(0, 0, 0, i * Math.PI / 3, () => d.box('#b5ae9f', 1, 56, 1, 0, 0, 3.8)); d.turn(C, [[3.8, 0], [10.4, 4], [11, 4.6], [11, 5.4]], 0, 52, 0, 28); d.cyl('#4c5f6b', 10.4, 11, 3, 0, 57.4, 0, 28, 'glass'); d.cyl(C, 11.8, 11.8, 0.8, 0, 60.4, 0, 28); d.turn(C, [[11.4, 0], [6, 2], [2, 2.6], [0.05, 2.7]], 0, 61.2, 0, 28); d.round(11, 6.4, 0, 55, 0, 12); d.round(7, 2, 0, 61.4, 0); d.round(7, 3, 0, 52, 0); d.cyl('#c0392b', 0.25, 0.1, 9, 0, 63.6, 0, 6); }

export default [
  { name: 'Jama Masjid', x: 788, z: -280.5, yaw: Math.PI / 2, clear: [[744, -322, 744, -238, 870, -235, 871, -318]], far: 900, make: jama },
  { name: 'Tomb of Ahmad Shah', x: 907, z: -275, yaw: Math.PI / 2, clear: [[887, -292, 887, -256, 926, -256, 926, -292]], far: 600, make: tomb },
  { name: 'Bhadra Fort', x: 217, z: -295, yaw: Math.PI / 2, clear: [[177, -343, 180, -248, 261, -247, 256, -341]], far: 900, make: bhadra },
  { name: 'Teen Darwaza', x: 577, z: -337, yaw: Math.PI / 2, clear: [[569, -352, 569, -322, 585, -322, 585, -352]], far: 700, make: teen },
  { name: 'Sidi Saiyad Mosque', x: 197, z: -632.3, yaw: Math.PI / 2, clear: [[187, -645, 187, -619, 209, -619, 208, -645]], far: 600, make: sidi },
  { name: 'Swaminarayan Mandir Kalupur', x: 1250.9, z: -968, yaw: 0, clear: [[1192, -1013, 1192, -944, 1236, -942, 1236, -906, 1306, -906, 1306, -1013]], far: 800, make: kalupur },
  { name: 'Gandhi Memorial Museum', x: 185.5, z: -4358, yaw: 0, clear: [[150, -4395, 150, -4322, 222, -4322, 222, -4395]], far: 600, make: ashram },
  { name: 'Atal Bridge', x: -361, z: 543.5, yaw: 0.55 * D, clear: [], far: 1300, make: atal },
  { name: 'Sardar Patel Stadium', x: -1505, z: -2309, yaw: 0, clear: [[-1620, -2305, -1600, -2243, -1542, -2200, -1470, -2200, -1400, -2265, -1390, -2331, -1427, -2393, -1518, -2424, -1600, -2375]], far: 1300, make: stadium },
  { name: 'Sanskar Kendra', x: -990.2, z: 899.5, yaw: 19 * D, clear: [[-954, 884, -1006, 866, -1025, 916, -976, 934]], far: 700, make: sanskar },
  { name: 'Hutheesing Jain Temple', x: 1095, z: -2164, yaw: -106 * D, clear: [[1080, -2146, 1114, -2137, 1125, -2175, 1077, -2190, 1059, -2177]], far: 800, make: hutheesing },
  { name: 'Hutheesing Kirti Stambha', x: 1034, z: -2209, yaw: 74 * D, clear: [[1022, -2224, 1022, -2198, 1046, -2198, 1046, -2224]], far: 700, make: stambha },
  { name: 'Patang', x: -683, z: -556, yaw: 0, clear: [], far: 1100, make: patang },
];
