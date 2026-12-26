/* What the game asks of the page it lives on, for a page of its own: `room` (hearing the other players in a battle) and `db`
   (the shared race board). There is no server. The players' browsers talk to each other directly over WebRTC; public Nostr
   relays only introduce them, and see nothing but encrypted greetings (Trystero does that part, see trystero.js).
   Players meet when they have the same crew code, which is in the link they were sent: .../#crew=abcd2345 */
const CREW = 'stormglass-crew', BOARD = 'stormglass-board', APP = 'stormglass-flying-suits-1', $ = id => document.getElementById(id);
const get = k => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const tidy = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24), wait = ms => new Promise(r => setTimeout(r, ms));
const fresh = () => [...crypto.getRandomValues(new Uint8Array(10))].map(n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');

const inLink = () => tidy(new URLSearchParams(location.hash.slice(1)).get('crew'));
let crew = inLink() || tidy(get(CREW)) || fresh();
/* The code stays in the address, so that a copied address or an icon on the Home Screen leads to the same friends. */
const keep = () => { put(CREW, crew); history.replaceState(null, '', `#crew=${crew}`); };
keep();
addEventListener('hashchange', () => { const c = inLink(); if (c && c !== crew) location.reload(); });

/* ---------- the one connection, shared by battles and the race board ---------- */
let net = null;
function connect() {
  return net ||= (async () => {
    const T = await import('./trystero.js'), room = T.joinRoom({ appId: APP, password: crew, identity: 'none', relayConfig: { warnOnRelayFailure: false } }, 'crew');
    const { peerId } = await room.getSelf(), pose = room.makeAction('pose'), runs = room.makeAction('runs'), N = { room, id: peerId, pose, runs, fast: new Map(), hear: () => {}, left: () => {} };
    const open = p => {
      /* Positions go over a channel of their own that never repeats a lost message: the next one says it all again. */
      const c = room.getPeers()[p]?.connection; if (!c || N.fast.has(p)) return;
      try { const d = c.createDataChannel('pose', { negotiated: true, id: 901, ordered: false, maxRetransmits: 0 }); N.fast.set(p, d); d.onmessage = e => { if (typeof e.data === 'string' && e.data.length < 8192) try { N.hear(p, JSON.parse(e.data)); } catch {} }; } catch (e) { console.warn('No fast channel', e.message); }
    };
    pose.onMessage((d, { peerId: p }) => N.hear(p, d)); runs.onMessage((d, { peerId: p }) => board.merge(d, p));
    room.onPeerJoin(({ peerId: p }) => { open(p); board.greet(p); N.joined?.(p); });
    room.onPeerLeave(({ peerId: p }) => { N.fast.delete(p); N.left(p); });
    room.onError(e => console.warn('Connection:', e.code));
    N.tell = m => { const t = JSON.stringify(m), slow = []; for (const p of Object.keys(room.getPeers())) { const d = N.fast.get(p); if (d?.readyState === 'open') { if (d.bufferedAmount < 16384) try { d.send(t); } catch {} } else slow.push(p); } if (slow.length) pose.send(m, { target: slow }).catch(() => {}); };
    /* True once there is somebody to talk to, or at least a relay that can introduce us. */
    N.up = () => Object.keys(room.getPeers()).length > 0 || Object.values(T.getRelaySockets()).some(s => s?.readyState === 1);
    return N;
  })().catch(e => { net = null; throw e; });
}

/* ---------- battles ---------- */
const room = { async join(name) {
  const N = await connect(); for (let i = 0; i < 100 && !N.up(); i++) await wait(100); if (!N.up()) throw new Error('no relay answers');
  const others = new Map(); let mine = null, n = 0, on = true, list = null; const start = performance.now(), post = () => { if (on) N.tell({ r: name, n: ++n, p: mine }); }, beat = setInterval(() => { post(); for (const [k, o] of others) if (performance.now() - o.at > 6000) { others.delete(k); list = null; } }, 1000);
  N.hear = (p, m) => { if (!on || m?.r !== name || !Number.isFinite(m.n)) return; const o = others.get(p); if (m.bye) { others.delete(p); list = null; return; } if (o && m.n <= o.n && m.n > o.n - 1000) return; others.set(p, { n: m.n, at: performance.now(), presence: m.p && typeof m.p === 'object' ? m.p : {} }); list = null; };
  N.left = p => { others.delete(p); list = null; }; N.joined = post;
  return {
    peers: () => list ||= [{ peer: N.id, sameTab: true, isMe: true, kind: 'viewer', presence: mine || {} }, ...[...others].map(([k, o]) => ({ peer: k, sameTab: false, isMe: false, kind: 'viewer', presence: o.presence }))],
    connected: () => navigator.onLine !== false,
    async presence(p) { mine = { ...mine, ...p }; if (mine.s === null) delete mine.s; list = null; post(); },
    async leave() { if (!on) return; on = false; clearInterval(beat); N.hear = () => {}; N.left = () => {}; N.joined = null; for (let i = 0; i < 3; i++) N.tell({ r: name, n: ++n, bye: true }); },
  };
} };

/* ---------- the race board: every device keeps a copy, and any two that meet give each other the faster times ---------- */
const board = {
  docs: (() => { try { const d = JSON.parse(get(BOARD) || '{}'); return d && typeof d === 'object' ? d : {}; } catch { return {}; } })(), watch: new Set(),
  good: r => r && typeof r === 'object' && Number.isFinite(r.t) && r.t >= 5 && r.t <= 3600 && typeof r.ghost === 'string' && r.ghost.length < 120000 && Array.isArray(r.splits) && r.splits.length < 100 && r.splits.every(Number.isFinite),
  snap() { return { empty: !Object.keys(this.docs).length, metadata: { fromCache: false }, docs: Object.entries(this.docs).map(([p, d]) => { const i = p.lastIndexOf('/'); return { path: p.slice(0, i), id: p.slice(i + 1), data: () => d }; }) }; },
  show() { for (const [path, f] of this.watch) { const s = this.snap(); s.docs = s.docs.filter(d => d.path === path); s.empty = !s.docs.length; f(s); } },
  put(p, d) { this.docs[p] = d; put(BOARD, JSON.stringify(this.docs)); this.show(); },
  greet(p) { if (Object.keys(this.docs).length) net?.then(N => N.runs.send(this.docs, { target: p })).catch(() => {}); },
  merge(d) { if (!d || typeof d !== 'object') return; for (const [p, r] of Object.entries(d).slice(0, 20)) if (/^race-[a-z0-9]{1,20}\/[a-z]{1,20}$/.test(p) && this.good(r) && !(this.docs[p]?.t <= r.t)) this.put(p, { v: 1, t: r.t, suit: String(r.suit).slice(0, 20), splits: r.splits, ghost: r.ghost, at: Number.isFinite(r.at) ? r.at : 0 }); },
};
const db = {
  collection: path => ({ onSnapshot(f) { const w = [path, f]; board.watch.add(w); setTimeout(() => board.show(), 0); return () => board.watch.delete(w); } }),
  doc: p => ({ get: async () => ({ exists: !!board.docs[p], data: () => board.docs[p] }), async set(d) { board.put(p, d); net?.then(N => N.runs.send({ [p]: d })).catch(() => {}); } }),
};

window.claude = { async use(what) {
  if (what === 'room') return room;
  if (what === 'db') { connect().catch(e => console.warn('No connection to other players:', e.message)); return db; }
  return null;
} };

/* ---------- the invitation, in the hangar's menu ---------- */
const box = $('friends');
if (box) {
  box.innerHTML = '<summary>Play with friends</summary><div style="display:grid;gap:10px"><p>Send friends your link. Everyone who opens it is in your crew: you meet in Team battle, and race times pass between you whenever two of you have the game open at the same time.</p><button class="wide" id="invite">Share the friends link</button><label style="display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:center">Crew code<input id="crew" maxlength="24" autocomplete="off" autocapitalize="off" spellcheck="false" style="font:inherit;color:inherit;background:var(--field);border:0;border-radius:4px;min-height:44px;padding:0 10px;width:100%;user-select:text;-webkit-user-select:text"></label><button class="wide" id="crewgo" hidden>Join this crew</button></div>';
  const inp = $('crew'), go = $('crewgo'), b = $('invite'); inp.value = crew; inp.oninput = () => { const c = tidy(inp.value); go.hidden = c === crew || c.length < 6; };
  for (const t of ['keydown', 'keyup']) inp.addEventListener(t, e => e.stopPropagation());
  go.onclick = () => { crew = tidy(inp.value); keep(); location.reload(); };
  b.onclick = async () => {
    const url = `${location.origin}${location.pathname}#crew=${crew}`;
    if (navigator.share && matchMedia('(pointer:coarse)').matches) return navigator.share({ title: 'Stormglass', url }).catch(() => {});
    try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } catch { b.textContent = url; } setTimeout(() => { b.textContent = 'Share the friends link'; }, 4000);
  };
}
