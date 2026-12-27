/* Mumbai's famous buildings. Each stands where the map has it and replaces the plain building there. Sizes that are published
   (Gateway 26 m, Rajabai Tower 85 m with its galleries at 21 and 57 m, Antilia 170 m) are used; the rest is judged from the outline
   in the map and from how the building looks. yaw turns the front (+z) to (sin, cos). clear: outlines [x, z, ...] of what they replace. */
import { draw, ring } from './shapes.js';
const D = Math.PI / 180;

/* yellow basalt gate on the harbour: a tall middle arch between two lower halls, four turrets */
function gateway(k, fine) {
  const d = draw(k, fine), S = '#c4a26d', L = '#d3b482', B = '#a88857';
  d.block('#a89a84', 48, 0.5, 26, 0, 0, 0);
  for (const e of [-1, 1]) { // side halls
    for (const f of [-1, 1]) { d.arches(S, 12, 15.5, 1.3, e * 15.6, 0.5, f * 6, [[0, 5.2, 9.6]]); d.small(L, 7, 0.4, 0.3, e * 15.6, 11.2, f * 6.75); for (const q of [-4.4, 4.4]) d.at(e * 15.6 + q, 0, f * 6.65, f > 0 ? 0 : Math.PI, () => d.panes(1, 2, 1, 4.2, 1.5, 2.6, 0, 3, 0, { point: 1, c: '#7d6543', kind: 'wall' })); }
    d.at(e * 21, 0, 0, Math.PI / 2, () => d.arches(S, 12.6, 15.5, 1.3, 0, 0.5, 0, [[0, 5.2, 9.6]]));
    d.box(B, 12.4, 0.8, 13.2, e * 15.6, 16, 0); d.box(L, 13, 0.5, 13.9, e * 15.6, 15.2, 0); d.solid(12.4, 6.4, 13.2, e * 15.6, 10.4, 0); for (const q of [-1, 1]) for (const f of [-1, 1]) d.solid(3.4, 10, 1.6, e * 15.6 + q * 4.3, 0.5, f * 6);
    for (const f of [-1, 1]) { d.small(S, 12.4, 1.1, 0.4, e * 15.6, 16.8, f * 6.3); d.cyl(S, 0.75, 0.7, 18.6, e * 21.3, 0.5, f * 6.3, 8); d.dome(L, 0.95, 1.3, e * 21.3, 19.1, f * 6.3, { n: 8, onion: 0.15, tip: 1 }); }
  }
  for (const f of [-1, 1]) { d.arches(S, 18, 20.4, 1.8, 0, 0.5, f * 9.1, [[0, 9.4, 14.8]]); d.box(L, 18.6, 0.5, 2.6, 0, 17.6, f * 9.1); d.small(L, 11.8, 0.5, 0.5, 0, 16, f * 10.1); d.at(0, 0, f * 10, f > 0 ? 0 : Math.PI, () => { d.panes(7, 1, 2, 1, 1.1, 1.7, 0, 18.4, 0, { point: 1, c: '#6d5637', kind: 'wall' }); for (const q of [-6.3, 6.3]) d.panes(1, 3, 1, 4.4, 1.2, 2.6, q, 2.4, 0, { point: 1, c: '#8a7049', kind: 'wall' }); }); }
  for (const e of [-1, 1]) d.at(e * 9.1, 0, 0, Math.PI / 2, () => d.arches(S, 18, 20.4, 1.4, 0, 0.5, 0, [[0, 6.4, 11]]));
  d.box(B, 18, 0.8, 18, 0, 20.4, 0); d.dome(B, 7.4, 2, 0, 21.2, 0, { n: 20 }); d.solid(18.5, 6, 18.5, 0, 15.4, 0); for (const e of [-1, 1]) for (const f of [-1, 1]) d.solid(4.3, 15, 2, e * 7, 0.5, f * 9.1);
  d.around(18, 18, 0, 0, (w, h) => d.teeth(L, w - 3, 0, 21.2, h, { s: 0.7, h: 0.8, dp: 0.3 }));
  for (const e of [-1, 1]) for (const f of [-1, 1]) { d.cyl(S, 1.7, 1.5, 21.4, e * 9.2, 0.5, f * 9.2, 8); if (fine) for (const y of [6, 12, 17.4, 21.4]) d.cyl(L, 1.95, 1.95, 0.4, e * 9.2, y, f * 9.2, 8); d.chhatri(S, 1.35, e * 9.2, 21.8, f * 9.2, { top: L, h: 1.7, tip: 1 }); }
  for (let i = 0; i < 4; i++) d.block('#9c8f7a', 30, 0.5, 2, 0, -0.6 - i * 0.7, 14 + i * 1.8); // steps down to the water
}

/* round corner tower of the Taj with its ribbed dome */
const bay = (d, x, z, H, W, T, R, r = 5) => { d.cyl(W, r, r, H, x, 0, z, 16); d.round(r, H, x, 0, z); if (d.fine) for (const y of [5, 9, 13, 17, 21, 25]) { d.cyl(T, r + 0.35, r + 0.35, 0.4, x, y, z, 16); for (let i = 0; i < 8; i++) d.at(x, 0, z, i * Math.PI / 4, () => d.panes(1, 1, 1, 1, 1.5, 2.4, 0, y + 0.9, r - 0.05, { round: 1 })); } d.cyl(T, r + 0.6, r + 0.6, 0.6, x, H, z, 16); d.cyl(W, r * 0.86, r * 0.86, 3, x, H + 0.6, z, 12); d.dome(R, r * 0.92, r * 1.25, x, H + 3.6, z, { onion: 0.14, tip: 3 }); };
/* the Palace of 1903 on the sea front, with the Tower of 1972 at its northern end */
function taj(k, fine) {
  const d = draw(k, fine, 0.3), W = '#b7a88f', T = '#e6dcc6', G = '#8d8780', R = '#a4533c', L = 111, H = 28;
  const wing = (w, dp, x, z, sides) => { d.block(W, w, H - 6, dp, x, 6, z); d.block(G, w + 0.6, 6, dp + 0.6, x, 0, z); d.box(T, w + 1.4, 0.7, dp + 1.4, x, H, z); d.roof(R, w + 1.6, 5.2, dp + 1.6, x, H + 0.7, z, Math.max(0, w - dp)); if (fine) d.around(w, dp, x, z, (a, b, i) => { if (!sides.includes(i)) return; const n = Math.round(a / 4.2); d.panes(n, 1, a / n, 1, 2.4, 4, 0, 1.2, b + 0.3, { round: 1 }); d.panes(n, 5, a / n, 4.3, 1.9, 2.8, 0, 7, b, { round: 1 }); for (let j = 0; j < 5; j++) d.box(j === 2 ? T : '#cbbda2', a, 0.35, 0.8, 0, 6.2 + j * 4.3, b + 0.2); for (let j = 0; j < n; j += 3) d.box(T, 0.6, H - 6, 0.7, (j - (n - 1) / 2) * a / n + a / n / 2, 6, b + 0.1); }); };
  wing(27, 26, -L / 2 + 13.5, -13, [0, 2, 3]); wing(L, 26, 0, -13, [0, 2]); wing(26, 50, -L / 2 + 13, -50, [1, 2, 3]); wing(26, 40, L / 2 - 14, -46, [1, 2, 3]);
  bay(d, -L / 2 + 2, -2, H, W, T, R); bay(d, L / 2 - 3, -2, H, W, T, R); bay(d, -26, -1, H, W, T, R, 3.6); bay(d, 26, -1, H, W, T, R, 3.6); bay(d, -L / 2 + 2, -73, H, W, T, R);
  for (const x of [-40, -13, 13, 40]) { d.block(W, 9, H + 3, 3, x, 0, 0.6); d.roof(R, 3.6, 4.6, 9.6, x, H + 3, 0.6, 0); if (fine) { d.panes(2, 5, 3.6, 4.3, 2.2, 3, x, 7, 2.1, { round: 1 }); for (let j = 0; j < 5; j++) d.box(T, 9, 1, 1.2, x, 5.8 + j * 4.3, 2.5); } }
  d.block(W, 24, H + 8, 24, 0, 0, -13); d.box(T, 25.4, 0.8, 25.4, 0, H + 8, -13); if (fine) d.around(24, 24, 0, -13, (w, h) => d.panes(6, 1, 3.7, 1, 2.2, 4.6, 0, H + 1.8, h, { round: 1 }));
  for (const e of [-1, 1]) for (const f of [-1, 1]) { d.cyl(W, 2.3, 2.2, 9, e * 10, H + 8, -13 + f * 10, 8); d.dome(R, 2.3, 3.3, e * 10, H + 17, -13 + f * 10, { n: 10, onion: 0.14, tip: 2 }); }
  d.cyl(W, 10.4, 10.2, 10, 0, H + 8.8, -13, 8); if (fine) for (let i = 0; i < 8; i++) d.at(0, 0, -13, i * Math.PI / 4 + Math.PI / 8, () => d.panes(2, 1, 3.2, 1, 1.9, 5.4, 0, H + 11.4, 9.75, { round: 1 })); d.round(10, 18, 0, H + 8, -13); d.cyl(T, 11.4, 11.4, 0.8, 0, H + 18.8, -13, 8);
  d.dome(R, 10, 14, 0, H + 19.6, -13, { n: 24, onion: 0.08 }); if (fine) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; let o; for (let j = 0; j <= 6; j++) { const t = j / 6 * 1.45, r = 10.1 * Math.cos(t) * (1 + 0.08 * Math.sin(j / 6 * Math.PI) * (1 - j / 10)), p = [Math.cos(a) * r, H + 19.6 + 14 * (Math.sin(t) * 0.86 + (j / 6) ** 3 * 0.14), Math.sin(a) * r - 13]; if (o) d.bar(T, o, p, 0.22, 4); o = p; } }
  d.chhatri(T, 2, 0, H + 33, -13, { tip: 4 });
  // the Tower: rows of deep balconies with little arches, and a wide crown
  d.at(L / 2 + 17, 0, -30, 0, () => { const w = 31, dp = 46, F = 21, t = 3.15, y = 9; d.block('#c9bda8', w + 4, y, dp + 14, 0, 0, 0); d.block('#ded6c6', w, F * t, dp, 0, y, 0); if (fine) d.around(w, dp, 0, 0, (a, b) => { const n = Math.round(a / 3.8); d.panes(n, F, a / n, t, 2.7, 2.2, 0, y + 0.7, b, { point: 1 }); for (let j = 0; j <= F; j++) d.box('#efe8da', a, 0.55, 1.1, 0, y + j * t - 0.1, b + 0.4); for (let j = 0; j <= n; j++) d.box('#efe8da', 0.4, F * t, 1, (j - n / 2) * a / n, y, b + 0.35); }); d.block('#d5cbb8', w + 3.4, 5.4, dp + 3.4, 0, y + F * t, 0); d.around(w + 3.4, dp + 3.4, 0, 0, (a, b) => d.panes(Math.round(a / 3.4), 1, 3.4, 1, 2.5, 4, 0, y + F * t + 0.6, b, { point: 1 })); d.block('#c9bda8', w - 12, 5, dp - 16, 0, y + F * t + 5.4, 0); });
}

/* Chhatrapati Shivaji Maharaj Terminus: two wings round a court open to the street, the ribbed dome behind it, sheds at the back */
function csmt(k, fine) {
  const d = draw(k, fine, 0.26), S = '#b99f78', T = '#d8c6a2', B = '#7a6a58', R = '#8d4f3a', Q = '#9e9583', H = 23, m = -10.5;
  const turret = (x, z, r, h, top) => { d.cyl(S, r, r, h, x, 0, z, 8); d.round(r, h, x, 0, z, 6); if (fine) for (const y of [7.6, 15.4, h - 0.6]) d.cyl(T, r + 0.35, r + 0.35, 0.6, x, y, z, 8); if (fine) for (let i = 0; i < 8; i++) d.at(x, 0, z, (i + 0.5) * Math.PI / 4, () => d.panes(1, 3, 1, 7.6, r * 0.42, 3.6, 0, 2.2, r * 0.924, { point: 1 })); d.turn(Q, [[r * 1.05, 0], [r * 0.86, top * 0.3], [r * 0.5, top * 0.66], [0.05, top]], x, h, z, 8); if (fine) d.cyl(B, 0.12, 0.05, 2.5, x, h + top - 0.3, z, 4); };
  const front = (w, z, n, y0 = 0) => { d.panes(n, 1, w / n, 1, w / n * 0.62, 5, 0, y0 + 1, z, { point: 1 }); d.panes(n * 2, 1, w / n / 2, 1, w / n * 0.34, 4.6, 0, y0 + 9, z, { point: 1 }); d.panes(n * 2, 1, w / n / 2, 1, w / n * 0.3, 3.6, 0, y0 + 16.6, z, { point: 1 }); for (const y of [7, 14.8, 21.6]) d.small(T, w, 0.7, 0.8, 0, y0 + y, z + 0.25); for (let i = 0; i <= n; i++) d.small(B, 0.6, H, 0.7, (i - n / 2) * w / n, y0, z + 0.2); };
  const body = (w, dp, x, z, n, ridge) => { d.block(S, w, H, dp, x, 0, z); d.box(T, w + 1, 0.8, dp + 1, x, H, z); d.roof(R, w, 6, dp, x, H + 0.8, z, ridge ?? Math.max(0, w - dp)); if (fine) d.around(w, dp, x, z, (a, b) => front(a, b, Math.max(3, Math.round(a / (w / n))))); };
  const gable = (w, x, z, h) => { d.block(S, w, h, 4, x, 0, z); d.at(x, h, z, Math.PI / 2, () => d.roof(R, 4.4, 6.5, w, 0, 0, 0, 4.4, S)); if (fine) { d.at(x, 0, z + 2, 0, () => { front(w, 0, 3); d.panes(1, 1, 1, 1, 2.4, 3.4, 0, h + 0.8, 0, { point: 1 }); }); d.cyl(B, 0.2, 0.05, 3, x, h + 6.4, z + 1, 4); } };
  for (const [x, w] of [[m - 28.3, 30], [m + 28.3, 30]]) { body(w, 60, x, -31, 7); gable(13, x, 0, H + 1); for (const e of [-1, 1]) { turret(x + e * w / 2, -1, 2.6, H + 7, 8); turret(x + e * w / 2, -58, 2, H + 4, 6); } }
  body(88, 20, m, -70, 20); // behind the court, with the dome on its middle
  d.at(m, 0, -60, 0, () => { d.block(S, 17, 34, 17, 0, 0, -6); d.box(T, 18.4, 0.8, 18.4, 0, 34, -6); if (fine) { d.arches(T, 17.6, 12, 2, 0, 0, 3.4, [[0, 7.5, 9.6]]); d.around(17, 17, 0, -6, (w, h) => { d.panes(3, 1, 4.6, 1, 2.4, 6.2, 0, 25.8, h, { point: 1 }); d.panes(3, 1, 4.6, 1, 2.4, 5.4, 0, 15.8, h, { point: 1 }); d.small(T, w, 0.7, 0.9, 0, 24, h + 0.3); }); }
    for (const e of [-1, 1]) for (const f of [-1, 1]) { d.cyl(S, 1.9, 1.8, 41, e * 8.4, 0, -6 + f * 8.4, 8); d.turn(Q, [[2.1, 0], [1.5, 2], [0.05, 7]], e * 8.4, 41, -6 + f * 8.4, 8); }
    d.cyl(S, 8, 7.8, 8, 0, 34.8, -6, 8); d.round(7.6, 20, 0, 34, -6); if (fine) for (let i = 0; i < 8; i++) d.at(0, 0, -6, i * Math.PI / 4, () => d.panes(2, 1, 2.7, 1, 1.7, 5.4, 0, 36.2, 7.35, { point: 1 })); d.cyl(T, 8.8, 8.8, 0.7, 0, 42.8, -6, 8);
    const P = [[7.7, 0], [7.5, 3], [6.8, 6], [5.4, 9], [3.6, 11.4], [1.8, 13]]; d.turn(Q, P, 0, 43.5, -6, 16); if (fine) for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832; for (let j = 1; j < P.length; j++) d.bar(T, ...[j - 1, j].map(q => [Math.cos(a) * P[q][0] * 1.02, 43.5 + P[q][1], -6 + Math.sin(a) * P[q][0] * 1.02]), 0.2, 4); }
    d.cyl(T, 1.9, 1.7, 2.4, 0, 56.4, -6, 8); d.turn('#8b8375', [[0.9, 0], [0.7, 1.8], [0.55, 2.6], [0.75, 3.4], [0.3, 4.1], [0.42, 4.6], [0.05, 5]], 0, 58.8, -6, 8); if (fine) d.bar('#8b8375', [0.5, 62, -6], [1.6, 64.6, -6], 0.14, 4); }); // Progress with her torch
  d.at(m, 0, -57.4, 0, () => { if (fine) { const P = []; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832, b = (i + 1) / 16 * 6.2832; P.push(0, 23.2, 0.3, Math.cos(a) * 1.7, 23.2 + Math.sin(a) * 1.7, 0.3, Math.cos(b) * 1.7, 23.2 + Math.sin(b) * 1.7, 0.3); } d.skin('#f2ecd8', P, false, 'glow'); } }); // the clock
  // booking hall south of the wings, then the train sheds
  d.block(S, 20, 15, 56, 44, 0, -29); d.box(T, 21, 0.7, 57, 44, 15, -29); d.at(44, 15.7, -29, Math.PI / 2, () => d.roof(R, 56, 6, 20, 0, 0, 0, 56, S)); if (fine) { d.at(44, 0, -1, 0, () => { d.panes(3, 1, 5.6, 1, 3.6, 9.5, 0, 1, 0, { point: 1 }); d.panes(1, 1, 1, 1, 4, 5, 0, 13.2, 0, { point: 1 }); }); d.at(54, 0, -29, Math.PI / 2, () => d.panes(9, 1, 6, 1, 3.2, 8.4, 0, 2, 0, { point: 1 })); } turret(34.4, -1, 1.7, 17, 6); turret(53.6, -1, 1.7, 17, 6);
  d.at(2, 0, -99, 0, () => { d.block('#a99a82', 100, 10, 34, 0, 0, 0); for (let i = 0; i < 4; i++) d.at((i - 1.5) * 25, 10, 0, Math.PI / 2, () => d.roof('#8b8f90', 34, 4.5, 25, 0, 0, 0, 34, '#a99a82')); d.panes(16, 1, 6, 1, 3.4, 6.4, 0, 1.4, 17, { point: 1 }); });
}

/* Municipal Corporation building: two arms that meet under a tall domed tower, straight across from the terminus */
function bmc(k, fine) {
  const d = draw(k, fine, 0.24), S = '#a9987f', T = '#d9ceb4', R = '#8e4e3a', Q = '#c9c0ab', H = 24;
  const arm = (yaw, L, w) => d.at(0, 0, 0, yaw, () => { d.at(0, 0, -L / 2 - 4, 0, () => { d.block(S, w, H, L, 0, 0, 0); d.box(T, w + 1, 0.7, L + 1, 0, H, 0); d.at(0, H + 0.7, 0, Math.PI / 2, () => d.roof(R, L, 6, w, 0, 0, 0, L - w)); if (fine) d.around(w, L, 0, 0, (a, b) => { const n = Math.round(a / 5); d.panes(n, 4, a / n, 5.8, 2.6, 3.8, 0, 1, b, { point: 1 }); for (let j = 1; j < 5; j++) d.box(T, a, 0.45, 0.8, 0, j * 5.8 - 0.4, b + 0.2); }); for (const e of [-1, 1]) for (const f of [-1, 1]) { d.cyl(S, 1.8, 1.7, H + 5, e * w / 2, 0, f * L / 2, 8); d.dome(Q, 1.9, 2.6, e * w / 2, H + 5, f * L / 2, { n: 8, onion: 0.1, tip: 1.6 }); } }); });
  arm(-31 * D + 55 * D, 66, 26); arm(-31 * D + 7 * D, 62, 26);
  d.block(S, 15, 46, 15, 0, 0, 0); if (fine) d.around(15, 15, 0, 0, (w, h) => { d.panes(2, 5, 5, 7, 2.6, 4.8, 0, 4, h, { point: 1 }); d.panes(1, 1, 1, 1, 6, 7, 0, 38.2, h, { point: 1 }); for (const y of [9.6, 23.6, 37, 45.4]) d.box(T, w + 0.4, 0.7, 0.9, 0, y, h + 0.2); });
  for (const e of [-1, 1]) for (const f of [-1, 1]) { d.cyl(S, 1.7, 1.6, 50, e * 7.4, 0, f * 7.4, 8); d.dome(Q, 1.8, 2.6, e * 7.4, 50, f * 7.4, { n: 8, onion: 0.12, tip: 1.6 }); }
  d.cyl(S, 6.6, 6.4, 8, 0, 46, 0, 8); if (fine) for (let i = 0; i < 8; i++) d.at(0, 0, 0, i * Math.PI / 4, () => d.panes(1, 1, 1, 1, 2.8, 5.6, 0, 47.4, 6.05, { point: 1 })); d.round(6.4, 14, 0, 46, 0); d.cyl(T, 7.3, 7.3, 0.6, 0, 54, 0, 8); d.dome(Q, 6.4, 9.4, 0, 54.6, 0, { onion: 0.1 }); d.chhatri(T, 1.3, 0, 63.7, 0, { tip: 2.8 });
}

/* Haji Ali: white tomb and minaret on an islet, reached over a low causeway that floods at high tide */
function hajiAli(k, fine) {
  const d = draw(k, fine), W = '#f1eee6', T = '#dcd6c8', G = '#cfc9bb';
  d.slab('#8d8577', [[-46, -36], [-22, -44], [20, -42], [24, 0], [22, 44], [-8, 40], [-44, 38], [-50, 0]], -5, -1.4); d.slab(G, [[-38, -34], [19, -39], [20, 34], [-36, 34]], -1.4, 0.4);
  const wall = (w, x, z, ry) => d.at(x, 0.4, z, ry, () => { d.solid(w, 4, 0.6, 0, 0, 0); if (fine) { const n = Math.round(w / 3.4); d.arches(W, w, 4, 0.5, 0, 0, 0, Array.from({ length: n }, (_, i) => [(i + 0.5 - n / 2) * w / n, 2.1, 2.9])); d.teeth(W, w, 0, 4, 0, { s: 0.6, h: 0.6, dp: 0.3 }); } else d.box(W, w, 4, 0.5, 0, 0, 0); });
  wall(56, -9, -34, 0); wall(56, -9, 34, 0); wall(68, -37, 0, Math.PI / 2); wall(28, 19, -20, Math.PI / 2); wall(28, 19, 20, Math.PI / 2);
  const hall = (w, dp, h, x, z) => { d.block(W, w, h, dp, x, 0.4, z); d.box(T, w + 1, 0.4, dp + 1, x, h + 0.4, z); if (fine) d.around(w, dp, x, z, (a, b) => { const n = Math.max(3, Math.round(a / 3)); d.panes(n, 1, a / n, 1, 1.7, 4, 0, 0.9, b, { point: 1, c: '#5b6f73' }); d.teeth(W, a, 0, h + 0.8, b, { s: 0.6, h: 0.8, dp: 0.3 }); }); for (const e of [-1, 1]) for (const f of [-1, 1]) { d.cyl(W, 0.7, 0.6, h + 2, x + e * w / 2, 0.4, z + f * dp / 2, 8); d.dome(W, 0.8, 1.2, x + e * w / 2, h + 2.4, z + f * dp / 2, { n: 8, onion: 0.2, tip: 0.9 }); } };
  hall(14, 14, 8, 0, 9); d.cyl(W, 4.8, 4.7, 2.6, 0, 8.8, 9, 12); d.dome(W, 4.6, 5.6, 0, 11.4, 9, { n: 24, onion: 0.16, tip: 2.6 }); d.round(4, 7, 0, 8.4, 9); // the tomb
  hall(15, 13, 6.6, 1, -13); for (const e of [-4.2, 0.6, 5.4]) d.dome(W, 2, 2.4, e + 0.4, 7.4, -13, { n: 14, onion: 0.14, tip: 1.2 });
  hall(10, 38, 6, -24, 4); // rest house on the sea side
  d.at(10.5, 0, 0, 0, () => { d.cyl(W, 1.9, 1.7, 8, 0, 0.4, 0, 8); d.round(1.6, 26, 0, 0.4, 0, 6); d.cyl(W, 1.5, 1.25, 12, 0, 8.4, 0, 12); for (const [y, r] of [[8.2, 2.4], [14.2, 2.1], [20.2, 2]]) { d.cyl(T, r * 0.7, r, 0.8, 0, y - 0.5, 0, 12); if (fine) d.cyl(W, r, r, 0.7, 0, y + 0.3, 0, 12); } d.chhatri(W, 1.2, 0, 20.8, 0, { h: 2.4, tip: 1.8, onion: 0.2 }); });
  d.at(19, 0.4, 0, Math.PI / 2, () => { d.arches(W, 9, 8, 2.4, 0, 0, 0, [[0, 3.6, 5.6]]); for (const e of [-1, 1]) { d.solid(2.6, 8, 2.4, e * 3.2, 0, 0); d.cyl(W, 0.7, 0.6, 10, e * 4.4, 0, 0, 8); d.dome(W, 0.8, 1.2, e * 4.4, 10, 0, { n: 8, onion: 0.2, tip: 0.8 }); } });
  const C = [[22, 2], [120, 34], [230, 70], [320, 118], [368, 140]]; for (let i = 1; i < C.length; i++) { const [a, b] = C[i - 1], [e, f] = C[i], L = Math.hypot(e - a, f - b); d.at((a + e) / 2, 0, (b + f) / 2, Math.atan2(e - a, f - b), () => d.block('#a59d8e', 6, 3.6, L + 1.5, 0, -5, 0)); }
}

/* Antilia: car floors behind screens, then glass storeys that slip out over each other, with hanging gardens in the gaps */
function antilia(k, fine) {
  const d = draw(k, fine), C = '#c9ccca', G = fine ? '#5f7480' : '#71838c', F = '#3f4a50', V = '#4f7a3a';
  const part = (w, dp, h, x, y, z, floors, screen) => { d.block(screen ? '#9aa09f' : G, w, h, dp, x, y, z); if (fine) d.around(w, dp, x, z, (a, b, i) => { const t = h / floors; for (let j = 0; j <= floors; j++) d.box(C, a + 0.7, 0.34, 0.7, 0, y + j * t - 0.17, b + 0.1); const n = Math.round(a / (screen ? 1.6 : 4.4)); for (let j = 0; j <= n; j++) d.box(screen ? '#7c8382' : C, 0.14, h, 0.4, (j - n / 2) * a / n, y, b + 0.1); if (!screen) d.panes(n, floors, a / n, t, a / n - 0.5, t - 0.8, 0, y + 0.4, b, { c: '#54697a' }); }); };
  const green = (w, dp, x, y, z) => { d.block(C, w, 0.7, dp, x, y, z); if (fine) d.around(w, dp, x, z, (a, b) => { const n = Math.round(a / 2.2); for (let j = 0; j < n; j++) d.bush(j % 3 ? V : '#6a9446', 1.1 + (j * 7 % 5) * 0.16, (j + 0.5 - n / 2) * a / n, y + 0.6, b - 1.1); }); else d.box(V, w - 1, 1.8, dp - 1, x, y + 0.7, z); };
  part(54, 36, 30, 0, 0, 0, 7, true); green(56, 38, 0, 30, 0); part(26, 18, 7, -6, 30.7, 0, 1); d.box(C, 1, 7, 1, 20, 30.7, 12); d.box(C, 1, 7, 1, 20, 30.7, -12);
  part(50, 32, 14, 2, 37.7, 1, 3); green(54, 35, 0, 51.7, 0); part(40, 26, 5, -4, 52.4, 0, 1); part(48, 33, 22, -2, 57.4, -1, 5); green(52, 36, 0, 79.4, 0); part(34, 24, 6, 6, 80.1, 0, 1); part(49, 30, 17, 3, 86.1, 1, 4); part(44, 32, 13, -3, 103.1, 0, 3); green(50, 35, 0, 116.1, 0); part(30, 22, 7, -7, 116.8, 0, 1); part(47, 31, 18, 1, 123.8, 0, 4); green(48, 34, 0, 141.8, 0); part(36, 24, 9, 3, 142.5, 0, 2); part(42, 28, 9, -2, 151.5, 0, 2); d.block(C, 46, 1.4, 30, -2, 160.5, 0);
  for (const x of [-14, 6]) { d.cyl(F, 6, 7, 1.2, x, 163.4, 0, 16); d.cyl(C, 0.8, 0.8, 2, x, 161.6, 0, 8); d.round(6, 3, x, 161.6, 0); } d.box(C, 5, 8, 5, 17, 161.9, 0);
  if (fine) for (const [x, y, h] of [[24, 0, 37.7], [-24, 30, 27], [23, 79, 24], [-22, 116, 26]]) for (const z of [-15, 15]) d.bar(C, [x, y, z], [x * 0.55, y + h, z], 0.6, 6);
}

/* Stock exchange: slender ribbed concrete tower with rounded ends over a broad podium */
function bse(k, fine) {
  const d = draw(k, fine), C = '#d2cbbb', H = 112, P = []; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832; P.push([Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.62 * 23, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.62 * 13]); }
  d.block('#bfb7a6', 82, 11, 46, 0, 0, 0); if (fine) d.around(82, 46, 0, 0, (a, b) => { d.panes(Math.round(a / 4), 2, 4, 5, 3.2, 3.2, 0, 1, b); d.box(C, a + 1, 0.8, 1, 0, 10.4, b); });
  d.slab(fine ? '#59646b' : '#9b9a92', P, 11, H); d.slab(C, P.map(p => [p[0] * 1.07, p[1] * 1.1]), H, H + 5); d.block('#b9b2a3', 18, 6, 12, 0, H + 5, 0);
  if (fine) { for (let j = 0; j < 29; j++) d.slab(C, P.map(p => [p[0] * 1.03, p[1] * 1.05]), 11 + j * 3.48, 12.3 + j * 3.48, false); for (let i = 0; i < 40; i++) { const p = P[i >> 1], q = P[((i >> 1) + 1) % 20], t = i % 2 / 2; d.box(C, 0.7, H - 11, 0.7, (p[0] + (q[0] - p[0]) * t) * 1.04, 11, (p[1] + (q[1] - p[1]) * t) * 1.06); } d.box('#17202a', 34, 1.6, 0.3, 0, 8, 23.6); d.box('#ff9d2e', 32, 0.7, 0.1, 0, 8.45, 23.8, 'glow'); }
}

/* Museum with the big pale dome, in yellow and blue basalt */
function museum(k, fine) {
  const d = draw(k, fine, 0.2), S = '#a98f68', T = '#d2be95', W = '#d9d4c6', H = 16;
  const part = (w, dp, h, x, z) => { d.block(S, w, h, dp, x, 0, z); d.box(T, w + 1.4, 0.6, dp + 1.4, x, h, z); if (fine) d.around(w, dp, x, z, (a, b) => { const n = Math.max(2, Math.round(a / 4.4)); d.panes(n, 1, a / n, 1, 2.7, 5, 0, 1.4, b, { point: 1 }); d.panes(n, 1, a / n, 1, 2.4, 4.4, 0, 9, b, { point: 1 }); d.box(T, a, 0.5, 1.4, 0, 7.6, b + 0.4); d.teeth(T, a, 0, h + 0.6, b, { s: 0.8, h: 0.9, dp: 0.3 }); }); };
  part(76, 20, H, 0, -4); part(20, 40, H, -28, 0); part(20, 40, H, 28, 0); part(24, 36, H + 3, 0, 2);
  d.arches(T, 13, 17, 2.4, 0, 0, 21, [[0, 6.4, 12]]); d.solid(3, 17, 2.4, -5, 0, 21); d.solid(3, 17, 2.4, 5, 0, 21);
  for (const x of [-38, -18, 18, 38]) for (const z of [-20, 20]) if (Math.abs(x) !== 18 || z > 0) d.chhatri(S, 1.9, x * 0.98, H + 0.6, z * 0.96, { top: W, tip: 1.6 });
  for (const e of [-1, 1]) for (const f of [-1, 1]) d.chhatri(S, 2.2, e * 10.6, H + 3.6, 2 + f * 16, { top: W, tip: 1.8 });
  d.cyl(S, 11, 10.6, 9, 0, H + 3, 0, 16); d.round(10, 18, 0, H + 3, 0); if (fine) for (let i = 0; i < 16; i++) d.at(0, 0, 0, i * Math.PI / 8, () => d.panes(1, 1, 1, 1, 2.2, 5.6, 0, H + 5, 10.55, { point: 1 })); d.cyl(T, 11.8, 11.8, 0.7, 0, H + 12, 0, 16); d.dome(W, 10.6, 13, 0, H + 12.7, 0, { n: 28, onion: 0.1, tip: 4.4 });
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * 6.2832; if (fine) d.chhatri(S, 1, Math.cos(a) * 11.6, H + 12.6, Math.sin(a) * 11.6, { top: W, tip: 0.8 }); }
}

/* Siddhivinayak: many-sided storeys stepping up to golden domes */
function siddhivinayak(k, fine) {
  const d = draw(k, fine, 0.1), W = '#ead9c2', P = '#d9a98c', G = '#d6a834';
  for (let i = 0; i < 6; i++) { const r = 12 - (i > 1 ? (i - 1) * 1.1 : 0), y = i * 4.1; d.cyl(i % 2 ? W : '#e6cdb4', r, r, 4.1, 0, y, 0, 12); d.round(r + 0.5, 4.1, 0, y, 0, 12); d.cyl(P, r + 0.7, r + 0.7, 0.45, 0, y + 3.7, 0, 12); if (fine) for (let j = 0; j < 12; j++) d.at(0, 0, 0, j * Math.PI / 6, () => { d.panes(2, 1, r * 0.24, 1, r * 0.16, 2.7, 0, y + 0.5, r * 0.966, { round: 1 }); d.box(W, 0.4, 3.7, 0.5, r * 0.255, y, r * 0.97); }); if (i > 2 && fine) for (let j = 0; j < 12; j++) { const a = (j + 0.5) / 12 * 6.2832; d.dome(G, 0.55, 0.9, Math.cos(a) * (r - 0.2), y + 4.1, Math.sin(a) * (r - 0.2), { n: 6, onion: 0.2, tip: 0.8 }); } }
  d.cyl(W, 5.4, 5.2, 3.4, 0, 24.6, 0, 12); d.dome(G, 5, 6.4, 0, 28, 0, { n: 20, onion: 0.16, tip: 4 }); d.round(5, 9, 0, 24.6, 0); for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * 6.2832; d.chhatri(W, 1.3, Math.cos(a) * 6.6, 24.6, Math.sin(a) * 6.6, { top: G, tip: 1.2 }); }
}

/* Town Hall of the Asiatic Society: a Greek front above thirty steps */
function asiatic(k, fine) {
  const d = draw(k, fine, 0.08), W = '#e9e4d6', T = '#d6cfbc', H = 15, b = 5;
  d.block(T, 82, b, 32, 0, 0, -6); d.block(W, 80, H - b, 30, 0, b, -7); d.box(W, 83, 1.4, 33, 0, H, -7); d.roof('#b8b1a2', 80, 3, 30, 0, H + 1.4, -7, 50);
  if (fine) d.around(80, 30, 0, -7, (a, e) => { const n = Math.round(a / 5.4); d.panes(n, 1, a / n, 1, 1.9, 5, 0, b + 2.4, e, { c: '#5a4a3a' }); d.panes(n, 1, a / n, 1, 1.9, 2.4, 0, 1.4, e + 1, { c: '#5a4a3a' }); for (let i = 0; i < n; i++) d.box(W, 3, 0.4, 0.9, (i + 0.5 - n / 2) * a / n, b + 7.8, e + 0.4); });
  const porch = (n, x, w, dp) => { d.block(T, w, b, dp, x, 0, 8 + dp / 2); for (let i = 0; i < n; i++) { const X = x + (i + 0.5 - n / 2) * w / n; d.cyl(W, 0.85, 0.68, H - b - 0.8, X, b, 8 + dp - 1.2, 12); d.solid(1.3, H - b, 1.3, X, b, 8 + dp - 1.2); if (fine) d.box(W, 1.9, 0.5, 1.9, X, H - 0.8, 8 + dp - 1.2); } d.block(W, w, 1.9, dp + 0.4, x, H - 0.3, 8 + dp / 2); d.at(x, H + 1.6, 8 + dp / 2, Math.PI / 2, () => d.roof(T, dp + 0.6, 3.6 * w / 30, w + 0.8, 0, 0, 0, dp + 0.6, W)); };
  porch(8, 0, 30, 7); porch(4, -30, 13, 4); porch(4, 30, 13, 4); for (let i = 0; i < (fine ? 10 : 2); i++) { const n = fine ? 10 : 2; d.block('#cfc7b5', 30, b - (i + 0.5) * b / n, 0.95 * 10 / n, 0, 0, 15.5 + (i + 0.5) * 9.5 / n); }
}

/* Wankhede: a bowl under white tent roofs, and Brabourne-style green in the middle */
const WO = [[642, 4834], [610, 4846], [583, 4868], [573, 4883], [570, 4893], [573, 4920], [572, 4946], [578, 4972], [592, 4995], [581, 5005], [594, 5017], [616, 5028], [641, 5038], [663, 5041], [685, 5023], [701, 5019], [729, 5015], [741, 5007], [753, 4978], [748, 4953], [735, 4882], [728, 4864], [701, 4842], [672, 4834]], WI = [[682, 5000], [655, 5004], [628, 4998], [606, 4982], [591, 4959], [587, 4931], [593, 4905], [609, 4882], [633, 4868], [660, 4864], [687, 4870], [709, 4886], [724, 4909], [728, 4936], [722, 4963], [706, 4985]];
function wankhede(k, fine) {
  const d = draw(k, fine), n = 40, A = ring(WO, 657, 4935, n), B = ring(WI, 657, 4935, n); d.bowl(A, B, { h: 24, seat: ['#2f5f9e', '#3a6db0', '#2f5f9e', '#c9ced4'], c: '#cfcabd' });
  const P = []; for (let i = 0; i < n; i++) { const e = (j, t) => [B[j % n][0] + (A[j % n][0] - B[j % n][0]) * t, B[j % n][1] + (A[j % n][1] - B[j % n][1]) * t], a = e(i, 0.42), b = e(i + 1, 0.42), c = e(i + 1, 1.04), g = e(i, 1.04), m = [(a[0] + b[0] + c[0] + g[0]) / 4, (a[1] + b[1] + c[1] + g[1]) / 4], h = [30, 30, 33, 33], X = [a, b, c, g]; if (fine) k.prism([...a, ...b, ...c, ...g], 30.6, 33.4); for (let q = 0; q < 4; q++) { const u = X[q], w = X[(q + 1) % 4]; P.push(m[0], 36.5, m[1], u[0], h[q], u[1], w[0], h[(q + 1) % 4], w[1]); } if (fine) { d.bar('#e9ecee', [g[0], 0, g[1]], [g[0], 33.4, g[1]], 0.35, 6); d.bar('#e9ecee', [g[0], 33, g[1]], [a[0], 30, a[1]], 0.25, 5); } }
  d.skin('#eef0ee', P, true); const g = []; for (let i = 0; i < n; i++) { const a = B[i], b = B[(i + 1) % n]; g.push(0, 0.25, 0, b[0], 0.25, b[1], a[0], 0.25, a[1]); } d.skin('#5b8a3c', g); d.box('#c2a878', 3.4, 0.1, 22, 0, 0.26, 0);
  for (const [x, z] of [[-74, -62], [74, -62], [-74, 66], [78, 62]]) { d.cyl('#c9ccce', 1, 0.6, 52, x, 0, z, 8); d.box('#dfe3e6', 8, 6, 1, x, 50, z); if (fine) for (const s of [1, -1]) d.box('#fff6df', 7, 5, 0.1, x, 50.5, z - Math.sign(z) * 0.6 * s, 'glow'); }
}

/* Rajabai Clock Tower: square to the gallery at 21 m, eight-sided to 57 m, then the pointed crown to 85 m */
function rajabai(k, fine) {
  const d = draw(k, fine, 0.18), S = '#c4ab7c', T = '#ddcaa0', Q = '#9a8a6c';
  d.box(S, 10.4, 21, 10.4, 0, 0, 0); d.solid(11.6, 21, 11.6, 0, 0, 0); d.box(S, 7.4, 34, 7.4, 0, 21, 0); d.solid(8.8, 38, 8.8, 0, 21, 0); if (fine) { d.around(10.4, 10.4, 0, 0, (w, h) => { d.panes(1, 1, 1, 1, 4.4, 7.4, 0, 0.6, h, { point: 1 }); d.panes(2, 1, 3.6, 1, 1.8, 6.4, 0, 11.6, h, { point: 1 }); for (const y of [9.4, 20.4]) d.box(T, w + 0.6, 0.6, 0.8, 0, y, h + 0.1); d.teeth(T, w, 0, 21, h, { s: 0.7, h: 1, dp: 0.3 }); }); d.around(7.4, 7.4, 0, 0, (w, h) => { d.panes(2, 3, 2.6, 7.6, 1.3, 5.6, 0, 22.6, h, { point: 1 }); for (const y of [29.4, 37, 44.6, 54.4]) d.box(T, w + 0.5, 0.5, 0.7, 0, y, h + 0.1); const P = []; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832, b = (i + 1) / 20 * 6.2832; P.push(0, 49.6, h + 0.3, Math.cos(a) * 2.5, 49.6 + Math.sin(a) * 2.5, h + 0.3, Math.cos(b) * 2.5, 49.6 + Math.sin(b) * 2.5, h + 0.3); } d.skin('#f6efd9', P, false, 'glow'); d.box('#2a2622', 0.24, 2, 0.1, 0, 49.6, h + 0.36); d.box('#2a2622', 1.4, 0.24, 0.1, 0.6, 49.5, h + 0.36); }); }
  for (const e of [-1, 1]) for (const f of [-1, 1]) { d.cyl(S, 1.1, 1, 24, e * 5, 0, f * 5, 8); d.cyl(Q, 1.1, 0.05, 4.4, e * 5, 24, f * 5, 8); d.cyl(S, 0.9, 0.8, 38, e * 3.8, 21, f * 3.8, 8); d.cyl(Q, 1, 0.05, 5, e * 3.8, 59, f * 3.8, 8); }
  d.cyl(S, 3.7, 3.4, 9, 0, 55, 0, 8); if (fine) for (let i = 0; i < 8; i++) d.at(0, 0, 0, i * Math.PI / 4, () => d.panes(1, 1, 1, 1, 1.5, 6.4, 0, 56, 3.3, { point: 1 })); d.round(3.4, 14.5, 0, 55, 0); d.round(1.9, 6, 0, 69.5, 0, 6); d.cyl(T, 4, 4, 0.5, 0, 64, 0, 8); d.cyl(S, 2.6, 2.3, 5, 0, 64.5, 0, 8); d.cyl(Q, 2.9, 0.1, 13, 0, 69.5, 0, 8); d.cyl(T, 0.14, 0.04, 2.6, 0, 82.4, 0, 5);
}

/* Flora Fountain: the goddess over three basins */
function flora(k, fine) { const d = draw(k, fine), W = '#e4dccb'; d.cyl(W, 8.4, 8.4, 0.8, 0, 0, 0, 20); d.round(8.4, 0.8, 0, 0, 0, 12); d.cyl('#7fa3a8', 7.8, 7.8, 0.1, 0, 0.8, 0, 20); d.cyl(W, 2.2, 1.7, 2.4, 0, 0.8, 0, 8); d.round(1.7, 6, 0, 0.8, 0, 6); d.turn(W, [[0.6, 0], [3, 0.7], [3, 0.95], [0.5, 1]], 0, 3, 0, 16); d.cyl(W, 0.8, 0.6, 1.5, 0, 3.8, 0, 8); d.turn(W, [[0.4, 0], [1.7, 0.4], [1.7, 0.6], [0.3, 0.6]], 0, 4.8, 0, 14); d.turn(W, [[0.55, 0], [0.42, 0.9], [0.32, 1.3], [0.42, 1.7], [0.16, 2], [0.22, 2.25], [0.02, 2.5]], 0, 5.4, 0, 8); if (fine) for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * 6.2832; d.turn(W, [[0.5, 0], [0.4, 0.9], [0.45, 1.3], [0.1, 1.7]], Math.cos(a) * 4.2, 0.9, Math.sin(a) * 4.2, 8); } }

/* Air India building: white slab on the sea front, a red sign on its top */
function airIndia(k, fine) { const d = draw(k, fine), W = '#e8e6df'; d.block('#cfcbc0', 72, 8, 62, 0, 0, 0); d.block(fine ? '#5f6d76' : '#a5a9a8', 58, 88, 19, 0, 8, -6); d.block(W, 1.6, 96, 21, -29.6, 0, -6); d.block(W, 1.6, 96, 21, 29.6, 0, -6); if (fine) for (const [z, s] of [[-6 + 9.7, 1], [-6 - 9.7, -1]]) { for (let j = 0; j <= 23; j++) d.box(W, 58, 1.5, 0.8, 0, 8 + j * 3.75, z); for (let i = 1; i < 16; i++) d.box(W, 0.5, 86, 0.9, -29 + i * 3.63, 8, z + s * 0.1); } d.block(W, 40, 7, 14, 0, 96, -6); for (const s of [1, -1]) d.box('#c8202a', 20, 4.4, 0.3, 0, 97.4, -6 + s * 7.2, 'glow'); }

export default [
  { name: 'Gateway of India', x: 1586.6, z: 6811.6, yaw: 37.6 * D, clear: [[1561, 6820, 1574, 6834, 1612, 6805, 1599, 6789, 1572, 6808]], far: 800, make: gateway },
  { name: 'Taj Mahal Palace', x: 1457.5, z: 6852, yaw: 66.2 * D, clear: [[1374, 6846, 1362, 6875, 1436, 6907, 1493, 6770, 1429, 6729, 1420, 6745, 1429, 6749, 1406, 6801, 1440, 6816, 1421, 6864]], far: 1100, make: taj },
  { name: 'Chhatrapati Shivaji Maharaj Terminus', x: 1737.5, z: 4823.5, yaw: -82 * D, clear: [[1726, 4766, 1741, 4881, 1857, 4869, 1842, 4755]], far: 1100, make: csmt },
  { name: 'Municipal Corporation Building', x: 1576, z: 4766, yaw: 31 * D, clear: [[1531, 4708, 1502, 4747, 1560, 4788, 1582, 4781, 1598, 4767, 1590, 4692, 1549, 4695, 1550, 4716]], far: 900, make: bmc },
  { name: 'Haji Ali Dargah', x: -1107, z: 66, yaw: 0, clear: [[-1160, 30, -1165, 125, -1080, 135, -1078, 30]], far: 800, make: hajiAli },
  { name: 'Antilia', x: -1042.7, z: 1706.9, yaw: 62 * D - Math.PI / 2, clear: [[-1072, 1688, -1085, 1721, -1041, 1746, -1026, 1740, -1001, 1691, -1047, 1666]], far: 1200, make: antilia },
  { name: 'Bombay Stock Exchange', x: 1455.9, z: 5933.1, yaw: 25 * D, clear: [[1405, 5944, 1416, 5979, 1479, 5952, 1500, 5938, 1503, 5896, 1438, 5897, 1436, 5925]], far: 1100, make: bse },
  { name: 'Chhatrapati Shivaji Maharaj Vastu Sangrahalaya', x: 1386.6, z: 6266.3, yaw: -39 * D, clear: [[1361, 6230, 1345, 6251, 1376, 6293, 1411, 6304, 1427, 6284, 1390, 6237]], far: 900, make: museum },
  { name: 'Siddhivinayak Mandir', x: 1150, z: -3695, yaw: 0, clear: [[1130, -3699, 1147, -3713, 1163, -3706, 1176, -3691, 1166, -3682, 1150, -3680]], far: 700, make: siddhivinayak },
  { name: 'Asiatic Society Town Hall', x: 1751.6, z: 5719.3, yaw: -98 * D, clear: [[1738, 5670, 1723, 5762, 1767, 5768, 1782, 5676]], far: 800, make: asiatic },
  { name: 'Wankhede Stadium', x: 657, z: 4935, yaw: 0, clear: [[600, 4846, 566, 4885, 568, 4975, 577, 5010, 663, 5045, 745, 5010, 757, 4978, 735, 4860, 672, 4830, 642, 4830]], far: 1300, make: wankhede },
  { name: 'Rajabai Clock Tower', x: 1110, z: 5959.5, yaw: 0, clear: [[1102, 5951, 1102, 5968, 1118, 5968, 1118, 5951]], far: 900, make: rajabai },
  { name: 'Flora Fountain', x: 1264.5, z: 5646.5, yaw: 0, clear: [], far: 300, make: flora },
  { name: 'Air India Building', x: 275, z: 6053, yaw: -86 * D, clear: [[241, 6022, 231, 6068, 235, 6097, 313, 6093, 321, 6040, 262, 6005]], far: 1100, make: airIndia },
];
