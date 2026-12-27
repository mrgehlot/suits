/* Is this one of the slower phones? They get a lighter game: simpler shapes sooner, cheaper surfaces, fewer cars and people, smaller shadow
   maps. Everything that differs asks for WEAK, so on every other phone and computer nothing changes.
   Decided once, before anything is built: by what the player chose under Settings, by what an earlier flight on this phone showed (save.light,
   set in tune() in main.js), or by the name of its graphics chip. */
let save = {}; try { save = JSON.parse(localStorage.getItem('stormglass') || '{}'); } catch {}
const touch = matchMedia('(pointer:coarse)').matches;
/* Chips of the Moto G, Redmi, Galaxy A and similar phones. Not here: Adreno 640 and up, Mali-G76 to G78 and G710 and up, Xclipse, Apple. */
const SLOW = [/Adreno[^\d]*([2-5]\d\d|60\d|61\d|620|70\d|710)\b/i, /Mali-(T\d+|G3\d|G5\d|G68)\b/i, /PowerVR.*(GE8|GM9|BXM|BXE)/i, /\b(BXM|BXE)-/i];
export const slowChip = name => SLOW.some(r => r.test(name));
function chip() { try { const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); return n; } catch { return ''; } }
const asked = save.quality === 'medium' || save.quality === 'high'; // a player who wants the full picture gets it
export const WEAK = touch && !asked && (save.light === 1 || slowChip(chip()));
