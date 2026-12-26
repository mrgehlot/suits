/* Points, and the workbench in the lab where they are spent. The numbers and prices are in progress.js. */
import { Progress, TRACKS, PAINTS } from './progress.js';
import { M, glow } from './kit.js';
import { plug } from './plug.js';

const BENCH = [7.6, -7.6, -0.5], HP = Math.PI / 2; // where it stands in the lab, and how far it is turned
const nice = n => n.toLocaleString('en-US');

export default kit => {
  const { THREE, G, save, store, war, SCHEMES } = kit; let draw = null, shown = [];
  const P = G.progress = new Progress({ save, store, refresh: () => kit.retune(), show: (n, text) => { shown.push({ n, text, t: 0 }); if (shown.length > 3) shown.shift(); draw?.(); } });
  G.earn = (n, text) => P.earn(n, text);
  for (const id in SCHEMES) for (const [n, p] of Object.entries(PAINTS)) SCHEMES[id][n] = p.v;
  let best = 0; // patrol waves already paid for

  return {
    id: 'upgrades',
    tune: c => P.tune(c),
    locked: (id, name) => PAINTS[name] && !P.owns(name) ? `${nice(PAINTS[name].price)} points in the lab` : '',
    on: {
      end(mode, r) { if (mode === 'gates') P.earn(r?.best ? 250 : 120, 'Gate run finished'); if (mode === 'rampage') P.earn(Math.min(200, Math.round((r?.score || 0) / 60)), 'Rampage'); },
    },
    always(dt) {
      P.stock(plug.mode?.id === 'race'); // races are flown with every suit as it was built
      if (G.mode === 'patrol' && !plug.mode) { const w = war.wave - 1; if (w > best && war.wave > 1) { best = w; P.earn(40 + 10 * Math.min(10, w), `Wave ${w} cleared`); } if (war.wave <= 1) best = 0; }
      for (const s of shown) s.t += dt; shown = shown.filter(s => s.t < 3.2);
    },
    /* what was just earned, low in the middle, out of the way of the crosshair */
    over({ c, words, ink, glow: g, vw, vh, touch }) {
      if (!shown.length) return; c.textAlign = 'center'; shown.forEach((s, i) => { c.globalAlpha = Math.min(1, s.t * 6, (3.2 - s.t) * 2); const y = vh * (touch ? 0.68 : 0.72) + i * 24 - Math.min(1, s.t * 4) * 8; c.font = '600 17px Saira, sans-serif'; const a = `+${nice(s.n)} `, b = `points${s.text ? `, ${s.text[0].toLowerCase()}${s.text.slice(1)}` : ''}`, w = c.measureText(a).width, L = c.measureText(b).width; c.textAlign = 'left'; c.fillStyle = g; words(a, vw / 2 - (w + L) / 2, y); c.fillStyle = ink; words(b, vw / 2 - (w + L) / 2 + w, y); }); c.globalAlpha = 1; c.font = '600 13px Saira, sans-serif';
    },

    lab({ I, F, L, make, node, alma }) {
      const [x, z, ry] = BENCH, o = node(x, 0, z); o.rotation.y = ry;
      make(k => {
        // a heavy top on two drawer blocks, with a lit edge
        k.box(M.pearl, 2.9, 0.09, 1.0, 0, 0.9, 0, { r: 0.03, seg: 2 }); k.box(M.dark, 2.74, 0.05, 0.86, 0, 0.85, 0); k.box(glow('#9ff0df', 0.5), 2.7, 0.012, 0.01, 0, 0.872, 0.44); k.box(M.rubber, 1.5, 0.008, 0.62, 0.1, 0.99, 0.08, { r: 0.003 });
        for (const s of [-1, 1]) { k.box(M.dark, 0.62, 0.78, 0.8, s * 1.06, 0.07, 0, { r: 0.025, seg: 2 }); for (let i = 0; i < 4; i++) { k.box(M.pearl, 0.55, 0.165, 0.02, s * 1.06, 0.1 + i * 0.185, 0.405, { r: 0.008 }); k.box(M.gold, 0.2, 0.014, 0.022, s * 1.06, 0.215 + i * 0.185, 0.425, { r: 0.005 }); } k.box(M.iron, 0.58, 0.07, 0.72, s * 1.06, 0, 0); }
        // the arm that carries the display
        k.box(M.iron, 0.3, 0.05, 0.22, 0, 0.99, -0.4, { r: 0.01 }); k.bar(M.steel, [0, 1.0, -0.4], [0, 1.52, -0.44], 0.03, 14); k.box(M.dark, 1.72, 0.92, 0.045, 0, 1.4, -0.42, { r: 0.02, seg: 2, rx: -0.09 }); k.box(M.gold, 1.74, 0.012, 0.05, 0, 1.395, -0.375, { rx: -0.09 });
        // a boot thruster opened up on the mat
        k.cyl(M.steel, 0.1, 0.13, 0.2, -0.32, 1.0, 0.12, { n: 28 }); k.cyl(M.iron, 0.075, 0.075, 0.03, -0.32, 1.19, 0.12, { n: 24 }); k.cyl(glow('#8fe9ff', 0.6), 0.05, 0.05, 0.012, -0.32, 1.216, 0.12, { n: 20 }); for (let i = 0; i < 10; i++) { const a = i * 0.6283; k.box(M.gold, 0.012, 0.13, 0.03, -0.32 + Math.sin(a) * 0.118, 1.03, 0.12 + Math.cos(a) * 0.118, { ry: a }); }
        // four small missiles in a rack
        k.box(M.dark, 0.5, 0.03, 0.26, 0.42, 1.0, -0.02, { r: 0.008 }); for (let i = 0; i < 4; i++) { const X = 0.25 + i * 0.113; k.cyl(M.pearl, 0.026, 0.026, 0.3, X, 0.915, -0.02, { n: 16, rx: HP }); k.cyl(M.gold, 0.002, 0.026, 0.075, X, 1.0275, 0.167, { n: 16, rx: HP }); k.cyl(M.dark, 0.028, 0.028, 0.04, X, 1.045, -0.15, { n: 16, rx: HP }); }
        // a hand lens on a jointed arm, a tray of screws, two screwdrivers
        k.cyl(M.iron, 0.07, 0.08, 0.03, 1.2, 0.99, -0.25, { n: 24 }); k.bar(M.steel, [1.2, 1.02, -0.25], [1.12, 1.5, -0.2], 0.012, 10); k.bar(M.steel, [1.12, 1.5, -0.2], [0.86, 1.42, 0.1], 0.012, 10); k.ring(M.dark, 0.09, 0.014, 0.8, 1.4, 0.16, { rx: 1.25, n: 32, k: 8 }); k.ring(glow('#fff2e0', 0.6), 0.078, 0.005, 0.8, 1.394, 0.16, { rx: 1.25, n: 32, k: 6 });
        k.box(M.steel, 0.22, 0.02, 0.15, -1.1, 0.99, 0.18, { r: 0.006 }); for (let i = 0; i < 12; i++) k.cyl(M.gold, 0.008, 0.008, 0.012, -1.18 + (i % 6) * 0.032, 1.01, 0.14 + (i > 5 ? 0.07 : 0), { n: 8 }); for (let i = 0; i < 2; i++) { k.bar(M.steel, [-0.95 + i * 0.05, 1.005, 0.0], [-0.9 + i * 0.05, 1.005, 0.2], 0.005, 8); k.bar(i ? M.gold : M.dark, [-0.9 + i * 0.05, 1.008, 0.2], [-0.875 + i * 0.05, 1.008, 0.31], 0.013, 10); }
      }, o);
      { const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hx = 1.45 * c + 0.5 * s, hz = 1.45 * s + 0.5 * c; I.made.lab.boxes.push({ x0: x - hx * 0.93, x1: x + hx * 0.93, y0: F.y, y1: F.y + 2.3, z0: z - hz * 0.93, z1: z + hz * 0.93 }); }
      // the display: how far every part has come
      const cv = document.createElement('canvas'); cv.width = 768; cv.height = 400; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.64, 0.854), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); face.position.set(0, 1.86, -0.393); face.rotation.x = -0.09; o.add(face);
      draw = () => {
        const c = cv.getContext('2d'); c.fillStyle = '#08191d'; c.fillRect(0, 0, 768, 400); c.fillStyle = '#e9e4d2'; c.font = '700 34px Saira, sans-serif'; c.fillText('Upgrades', 32, 54); c.textAlign = 'right'; c.fillStyle = '#ffc890'; c.fillText(`${nice(P.bank)} points`, 736, 54); c.textAlign = 'left'; c.fillStyle = 'rgba(159,240,223,.35)'; c.fillRect(32, 74, 704, 2);
        TRACKS.forEach((t, i) => { const y = 118 + i * 48, l = save.up[t.id]; c.fillStyle = '#e9e4d2'; c.font = '600 25px Saira, sans-serif'; c.fillText(t.name, 32, y); for (let k = 0; k < 3; k++) { c.fillStyle = k < l ? '#9ff0df' : 'rgba(159,240,223,.16)'; c.fillRect(372 + k * 74, y - 19, 64, 20); } c.fillStyle = 'rgba(233,228,210,.75)'; c.font = '500 21px Saira, sans-serif'; c.fillText(l ? t.step[l - 1] : 'As built', 608, y - 2); }); tex.needsUpdate = true;
      }; draw(); document.fonts?.load?.('600 25px Saira').then(() => draw());

      const say = t => { I.line(t); alma.say(t, false); };
      const main = (line = '') => I.open({ title: 'Workbench', text: line || `You have ${nice(P.bank)} points. What you fit here goes on every suit.`, list: [
        ...TRACKS.map(t => { const n = P.next(t); return [t.name, () => { if (!n) return main(`${t.name}: that is as far as it goes.`); const no = P.buy(t.id); if (no) return main(no); kit.sfx.plate(); setTimeout(() => kit.sfx.ring(), 160); draw(); main(`${t.name}, level ${n.level} fitted: ${n.step}. ${nice(P.bank)} points left.`); }, n ? `${n.step} for ${nice(n.price)}. Now level ${n.level - 1}` : `Level 3 of 3, ${t.step[2]}`]; }),
        ['Paints', () => paints(), `${save.paints.length} of ${Object.keys(PAINTS).length} bought`]] });
      const paints = (line = '') => I.open({ title: 'Paints', text: line || `You have ${nice(P.bank)} points. A paint you buy can go on any suit, here or in the menu.`, list: [
        ...Object.entries(PAINTS).map(([n, p]) => { const own = P.owns(n), c = save.custom[save.suit] || {}, on = own && c.main === p.v[0] && c.second === p.v[1]; return [`<i style="display:inline-block;width:34px;height:14px;margin-right:8px;vertical-align:-1px;border-radius:3px;background:linear-gradient(90deg,${p.v[0]} 0 50%,${p.v[1]} 50% 82%,${p.v[2]} 82%)"></i>${n}`, () => { if (!own) { const no = P.buyPaint(n); if (no) return paints(no); kit.sfx.ring(); draw(); } save.custom[save.suit] = { ...save.custom[save.suit], main: p.v[0], second: p.v[1], glow: p.v[2], finish: p.v[3] }; store(); const cfg = kit.cfg(save.suit); Object.assign(kit.suit.cfg, { main: cfg.main, second: cfg.second, glow: cfg.glow, finish: cfg.finish }); kit.suit.paint(kit.suit.cfg); L.arrive?.(); paints(`${n} is on ${kit.SUITS[save.suit].name}.`); }, own ? on ? 'On this suit' : 'Yours. Put it on this suit' : `${nice(p.price)} points`, on]; }),
        ['Back', () => main(), 'To the workbench']] });
      const fx = Math.sin(ry), fz = Math.cos(ry); L.spots.push({ x: x + fx * 1.1, z: z + fz * 1.1, r: 1.7, tip: 'Use the workbench', act: () => { main(); say(P.bank < 300 && !Object.values(save.up).some(Boolean) ? 'This is where points become better parts. The city calls for help all day; answer it and the bench will have something to do.' : `${nice(P.bank)} points to spend.`); } });
    },
  };
};
