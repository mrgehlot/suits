/* Where the add-on parts of the game plug in, so that each lives in its own file and none of them edits main.js.
   A part is a file in js/ whose default export is `kit => part`. List the file in PARTS. Everything in a part is optional:
     id          its name, also the name of its mode and of its saved data
     mode        { name, short, text, more(), scores, waves }   a button in the menu; short is its name on a phone, with no word over ten letters. scores: hits on the city count in war.score and show as in Rampage.
                 waves: patrol drones keep coming. In a part's mode the suit can be hurt.
     start()     its mode begins (also on restart); everything is already reset
     stop()      its mode ends: back to the menu, restart, or another mode. Hide what start() showed
     update(dt)  every frame of its mode, outdoors, after flight and combat
     always(dt)  every frame of play in every mode, outdoors
     frame(dt)   every frame of the game, indoors too, after the camera is placed
     hud(h)      in its mode, h = { c, mark(p, label, colour, size), words(text, x, y), line, ink, hot, glow, vw, vh, touch }
     over(h)     as hud, in every mode
     goal()      the line at the top while its mode runs
     dots()      [{ p, k }] for the small map: 0 a small dot, 1 the tower's mark, 2 an enemy
     key(e)      a key was pressed outdoors; return true to keep it from the game
     use()       return { tip, act } while something can be used outdoors: G, or the hand button on a phone. It comes before stepping out
     tune(c, id) change the numbers of a suit: speed, top, armour, missiles, blast, turn, beamK (beam damage), drain (energy use)
     locked(id, name)  a sentence when a paint scheme cannot be picked yet (add schemes to kit.SCHEMES[id])
     lab(X)      build something in the lab, with the same tools as lab(X) in roomlife.js
     actors()    objects that move, which must not be baked into the reflections
     on          { kill(d), points(n, text), gate(i, seconds), end(mode, result), wear(id) }                                       */
const PARTS = ['./upgrades.js', './calls.js', './boss.js', './battle.js', './helmet.js', './weather.js', './lines.js', './race.js']; // upgrades first; race.js last, because its tune() takes upgrades off for the race

import { CITY } from './place.js';
export const parts = [];
let mode = null;
const each = (f, ...a) => { for (const p of parts) p[f]?.(...a); };
const first = (f, ...a) => { for (const p of parts) { const r = p[f]?.(...a); if (r) return r; } return null; };

export const plug = {
  get mode() { return mode; },
  part: id => parts.find(p => p.id === id),
  async load(kit, MODES) {
    for (const f of [...PARTS.filter(p => (p !== './race.js' || CITY.race) && (p !== './lines.js' || CITY.lines)), ...(window.__parts || [])]) {
      try { const p = (await import(f)).default(kit); parts.push(p); if (p.mode) MODES[p.id] = p.mode; } catch (e) { kit.trouble(e); } // the rest of the game goes on without it
    }
  },
  begin(id) { this.end(); mode = parts.find(p => p.mode && p.id === id) || null; mode?.start?.(); },
  end() { const m = mode; mode = null; m?.stop?.(); },
  update(dt) { mode?.update?.(dt); each('always', dt); },
  frame(dt) { each('frame', dt); },
  hud(h) { mode?.hud?.(h); each('over', h); },
  dots() { return parts.length ? parts.flatMap(p => p.dots?.() || []) : []; },
  key: e => first('key', e),
  use: () => first('use'),
  tune(c, id) { each('tune', c, id); return c; },
  locked: (id, name) => first('locked', id, name),
  actors: () => parts.flatMap(p => p.actors?.() || []),
  async lab(X) { for (const p of parts) await p.lab?.(X); },
  tell(name, ...a) { for (const p of parts) p.on?.[name]?.(...a); },
};
