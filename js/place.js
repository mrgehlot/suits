/* Which map is played. Chosen on the start page or in the menu; changing it loads the page again, because a whole town is built at the start. */
let id = window.MAP; try { id ||= JSON.parse(localStorage.getItem('stormglass') || '{}').map; } catch {}
export const NY = id === 'newyork';
/* What is played in New York for now: the other modes use places of the game's own city. */
export const NY_MODES = ['school', 'free', 'patrol', 'rampage'], NY_PARTS = ['./upgrades.js', './helmet.js', './weather.js'];
