/* Points the player keeps, and what they buy. Points come from emergencies and other modes through earn(); the bench in
   the lab spends them. Everything is stored with the other choices in `save` (bank, earned, up, paints). */
export const TRACKS = [
  { id: 'palm', name: 'Palm blasts', what: 'Every shot hits harder', step: ['20% harder', '40% harder', '65% harder'], price: [300, 700, 1300] },
  { id: 'beam', name: 'Chest and lotus beam', what: 'Both beams cut faster', step: ['25% stronger', '50% stronger', '80% stronger'], price: [350, 800, 1500] },
  { id: 'miss', name: 'Missile racks', what: 'More missiles on board', step: ['2 more', '4 more', '6 more'], price: [300, 700, 1300] },
  { id: 'speed', name: 'Thrusters', what: 'Higher speed, with and without boost', step: ['8% faster', '16% faster', '25% faster'], price: [400, 900, 1700] },
  { id: 'plate', name: 'Armour', what: 'Takes more hits', step: ['20 more', '40 more', '65 more'], price: [300, 700, 1300] },
  { id: 'cell', name: 'Power cell', what: 'Boost and beams last longer', step: ['15% longer', '35% longer', '60% longer'], price: [350, 800, 1500] },
];
/* Paint anyone can put on any suit once it is bought: main plates, second plates, light, finish. */
export const PAINTS = {
  'Northern lights': { v: ['#1d3f52', '#5d3a78', '#8ff5dc', 'pearl'], price: 500 },
  'Rescue orange': { v: ['#d9501f', '#e4e1d6', '#ffffff', 'satin'], price: 500 },
  'Midnight brass': { v: ['#15181c', '#b0843c', '#ffb45e', 'titanium'], price: 800 },
  'Glacier': { v: ['#d7e3ea', '#3f6f8f', '#7fb8ff', 'pearl'], price: 800 },
};
const PALM = [1, 1.2, 1.4, 1.65], BEAM = [1, 1.25, 1.5, 1.8], MISS = [0, 2, 4, 6], SPEED = [1, 1.08, 1.16, 1.25], PLATE = [0, 20, 40, 65], CELL = [1, 1.15, 1.35, 1.6];

export class Progress {
  /* save: the stored choices; store(): writes them; refresh(): puts the suit's numbers right after a change; show(n, text): the "+300" on the screen */
  constructor({ save, store, refresh, show }) {
    Object.assign(this, { save, store, refresh, show }); this.off = false; const n = v => Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
    save.bank = n(save.bank); save.earned = Math.max(n(save.earned), save.bank); save.up = save.up && typeof save.up === 'object' ? save.up : {}; for (const t of TRACKS) save.up[t.id] = Math.min(t.price.length, n(save.up[t.id])); save.paints = Array.isArray(save.paints) ? save.paints.filter(p => PAINTS[p]) : [];
  }
  get bank() { return this.save.bank; }
  earn(points, text = '') { const n = Math.max(0, Math.round(points) || 0); if (!n) return 0; this.save.bank += n; this.save.earned += n; this.store(); this.show?.(n, text); return n; }
  level(id) { return this.off ? 0 : this.save.up[id] || 0; }
  /* Races are flown with every suit as it left the workshop: stock(true) hides the upgrades, stock(false) gives them back. */
  stock(on) { if (this.off === !!on) return; this.off = !!on; this.refresh?.(); }
  /* A suit's numbers with everything that was bought for it. */
  tune(c) {
    const L = id => this.level(id); c.blast *= PALM[L('palm')]; c.beamK = BEAM[L('beam')]; c.missiles += MISS[L('miss')]; c.speed *= SPEED[L('speed')]; if (c.top) c.top *= SPEED[L('speed')]; c.armour += PLATE[L('plate')]; c.drain = 1 / CELL[L('cell')]; return c;
  }
  next(t) { const l = this.save.up[t.id] || 0; return l < t.price.length ? { level: l + 1, price: t.price[l], step: t.step[l] } : null; }
  /* Returns '' when bought, or the reason it was not. */
  buy(id) { const t = TRACKS.find(q => q.id === id), n = t && this.next(t); if (!n) return 'That is as far as it goes.'; if (this.save.bank < n.price) return `You need ${n.price - this.save.bank} more points for that.`; this.save.bank -= n.price; this.save.up[id] = n.level; this.store(); this.refresh?.(); return ''; }
  owns(p) { return this.save.paints.includes(p); }
  buyPaint(p) { const q = PAINTS[p]; if (!q || this.owns(p)) return ''; if (this.save.bank < q.price) return `You need ${q.price - this.save.bank} more points for that.`; this.save.bank -= q.price; this.save.paints.push(p); this.store(); return ''; }
}
