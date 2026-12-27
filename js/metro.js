/* The plan of the whole town: which blocks are built up, where the river, the big park and the lake lie, and which streets cross the
   water. Pure arithmetic with fixed seeds, so every device gets exactly the same town. The old town round Lodestar Tower (blocks within
   1.45 km of it) keeps its layout; city.js adds the rest around it. */
import { noise, rng, smooth } from './util.js';

export const P = 110, MID = { x: 0, z: -1400, r: 3400 }; // block pitch; middle and size of the town
export const coast = x => 1180 + (noise(x * 0.0013 + 40, 3) - 0.5) * 420 + (noise(x * 0.007, 8) - 0.5) * 40;

/* ---------- water inside the town ---------- */
export const BED = -12, RIVER = 72, NORTH = -4950; // depth of the bed, half the river's width, where it begins
export const riverX = z => 1870 + 190 * Math.sin(z / 760);
const LAKE = { x: 110, z: -2035, a: 135, b: 175 };
/* Metres to the nearest water inland; negative in the water. */
export function shore(x, z) {
  let s = 1e9; if (x > 1500 && x < 2300 && z > NORTH) s = Math.abs(x - riverX(z)) * 0.975 - RIVER;
  const n = Math.hypot(x - riverX(NORTH), z - NORTH); if (n < 700) s = Math.min(s, n - 330 - 60 * (noise(x * 0.01, z * 0.01) - 0.5));
  if (Math.abs(x - LAKE.x) < 300 && Math.abs(z - LAKE.z) < 340) { const q = Math.hypot((x - LAKE.x) / LAKE.a, (z - LAKE.z) / LAKE.b); s = Math.min(s, (q - 1) * LAKE.a + 34 * (noise(x * 0.016 + 3, z * 0.016) - 0.5)); }
  return s;
}

/* ---------- blocks ---------- */
const edge = (x, z) => { const a = Math.atan2(x - MID.x, z - MID.z); return MID.r * (1 + 0.09 * (noise(Math.cos(a) * 2.1 + 9, Math.sin(a) * 2.1 + 9) - 0.5)) - Math.hypot(x - MID.x, z - MID.z); };
const HALF = 64, N = HALF * 2, LOT = 0, LAWN = 128, BIG = 191, PARK = 255;
export const KIND = { LOT, LAWN, BIG, PARK };
export const plan = new Uint8Array(N * N * 4); // red: kind of ground, green: belongs to the town. Also the picture the ground shader reads
export const PLAN = N;
const at = (i, j) => (j + HALF) * N + i + HALF;
export const town = (i, j) => Math.abs(i) < HALF && Math.abs(j) < HALF && plan[at(i, j) * 4 + 1] > 0;
export const kindOf = (i, j) => plan[at(i, j) * 4];
export const setKind = (i, j, k) => { plan[at(i, j) * 4] = k; };
export const old = (i, j) => { const x = i * P, z = j * P; return Math.abs(i) <= 13 && Math.abs(j) <= 13 && Math.hypot(x, z) <= 1450; };
for (let j = -HALF; j < HALF; j++) for (let i = -HALF; i < HALF; i++) if (old(i, j) || edge(i * P, j * P) > 0) plan[at(i, j) * 4 + 1] = 255;
const big = (i, j) => i >= -1 && i <= 3 && j >= -21 && j <= -16;
export const wild = (x, z) => shore(x, z) < 26;
/* Is this block wet, or right at the water? */
export const banks = (i, j) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (shore(i * P + a * 47, j * P + b * 47) < 12) return true; return false; };

/* What stands on a block outside the old town. */
const HUBS = [[-1750, -2350, 430, 1], [900, -3250, 340, 0.9], [-900, -3900, 260, 0.55], [2700, -1700, 300, 0.7], [-2350, -350, 280, 0.5]];
export function quarter(i, j) {
  const x = i * P, z = j * P, r = rng(((i + 200) * 1009 + (j + 200)) * 7919 + 5), e = edge(x, z);
  if (big(i, j)) return { r, kind: BIG, use: 'big' }; if (banks(i, j)) return { r, kind: PARK, use: 'bank' };
  let tall = 0; for (const [a, b, s, k] of HUBS) tall += k * Math.exp(-((x - a) ** 2 + (z - b) ** 2) / s ** 2);
  const q = r(); if (q < 0.06 && tall < 0.5) return { r, kind: PARK, use: 'park' };
  if (x < -2250 && z > -150 && tall < 0.35 || x > 2150 && z > -900 && tall < 0.2) return { r, kind: LOT, use: 'yard', tall };
  if (tall < 0.12 && e < 420 + 700 * noise(x * 0.0016 + 3, z * 0.0016 + 7)) return { r, kind: LAWN, use: 'homes', tall };
  return { r, kind: LOT, use: 'blocks', tall };
}

/* ---------- streets ---------- */
export const crosses = j => j % 2 === 0 && j < 9 && j > -42; // streets running east and west that have a bridge; j as in z = (j + 0.5) * P
const bigRoad = (x, z) => { const i = Math.round(x / P), j = Math.round(z / P), a = x / P - i, b = z / P - j; return Math.abs(a) > Math.abs(b) ? big(i, j) && big(i + Math.sign(a), j) : big(i, j) && big(i, j + Math.sign(b)); };
/* Is there a street with both its pavements here? */
export function street(x, z, sea = 45) {
  const i = Math.floor(x / P), j = Math.floor(z / P); if (!town(i, j) || !town(i + 1, j) || !town(i, j + 1) || !town(i + 1, j + 1)) return false;
  return z < coast(x) - sea && shore(x, z) > 16 && !bigRoad(x, z);
}
export const bridged = (x, z) => { const j = Math.round(z / P - 0.5); return Math.abs(z - (j + 0.5) * P) < 9 && crosses(j) && x > 1500 && x < 2300 && Math.abs(x - riverX((j + 0.5) * P)) < 96; };
