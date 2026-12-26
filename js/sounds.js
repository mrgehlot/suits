/* Original sounds, built from physical ingredients instead of beeps: struck-metal resonances, filtered turbulence,
   sub-bass pressure and falling grit. Every sound is made of layers, and rendered once while the game loads. */
export const SR = 44100;
const TAU = Math.PI * 2, R = Math.random, rnd = (a, b) => a + (b - a) * R(), mix = (a, b, t) => a + (b - a) * t, clip = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const buf = sec => new Float32Array(Math.ceil(sec * SR));
const env = (t, a, d) => t < 0 ? 0 : t < a ? t / a : Math.exp(-(t - a) / d);

/* Two-pole low-pass whose cutoff can move; f(t) in Hz. Twice in a row for a steep, smooth top end. */
function low(x, f, passes = 1, q = 0.6) {
  for (let p = 0; p < passes; p++) { let a = 0, b = 0, g = 0, k = 1 / q, d = 1;
    for (let i = 0; i < x.length; i++) { if (!(i & 31)) { g = Math.tan(Math.PI * Math.min(0.45, (typeof f === 'function' ? f(i / SR) : f) / SR)); d = 1 / (1 + g * (g + k)); } const h = (x[i] - (g + k) * a - b) * d, v = g * h + a; a = g * h + v; const l = g * v + b; b = g * v + l; x[i] = l; } }
  return x;
}
function high(x, f) { let y = 0; const k = 1 - Math.exp(-TAU * f / SR); for (let i = 0; i < x.length; i++) { y += (x[i] - y) * k; x[i] -= y; } return x; }
const noise = sec => { const b = buf(sec); for (let i = 0; i < b.length; i++) b[i] = R() * 2 - 1; return b; };
const shape = (x, f) => { for (let i = 0; i < x.length; i++) x[i] *= f(i / SR); return x; };
const drive = (x, g) => { for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g); return x; };
const add = (out, x, g = 1, at = 0) => { const o = Math.round(at * SR); for (let i = 0; i < x.length && i + o < out.length; i++) out[i + o] += x[i] * g; return out; };
const norm = (x, p = 0.9) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < x.length; i++) x[i] *= p / m; return x; };
const fade = (x, sec = 0.03) => { const n = sec * SR; for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; };

/* Pressure wave: a falling sub with a soft attack, thickened so small speakers still hear it. */
const sub = (sec, f0, f1, d) => { const b = buf(sec); let p = 0; for (let i = 0; i < b.length; i++) { const t = i / SR; p += TAU * (f1 + (f0 - f1) * Math.exp(-t * 14)) / SR; b[i] = Math.sin(p) * env(t, 0.004, d); } return drive(b, 2.2); };
/* Struck armour: many uneven resonances, the high ones dying first. */
const metal = (sec, base, d, n = 14, bright = 0.5) => {
  const b = buf(sec); for (let k = 0; k < n; k++) { const r = Math.pow(k + 1, 1.22) * rnd(0.93, 1.07), f = base * r; if (f > 3800) break; const a = Math.pow(bright, k * 0.42) * rnd(0.5, 1), dd = d / (1 + r * 0.34), w = TAU * f / SR, ph = R() * TAU, w2 = w * rnd(1.002, 1.008); for (let i = 0, m = Math.min(b.length, dd * 7 * SR); i < m; i++) b[i] += a * (Math.sin(w * i + ph) + 0.6 * Math.sin(w2 * i)) * Math.exp(-i / SR / dd) * Math.min(1, i / 60); }
  return norm(b);
};
/* Grit and concrete: a scatter of tiny dull knocks, thinning out. */
const grit = (sec, count, lo, hi) => { const b = buf(sec); for (let k = 0; k < count; k++) { const at = Math.pow(R(), 2.2) * (sec - 0.08), f = rnd(lo, hi), a = rnd(0.15, 1) * (1 - at / sec), d = rnd(0.004, 0.02), o = at * SR | 0; for (let i = 0, m = d * 6 * SR; i < m && o + i < b.length; i++) b[o + i] += a * Math.sin(TAU * f * i / SR) * Math.exp(-i / SR / d) * Math.min(1, i / 40); } return norm(b); };
/* Turbulence: noise whose loudness churns the way hot gas does. */
const churn = (sec, rate, depth) => { const n = noise(sec), m = low(noise(sec), rate, 1); norm(m, 1); return shape(n, t => 1 + depth * m[Math.min(m.length - 1, t * SR | 0)]); };
/* Actuator settling: a small motor and fluid, gliding down and stopping gently. */
const servo = (sec, f0, f1) => { const b = buf(sec), h = low(noise(sec), 900, 2); let p = 0; for (let i = 0; i < b.length; i++) { const t = i / sec / SR, f = mix(f0, f1, t * t * (3 - 2 * t)); p += TAU * f / SR; b[i] = (Math.sin(p) + 0.45 * Math.sin(p * 2.01) + 0.2 * Math.sin(p * 3.02) + h[i] * 1.2) * Math.sin(Math.PI * Math.pow(t, 0.6)) ** 1.5; } return low(norm(b), 1300); };

const wide = (f, ...a) => [f(...a), f(...a)]; // two different takes make a wide stereo sound
const layer = (sec, L) => { const o = [buf(sec), buf(sec)]; for (const [x, g = 1, at = 0, pan = 0] of L) { const st = Array.isArray(x); add(o[0], st ? x[0] : x, g * Math.min(1, 1 - pan), at); add(o[1], st ? x[1] : x, g * Math.min(1, 1 + pan), at); } return o; };
const done = (o, peak = 0.9) => { let m = 0; for (const c of o) for (const v of c) m = Math.max(m, Math.abs(v)); for (const c of o) { for (let i = 0; i < c.length; i++) c[i] *= peak / (m || 1); fade(c); } return o; };
const loop = (sec, f) => { const x = 0.8, a = f(sec + x), n = sec * SR | 0, k = x * SR | 0; return a.map(c => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / k; o[i] = i < k ? c[i] * Math.sqrt(t) + c[n + i] * Math.sqrt(1 - t) : c[i]; } return norm(o, 0.8); }); };

const gas = (sec, f, d, sat = 1.6) => wide(() => drive(low(norm(churn(sec, 26, 0.8)), f, 2, 0.7), sat)).map(c => shape(c, d));

const body = o => o.map(c => high(c, 170)); // leaves the deep end to the sub layer, so the two do not blur

export const RECIPES = {
  /* steady layers, each in its own part of the spectrum, faded by thrust and speed */
  rumble: () => loop(7, s => wide(() => { const c = low(churn(s, 9, 0.7), 170, 2, 0.8); return drive(norm(c), 1.8); })),
  roar: () => loop(6, s => wide(() => { const c = high(low(churn(s, 32, 0.9), 1000, 2, 0.6), 190); return low(drive(norm(c), 2.4), 2200); })),
  air: () => loop(9, s => wide(() => { const g = norm(low(noise(s), 0.5, 1), 1); return high(low(noise(s), t => 900 + 520 * g[Math.min(g.length - 1, t * SR | 0)], 2, 0.9), 260); })),
  city: () => loop(11, s => wide(() => { const c = low(churn(s, 0.8, 0.6), 240, 2); add(c, shape(low(noise(s), 520, 2), t => 0.3 * Math.max(0, Math.sin(t * 0.7 + 1)) ** 4)); return c; })),
  beam: () => loop(4, s => wide(() => { const b = low(churn(s, 40, 0.9), 700, 2), n = b.length; norm(b, 0.6); for (let i = 0; i < n; i++) { const t = i / SR, w = 0.75 + 0.25 * Math.sin(TAU * 17 * t); b[i] += w * (0.6 * Math.sin(TAU * 55 * t) + 0.7 * Math.sin(TAU * 110.4 * t) + 0.55 * Math.sin(TAU * 220.7 * t) + 0.3 * Math.sin(TAU * 331 * t) + 0.16 * Math.sin(TAU * 552 * t)); } return low(drive(b, 1.5), 2400); })),

  /* take-off: the turbines draw breath, the boots ignite, then the blast rolls away across the deck */
  ignite: () => done(layer(2.8, [
    [sub(1.4, 104, 38, 0.3), 0.5], [gas(0.25, 3400, t => env(t, 0.002, 0.04)), 0.9], [body(gas(2.8, t => 420 + 2600 * Math.exp(-t * 2.4), t => env(t, 0.05, 0.6), 2.2)), 1.5],
    [wide(() => shape(low(norm(churn(2.8, 6, 1)), 170, 2), t => env(t, 0.12, 0.8))), 0.9], [metal(0.9, 168, 0.24, 14, 0.62), 0.34, 0.012], [wide(() => low(grit(1.6, 90, 400, 2600), 3400)), 0.3, 0.08]])),
  /* an in-flight burst: the same fire without the ground */
  boost: () => done(layer(2.0, [[sub(0.8, 88, 42, 0.18), 0.5], [body(gas(2.0, t => 480 + 2300 * Math.exp(-t * 4) * Math.min(1, t * 14), t => env(t, 0.06, 0.42), 2)), 1.4], [wide(() => shape(low(norm(churn(2, 5, 1)), 190, 2), t => env(t, 0.08, 0.5))), 0.7]])),

  /* waking the palms: dry electric snaps, then the gas catches with a soft thump */
  spark: () => done([0, 1].map(() => { const b = buf(0.34); let at = 0; for (let k = 0; k < 15; k++) { at += rnd(0.003, 0.034); const o = at * SR | 0, d = rnd(0.0007, 0.0035), a = rnd(0.25, 1) * Math.exp(-at * 7), w = TAU * rnd(900, 2600) / SR; for (let i = 0, m = d * 7 * SR; i < m && o + i < b.length; i++) b[o + i] += a * ((R() * 2 - 1) * 0.8 + Math.sin(w * i) * 0.6) * Math.exp(-i / SR / d); } return drive(low(b, 4200, 1), 1.8); }), 0.7),
  catch: () => done(layer(1.1, [[sub(0.6, 132, 52, 0.1), 0.6], [body(gas(1.1, t => 420 + 2500 * Math.exp(-t * 8), t => env(t, 0.03, 0.2), 2)), 1.3], [metal(0.4, 260, 0.06, 8, 0.45), 0.16]])),
  gear: () => done(layer(0.95, [[servo(0.5, 190, 300), 0.5, 0, -0.3], [servo(0.45, 230, 170), 0.42, 0.34, 0.3], [metal(0.25, 340, 0.035, 8, 0.45), 0.26, 0.3], [metal(0.25, 290, 0.04, 8, 0.45), 0.3, 0.62]]), 0.6),
  /* engines cut in the air: the fire chokes and the turbines run down */
  cut: () => done(layer(1.2, [[gas(0.7, t => 260 + 2300 * Math.exp(-t * 11), t => env(t, 0.003, 0.09), 2.2), 1], [servo(1.1, 330, 60), 0.4], [metal(0.3, 230, 0.06, 9, 0.5), 0.3]]), 0.75),

  /* landing: boots strike, the mass arrives, the deck answers, then the legs settle */
  land: () => done(layer(1.7, [
    [sub(0.9, 96, 42, 0.12), 0.62], [shape(low(noise(0.12), 3600, 2), t => env(t, 0.0008, 0.01)), 1.5], [metal(1.0, rnd(150, 180), 0.24, 16, 0.66), 0.62, 0.003, -0.2], [metal(0.8, rnd(225, 270), 0.16, 14, 0.64), 0.45, rnd(0.022, 0.045), 0.25],
    [wide(() => shape(low(noise(0.6), t => 320 + 2000 * Math.exp(-t * 18), 2), t => env(t, 0.002, 0.1))), 1.7], [wide(() => low(grit(0.9, 70, 400, 2800), 3600)), 0.36, 0.02], [servo(0.5, rnd(300, 350), 150), 0.2, 0.2]])),
  slam: () => done(layer(3.2, [
    [sub(1.8, 110, 34, 0.32), 0.58], [shape(low(noise(0.2), 4000, 2), t => env(t, 0.001, 0.016)), 1.9], [metal(1.6, 112, 0.42, 20, 0.7), 0.75, 0.002, -0.2], [metal(1.3, 196, 0.3, 16, 0.66), 0.5, 0.03, 0.25],
    [wide(() => shape(low(noise(2), t => 260 + 2800 * Math.exp(-t * 7), 2), t => env(t, 0.002, 0.28))), 2.2], [wide(() => low(grit(2.6, 260, 320, 3000), 3800)), 0.62, 0.05], [servo(0.7, 230, 90), 0.12, 0.42]])),
  step: () => done(layer(0.55, [[sub(0.35, 105, 58, 0.04), 0.6], [metal(0.4, rnd(210, 270), 0.07, 13, 0.62), 0.5], [shape(low(noise(0.12), 2200, 2), t => env(t, 0.001, 0.014)), 1.3], [wide(() => low(grit(0.25, 14, 500, 2400), 3000)), 0.2, 0.02], [servo(0.24, rnd(240, 320), rnd(160, 210)), 0.09, 0.12]])),
  settle: () => done(layer(0.6, [[servo(0.55, 210, 330), 0.5], [metal(0.2, 320, 0.03, 6, 0.4), 0.2, 0.44]]), 0.6),

  blast: () => done(layer(0.9, [[sub(0.45, 230, 64, 0.08), 0.8], [gas(0.7, t => 420 + 3800 * Math.exp(-t * 14), t => env(t, 0.002, 0.1), 2.4), 1.0], [shape(low(noise(0.06), 2600, 2), t => env(t, 0.0006, 0.006)), 1.0], [metal(0.4, 240, 0.07, 7, 0.45), 0.13]])),
  enemy: () => done(layer(0.6, [[sub(0.3, 320, 110, 0.06), 0.8], [gas(0.5, t => 300 + 1500 * Math.exp(-t * 14), t => env(t, 0.002, 0.08)), 0.8]])),
  missile: () => done(layer(2.2, [[metal(0.3, 210, 0.05, 8, 0.4), 0.35], [sub(0.4, 120, 50, 0.08), 0.8], [gas(2.2, t => 400 + 2400 * Math.exp(-((t - 0.22) ** 2) * 9), t => env(t - 0.05, 0.16, 0.45)), 1.1]])),
  boom: () => done(layer(4.2, [[sub(2.4, 84, 30, 0.45), 0.5], [body(gas(4.2, t => 240 + 3400 * Math.exp(-t * 3.6), t => env(t, 0.003, 0.7), 2.6)), 1.9], [wide(() => shape(low(norm(churn(4.2, 3, 1)), 140, 2), t => env(t, 0.2, 1.1))), 1.0], [wide(() => low(grit(3.4, 200, 300, 2800), 3400)), 0.45, 0.25]])),
  hit: () => done(layer(0.9, [[sub(0.4, 130, 48, 0.09), 1.0], [metal(0.9, rnd(170, 230), 0.2, 14, 0.6), 0.6], [shape(low(noise(0.15), 1700, 2), t => env(t, 0.001, 0.025)), 1.2]])),
  plate: () => done(layer(0.35, [[metal(0.3, rnd(280, 420), 0.045, 9, 0.55), 0.7], [sub(0.15, 150, 80, 0.025), 0.5], [servo(0.12, 380, 420), 0.12]]), 0.7),
};
const TAKES = { spark: 4, land: 3, step: 5, blast: 4, plate: 4, hit: 3, boom: 2, enemy: 2 };

/* Echo of a place: a few distinct early reflections, then a tail that darkens as it fades. */
export function space(sec, early, dark) {
  return [0, 1].map(() => { const x = shape(low(noise(sec), t => dark * Math.exp(-t * 2.2 / sec) + 160, 2), t => Math.min(1, t * 30) * Math.exp(-t * 5.2 / sec)); norm(x, 0.5); for (const [t, g] of early) { const o = (t * rnd(0.94, 1.06)) * SR | 0, p = low(noise(0.012), 1500, 1); for (let i = 0; i < p.length && o + i < x.length; i++) x[o + i] += p[i] * g; } let e = 0; for (const v of x) e += v * v; e = Math.sqrt(e); for (let i = 0; i < x.length; i++) x[i] /= e; return x; });
}
/* Only used when a recording in snd/ cannot be loaded. */
export function* render(k) { if (RECIPES[k]) for (let i = 0; i < (TAKES[k] || 1); i++) yield RECIPES[k](); }
