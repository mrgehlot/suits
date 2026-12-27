/* Mixer. The recordings are in snd/; here they are layered, pitched per suit, placed in a space and kept out of each other's way. */
import { SR, render, space } from './sounds.js';
let ac, out, engine, fxBus, send, deckG, cityG, L = {}, vol = 0.7, near = 1, body = { rate: 1, weight: 1 };
const bank = {}, last = {};
const toBuf = ch => { const b = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: SR }); ch.forEach((c, i) => b.copyToChannel(c, i)); return b; };
let halls;
/* The recordings in snd/ (made with ElevenLabs), with how many takes each has. A file that cannot be loaded is replaced
   by the sound of the same name built in sounds.js, if there is one, and otherwise stays silent. */
const FILES = { gear: 1, spark: 3, catch: 1, ignite: 1, cut: 1, slam: 1, settle: 1, land: 2, step: 4, boost: 1, blast: 3, enemy: 1, missile: 1, boom: 2, hit: 2, plate: 3, collapse: 1, rubble: 2, glass: 2, crash: 1, scream: 3, panic: 1, street: 1, siren: 1, beam_charge: 1, beam_end: 1, twin_charge: 1, twin: 1, sonic: 1, thunder: 3, rain: 1, chime: 1, latch: 1, click: 1, rumble: 1, roar: 1, air: 1, city: 1, beam: 1 };
const LOOPS = { rumble: 2.3, roar: 2.2, air: 1.3, city: 1.6, beam: 2, panic: 1.6, street: 1.6, siren: 1.4, twin: 2, rain: 1.5 }; // loudness that brings each loop level with the rest
const HIT = { blast: 1.5, boom: 1.4, boost: 1.4, catch: 1.5, enemy: 1.8, hit: 1.7, ignite: 1.35, missile: 1.8, slam: 1.35, step: 1.4, settle: 1.6 };
/* All recordings are in one file, sounds.dat: the length of the list, the list (name: [start, length]), then the sounds. */
let pack; const recording = async f => { const d = await (pack ||= fetch(new URL('../sounds.dat', import.meta.url)).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })), n = new DataView(d).getUint32(0, true), at = JSON.parse(new TextDecoder().decode(new Uint8Array(d, 4, n)))[f]; if (!at) throw new Error('missing'); return d.slice(4 + n + at[0], 4 + n + at[0] + at[1]); };
export const made = []; // names that fell back to built sounds
/* Runs during loading, on the browser's own decoding threads, so the page stays responsive. */
export async function prepare(tick) {
  if (typeof AudioBuffer === 'undefined') return; const O = window.OfflineAudioContext || window.webkitOfflineAudioContext, dec = O && new O(1, 1, SR), names = Object.entries(FILES).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => [k, n > 1 ? k + (i + 1) : k])); let n = 0;
  const late = new Promise((_, no) => setTimeout(() => no(new Error('too slow')), 12000)); late.catch(() => {});
  const one = async ([k, f]) => { try { const get = (async () => { const d = await recording(f); return new Promise((ok, no) => { dec.decodeAudioData(d, ok, no)?.catch?.(no); }); })(); get.catch(() => {}); const b = await Promise.race([get, late]); (bank[k] ||= []).push(b); } catch (e) { console.warn('Sound file', f, e?.message || e); } n++; };
  const all = names.map(one); while (n < names.length) { await Promise.race([Promise.all(all), new Promise(r => setTimeout(r, 120))]); await tick?.(n / names.length); }
  for (const k in FILES) if (!bank[k]) { made.push(k); for (const ch of render(k)) (bank[k] ||= []).push(toBuf(ch)); await tick?.(1); }
  halls = [toBuf(space(1.3, [[0.011, 0.9], [0.023, 0.7], [0.037, 0.5]], 2200)), toBuf(space(4.2, [[0.19, 0.5], [0.34, 0.42], [0.61, 0.3], [0.95, 0.2]], 1100))];
}
/* Echo buffers must have the same sample rate as the sound card is run at. */
const fit = (b, rate) => { if (b.sampleRate === rate) return b; const k = b.sampleRate / rate, n = Math.floor(b.length / k), o = new AudioBuffer({ length: n, numberOfChannels: b.numberOfChannels, sampleRate: rate }); for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c), y = o.getChannelData(c); for (let i = 0; i < n; i++) { const p = i * k, j = p | 0, q = x[j]; y[i] = (q + ((x[j + 1] ?? q) - q) * (p - j)) * k; } } return o; };
/* The game must go on without sound: `ac` is set only once everything is in place, and a failure is not tried again. */
let dead = false;
export function start() {
  if (ac) { ac.resume?.()?.catch?.(() => {}); return; }
  if (dead || !bank.rumble || !halls) return; const A = window.AudioContext || window.webkitAudioContext;
  try { try { ac = new A({ sampleRate: SR }); } catch { ac = new A(); } build(); } catch (e) { console.warn('No sound:', e); dead = true; try { ac?.close?.()?.catch?.(() => {}); } catch {} ac = out = null; L = {}; }
}
function build() {
  const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22; const lim = ac.createWaveShaper(), curve = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i - 1024) / 1024 * 2, m = Math.abs(x); curve[i] = Math.sign(x) * (m < 0.6 ? m : 0.6 + 0.36 * Math.tanh((m - 0.6) / 0.36)); } lim.curve = curve; lim.oversample = '2x'; const pre = gain(0.5, lim); comp.connect(pre); lim.connect(ac.destination); // peaks round off instead of clipping
  out = gain(vol, comp); engine = gain(1, out); fxBus = gain(1, out); send = ac.createGain();
  // two places: the hangar deck close by, and the open city whose towers answer late
  [deckG, cityG] = halls.map((b, i) => { const c = ac.createConvolver(); c.normalize = false; c.buffer = fit(b, ac.sampleRate); send.connect(c); const g = gain(i ? 0 : 0.5, out); c.connect(g); return g; });
  for (const [k, f] of [['rumble', 500], ['roar', 1100], ['air', 500], ['city', 1200], ['beam', 4000], ['street', 5000], ['panic', 5000], ['siren', 2500], ['rain', 7000], ['twin', 4000]]) { if (!bank[k]?.length) continue; const s = ac.createBufferSource(), F = ac.createBiquadFilter(), g = gain(0, k === 'beam' || k === 'twin' ? fxBus : engine); s.buffer = bank[k][0]; s.loop = true; const rec = !made.includes(k); if (rec) { s.loopStart = 0.25; s.loopEnd = 8.25; } F.type = 'lowpass'; F.frequency.value = f; F.Q.value = 0.3; s.connect(F).connect(g); s.start(0, 0.25 + Math.random() * 2.5); L[k] = { k: rec ? LOOPS[k] : 1, g: g.gain, f: F.frequency, r: s.playbackRate }; }
  L.beam.g.value = 0; const bs = gain(0.5, send); fxBus.connect(bs);
}
export const setVolume = v => { vol = v; if (out) out.gain.value = v; };
export const setBody = w => { body = { rate: Math.pow(w, -0.9), weight: w }; }; // heavier suits sound lower and hit harder
const to = (p, v, k) => p.setTargetAtTime(v, ac.currentTime, k);
/* s: speed m/s, thrust 0..1, beam on, fly 0..1, near 0..1 how close the ground or deck is */
export function flight(speed, thrust, beam, ground = 1, fly = 0) {
  if (!ac) return; const k = Math.min(1, speed / 260), th = Math.min(1.2, thrust), r = body.rate; near = ground;
  to(L.rumble.g, L.rumble.k * th * (0.2 + 0.1 * ground), 0.16); to(L.rumble.f, 350 + th * 700, 0.2); to(L.rumble.r, r * (0.86 + th * 0.22), 0.3);
  to(L.roar.g, L.roar.k * (0.25 + 0.75 * th) * th * 0.3, 0.14); to(L.roar.f, 900 + th * 2100, 0.2); to(L.roar.r, r * (0.84 + th * 0.3), 0.3);
  to(L.air.g, L.air.k * Math.pow(k, 1.5) * 0.34, 0.4); to(L.air.f, 450 + k * 1900, 0.4); to(L.air.r, 0.75 + k * 0.5, 0.5);
  to(L.city.g, L.city.k * (0.05 + 0.07 * (1 - k) * (1 - fly * 0.5)), 1); { const big = beam > 1, T = L.twin; to(L.beam.g, beam ? (big && T ? 0.2 : big ? 0.8 : 0.5) * L.beam.k : 0, beam ? 0.03 : 0.12); to(L.beam.r, big ? 0.62 : 1, 0.05); if (T) to(T.g, big ? 0.6 * T.k : 0, big ? 0.05 : 0.15); }
  to(deckG.gain, 0.12 + 0.5 * ground, 0.5); to(cityG.gain, 0.5 - 0.3 * ground, 0.5);
}
/* The street below: how near it is, how frightened its people are, and whether anyone has called for help. */
export function crowd(near, fear, alarm) { if (!ac) return; for (const [k, v] of [['street', near * (1 - fear) * 0.3], ['panic', near * fear * 0.42], ['siren', alarm * 0.12]]) if (L[k]) to(L[k].g, v * L[k].k, 0.5); }
/* Rain around him, and how fast he flies through it: speed makes it a hiss on the armour. */
export function weather(k, storm = 0, fast = 0) { if (!ac || !L.rain) return; to(L.rain.g, L.rain.k * k * (0.2 + 0.12 * storm) * (1 - 0.35 * fast), 0.5); to(L.rain.f, 2600 + 5200 * k + 3000 * fast, 0.5); to(L.rain.r, 0.94 + 0.2 * fast, 0.6); }
export function hush() { if (ac) { flight(0, 0, 0, near); if (L.rain) to(L.rain.g, 0, 0.2); crowd(0, 0, 0); to(L.city.g, 0, 0.2); } }
/* o: v loudness, r pitch, wet echo, cut low-pass in Hz (distance), pan, duck dips the engines so the hit reads */
function play(name, { v = 1, r = 1, wet = 0.35, cut = 0, pan = 0, duck = 0, at = 0 } = {}) {
  if (!ac || !bank[name]?.length) return; const list = bank[name], t = ac.currentTime + at; let i = Math.random() * list.length | 0; if (list.length > 1 && i === last[name]) i = (i + 1) % list.length; last[name] = i;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = list[i]; s.playbackRate.value = r * (0.96 + Math.random() * 0.08); g.gain.value = v * (made.includes(name) ? 1 : HIT[name] || 1); let n = s;
  if (cut) { const F = ac.createBiquadFilter(); F.type = 'lowpass'; F.frequency.value = cut; F.Q.value = 0.4; n = n.connect(F); } if (pan && ac.createStereoPanner) { const P = ac.createStereoPanner(); P.pan.value = pan; n = n.connect(P); }
  n.connect(g); g.connect(out); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w).connect(send); } s.start(t); s.onended = () => g.disconnect();
  if (duck) { engine.gain.setTargetAtTime(1 - duck, t, 0.015); engine.gain.setTargetAtTime(1, t + 0.18, 0.35); }
  return g;
}
let held, spin;
export const sfx = {
  ignite() { play('ignite', { v: 0.8, r: body.rate, wet: 0.55, duck: 0.3 }); },
  uncharge() { if (held) { held.gain.setTargetAtTime(0, ac.currentTime, 0.05); held = null; } },
  spark(side) { play('spark', { v: 0.45, r: 0.9 + Math.random() * 0.2, wet: 0.35, cut: 5000, pan: side * 0.3 }); },
  catch() { play('catch', { v: 0.62, r: body.rate, wet: 0.5, duck: 0.15 }); },
  gear() { held = play('gear', { v: 0.42, r: body.rate, wet: 0.25 }); },
  cut() { play('cut', { v: 0.5, r: body.rate, wet: 0.4, duck: 0.7 }); },
  hero(v) { play('slam', { v: 0.75 + v * 0.35, r: body.rate, wet: 0.75, duck: 0.7 }); play('land', { v: 0.45, r: body.rate * 0.86, wet: 0.5 }); play('settle', { v: 0.3, r: body.rate * 0.8, wet: 0.3, at: 0.95 }); },
  /* The chest beam and the big beam wind up like an engine first. `t` is how long that takes. */
  spin(big, t) { this.spinStop(); const n = big ? 'twin_charge' : 'beam_charge'; if (bank[n]?.length) spin = [play(n, { v: big ? 0.85 : 0.7, r: body.rate, wet: 0.35, duck: 0.25 })]; else spin = [play('gear', { v: 0.6, r: body.rate * (big ? 0.6 : 0.78), wet: 0.3 }), play('catch', { v: 0.55, r: body.rate * 0.6, wet: 0.4, at: t * 0.3 }), play('catch', { v: 0.7, r: body.rate * 0.8, wet: 0.4, at: t * 0.62, duck: 0.2 })]; },
  spinStop() { spin?.forEach(g => g?.gain.setTargetAtTime(0, ac.currentTime, 0.06)); spin = null; },
  fire(big) { play('ignite', { v: big ? 1 : 0.6, r: body.rate * (big ? 0.7 : 0.95), wet: 0.6, duck: big ? 0.6 : 0.35 }); if (big) play('slam', { v: 0.8, r: 0.7, wet: 0.8 }); },
  fireEnd(big) { if (bank.beam_end?.length) play('beam_end', { v: big ? 0.7 : 0.45, r: body.rate * (big ? 0.8 : 1), wet: 0.45 }); else play('cut', { v: big ? 0.5 : 0.32, r: body.rate * (big ? 0.75 : 0.95), wet: 0.45 }); },
  sonic() { if (bank.sonic?.length) play('sonic', { v: 1, wet: 0.7, duck: 0.6 }); else { play('boom', { v: 1, r: 0.75, wet: 0.9, duck: 0.6 }); play('slam', { v: 0.7, r: 0.6, wet: 0.9, at: 0.05 }); } },
  hop() { play('step', { v: 0.4 * body.weight, r: body.rate * 0.85, wet: 0.3 }); play('settle', { v: 0.18, r: body.rate * 1.1, wet: 0.2 }); },
  roll() { play('boost', { v: 0.5, r: body.rate * 1.25, wet: 0.35 }); },
  boost() { play('boost', { v: 0.7, r: body.rate, wet: 0.45, duck: 0.2 }); },
  land(v) { const w = Math.min(1.25, body.weight); play('land', { v: (0.28 + 0.6 * Math.min(1, v * 1.6)) * w, r: body.rate * (1.08 - 0.16 * v), wet: 0.3 + v * 0.35, cut: 900 + v * 6000, duck: 0.15 + v * 0.4 }); if (v > 0.45) play('slam', { v: (v - 0.3) * 1.3, r: body.rate, wet: 0.7, duck: 0.6 }); },
  step(side, v) { play('step', { v: (0.16 + 0.3 * v) * body.weight, r: body.rate, wet: 0.22, pan: side * 0.18 }); },
  settle() { play('settle', { v: 0.14, r: body.rate, wet: 0.2 }); },
  blast() { play('blast', { v: 0.42, r: body.rate, wet: 0.4, duck: 0.1 }); },
  enemy(d) { play('enemy', { v: 0.34 * Math.max(0.1, 1 - d / 500), wet: 0.5, cut: Math.max(500, 4000 - d * 9) }); },
  missile() { play('missile', { v: 0.55, wet: 0.45, pan: Math.random() - 0.5 }); },
  collapse(d, k) { const f = Math.max(0.1, 1 - d / 1100), cut = 500 + 7000 * f * f; if (bank.collapse) play('collapse', { v: 1.1 * f, r: 1.15 - 0.3 * k, wet: 0.5, cut, duck: 0.5 * f }); else { play('boom', { v: 0.9 * f, r: 0.62, wet: 0.7, cut, duck: 0.6 * f }); play('slam', { v: 0.8 * f, r: 0.6, wet: 0.8, cut, at: 0.35 }); play('boom', { v: 0.8 * f, r: 0.5, wet: 0.8, cut, at: 1.3 }); play('slam', { v: 0.7 * f, r: 0.5, wet: 0.8, cut, at: 2.4 }); } },
  rubble(d) { const f = 1 - d / 420; if (f > 0.05) play(bank.rubble ? 'rubble' : 'land', { v: 0.5 * f, r: bank.rubble ? 1 : 0.7, wet: 0.5, cut: 700 + 5000 * f }); },
  glass(d) { const f = 1 - d / 320; if (f > 0.05) play('glass', { v: 0.4 * f, wet: 0.45, cut: 900 + 5000 * f }); },
  scream(d) { const f = 1 - d / 130; if (f > 0.05 && ac && ac.currentTime > (last.sc || 0)) { last.sc = ac.currentTime + 0.35; play('scream', { v: 0.42 * f, r: 0.88 + Math.random() * 0.26, wet: 0.5, pan: Math.random() - 0.5, cut: 800 + 4500 * f }); } },
  /* f: 1 right here, near 0 far away. A close strike cracks first. */
  thunder(f, close) { play('thunder', { v: 0.35 + 0.75 * f, r: 0.82 + 0.25 * f, wet: 0.5, cut: 260 + 7000 * f * f, duck: 0.35 * f }); if (close) play('spark', { v: 0.5, r: 0.6, wet: 0.6 }); },
  crash(d) { const f = 1 - d / 320; if (f > 0.05) play(bank.crash ? 'crash' : 'hit', { v: 0.6 * f, r: bank.crash ? 1 : 0.7, wet: 0.45, cut: 700 + 6000 * f }); },
  boom(d) { const k = Math.max(0.08, 1 - d / 700); play('boom', { v: 0.95 * k, r: 0.9 + 0.15 * k, wet: 0.4 + 0.4 * (1 - k), cut: 350 + 7000 * k * k, duck: 0.55 * k }); },
  hit() { play('hit', { v: 0.6, r: body.rate, wet: 0.3, duck: 0.3 }); },
  plate() { play('plate', { v: 0.3, r: body.rate, wet: 0.3, pan: Math.random() * 0.8 - 0.4 }); },
  lock() { play('latch', { v: 0.16, wet: 0.2 }); },
  ring() { play('chime', { v: 0.32, wet: 0.5 }); },
  click() { play('click', { v: 0.16, wet: 0.08 }); },
  /* any recording heard from a distance d: quieter and duller the further away. reach: how far it carries */
  far(name, d, { v = 1, r = 1, reach = 600, duck = 0 } = {}) { const f = 1 - d / reach; if (f > 0.03) play(name, { v: v * f, r, wet: 0.35 + 0.4 * (1 - f), cut: 500 + 7500 * f * f, duck: duck * f }); },
};
