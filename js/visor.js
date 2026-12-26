/* What the pilot sees from inside the helmet: the rim of the visor, padding and status lights, and the display that floats
   on the glass. The rim is drawn once and kept as a picture; only the readings are drawn every frame. */
import { clamp } from './util.js';

let rim = null, key = '';
const TAU = Math.PI * 2;
/* The opening: wide, slightly bowed at the top, drawn in at the cheeks, with a raised chin. */
function opening(c, w, h, m) {
  const l = w * 0.045 + m, r = w - l, t = h * 0.045 + m, b = h * 0.935 - m, cx = w / 2;
  c.moveTo(l + w * 0.07, t + h * 0.03); c.quadraticCurveTo(cx, t - h * 0.045, r - w * 0.07, t + h * 0.03); c.quadraticCurveTo(r - w * 0.012, t + h * 0.06, r, h * 0.3);
  c.lineTo(r - w * 0.012, h * 0.6); c.quadraticCurveTo(r - w * 0.03, b - h * 0.1, r - w * 0.15, b - h * 0.012); c.lineTo(cx + w * 0.17, b); c.quadraticCurveTo(cx + w * 0.1, b - h * 0.052, cx, b - h * 0.055);
  c.quadraticCurveTo(cx - w * 0.1, b - h * 0.052, cx - w * 0.17, b); c.lineTo(l + w * 0.15, b - h * 0.012); c.quadraticCurveTo(l + w * 0.03, b - h * 0.1, l + w * 0.012, h * 0.6); c.lineTo(l, h * 0.3); c.quadraticCurveTo(l + w * 0.012, t + h * 0.06, l + w * 0.07, t + h * 0.03); c.closePath();
}
function drawRim(w, h, main, glow) {
  const cv = document.createElement('canvas'), M = 40, s = Math.min(1.5, devicePixelRatio || 1); cv.width = (w + M * 2) * s; cv.height = (h + M * 2) * s; const c = cv.getContext('2d'); c.scale(s, s); c.translate(M, M);
  const shell = m => { c.beginPath(); c.rect(-M, -M, w + M * 2, h + M * 2); opening(c, w, h, m); };
  const g = c.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.62); g.addColorStop(0, '#0d1113'); g.addColorStop(1, '#030405'); shell(0); c.fillStyle = g; c.fill('evenodd');
  // padding: a soft quilted band that follows the opening
  c.save(); shell(0); c.clip('evenodd'); for (const [m, a, q] of [[-7, 0.10, 9], [-17, 0.055, 7], [-28, 0.035, 7]]) { c.beginPath(); opening(c, w, h, m); c.strokeStyle = `rgba(200,215,220,${a})`; c.lineWidth = q; c.stroke(); } c.restore();
  // painted metal lip, a thin light, and the glass catching light near its edge
  c.beginPath(); opening(c, w, h, 1); c.strokeStyle = main; c.globalAlpha = 0.5; c.lineWidth = 4; c.stroke(); c.globalAlpha = 1; c.beginPath(); opening(c, w, h, 4); c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 3; c.stroke();
  c.beginPath(); opening(c, w, h, 7); c.shadowColor = glow; c.shadowBlur = 14; c.strokeStyle = glow; c.globalAlpha = 0.55; c.lineWidth = 1.4; c.stroke(); c.shadowBlur = 0; c.globalAlpha = 1;
  c.save(); c.beginPath(); opening(c, w, h, 8); c.clip(); const v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, w * 0.56); v.addColorStop(0, 'rgba(0,6,8,0)'); v.addColorStop(1, 'rgba(0,6,8,.5)'); c.fillStyle = v; c.fillRect(0, 0, w, h);
  const sh = c.createLinearGradient(0, 0, w * 0.5, h * 0.8); sh.addColorStop(0, 'rgba(210,240,255,.10)'); sh.addColorStop(0.35, 'rgba(210,240,255,.02)'); sh.addColorStop(0.36, 'rgba(210,240,255,0)'); c.fillStyle = sh; c.fillRect(0, 0, w, h); c.restore();
  // bolts and small lights in the shell
  for (const x of [0.018, 0.982]) for (const y of [0.36, 0.46, 0.56]) { c.beginPath(); c.arc(w * x, h * y, 4.5, 0, TAU); c.fillStyle = '#1b2023'; c.fill(); c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 1; c.stroke(); }
  return { cv, M };
}

/* d: the numbers to show. Everything on the glass uses the light colour of the suit. */
export function drawVisor(c, w, h, d) {
  const id = [w, h, d.main, d.glow].join(); if (id !== key) { key = id; rim = drawRim(w, h, d.main, d.glow); }
  const on = d.boot, cx = w / 2, cy = h / 2, u = clamp(Math.min(w / 1280, h / 720), 0.55, 1.5), ink = d.glow, warn = '#ff7d5c', F = (s, b = 600) => { c.font = `${b} ${Math.round(s * u)}px Saira, sans-serif`; };
  const show = (a, b) => clamp((on - a) / (b - a)), text = (t, x, y, al = 'left') => { c.textAlign = al; const f = c.fillStyle; c.fillStyle = 'rgba(0,10,14,.55)'; c.fillText(t, x + 1, y + 1); c.fillStyle = f; c.fillText(t, x, y); };
  const seg = (...p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  const arc = (x, y, r, a, b) => { c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); };
  const sx = d.sway[0], sy = d.sway[1];
  c.save(); c.translate(sx * 0.45, sy * 0.45); c.lineCap = 'butt'; c.strokeStyle = c.fillStyle = ink; c.lineWidth = 1.5 * u;
  // horizon ladder: turns and slides with the head
  c.globalAlpha = 0.75 * show(0.35, 0.6); { const R = 235 * u; c.save(); c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.clip(); c.translate(cx, cy); c.rotate(-d.roll); const px = h / (d.fov * Math.PI / 180), p0 = Math.round(d.pitch * 18 / Math.PI) * 10; F(11);
    for (let a = p0 - 20; a <= p0 + 20; a += 10) { if (Math.abs(a) > 80) continue; const y = (d.pitch - a * Math.PI / 180) * px, wide = a === 0 ? 215 * u : 92 * u, gap = a === 0 ? 120 * u : 66 * u; c.setLineDash(a < 0 ? [7 * u, 5 * u] : []); seg(-wide, y + (a ? Math.sign(a) * 7 * u : 0), -wide, y, -gap, y); seg(wide, y + (a ? Math.sign(a) * 7 * u : 0), wide, y, gap, y); if (a) text(Math.abs(a), wide + 6 * u, y + 4 * u); } c.setLineDash([]); c.restore(); }
  // where the suit is really going
  if (d.path) { c.globalAlpha = 0.9 * show(0.4, 0.6); const [x, y] = d.path; arc(x, y, 7 * u, 0, TAU); seg(x - 16 * u, y, x - 7 * u, y); seg(x + 7 * u, y, x + 16 * u, y); seg(x, y - 13 * u, x, y - 7 * u); }
  // speed on the left and height on the right, on curved scales
  const tape = (side, v, step, big, label, unit, sub, a) => {
    if (a <= 0) return; const R = 318 * u, X = cx, Y = cy, H = 0.44, base = side < 0 ? Math.PI : 0; c.globalAlpha = 0.8 * a; c.lineWidth = 1.5 * u; arc(X, Y, R, base - H * a, base + H * a); F(12);
    for (let k = Math.ceil((v - step * 5) / step); k <= (v + step * 5) / step; k++) { const q = k * step; if (q < 0) continue; const th = (q - v) / step * 0.088; if (Math.abs(th) > H) continue; const an = base + (side < 0 ? th : -th), co = Math.cos(an), si = Math.sin(an), L = k % 5 ? 7 * u : 14 * u; c.globalAlpha = 0.8 * a * (1 - Math.abs(th) / H * 0.75); seg(X + co * R, Y + si * R, X + co * (R + L), Y + si * (R + L)); if (!(k % 5)) text(q, X + co * (R + 21 * u), Y + si * (R + 21 * u) + 4 * u, side < 0 ? 'right' : 'left'); }
    c.globalAlpha = a; const bx = X + side * (R - 12 * u), al = side < 0 ? 'left' : 'right'; c.beginPath(); c.moveTo(X + side * (R - 2 * u), Y); c.lineTo(X + side * (R - 10 * u), Y - 6 * u); c.lineTo(X + side * (R - 10 * u), Y + 6 * u); c.fill();
    c.font = `700 ${Math.round(38 * u)}px "Saira Extra Condensed", Saira, sans-serif`; text(big, bx - side * 6 * u, Y + 13 * u, al); F(12); text(label, bx - side * 6 * u, Y - 27 * u, al); text(unit, bx - side * 6 * u, Y + 31 * u, al); c.globalAlpha = a * 0.75; text(sub, bx - side * 6 * u, Y + 48 * u, al);
  };
  tape(-1, d.speed, 50, String(Math.round(d.speed)), 'Speed', 'km/h', `Mach ${d.mach.toFixed(2)}`, show(0.15, 0.55)); tape(1, d.alt, 20, String(Math.round(d.alt)), 'Altitude', 'metres', `${Math.round(d.above)} above ground`, show(0.25, 0.65));
  // energy and armour: two rings around the sight, filled from the bottom
  const ring = (r, v, col, side) => { const a0 = Math.PI / 2, A = 1.9 * show(0.1, 0.5); c.lineWidth = 3.5 * u; c.globalAlpha = 0.2; c.strokeStyle = col; c.beginPath(); c.arc(cx, cy, r, a0 + side * 0.32, a0 + side * (0.32 + A), side < 0); c.stroke(); c.globalAlpha = 0.95; if (v > 0.005) { c.beginPath(); c.arc(cx, cy, r, a0 + side * 0.32, a0 + side * (0.32 + A * v), side < 0); c.stroke(); } };
  ring(104 * u, d.energy, d.spent ? warn : ink, 1); ring(104 * u, d.armour, d.armour < 0.35 ? warn : '#f3efe2', -1); c.lineWidth = 1.5 * u; F(12); c.globalAlpha = show(0.4, 0.6); c.fillStyle = d.spent ? warn : ink; text(d.spent ? 'Recharging' : `Energy ${Math.round(d.energy * 100)}%`, cx - 26 * u, cy + 126 * u, 'right'); c.fillStyle = d.armour < 0.35 ? warn : '#f3efe2'; text(`Armour ${Math.round(d.armour * 100)}%`, cx + 26 * u, cy + 126 * u);
  // weapons, bottom left: each bar shows how ready it is
  if (d.map) { const a = show(0.55, 0.85), x = w * 0.14, y = h * 0.715; c.globalAlpha = a; c.fillStyle = c.strokeStyle = ink; F(13); [['Palm blasts', d.palm], [d.beam > 0.99 ? 'Chest beam firing' : 'Chest beam', d.beam], [d.twin > 0.99 ? 'Lotus beam firing' : 'Lotus beam', d.twin]].forEach(([n, v], i) => { const Y = y + i * 27 * u; c.fillStyle = ink; text(n, x, Y); c.globalAlpha = a * 0.22; c.fillRect(x, Y + 5 * u, 128 * u, 4 * u); c.globalAlpha = a; c.fillStyle = v > 0.99 ? warn : ink; c.fillRect(x, Y + 5 * u, 128 * u * v, 4 * u); });
    c.fillStyle = ink; const Y = y + 3 * 27 * u; text('Missiles', x, Y); for (let i = 0; i < d.missMax; i++) { c.globalAlpha = a * (i < d.miss ? 1 : 0.22); c.fillRect(x + (62 + i * (d.missMax > 8 ? 6 : 9)) * u, Y - 10 * u, 4 * u, 11 * u); } }
  // map, bottom right: the pilot in the middle, drones, cars and the tower around
  if (d.map) { const a = show(0.6, 0.9), R = 58 * u, x = w * 0.835, y = h * 0.775; c.globalAlpha = a * 0.35; c.fillStyle = 'rgba(0,14,18,.6)'; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill(); c.strokeStyle = ink; c.globalAlpha = a * 0.7; arc(x, y, R, 0, TAU); c.globalAlpha = a * 0.3; arc(x, y, R * 0.5, 0, TAU); const sw = d.t * 1.6 % TAU; c.globalAlpha = a * 0.5; seg(x, y, x + Math.cos(sw) * R, y + Math.sin(sw) * R);
    for (const [px, py, k] of d.map) { const L = Math.hypot(px, py), q = Math.min(1, L) / (L || 1); if (k < 2 && L > 1) continue; c.globalAlpha = a; c.fillStyle = k === 2 ? warn : k === 1 ? '#f3efe2' : ink; const s = (k ? 2.6 : 1.3) * u; c.fillRect(x + px * q * R - s, y - py * q * R - s, s * 2, s * 2); } c.globalAlpha = a; c.fillStyle = ink; c.beginPath(); c.moveTo(x, y - 6 * u); c.lineTo(x + 4 * u, y + 5 * u); c.lineTo(x - 4 * u, y + 5 * u); c.fill(); F(11); text(`${d.range} m`, x, y + R + 14 * u, 'center'); }
  // what the sight rests on
  if (d.target) { const a = show(0.7, 0.9), x = cx + 150 * u, y = cy + 92 * u; c.globalAlpha = a; c.strokeStyle = c.fillStyle = d.target.hot ? warn : ink; seg(cx + 20 * u, cy + 14 * u, x - 44 * u, y - 5 * u, x - 8 * u, y - 5 * u); F(14); text(d.target.name, x, y); F(12); c.globalAlpha = a * 0.85; text(d.target.more, x, y + 17 * u); }
  if (on < 1) { c.globalAlpha = 1 - show(0.75, 1); c.fillStyle = ink; F(14); text(['Seal closed', 'Reactor linked', 'Sensors on', 'Display ready'][Math.min(3, on * 4 | 0)], cx, cy + 172 * u, 'center'); const y = h * clamp(on * 1.5); c.globalAlpha *= 0.5; c.fillRect(0, y, w, 1.5); }
  c.restore(); c.globalAlpha = 1; c.drawImage(rim.cv, -rim.M - sx * 0.5, -rim.M - sy * 0.5, w + rim.M * 2, h + rim.M * 2);
}

/* The small round map for phones, top left. */
export function drawMap(c, x, y, R, dots, glow) {
  c.save(); c.fillStyle = 'rgba(8,24,28,.55)'; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill(); c.strokeStyle = glow; c.lineWidth = 1.5; c.globalAlpha = 0.75; c.stroke(); c.globalAlpha = 0.22; c.beginPath(); c.arc(x, y, R * 0.5, 0, TAU); c.stroke();
  c.globalAlpha = 0.12; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, R, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); c.fill();
  for (const [px, py, k] of dots) { const L = Math.hypot(px, py), q = Math.min(1, L) / (L || 1); if (!k && L > 0.95) continue; c.globalAlpha = k ? 1 : 0.6; c.fillStyle = k === 2 ? '#ff7d5c' : k ? glow : '#f3efe2'; const s = k === 2 ? 2.8 : k ? 3 : 1.1; c.beginPath(); c.arc(x + px * q * (R - 3), y - py * q * (R - 3), s, 0, TAU); c.fill(); }
  c.globalAlpha = 1; c.fillStyle = '#f3efe2'; c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x + 4.5, y + 5); c.lineTo(x, y + 2.5); c.lineTo(x - 4.5, y + 5); c.fill(); c.restore();
}
