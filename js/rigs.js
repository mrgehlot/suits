import * as THREE from 'three';
import { skin, sheetMetal, blade } from './armour.js';

/* Suit designs, modelled from the design sheets. Heights in comments and `h()` are metres above the sole.
   Each joint has its own axes: y up along the limb, angles 0 outwards, 90 front, 180 inwards, -90 back. */
const mirrorA = pts => pts.map(([a, y]) => [180 - a, y]);
const at = (h, pts) => pts.map(([a, y]) => [a, y - h]);
const rows = (h, r) => skin(r.map(v => [v[0] - h, ...v.slice(1)]));

export const RIG = { nightshade: { hipY: 1.13, hipDrop: 0.05, hipX: 0.11, thigh: 0.5, shin: 0.445, chest: 0.14, shX: 0.256, shY: 0.291, shZ: -0.04, upper: 0.3, fore: 0.25, neck: 0.36, head: 0.071, splay: 0.07, arm: 0.12, headMove: 0.8, hand: 1.12, sole: 0.14, port: [0.028, 0.032, 0.026], ballZ: 0.12, heelZ: -0.03, metal: 1 } };

/* The one drawn suit left. The boss Goshawk (rival.js) wears it; the suits you can pick are Blender models (blend.js).
   Its outlines and surface come from a design sheet. */
const LIMBS = ['cap', 'sh', 'el', 'hp', 'kn', 'an'];
const fromSheet = (k, sq = {}, slim = {}) => { // the whole body as smooth shells, measured from the sheet
  const { J, body, sheet, pair } = k, A = {}, S = n => A[n] = skin(sheet.rows[n].map(([y, w, f, b, ...r]) => { const q = slim[n] ?? 1; return [y, w * q, f * q, b * q, ...r, sq[n] ?? 2.3]; })), o = { mat: 'skin', nu: 88, dy: 0.0055 };
  for (const n of ['hips', 'chest', 'head']) body(J[n], S(n), { ...o, nu: n === 'head' ? 120 : 190 });
  for (const n of LIMBS) { S(n); pair((side, c) => body(J[n + c], A[n], { ...o, side })); }
  body(J.neck, skin([[-0.04, 0.062, 0.058, 0.062], [0.03, 0.056, 0.052, 0.056], [0.13, 0.052, 0.05, 0.052, 0, 0.012]]), { ribs: [[-0.03, 0.12, 8, 0.005]] });
  return A;
};
/* Plates traced on the sheet: corners are picture coordinates on the front, back or side view of the character's left half. */
const tracer = (k, A) => {
  const { sheet: s } = k, inv = (n, view, u, v) => { // picture -> [height, sideways or backwards] in joint space
    if (view === 'back') u = s.cx + s.bx - u; const [ox, oy, ex, ey, L] = s[view === 'side' ? 'side' : 'front'][n], dx = ex - ox, dy = ey - oy, l = Math.hypot(dx, dy), t = ((u - ox) * dx + (v - oy) * dy) / l / l; return [-t * L, ((u - ox) * dy - (v - oy) * dx) / l / s.s]; };
  const onto = (n, view, pts) => pts.map(([u, v]) => { const [y, d] = inv(n, view, u, v), S = A[n]; let lo, hi, f; if (view === 'side') { lo = -90; hi = 90; f = a => S.at(a, y).z + d; } else { const g = view === 'back' ? -1 : 1; lo = 176; hi = 4; f = a => S.at(a * g, y).x - d; }
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; f(m) < 0 ? lo = m : hi = m; } const a = (lo + hi) / 2; return [view === 'back' ? -a : a, y]; });
  const half = (n, view, pts) => { const p = onto(n, view, pts), c = view === 'back' ? -90 : 90; return [...p, ...p.slice().reverse().map(([a, y]) => [2 * c - a, y])]; };
  return { inv, spot: (n, view, u, v) => onto(n, view, [[u, v]])[0], both: (n, view, pts, o = {}) => k.both(k.J[n], o.mat || 'shell', A[n], onto(n, view, pts), o), mid: (n, view, pts, o = {}) => k.plate(k.J[n], o.mat || 'shell', A[n], half(n, view, pts), o), limb: (n, c, side, view, pts, o) => k.plate(k.J[n + c], o.mat || 'shell', A[n], onto(n, view, pts), { ...o, side }) };
};
/* Plates that every suit shares: the same body, so the same joints and the same fit. */
const O = { t: 0.011, b: 0.005, crown: 0.012, cw: 0.05, lift: 0.001, dx: 0.009 }, B = { ...O, t: 0.008, crown: 0.006, cw: 0.025 };
const torso = T => {
  T.both('chest', 'front', [[306, 300], [340, 274], [392, 285], [399, 320], [398, 344], [360, 362], [318, 358], [306, 345]], { ...O, crown: 0.02 });
  T.both('chest', 'front', [[308, 366], [320, 364], [362, 371], [398, 352], [398, 394], [384, 430], [373, 436], [352, 410], [330, 396], [308, 390]], O);
  T.mid('chest', 'front', [[300, 394], [325, 400], [346, 418], [325, 441], [300, 442]], B); T.mid('chest', 'front', [[300, 446], [327, 446], [352, 422], [356, 433], [344, 455], [325, 474], [300, 475]], B);
  T.mid('chest', 'front', [[300, 479], [327, 479], [346, 459], [343, 490], [325, 508], [300, 510]], B); T.mid('chest', 'front', [[300, 514], [327, 512], [343, 495], [341, 515], [330, 530], [300, 530]], B);
  T.mid('hips', 'front', [[300, 553], [328, 552], [346, 562], [340, 590], [322, 622], [300, 626]], O); T.both('hips', 'front', [[380, 500], [391, 500], [394, 530], [378, 546], [348, 560], [334, 547], [360, 522]], O);
  T.both('chest', 'front', [[346, 240], [353, 237], [389, 256], [384, 268], [362, 262]], { ...B, t: 0.014 });
  // back: shoulder blades, spine, rib and hip plates
  T.both('chest', 'back', [[1234, 291], [1186, 272], [1181, 318], [1221, 344], [1244, 327]], { ...O, crown: 0.02 }); T.both('chest', 'back', [[1194, 263], [1222, 244], [1250, 243], [1257, 262], [1236, 286], [1204, 272]], O);
  T.both('chest', 'back', [[1182, 350], [1221, 362], [1212, 384], [1182, 372]], B); T.both('chest', 'back', [[1206, 405], [1216, 389], [1239, 412], [1222, 430], [1212, 425]], B);
  for (const p of [[[1277, 266], [1263, 266], [1261, 318], [1270, 336], [1277, 336]], [[1277, 396], [1258, 396], [1265, 426], [1277, 426]], [[1277, 431], [1263, 431], [1267, 452], [1277, 452]], [[1277, 458], [1262, 458], [1267, 479], [1277, 479]], [[1277, 484], [1264, 484], [1267, 505], [1277, 505]]]) T.mid('chest', 'back', p, B);
  T.mid('hips', 'back', [[1277, 551], [1257, 551], [1222, 521], [1192, 545], [1191, 590], [1215, 615], [1250, 626], [1277, 627]], { ...O, crown: 0.009, cw: 0.05 });
};
const limbs = (T, side, n) => {
  const L = (j, v, p, o = O) => T.limb(j, n, side, v, p, o);
  L('hp', 'front', [[388, 576], [400, 592], [402, 660], [397, 733], [366, 733], [346, 690], [341, 640], [362, 592]]); L('hp', 'back', [[1200, 640], [1238, 655], [1240, 700], [1228, 730], [1192, 726], [1186, 690]]);
  L('kn', 'front', [[364, 768], [396, 766], [408, 776], [411, 810], [403, 843], [382, 846], [360, 820], [354, 792]], { ...O, t: 0.02, crown: 0.012 });
  L('kn', 'front', [[383, 861], [407, 857], [414, 900], [418, 960], [424, 1000], [373, 1000], [384, 945], [380, 890]]); L('kn', 'back', [[1168, 850], [1210, 850], [1222, 880], [1206, 896], [1168, 896], [1156, 880]]);
  L('sh', 'front', [[411, 362], [440, 356], [461, 372], [467, 400], [450, 424], [420, 412]], B); L('sh', 'back', [[1130, 344], [1158, 352], [1150, 384], [1124, 380]], B); L('el', 'back', [[1108, 426], [1136, 430], [1130, 468], [1110, 478], [1100, 462]], { ...B, t: 0.012 });
  return L;
};
/* ---- The metal body ---- */
const S7 = [-1, -0.88, -0.74, -0.57, -0.38, -0.19, 0, 0.19, 0.38, 0.57, 0.74, 0.88, 1];
const metal = k => {
  const A = fromSheet(k, { an: 2.8, el: 2.6, kn: 2.8, hp: 2.6, cap: 2.6 }, { cap: 0.6 }), T = tracer(k, A), { J } = k;
  const at = (n, u, v, w) => { const [y, x] = T.inv(n, 'front', u, v); return [x, y, -T.inv(n, 'side', w, v)[1]]; };
  /* Shoulder plate. Each row steps outwards: [ridge u, ridge v, edge u, edge v, front w, back w] in picture coordinates. */
  const pauldron = (n, side, rows, t = 0.012, { mat = 'shell', p: bow = 1.9 } = {}) => k.raw(J['cap' + n], mat, sheetMetal(rows.map(([ru, rv, eu, ev, f, b]) => S7.map(s => { const q = Math.pow(Math.abs(s), bow), p = at('cap', ru + (eu - ru) * q, rv + (ev - rv) * q, (f + b) / 2 + (b - f) / 2 * s); return p; })), [-0.004, -t, 0], side, 22));
  /* Plate along the outside of the forearm. Rows go down the arm: [v, outer u, inner u, front w, back w]. */
  const bracer = (n, side, rows, t = 0.012, bow = 2.4) => k.raw(J['el' + n], 'shell', sheetMetal(rows.map(([v, o, i, f, b]) => S7.map(s => at('el', o + (i - o) * Math.pow(Math.abs(s), bow), v, (f + b) / 2 + (b - f) / 2 * s))), [-t, 0, 0], side, 22));
  torso(T);
  pairs(k, A, T);
  machinery(k, A, T);
  return { A, T, at, pauldron, bracer };
};
const pairs = (k, A, T) => k.pair((side, n) => {
  limbs(T, side, n);
  for (const q of [[[-89, -0.14], [-89, -0.112], [-40, -0.116], [0, -0.12], [40, -0.114], [89.5, -0.11], [89.5, -0.14]], [[91, -0.14], [91, -0.11], [140, -0.114], [180, -0.12], [220, -0.116], [269, -0.112], [269, -0.14]]]) k.plate(k.J['an' + n], 'second', A.an, q, { side, t: 0.007, b: 0.004, lift: 0.001 }); // sole
  k.hand(k.J['wr' + n], side, n, 'main', 'main');
});
/* The working parts every metal suit shares: hinges on the real bending axes, pistons beside the joints, screws in the plate
   corners, a hub over each ear, a machined knee cap and a rubber tread. All of it moves with the joint it sits on. */
const machinery = (k, A, T) => {
  const { J } = k, UP = new THREE.Vector3(0, 1, 0), cyl = (r0, r1, h, n = 12) => new THREE.CylinderGeometry(r0, r1, h, n).toNonIndexed();
  /* Stands a part on the body: `y` of the part points outwards, its middle `lift` above the skin. */
  const on = (j, mat, S, a, y, lift, side, geo) => { const p = S.at(a, y).clone(), n = S.normal(a, y).clone(); p.addScaledVector(n, lift); p.x *= side; n.x *= side; k.raw(j, mat, geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, n)).translate(p.x, p.y, p.z)); };
  const screw = (j, S, view, name, list, lift, side, r = 0.0034) => { for (const [u, v] of list) { const [a, y] = T.spot(name, view, u, v); on(j, 'under', S, a, y, lift - 0.0045, side, cyl(r * 1.5, r * 1.6, 0.01, 14)); on(j, 'metal', S, a, y, lift - 0.0035, side, cyl(r, r * 1.05, 0.01, 6)); } };
  const hinge = (j, S, side, r, out, inn = out) => { for (const [s, o] of [[1, out], [-1, inn]]) { const x = side * (S.at(s > 0 ? 0 : 180, 0).x + s * o); for (const [m, q, h] of [['under', 1.16, 0.02], ['metal', 1, 0.025], ['under', 0.76, 0.0265], ['metal', 0.56, 0.031], ['second', 0.24, 0.034]]) k.disc(j, m, r * q, h, x, 0, 0); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; k.disc(j, 'under', r * 0.07, 0.0275, x, Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88); } } };
  const piston = (j, p, q, r) => { const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), d = b.clone().sub(a), L = d.length(), Q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), put = (m, g, t) => { const c = a.clone().addScaledVector(d, t * L); k.raw(j, m, g.applyQuaternion(Q).translate(c.x, c.y, c.z)); };
    put('metal', cyl(r * 0.55, r * 0.55, L), 0.5); put('under', cyl(r, r, L * 0.56, 14), 0.3); put('metal', cyl(r * 1.18, r * 1.18, r * 0.7, 14), 0.58); put('metal', cyl(r * 1.18, r * 1.18, r * 0.7, 14), 0.04); put('metal', cyl(r * 0.9, r * 0.9, r * 1.3, 6), 0.98); };
  k.pair((side, n) => {
    // chest and hips: screws in the corners of the plates
    screw(J.chest, A.chest, 'front', 'chest', [[387, 296], [389, 338]], 0.019, side); screw(J.chest, A.chest, 'front', 'chest', [[389, 364], [383, 420], [352, 401]], 0.017, side); screw(J.hips, A.hips, 'front', 'hips', [[338, 562], [318, 612]], 0.017, side);
    screw(J.chest, A.chest, 'back', 'chest', [[1192, 283], [1190, 313], [1238, 322], [1246, 253], [1206, 265]], 0.018, side); screw(J.hips, A.hips, 'back', 'hips', [[1200, 552], [1226, 612]], 0.016, side);
    // helmet: a six-sided hub over the ear, and cooling slots in front of it
    { const [a, y] = T.spot('head', 'side', 803, 176); for (const [m, r, h, l] of [['under', 0.027, 0.008, 0.001], ['metal', 0.0235, 0.008, 0.0035], ['under', 0.0165, 0.008, 0.0045], ['second', 0.0115, 0.008, 0.0065]]) on(J.head, m, A.head, a, y, l, side, cyl(r * 0.93, r, h, 6)); }
    for (let i = 0; i < 3; i++) { const [a, y] = T.spot('head', 'side', 770 - i * 1.5, 214 + i * 6); on(J.head, 'under', A.head, a, y, 0.0002, side, new THREE.BoxGeometry(0.004, 0.003, 0.022 - i * 0.003)); }
    for (const [a, h] of [[28, 0.1], [-30, 0.1]]) { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); piston(J.neck, [side * 0.066 * c, -0.01, 0.063 * s], [side * 0.058 * c, h, 0.056 * s], 0.0058); } // neck struts
    hinge(J['el' + n], A.el, side, 0.023, 0.004); hinge(J['kn' + n], A.kn, side, 0.03, 0.002, 0); hinge(J['an' + n], A.an, side, 0.02, 0.004);
    const behind = (S, a, y, o) => { const p = S.at(a, y), q = S.normal(a, y); return [side * (p.x + q.x * o), y, p.z + q.z * o]; };
    piston(J['sh' + n], behind(A.sh, -62, -0.165, 0.002), behind(A.sh, -62, -0.245, 0.001), 0.0062); // upper arm
    for (const a of [-68, -112]) piston(J['kn' + n], behind(A.kn, a, -0.3, -0.001), behind(A.kn, a, -0.385, 0), 0.0062); // behind the ankle
    T.limb('kn', n, side, 'front', [[374, 779], [391, 777], [402, 788], [405, 811], [398, 833], [384, 835], [367, 816], [362, 795]], { mat: 'main', t: 0.009, b: 0.003, crown: 0.007, cw: 0.02, lift: 0.027, dx: 0.008 }); screw(J['kn' + n], A.kn, 'front', 'kn', [[373, 795], [396, 791]], 0.043, side, 0.003);
    screw(J['hp' + n], A.hp, 'front', 'hp', [[392, 604], [392, 722], [371, 722]], 0.017, side); screw(J['kn' + n], A.kn, 'front', 'kn', [[391, 876], [406, 874], [385, 984], [412, 984]], 0.016, side);
    // tread: bars across the sole that leave the two nozzles free
    const S = A.an, rim = (z, s) => { let b = 0; for (let a = -88; a <= 88; a += 2) { const p = S.at(s > 0 ? a : 180 - a, -0.134); if (Math.abs(p.z - z) < 0.009) b = s > 0 ? Math.max(b, p.x) : Math.min(b, p.x); } return b; };
    for (let z = -0.075; z < 0.215; z += 0.0165) { const o = rim(z, 1) - 0.011, i = rim(z, -1) + 0.011; if (o - i < 0.03) continue; let g = 0.003; for (const [c, r] of [[0.12, 0.0405], [-0.03, 0.0335]]) { const d = Math.abs(z - c); if (d < r) g = Math.max(g, Math.sqrt(r * r - d * d) + 0.004); }
      for (const [p, q] of [[g, o], [i, -g]]) if (q - p > 0.008) k.box(J['an' + n], 'under', q - p, 0.006, 0.0095, side * (p + q) / 2, -0.1405, z); }
  });
};
/* ---- NIGHTSHADE. Head plates are given in side-view picture coordinates. ---- */
const HZ = w => (790 - w) / 508, HY = v => (226 - v) / 508;
/* A plate over the head. Rows run front to back: [w, ridge v, edge v, half width]; a high `bow` makes the top flat with square sides. */
const cowl = (k, mat, rows, bow, t = 0.012) => k.raw(k.J.head, mat, sheetMetal(rows.map(([w, r, e, h]) => S7.map(s => [h * s, HY(r + (e - r) * Math.abs(s) ** bow), HZ(w)])), [0, -t, 0], 1, 22));
export function nightshade(k) {
  const { T, pauldron, bracer } = metal(k);
  for (const [a, b, c, d] of [[307, 178, 335, 157], [307, 192, 334, 171], [309, 205, 330, 187]]) T.both('head', 'front', [[a, b], [a + (c - a) * 0.45, b + (d - b) * 0.72], [c, d], [a + (c - a) * 0.6, b + (d - b) * 0.36]], { mat: 'glow', t: 0.003, b: 0.001, lift: 0.001, dx: 0.004 }); // three slits a side
  cowl(k, 'shell', [[712, 146, 149, 0.01], [738, 109, 118, 0.036], [776, 96, 108, 0.05], [812, 100, 116, 0.044], [836, 116, 124, 0.022], [848, 130, 131, 0.004]], 1.2, 0.01);
  for (const s of [-1, 1]) for (const [a, w, h] of [[0.42, 0.019, 0.05], [0.95, 0.022, 0.058], [1.5, 0.022, 0.05]]) // petals round the jaw
    k.raw(k.J.head, 'main', blade([[-w, 0], [w, 0], [w * 1.1, h * 0.4], [0, h], [-w * 1.1, h * 0.4]], 0.005, 0.003).rotateX(0.32).translate(0, -0.052, 0.088).rotateY(s * a).translate(0, 0, 0.022));
  k.pair((side, n) => {
    pauldron(n, side, [[414, 306, 410, 336, 802, 900], [446, 316, 440, 348, 804, 906], [464, 334, 458, 360, 814, 902], [476, 354, 470, 368, 834, 884], [479, 370, 478, 372, 852, 862]], 0.01);
    pauldron(n, side, [[396, 241, 394, 300, 784, 894], [425, 245, 422, 310, 784, 902], [450, 258, 444, 324, 790, 904], [468, 282, 461, 334, 802, 900], [479, 310, 474, 336, 824, 882], [484, 336, 483, 339, 848, 858]]);
    bracer(n, side, [[412, 497, 496, 880, 886], [430, 502, 487, 864, 900], [470, 508, 480, 838, 908], [520, 509, 479, 820, 904], [558, 507, 482, 814, 878], [574, 502, 494, 836, 850]]);
  });
}
