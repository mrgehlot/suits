/* Playing on a phone or tablet. The left thumb has a stick that appears where it lands, the right thumb turns the camera by
   dragging anywhere else, and the buttons keep to the edges so that the space for looking stays free. A finger that holds a
   button still turns the camera when it slides, so you can aim while you fire. Every finger is followed by itself.
   Every button is one line in ITEMS. The player can move, resize, remove and bring back each of them (js/padedit.js). */
import { clamp, smooth } from './util.js';
const $ = id => document.getElementById(id);

const ICON = {
  blast: '<path d="M12 6.2l5 2.9v5.8l-5 2.9-5-2.9V9.1z"/><circle cx="12" cy="12" r="2.1" fill="currentColor"/><path d="M12 1.8v2M12 20.2v2M3.2 6.9l1.7 1M19.1 16.1l1.7 1M3.2 17.1l1.7-1M19.1 7.9l1.7-1"/>',
  beam: '<circle cx="5.6" cy="12" r="3.1"/><path d="M11 12h11M11 8.6l9.5-2.8M11 15.4l9.5 2.8"/>',
  missile: '<path d="M7.2 12.2l7-7c2-1.6 4.2-2 6.4-1.8.2 2.2-.2 4.4-1.8 6.4l-7 7z"/><path d="M7.4 12l-4 .4 3-4 3.6.2M12 16.6l-.4 4 4-3 .2-3.6M6.4 15.6L3 21l5.4-3.4"/>',
  lotus: '<path d="M12 20c-4.4-2.8-4.4-9.4 0-15.6 4.4 6.2 4.4 12.8 0 15.6z"/><path d="M12 20c-5.4.2-9-3.4-9.3-9.6 2.3.1 4.2.8 5.7 2M12 20c5.4.2 9-3.4 9.3-9.6-2.3.1-4.2.8-5.7 2"/>',
  leap: '<path d="M12 13V3M7.5 7.3L12 2.8l4.5 4.5M5 21l3.5-4.5h7L19 21"/>', up: '<path d="M6 13l6-6.5 6 6.5M6 19l6-6.5 6 6.5"/>', jump: '<path d="M12 16V4.5M6.8 9.7L12 4.5l5.2 5.2M5 20.5h14"/>', down: '<path d="M6 5l6 6.5L18 5M6 11l6 6.5 6-6.5"/>',
  hero: '<path d="M12 2.5v11M7.8 9.4l4.2 4.2 4.2-4.2M2.5 20.5h19M6 17.2l-3-2.4M18 17.2l3-2.4"/>', boost: '<path d="M13.2 2.5L5 13.6h6l-.8 7.9L19 10.2h-6.3z"/>',
  dodgeL: '<path d="M9 5.5l-5 5 5 5M4 10.5h9.5a5.5 5.5 0 0 1 5.5 5.5v2.5"/>', dodgeR: '<path d="M15 5.5l5 5-5 5M20 10.5h-9.5A5.5 5.5 0 0 0 5 16v2.5"/>',
  view: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.9"/>', suit: '<path d="M5 11a7 7 0 0 1 14 0v4l-3 5.5H8L5 15z"/><path d="M8 11.8l3 1.6M16 11.8l-3 1.6"/>',
  helmet: '<path d="M5 14v-3a7 7 0 0 1 14 0v3"/><path d="M4 7.5C5.5 4 8.5 2 12 2s6.5 2 8 5.5"/><circle cx="12" cy="13.5" r="4"/><path d="M10.5 14.8c.9.7 2.1.7 3 0M8 21c1-1.6 2.3-2.300 4-2.3s3 .7 4 2.3"/>',
  exit: '<circle cx="9" cy="5" r="2.4"/><path d="M9 8.5v6.5M9 15l-2.8 6M9 15l2.8 6M4.8 11.5h8.4M16 12h6M19.4 9.2l2.8 2.8-2.8 2.8"/>',
  dodge: '<path d="M7.5 6.5l-5 5 5 5M16.5 6.5l5 5-5 5M3 11.5h18"/>', slow: '<path d="M12 3v11M7 9.5l5 5 5-5M4 20h16"/>', cam: '<path d="M3 7.5h10.5v9H3zM13.5 11l7-3.5v9l-7-3.5"/>',
  time: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>', hud: '<path d="M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4M8.5 12h7"/>', again: '<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.8 3v4.5h-4.5"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="2.8"/>', use: '<path d="M9.2 12.5V5.2a1.7 1.7 0 0 1 3.4 0v5.6l4.8 1c1.2.3 1.9 1.2 1.8 2.4l-.7 4.3a3 3 0 0 1-3 2.5h-3.6a3 3 0 0 1-2.4-1.2l-4-5.6c.9-1.3 2.3-1.3 3.7.3z"/>', lock: '<path d="M7.5 11V8a4.5 4.5 0 0 1 9 0v3M5.5 11h13v9.5h-13z"/>',
};
export const icon = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

/* What each button does, for the controls screen. */
export const GUIDE = [['Moving', [['', 'Left thumb', 'Move and fly. Pull back to brake. Hold it forward and the speed keeps building'], ['boost', 'Boost', 'Next to the stick. Tap for full thrust, tap again to stop. Pushing the stick past its ring does the same. On the ground, run'], ['lock', 'Keep flying', 'Slide the stick up to the padlock and let go. The suit flies on by itself until you touch the stick'], ['jump', 'Jump, take off, climb', 'On the ground: tap to jump, hold to start the thrusters. In the air: hold to climb'], ['down', 'Dive', 'Tap and he dives at the ground and lands on one knee. Tap again to pull out. Hold it instead to go down slowly'], ['leap', 'Leap take-off', 'On the ground: he crouches, jumps and lights the thrusters in the air'], ['hero', 'Hero landing', 'Shows up in the air. Drops you onto one knee and one palm'], ['dodge', 'Dodge', 'A barrel roll in flight, a side-step when hovering. He goes the way the stick leans']]],
  ['Fighting', [['', 'Right thumb', 'Drag anywhere that is free to look and steer. You can also drag while holding any button'], ['blast', 'Palm blasts', 'Hold for rapid fire. There is a second one on the left for your other hand'], ['beam', 'Chest beam', 'Hold. It winds up first, then fires'], ['lotus', 'Lotus beam', 'Hold. Both hands gather one big beam. It needs a third of your energy to start'], ['missile', 'Missiles', 'Fires at every marked drone, or where you point. The number is how many are left']]],
  ['More', [['view', 'View', 'Behind the suit, first person, inside the helmet'], ['suit', 'Suits', 'Change suit at any time'], ['helmet', 'Open the helmet', 'Shows your face. Tap again to shut it'], ['exit', 'Step out of the suit', 'Outside, on the ground. The suit opens at the back and waits for you. Use puts you back in'], ['again', 'Go again', 'Shows up when a run is over'], ['use', 'Use', 'Shows up when there is something to open or use'], ['pause', 'Pause', 'Camera distance, time of day, settings and the hangar']]],
  ['Your own layout', [['hud', 'Edit the buttons', 'In the pause menu. Drag any button, change its size, remove it or bring it back. More buttons wait there: dodge left and right, go down slowly, keep flying, camera distance, time of day and hide the display']]]];

export const FLYING = [['Lift off', 'Hold Up. A tap only jumps. He crouches, the palms spark, and he jumps into the air on his thrusters. Let go and the suit hovers by itself.'], ['Fly', 'Push the left stick forward and drag the right side to look where you want to go. The suit goes where you look. Keep pushing and it goes on getting faster, up to about 2,300 km/h.'], ['Rest your thumb', 'Slide the stick up to the padlock and let go. The suit keeps flying, so your left hand is free.'], ['Turn', 'Drag, and lean the stick the same way for the hardest turns. The faster you go, the more room a turn takes.'], ['Boost', 'Tap Boost, or push the stick past its ring. The ring round the Boost button is your energy. It refills when you stop boosting or firing.'], ['Stop', 'Pull the stick back to swing the feet forward and brake hard.'], ['Fight', 'Put the crosshair near a drone. It turns red when your shots will reach. A spinning box means missiles are locked: tap Missile. While you hold a fire button, slide the same finger to aim.'], ['Break things', 'Everything in the city except your own tower can come down. Three to six missiles or a few seconds of beam bring a building down.'], ['Leap', 'On the ground, tap Leap for the quick take-off: crouch, jump, thrusters.'], ['Dive', 'In the air, tap Dive. He shoots at the ground and lands by himself. Tap it again to pull out.'], ['Land gently', 'Hold Dive instead of tapping it. The suit slows itself near the ground.'], ['Hero landing', 'In the air, tap Land. You fall and land on one knee and one palm. Hold Up on the way down to call it off.'], ['The lab', 'Walk to the door at the back of the hangar. Inside, a hand button shows up when there is something to use. The lift goes to the other floors.']];

/* id, icon, small word under it, name, what it does, place, size, extras. A place is the edge it is measured from and how far its middle
   is from that edge, sideways and then up or down, for a screen 390 high. off: starts removed. keep: cannot be removed. */
export const ITEMS = [
  ['stick', '', '', 'Stick', 'Move and fly. Push past the ring to boost', ['l', 84, 'b', 84], 108, { keep: 1 }],
  ['fire', 'blast', '', 'Palm blast', 'Hold for rapid fire', ['r', 62, 'b', 62], 80],
  ['fire2', 'blast', '', 'Palm blast, left hand', 'The same, for your left thumb', ['l', 34, 'b', 216], 52],
  ['up', 'jump', 'Up', 'Jump and climb', 'Tap to jump, hold to take off or climb', ['r', 32, 'b', 142], 54],
  ['down', 'down', 'Dive', 'Dive', 'Tap to dive, hold to go down slowly', ['r', 32, 'b', 201], 50],
  ['hero', 'hero', 'Land', 'Hero landing', 'Drop onto one knee. Shows in the air', ['r', 32, 'b', 257], 48],
  ['leap', 'leap', 'Leap', 'Leap take-off', 'Crouch, jump, thrusters. Shows on the ground', ['r', 92, 'b', 142], 48],
  ['beam', 'beam', 'Beam', 'Chest beam', 'Hold to wind up and fire', ['r', 134, 'b', 34], 54],
  ['missile', 'missile', 'Missile', 'Missiles', 'Fires at every marked drone', ['r', 193, 'b', 32], 50],
  ['lotus', 'lotus', 'Lotus', 'Lotus beam', 'Hold. One big beam from both hands', ['r', 249, 'b', 32], 50],
  ['dodge', 'dodge', 'Dodge', 'Dodge', 'Goes the way the stick leans. Shows in the air', ['r', 305, 'b', 32], 50],
  ['boost', 'boost', 'Boost', 'Boost', 'Tap for full thrust, tap again to stop', ['l', 172, 'b', 36], 50],
  ['use', 'use', '', 'Use', 'Shows when there is something to use', ['r', 108, 'b', 212], 64, { keep: 1 }],
  ['again', 'again', 'Again', 'Go again', 'Shows when a run is over', ['r', 176, 'b', 212], 60],
  ['pause', 'pause', '', 'Pause', 'Settings, hangar and this editor', ['r', 26, 't', 30], 44, { keep: 1 }],
  ['view', 'view', '', 'Change view', 'Behind, first person, inside the helmet', ['r', 80, 't', 30], 44],
  ['suit', 'suit', '', 'Change suit', 'Pick another suit, even in the air', ['r', 134, 't', 30], 44],
  ['exit', 'exit', '', 'Step out of the suit', 'Shows on the ground', ['r', 188, 't', 30], 44],
  ['helmet', 'helmet', '', 'Open the helmet', 'Shows your face. Tap again to shut it', ['r', 242, 't', 30], 44],
  ['dodgeL', 'dodgeL', 'Left', 'Dodge left', 'Always to the left', ['l', 234, 'b', 36], 48, { off: 1 }],
  ['dodgeR', 'dodgeR', 'Right', 'Dodge right', 'Always to the right', ['l', 288, 'b', 36], 48, { off: 1 }],
  ['slow', 'slow', 'Down', 'Go down slowly', 'Hold to sink and land gently', ['r', 92, 'b', 262], 48, { off: 1 }],
  ['cruise', 'lock', 'Keep on', 'Keep flying', 'Flies on by itself until you touch the stick', ['l', 152, 'b', 138], 48, { off: 1 }],
  ['cam', 'cam', 'Camera', 'Camera distance', 'Near, normal or far', ['r', 160, 'b', 96], 44, { off: 1 }],
  ['time', 'time', 'Time', 'Time of day', 'Dawn, day, dusk or night', ['r', 214, 'b', 96], 44, { off: 1 }],
  ['hud', 'hud', 'Display', 'Hide the display', 'Clears the readings for a clean picture', ['r', 268, 'b', 96], 44, { off: 1 }],
];
const ITEM = Object.fromEntries(ITEMS.map(q => [q[0], q]));

/* a: { key, mouse, stick, me, G, save, look, act: { salvo, dodge, drop, view, pause, wear, cam, time, hud, again }, suits }
   What the player changed is in save.pad: { id: { p: place, s: size, off } }, only for buttons that differ from ITEMS. */
export function makeTouch(a) {
  const { key, mouse, stick, me, G, save, act } = a, root = $('touch'), stage = $('stage'), T = { u: 1, rot: false, w: 1, h: 1, edit: false };
  const ring = '<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.6" pathLength="1"/></svg>';
  root.innerHTML = `<div id="pad"><i></i><div id="nub"></div></div><div id="locker">${icon('lock')}</div>` + ITEMS.slice(1).map(([id, ic, word, name]) => `<button class="tb" id="t-${id}" aria-label="${name}">${ring}${icon(ic)}${word ? `<small>${word}</small>` : ''}</button>`).join('') + '<div id="strip" role="menu"></div>';
  $('t-missile').insertAdjacentHTML('beforeend', '<b></b>'); $('t-use').insertAdjacentHTML('beforeend', '<em></em>');
  $('t-use').classList.add('gone'); const E = Object.fromEntries([...root.querySelectorAll('.tb')].map(b => [b.id.slice(2), b])), pad = $('pad'), nub = $('nub'), locker = $('locker'), strip = $('strip');

  /* The picture may be turned a quarter when the phone is upright, so a finger's place is turned the same way. */
  const at = T.at = e => T.rot ? [e.clientY, T.h - e.clientX] : [e.clientX, e.clientY];
  const fingers = new Map(), held = {}; let downT = 0, thumb = null, locked = false, boost = false, rim = false, rest = 0, was = false; const shown = {};
  const buzz = ms => { if (save.buzz !== false) try { navigator.vibrate?.(ms); } catch {} };
  const drag = (f, e) => { const [x, y] = at(e), dx = x - f.x, dy = y - f.y, dt = Math.max(1, e.timeStamp - f.t), v = Math.hypot(dx, dy) / dt, k = 2.3 * (1 + 0.9 * smooth(0.35, 1.7, v)); f.x = x; f.y = y; f.t = e.timeStamp; a.look(dx * k, dy * k); }; // a quick flick turns further than a slow drag
  const hold = { fire: v => { mouse.l = v; }, beam: v => { mouse.r = v; }, up: v => { key.Space = v; }, down: v => { if (v) { boost = rim = false; downT = 1e-4; } else { if (downT && !key.KeyZ) act.dive(); downT = 0; key.KeyZ = false; } }, lotus: v => { key.KeyX = v; } };
  hold.fire2 = hold.fire; hold.slow = v => { key.KeyZ = v; }; let side = 1;
  const tap = { helmet: () => act.helmet(), missile: () => act.salvo(), hero: () => act.drop(), leap: () => act.leap(), dodgeL: () => act.dodge(-1), dodgeR: () => act.dodge(1), dodge: () => { side = stick.x < -0.15 ? -1 : stick.x > 0.15 ? 1 : -side; act.dodge(side); }, cruise: () => lock(!locked), cam: () => act.cam(), time: () => act.time(), hud: () => act.hud(), again: () => act.again(), view: () => act.view(), pause: () => act.pause(), use: () => { const u = G.room?.on || G.room?.foot ? null : a.near?.(); u ? u.act() : G.room?.use(); }, boost: () => { boost = !boost; if (boost && stick.y < 0.3) lock(true); }, exit: () => G.room?.use(), suit: () => strip.classList.toggle('on') };
  const lock = v => { locked = v; pad.classList.toggle('locked', v); if (v) { stick.x = 0; stick.y = 1; } else if (!thumb) stick.x = stick.y = 0; };
  T.held = () => fingers.size > 0 || !!thumb;
  const down = id => { const g = id === 'fire2' ? 'fire' : id; held[g] = (held[g] || 0) + 1; E[id].classList.add('on'); buzz(8); if (hold[id]) hold[id](true); else tap[id]?.(); if (id !== 'suit') strip.classList.remove('on'); };
  const up = id => { const g = id === 'fire2' ? 'fire' : id; held[g] = Math.max(0, (held[g] || 0) - 1); E[id].classList.remove('on'); if (!held[g]) hold[id]?.(false); };

  for (const [id, b] of Object.entries(E)) b.addEventListener('pointerdown', e => { if (G.state !== 'play') return; e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} const [x, y] = at(e); fingers.set(e.pointerId, { id, x, y, t: e.timeStamp }); down(id); });
  stage.addEventListener('pointerdown', e => {
    if (G.state !== 'play') return; e.preventDefault(); strip.classList.remove('on'); try { stage.setPointerCapture(e.pointerId); } catch {} const [x, y] = at(e);
    if (!thumb && (rx < T.w / 2 ? x < T.w * 0.42 : x > T.w * 0.58) && y > T.h * 0.2) { const R = T.R; thumb = { p: e.pointerId, bx: clamp(x, R + T.sl + 6, T.w - R - T.sr - 6), by: clamp(y, R * 1.2, T.h - R * 0.7 - T.sb), x, y, moved: false }; pad.classList.add('on'); pad.style.transform = `translate(${thumb.bx - rx}px,${thumb.by - ry}px)`; move(x, y); }
    else fingers.set(e.pointerId, { id: null, x, y, t: e.timeStamp });
  });
  let rx = 0, ry = 0; // where the stick rests
  function move(x, y) {
    const R = T.R * 0.926, dx = (x - thumb.bx) / R, dy = (y - thumb.by) / R, m = Math.hypot(dx, dy); if (!thumb.moved) { if (Math.hypot(x - thumb.x, y - thumb.y) < 6) return; thumb.moved = true; if (locked) lock(false); }
    const n = m > 1 ? 1 / m : 1, soft = v => Math.sign(v) * clamp((Math.abs(v) - 0.2) / 0.72), fwd = -dy; stick.x = soft(dx * n); stick.y = clamp((Math.abs(fwd * n) - 0.12) / 0.7) * Math.sign(fwd);
    const was = rim, forward = fwd > 0 && Math.abs(dx) < fwd * 0.75; rim = forward && m > (rim ? 1.3 : 1.5) && !key.KeyZ; if (rim && !was) buzz(14);
    thumb.lock = forward && m > 2.15; locker.classList.toggle('on', forward && m > 1.2); locker.classList.toggle('hot', !!thumb.lock);
    if (locker.classList.contains('on')) locker.style.transform = `translate(${thumb.bx}px,${thumb.by - 2.5 * R}px) translate(-50%,-50%)`; const s = Math.min(m, 1.12) / (m || 1); nub.style.transform = `translate(${dx * s * R * 0.72}px,${dy * s * R * 0.72}px)`;
  }
  const motion = e => { if (thumb?.p === e.pointerId) { const [x, y] = at(e); move(x, y); return; } const f = fingers.get(e.pointerId); if (f) drag(f, e); };
  const end = e => {
    if (thumb?.p === e.pointerId) { const keep = thumb.lock && e.type === 'pointerup', still = !thumb.moved; thumb = null; rim = false; stick.x = stick.y = 0; nub.style.transform = pad.style.transform = ''; pad.classList.remove('on'); locker.classList.remove('on', 'hot'); if (keep) { lock(true); buzz(20); } else if (still && locked) lock(false); else if (locked) lock(true); return; }
    const f = fingers.get(e.pointerId); if (!f) return; fingers.delete(e.pointerId); if (f.id) up(f.id);
  };
  addEventListener('pointermove', motion, { passive: true }); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, end);
  for (const t of ['touchstart', 'touchmove']) for (const q of [stage, root]) q.addEventListener(t, e => { if (G.state === 'play' && e.cancelable) e.preventDefault(); }, { passive: false }); // no scrolling, zooming or magnifier while playing
  addEventListener('contextmenu', e => e.preventDefault());
  strip.addEventListener('pointerup', e => { const b = e.target.closest('[data-wear]'); if (!b) return; strip.classList.remove('on'); act.wear(b.dataset.wear); buzz(12); });

  T.reset = () => { for (const f of fingers.values()) if (f.id) E[f.id].classList.remove('on'); fingers.clear(); for (const k in held) held[k] = 0; thumb = null; locked = boost = rim = false; stick.x = stick.y = 0; nub.style.transform = pad.style.transform = ''; pad.className = ''; locker.className = ''; strip.classList.remove('on'); mouse.l = mouse.r = false; for (const k of ['Space', 'KeyZ', 'KeyX', 'ShiftLeft']) key[k] = false; downT = 0; };

  /* Sizes follow the height of the screen, so the same thumb reach works on a small phone, a large one and a tablet. */
  const own = id => save.pad?.[id] || {};
  T.isOff = id => own(id).off ?? !!ITEM[id][7]?.off; T.size = id => own(id).s || ITEM[id][6];
  T.set = (id, o) => { (save.pad ||= {})[id] = { ...own(id), ...o }; T.place(id); };
  T.el = id => id === 'stick' ? pad : E[id];
  /* The middle of a button on the screen, and its width. The whole of it always stays on the screen. */
  T.spot = id => {
    const { w, h, u, safe: [st, sr, sb, sl] } = T, [ax, x, ay, y] = own(id).p || ITEM[id][5], d = Math.max(id === 'stick' ? 70 : 40, T.size(id) * u), L = sl, R = w - sr, B = h - sb * 0.6, r = d / 2;
    return [clamp(ax === 'l' ? L + x * u : R - x * u, Math.min(L, r) + r, w - Math.min(sr, r) - r), clamp(ay === 't' ? st + y * u : B - y * u, st + r + 2, B - r - 2), d];
  };
  T.place = id => { const [x, y, d] = T.spot(id), q = T.el(id).style, px = v => `${Math.round(v * 10) / 10}px`; q.width = q.height = px(d); q.left = px(x - d / 2); q.top = px(y - d / 2); T.el(id).classList.toggle('off', T.isOff(id)); if (id === 'stick') { rx = x; ry = y; T.R = d / 2; } };
  /* Remember a place by its nearest edges, so that it means the same thumb reach on another screen. */
  T.move = (id, x, y) => { const { w, h, u, safe: [st, sr, sb, sl] } = T, n = v => Math.round(v / u * 10) / 10, l = x < w / 2, t = y < h * 0.4; T.set(id, { p: [l ? 'l' : 'r', n(l ? x - sl : w - sr - x), t ? 't' : 'b', n(t ? y - st : h - sb * 0.6 - y)] }); };
  T.layout = (w, h, rot, safe) => { Object.assign(T, { w, h, rot, safe, sl: safe[3], sr: safe[1], sb: safe[2] }); T.u = clamp(Math.min(h / 390, w / 760), 0.7, 1.22) * (save.btn || 1); document.body.style.setProperty('--u', T.u); for (const [id] of ITEMS) T.place(id); T.laid?.(); };
  const put = (el, k, v) => { const id = k + (el.id || ''); if (shown[id] !== v) { shown[id] = v; return true; } return false; };
  const show = (id, v) => { v = v && !T.isOff(id); if (put(E[id], 'v', v)) { E[id].classList.toggle('gone', !v); if (!v && [...fingers.values()].some(f => f.id === id)) { for (const [p, f] of fingers) if (f.id === id) f.id = null; held[id] = 0; E[id].classList.remove('on'); hold[id]?.(false); } } };
  const fill = (id, v) => { v = Math.round(clamp(v) * 40) / 40; if (put(E[id], 'r', v)) E[id].style.setProperty('--p', v); };
  /* Once a frame: the keys that follow from the stick, and the buttons that come and go with what the suit is doing. */
  T.tick = dt => {
    if (locked && !thumb) { stick.x = 0; stick.y = 1; }
    rest = stick.y > 0.1 ? 0 : rest + dt; if (rest > 0.35 || me.spent) boost = false; if (downT && (downT += dt) > 0.24) key.KeyZ = !me.dive; if (me.dive) boost = false; key.ShiftLeft = (boost || rim) && !key.KeyZ;
    const air = me.alive && !me.ground; if (locked && !air && was) lock(false); was = air; // landing ends the flight, so the suit does not walk on
    if (put(root, 'air', air)) { E.up.querySelector('svg:not(.ring)').outerHTML = icon(air ? 'up' : 'jump'); }
    const inside = !!(G.room?.on || G.room?.foot), can = inside ? null : a.near?.(), tip = inside ? G.room.prompt || '' : can?.tip || ''; if (put(root, 'in', inside)) { root.classList.toggle('in', inside); if (inside) lock(false); } if (tip && put(E.use, 't', tip)) E.use.querySelector('em').textContent = tip;
    for (const id of ['fire', 'fire2', 'beam', 'lotus', 'missile', 'boost']) show(id, !inside);
    show('down', air && me.hero !== 2); show('leap', me.alive && me.ground && !inside); if (put(E.down, 'on', !!me.dive)) E.down.classList.toggle('lit', !!me.dive); show('hero', air && !me.hero && !me.hop && !me.dive && me.below > 5); for (const id of ['dodge', 'dodgeL', 'dodgeR']) show(id, air && !me.hero); show('slow', air && !me.hero); show('cruise', air && !me.hero); show('again', !!G.over && !$('racecard')?.classList.contains('on')); show('helmet', !!G.helmet?.can); show('time', !inside); show('cam', !inside); if (put(E.cruise, 'on', locked)) E.cruise.classList.toggle('lit', locked); show('use', !!tip); show('exit', me.alive && me.ground && !inside && !G.room?.frozen);
    if (put(E.boost, 'on', key.ShiftLeft)) E.boost.classList.toggle('lit', key.ShiftLeft); if (put(pad, 'rim', rim || boost)) pad.classList.toggle('fast', rim || boost);
    fill('boost', me.en); fill('beam', me.bc); fill('lotus', me.tc); fill('missile', me.ammo / a.cfg().missiles); fill('fire', 1); fill('fire2', 1); const n = Math.floor(me.ammo); if (put(E.missile, 'n', n)) E.missile.querySelector('b').textContent = n;
    if (put(E.lotus, 'dim', me.en < 0.33 && !me.tc)) E.lotus.classList.toggle('dim', me.en < 0.33 && !me.tc); if (put(E.beam, 'dim', !!me.spent)) E.beam.classList.toggle('dim', !!me.spent); if (put(E.missile, 'dim', n < 1)) E.missile.classList.toggle('dim', n < 1);
    const g = a.cfg().glow; if (put(root, 'glow', g)) root.style.setProperty('--glow', g);
    if (put(root, 'words', (save.flown || 0) < 180)) root.classList.toggle('words', (save.flown || 0) < 180); if ((save.flown || 0) < 180) save.flown = (save.flown || 0) + dt; // small words under the pictures for the first three minutes
  };
  T.suits = html => { strip.innerHTML = html; };
  return T;
}
