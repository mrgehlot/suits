/* Editing the buttons on a phone: every button of the game is on the screen at once. Drag one to move it, tap it to resize or remove it.
   Removed ones wait in the box in the middle, which shows either them or the picked button. Works over the paused game and in the hangar. */
import { ITEMS } from './touch.js';
const $ = id => document.getElementById(id), copy = o => JSON.parse(JSON.stringify(o || {}));

export function makeEditor({ T, save, store, icon, close }) {
  const B = document.body, root = $('touch'), veil = document.createElement('div'), box = document.createElement('div'); veil.id = 'edit'; box.id = 'ebox'; B.append(veil); root.append(box);
  const NAME = Object.fromEntries(ITEMS.map(q => [q[0], q])), idOf = el => el?.id === 'pad' ? 'stick' : el?.id?.slice(2);
  box.innerHTML = `<div class="r"><button id="eundo">Undo</button><button id="ereset">Reset</button><button id="eflip" aria-label="Move this box up or down">Move box</button><button id="edone">Done</button></div>
    <p id="etext"></p><div class="r pk"><button id="eless">Smaller</button><button id="emore">Bigger</button><button id="edrop">Remove</button></div><h3 id="eh">Removed, tap to bring back</h3><div id="etray"></div>`;
  let pick = null, drag = null, past = [], back = null;
  const keep = () => { past.push(copy(save.pad)); if (past.length > 60) past.shift(); };
  const relay = () => { for (const [id] of ITEMS) T.place(id); draw(); };

  function draw() {
    const q = pick && NAME[pick], on = ITEMS.filter(([id]) => !T.isOff(id)).map(([id]) => [id, ...T.spot(id)]), off = ITEMS.filter(([id]) => T.isOff(id));
    for (const [id] of ITEMS) T.el(id).classList.toggle('pick', id === pick);
    for (const [id, x, y, d] of on) T.el(id).classList.toggle('clash', on.some(([i, a, b, e]) => i !== id && Math.hypot(a - x, b - y) < (d + e) * 0.43));
    box.classList.toggle('has', !!q); const t = $('etext'); t.replaceChildren(); if (q) { const s = document.createElement('strong'); s.textContent = q[3]; t.append(s, q[7]?.keep ? `${q[4]}. This one has to stay.` : q[4]); } else t.textContent = 'Drag to move. Tap to resize or remove. A yellow ring means too close.';
    $('eless').disabled = !q || T.size(pick) <= least(pick); $('emore').disabled = !q || T.size(pick) >= most(pick); $('edrop').disabled = !q || !!q[7]?.keep; $('eundo').disabled = !past.length;
    $('eh').hidden = !off.length; $('etray').innerHTML = off.map(([id, ic, , name]) => `<button data-add="${id}">${icon(ic)}${name}</button>`).join('');
  }
  const least = id => id === 'stick' ? 80 : 40, most = id => id === 'stick' ? 170 : 120;
  const size = k => { if (!pick) return; keep(); T.set(pick, { s: Math.min(most(pick), Math.max(least(pick), Math.round(T.size(pick) * k))) }); draw(); };

  /* Fingers. Taken on the way down to the button, so that the game's own handling of it never starts. */
  root.addEventListener('pointerdown', e => {
    if (!T.edit) return; const el = e.target.closest('.tb,#pad'); if (!el) return; e.preventDefault(); e.stopPropagation(); if (drag) return;
    const id = idOf(el), [x, y] = T.at(e), [cx, cy] = T.spot(id); pick = id; drag = { p: e.pointerId, id, x, y, dx: cx - x, dy: cy - y, moved: false }; try { el.setPointerCapture(e.pointerId); } catch {} draw();
  }, true);
  addEventListener('pointermove', e => {
    if (drag?.p !== e.pointerId) return; const [x, y] = T.at(e); if (!drag.moved) { if (Math.hypot(x - drag.x, y - drag.y) < 5) return; drag.moved = true; keep(); box.classList.add('busy'); }
    T.move(drag.id, x + drag.dx, y + drag.dy);
  });
  const end = e => { if (drag?.p !== e.pointerId) return; if (drag.moved) { T.move(drag.id, ...T.spot(drag.id)); store(); } drag = null; box.classList.remove('busy'); draw(); };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  veil.addEventListener('pointerdown', () => { pick = null; draw(); });

  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const add = b.dataset.add;
    if (add) { keep(); T.set(add, { off: false }); pick = add; }
    else if (b.id === 'eless') size(1 / 1.12); else if (b.id === 'emore') size(1.12);
    else if (b.id === 'edrop') { keep(); T.set(pick, { off: true }); pick = null; }
    else if (b.id === 'eundo') { save.pad = past.pop(); pick = null; }
    else if (b.id === 'ereset') { keep(); save.pad = {}; pick = null; }
    else if (b.id === 'eflip') box.classList.toggle('low');
    else if (b.id === 'edone') return shut();
    store(); relay();
  });
  function shut() { T.edit = false; T.laid = null; drag = null; pick = null; draw(); for (const [id] of ITEMS) T.el(id).classList.remove('clash'); B.classList.remove('editing'); store(); back?.focus?.(); back = null; }
  return { open() { if ($('help').classList.contains('on')) close(); back = document.activeElement; T.reset(); T.edit = true; T.laid = draw; past = []; pick = null; box.classList.remove('low', 'busy'); B.classList.add('editing'); draw(); $('edone').focus({ preventScroll: true }); }, close: shut };
}
