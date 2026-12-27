/* The live link between players in a battle. It uses the page's own `room`: everyone who has the page open and joins the same
   name hears the others, with no server of ours. Each page keeps sending its whole present state, about 20 times a second, and
   nothing else. A lost message therefore never matters, because the next one says it all again.
   What arrives comes from another device and may be anything, so read() lets through only what makes sense. */
const PROTO = 2, ROOM = 'battle-1', late = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms, undefined))]);
/* A room's name as people type it, and as it travels: capitals, spaces and signs make no difference, so "Red Falcon" and "red-falcon"
   are one room. The room service takes only plain letters, so any other alphabet travels as a number made from the name. */
export const roomKey = s => [...String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')].slice(0, 24).join('');
export const roomName = s => [...String(s ?? '').normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}' _-]/gu, '').replace(/\s+/g, ' ').trimStart()].slice(0, 24).join('');
const wire = k => { if (/^[a-z0-9]+$/.test(k)) return k; let a = 5381, b = 52711; for (const c of k) { const n = c.codePointAt(0); a = Math.imul(a, 33) ^ n; b = Math.imul(b, 31) + n | 0; } return `x_${(a >>> 0).toString(36)}_${(b >>> 0).toString(36)}`; };
export const clock = () => performance.now() / 1000;

export class Link {
  /* key: a room's name through roomKey(), or '' for the place where everyone meets */
  constructor(key = '') { this.room = key ? `${ROOM}-${wire(key)}` : ROOM; this.hall = null; this.why = ''; this.heard = new Map(); this.me = null; this.lost = 0; this.dead = false; }
  /* '' when connected, or the reason in plain words. */
  async open() {
    try {
      const room = await late(window.claude?.use ? window.claude.use('room') : Promise.resolve(null), 15000); if (this.dead) return 'closed';
      if (!room) return 'This page cannot reach other players here. Reload the page and try again.';
      const hall = await late(room.join(this.room), 12000); if (this.dead) { hall?.leave(); return 'closed'; } if (!hall) return 'The connection to other players is taking too long. Try again in a moment.'; this.hall = hall;
      for (let i = 0; i < 40 && !this.self(); i++) await new Promise(r => setTimeout(r, 100)); if (this.dead) return 'closed'; return this.self() ? '' : 'The connection to other players did not start. Try again in a moment.';
    } catch (e) { return e?.code === 'limit_reached' ? 'Too many people are connected right now. Try again later.' : e?.code === 'not_granted' || e?.code === 'not_permitted' ? 'This device cannot join live play.' : 'The connection to other players failed. Try again in a moment.'; }
  }
  self() { return this.me ||= this.hall?.peers().find(p => p.sameTab)?.peer || null; }
  send(state) { return this.hall?.presence({ s: { ...state, V: PROTO, T: Math.round(clock() * 1000) } }).catch(e => { this.trouble = e?.code; }); }
  /* Hears everyone who is here: [{ peer, state, base, buf }], and calls got(peer, state, sent) for each new state. */
  read(got) {
    const now = clock(), here = new Set(); if (!this.hall) return here; const up = this.hall.connected(); this.lost = up ? 0 : this.lost || now;
    for (const p of this.hall.peers()) {
      if (p.sameTab || p.kind !== 'viewer') continue; const s = p.presence?.s; if (!s || !Number.isFinite(s.T)) continue; if (s.V !== PROTO) { this.odd = now; continue; } here.add(p.peer);
      let h = this.heard.get(p.peer); if (h && h.raw === s) continue; const sent = s.T / 1000, d = now - sent; if (h && sent <= h.sent) continue;
      if (!h) this.heard.set(p.peer, h = { base: d, buf: 0.12, wait: [], at: now }); h.raw = s; h.sent = sent; h.at = now;
      /* The two devices' clocks do not agree. The quickest message so far gives the difference; the spread of the others gives how far behind to play them. */
      h.base = Math.min(h.base + 0.0002, d); h.wait.push(d - h.base); if (h.wait.length > 60) h.wait.shift(); const w = [...h.wait].sort((a, b) => a - b), want = Math.min(0.3, 0.06 + w[Math.floor(w.length * 0.92)]); h.buf += (want - h.buf) * (want > h.buf ? 0.25 : 0.02);
      got(p.peer, s, sent);
    }
    for (const k of this.heard.keys()) if (!here.has(k)) this.heard.delete(k); return here;
  }
  /* The moment of another device's time that should be on the screen now. */
  when(peer) { const h = this.heard.get(peer); return h ? clock() - h.base - h.buf : 0; }
  quiet(peer) { const h = this.heard.get(peer); return h ? clock() - h.at : 99; }
  get off() { return this.lost && clock() - this.lost > 3; }
  close() { this.dead = true; try { this.hall?.presence({ s: null })?.catch?.(() => {}); this.hall?.leave()?.catch?.(() => {}); } catch {} this.hall = null; this.heard.clear(); }
}
