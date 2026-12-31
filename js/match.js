/* Lampblack online, the part without a page. The server only puts everyone's moves in order and gives each a time.
   Every browser runs sim.js and ai.js on that same list, so all of them work out the same match.
   Match keeps the shared match (S) and makes the player's own view of it (view): your roof is always lane 0,
   and your own moves show at once, before the server has sent them back. */
(function (root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js'), AI = root.AI || require('./ai.js'), { CFG, FIGHTERS, PEOPLES } = Sim;
  const LEAD = 3;      // the server stamps a move this many ticks ahead, so ticks up to there are settled
  const CUSHION = 5;   // ticks kept in hand on average, against uneven connections
  const FAR = 60;      // further behind than this, the match runs ahead without being drawn
  const DRAFT = 1e5;   // ids of fighters that are shown but not yet confirmed

  function hash(text) { // 53 bits, the same in every browser
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  // Two browsers can only share a match when their rules are the same to the letter.
  const VERSION = hash(Sim.text + AI.text);
  // The whole match in a few letters. Names are left out: they change nothing.
  // Keys are sorted, because a match that was saved and opened again may hold the same things in another order.
  const print = S => hash(JSON.stringify(S, (k, v) => k === 'events' || k === 'name' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v));
  const pack = S => JSON.parse(JSON.stringify(S, (k, v) => k === 'events' ? undefined : v));

  // A friend's name goes into the page, so only letters, digits and a few signs stay.
  const plain = name => Array.from(String(name == null ? '' : name).normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim()).slice(0, 16).join('').trim() || 'Player';

  // Computer players take the empty seats. Both teams are dealt the same peoples, so a duel has two equal allies.
  const BOTS = ['Juno', 'Orrin', 'Vesper'];
  function seat(start) {
    const stream = { rng: start.seed ^ 0x2f6e2b1 }, all = Object.keys(PEOPLES), taken = start.seats.filter(s => s.on).map(s => s.people);
    const bag = all.filter(k => !taken.includes(k)), deal = []; if (!bag.length) bag.push(...all);
    while (bag.length) deal.push(bag.splice(Math.floor(Sim.rnd(stream) * bag.length), 1)[0]);
    const dealt = [0, 0]; let bot = 0;
    return start.seats.map((s, i) => s.on ? { name: plain(s.name), people: Object.hasOwn(PEOPLES, s.people) ? s.people : all[i] } : { name: BOTS[bot++ % BOTS.length], people: deal[dealt[i >> 1]++ % deal.length], ai: 'normal' });
  }

  // Moves come from other people's browsers, so only the fields a move needs get through, each checked.
  const int = (v, top) => Number.isInteger(v) && v >= 0 && v <= top ? v : null, word = v => typeof v === 'string' ? v : '';
  function clean(raw) {
    const c = raw && typeof raw === 'object' ? raw : {}, k = word(c.k), at = Array.isArray(c.at) ? [int(c.at[0], CFG.COLS - 1), int(c.at[1], CFG.ROWS - 1)] : [null, null], path = c.path === 1 || c.path === 2 ? { path: c.path } : {};
    switch (k) {
      case 'build': return { k, type: word(c.type), c: int(c.c, CFG.COLS - 1) ?? -1, r: int(c.r, CFG.ROWS - 1) ?? -1 };
      case 'up': case 'path': return { k, at, ...path };
      case 'sell': return { k, at };
      case 'boss': return { k, element: word(c.element) };
      case 'buy': return { k, item: word(c.item) };
      case 'wear': case 'strip': return { k, at, item: word(c.item) };
      case 'move': return { k, at, c: int(c.c, CFG.COLS - 1) ?? -1, r: int(c.r, CFG.ROWS - 1) ?? -1 };
      case 'raid': return { k, type: word(c.type), target: int(c.target, 3) ?? -1 };
      case 'flare': return { k, x: int(c.x, 90) ?? -1, y: int(c.y, 210) ?? -1 };
      case 'mill': case 'ready': case 'dare': case 'over': return { k };
    }
    return { k: 'nothing' };
  }
  // Fighters are named by their tile, because an id may still differ while a move is on its way.
  function apply(S, pid, c) {
    if (c.at) { const f = S.units.find(u => u.f && !u.helper && u.lane === pid && u.c === c.at[0] && u.r0 === c.at[1]); c = { ...c, id: f ? f.id : -1 }; delete c.at; }
    return Sim.command(S, pid, c);
  }

  // The same match with your seat first: seat 0 is you, 1 your ally, 2 and 3 the rivals.
  function mirror(S, me) {
    const team = me >> 1, lane = u => ({ ...u, lane: u.lane ^ me });
    return {
      ...S, events: [], teams: [0, 1].map(i => ({ ...S.teams[i ^ team] })),
      players: S.players.map((_, i) => { const p = S.players[i ^ me]; return { ...p, id: i, team: i >> 1, jobs: Object.fromEntries(Object.entries(p.jobs).map(([k, v]) => [k, v.slice()])), bag: p.bag.slice(), shop: p.shop.slice(), stats: { ...p.stats }, incoming: p.incoming.map(q => ({ ...q, from: q.from ^ me })) }; }),
      units: S.units.map(u => ({ ...u, ...(u.items ? { items: u.items.slice() } : {}), lane: u.lane ^ me, from: u.from >= 0 ? u.from ^ me : u.from })), shots: S.shots.map(lane), ground: S.ground.map(lane), queue: S.queue.map(lane),
      result: S.result && { ...S.result, win: S.result.win < 0 ? S.result.win : S.result.win ^ team }
    };
  }
  function turn(e, me) {
    const q = { ...e }; if (q.lane != null) q.lane ^= me; if (q.team != null) q.team ^= me >> 1;
    if (q.e === 'raid') { q.from ^= me; q.to ^= me; } else if (q.from >= 0) q.from ^= me;
    if (q.e === 'over' && q.win >= 0) q.win ^= me >> 1;
    return q;
  }

  class Match {
    /* seat: 0 to 3. out: { move(text), print(wave, hash), end(hash, win), save(state), renamed(from, to), refused(why) } */
    constructor(seat, out) { this.seat = seat; this.out = out || {}; this.S = null; this.start = null; this.lines = 0; this.queue = []; this.safe = 0; this.acc = 0; this.pending = []; this.seq = 0; this.events = []; this.view = null; this.stale = true; this.fast = false; this.prints = 0; }
    get behind() { return this.safe - this.S.tick; }
    get alpha() { return Math.min(1, this.acc); }
    tell(what, ...v) { if (this.out[what]) this.out[what](...v); }

    // One line of the match's list, in order. The first one says who sits where.
    line(m) {
      const n = this.lines++;
      if (m.k === 'start') { this.start = m; this.S = Sim.create(m.seed, seat(m), m.waves); this.stale = true; } else this.queue.push({ ...m, n });
    }
    clock(t) { this.safe = Math.max(this.safe, t + LEAD); }
    save() { return { start: this.start, seq: this.seq, lines: this.queue.length ? this.queue[0].n : this.lines, S: pack(this.S) }; }
    load(kept) { this.start = kept.start; this.seq = kept.seq || 0; this.lines = kept.lines; this.S = Object.assign(kept.S, { events: [] }); this.queue = []; this.stale = true; }

    step() {
      const S = this.S;
      while (this.queue.length && this.queue[0].t <= S.tick) this.take(this.queue.shift());
      const was = S.phase; Sim.step(S, AI.drive); this.stale = true;
      if (!this.fast) for (const e of S.events) this.events.push(turn(e, this.seat));
      S.events.length = 0;
      if (S.phase === was || S.phase === 'battle') return;
      const h = print(S); this.prints++;
      if (S.phase === 'over') this.tell('end', h, S.result.win); else { this.tell('print', S.sudden ? S.waves + 1 : S.wave, h); this.tell('save', this.save()); }
    }
    take(m) {
      const S = this.S, p = S.players[m.p]; if (!p) return;
      if (m.k === 'bot') { p.ai = 'normal'; return; }
      if (m.k === 'back') { p.ai = null; return; }
      if (m.k !== 'cmd' || p.ai) return;
      let raw = null; try { raw = JSON.parse(m.s); } catch (e) { }
      const mine = m.p === this.seat, i = mine && raw ? raw.i : null, at = this.pending.findIndex(q => q.i === i), from = S.events.length, r = apply(S, m.p, clean(raw));
      if (!mine || at < 0) return;
      this.pending.splice(at, 1); if (raw.k === 'flare') this.events.push(...S.events.slice(from).map(e => turn(e, this.seat))); S.events.length = from; // it was shown when it was made
      if (!r.ok) this.tell('refused', r.why); else if (r.id) this.tell('renamed', DRAFT + i, r.id);
    }

    // Runs the match forward by dt seconds, never past what the server has settled.
    advance(dt) {
      const S = this.S; if (!S || S.phase === 'over') return;
      if (this.behind > FAR) this.fast = true;
      if (this.fast) {
        const end = now() + 24; while (this.behind > CUSHION && S.phase !== 'over' && now() < end) this.step();
        this.acc = 0; if (this.behind <= CUSHION || S.phase === 'over') this.fast = false;
      } else {
        const spare = this.behind - this.acc; this.acc += dt / CFG.DT * Math.max(0.85, Math.min(1.25, 1 + (spare - CUSHION) * 0.04));
        while (this.acc >= 1 && this.behind > 0 && S.phase !== 'over') { this.step(); this.acc--; }
        if (this.acc > 1) this.acc = 1;
      }
    }
    // What the page shows: the shared match, seen from your seat, with your moves that are still on their way.
    look() {
      if (!this.stale && this.view) return this.view;
      const V = this.view = mirror(this.S, this.seat); this.stale = false; this.name(V);
      for (const q of this.pending) this.draft(V, q);
      V.events = this.events.splice(0); return V;
    }
    name(V) { V.players.forEach((p, i) => { const s = this.start.seats[i ^ this.seat]; if (!i) p.name = 'You'; else if (p.ai && s.on) p.name += ' (away)'; }); }
    draft(V, q) {
      // Only the server's copy knows whether a flare was in time, so here it is only spent. Its events come with the answer.
      if (q.c.k === 'flare') { const p = V.players[0], ok = V.phase === 'battle' && p.flares > 0 && q.c.x >= 0 && q.c.y >= 0; if (ok) p.flares--; return ok ? { ok } : { ok, why: V.phase === 'battle' ? 'No flare left this wave.' : 'Save your flare for the wave.' }; }
      const before = V.units.length, clock = V.clock; V.nextId = DRAFT + q.i; const r = apply(V, 0, q.c); V.clock = clock;
      if (q.c.k === 'raid') V.units.length = before; // a raider that lands at once shows up when the server has it
      return r;
    }
    // A move of yours, written for lane 0. It shows at once and goes to the server.
    send(cmd) {
      const V = this.look(), f = cmd.id != null && V.units.find(u => u.id === cmd.id && u.f), i = this.seq + 1, q = { i, c: clean(f ? { ...cmd, at: [f.c, f.r0] } : cmd) }, r = this.draft(V, q);
      if (!r.ok) return r;
      this.seq = i; this.pending.push(q); this.tell('move', JSON.stringify({ ...q.c, ...(q.c.k === 'raid' ? { target: q.c.target ^ this.seat } : {}), i })); return r;
    }
    // After a new connection: moves that never reached the list are gone.
    settle() { const known = new Set(this.queue.filter(m => m.k === 'cmd' && m.p === this.seat).map(m => { try { return JSON.parse(m.s).i; } catch (e) { return -1; } })), n = this.pending.length; this.pending = this.pending.filter(q => known.has(q.i)); this.stale = true; return n - this.pending.length; }
  }
  const now = () => root.performance ? root.performance.now() : Date.now();

  root.Match = Object.assign(Match, { VERSION, LEAD, hash, print, plain, clean, mirror, seat });
  if (typeof module !== 'undefined') module.exports = root.Match;
})(typeof globalThis !== 'undefined' ? globalThis : this);
