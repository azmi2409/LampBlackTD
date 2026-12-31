// node tests/online.js [server] [matches] [at once] [seed] [waves] [how readily people leave, 1 is seldom]
// node tests/online.js --queue ws://127.0.0.1:8123/ws [matches=200] [at once=1] [seed=1] [accounts.json]
// node tests/online.js --ranked /absolute/Linux/lampblack [matches=200] [at once=12] [tick_ms=2]
// node tests/online.js --ranked-faults /absolute/Linux/lampblack [tick_ms=2]
// Queue mode: real Net + four humans/match; compare wave/final hashes and absolute winners, drop/reload seats, require exactly matches done.
// Reuse private accounts.json (chmod 600) on subsequent runs against same local DB. Missing accounts register at <=10/min; no limiter bypass.
// Queue waves are server policy, not overridden. For fast local runs start Linux binary: ./lampblack 8123 /tmp/lampblack-queue '*' 30000 own 5
// Without a server: checks the rules' math and the shared match in one process, with a small stand-in that only orders and times the moves.
// With one (ws://localhost:8123/ws): plays whole matches through it. Two to four people each, who lose the line, reload the page or leave at random.
const assert = require('assert'), fs = require('fs'), Sim = require('../js/sim.js'), AI = require('../js/ai.js'), Match = require('../js/match.js'), Net = require('../js/net.js');
const [, , url, count = 10, wide = 4, seed0 = 1, waves = 15, leavers = 1] = process.argv, KIN = Object.keys(Sim.PEOPLES);
const dice = seed => { const s = { rng: seed | 0 }; return n => Math.floor(Sim.rnd(s) * n); };
// A stand-in person: looks at their own view, as the page does, and plays what a computer player would.
function think(match, roll) {
  const V = match.look(); if (V.phase === 'over' || V.players[0].ai) return null;
  if (V.phase === 'battle' && V.players[0].charge >= Sim.OVER.need && roll(40) === 0) return { k: 'over' };
  if (V.phase === 'battle' && V.players[0].wait <= 0 && Sim.championOf(V, 0) && roll(12) === 0) { const a = Sim.aim(V, 0); if (a.score > 0) return { k: 'skill', x: Math.max(0, Math.min(90, Math.round((a.x + Sim.CFG.FLARE.edge) * 10))), y: Math.max(0, Math.min(210, Math.round(a.y * 10))) }; }
  if (V.phase === 'battle' && V.players[0].flares > 0) { // a flare at a boss that is winding up, or anywhere now and then
    const b = V.units.find(u => !u.f && u.lane === 0 && u.wind > 0); if (b && roll(3) === 0) return { k: 'flare', x: Math.round((b.x + Sim.CFG.FLARE.edge) * 10), y: Math.round(b.y * 10) }; if (roll(300) === 0) return { k: 'flare', x: roll(91), y: 80 + roll(120) };
  }
  const T = JSON.parse(JSON.stringify(V)); T.events = []; T.players[0].ai = 'normal'; T.rng ^= roll(1e9);
  return AI.next(T, 0) || (V.phase === 'build' && !V.players[0].ready && roll(3) === 0 ? { k: 'ready' } : null);
}

function alone() {
  require('./tables.js');
  require('./judge.js')();
  // 0. The rules use only math that every browser rounds the same way: no powers, no hypot, no sines, no clock and no chance of their own.
  for (const [name, text] of [['sim.js', Sim.text], ['ai.js', AI.text]]) { const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), odd = code.match(/\*\*|Math\.(?!(?:abs|sqrt|min|max|round|floor|ceil|imul|sign|trunc)\b)\w+|\bDate\b|\bperformance\b|toLocale\w*/); assert(!odd, `${name} uses ${odd}, which browsers may work out differently. Online matches need the same result everywhere; see "Online matches" in the README.`); }
  // 1. Names and moves from elsewhere are harmless.
  assert.equal(Match.plain('<img src=x onerror=alert(1)>'), 'img srcx onerror'); assert.equal(Match.plain('  \u0000 '), 'Player'); assert.equal(Match.plain('Dewi  Ayu'), 'Dewi Ayu');
  for (const bad of [null, 7, 'x', [], {}, { k: 'raid', target: '__proto__', type: 'bat' }, { k: 'raid', target: 'map', type: 'bat' }, { k: 'build', type: 'constructor', c: 0, r: 0 }, { k: 'build', type: 'gun', c: 1.5, r: 9 }, { k: 'up', at: { 0: 1 } }, { k: 'sell' }, { k: 'boss', element: {} }, { k: 'shard', type: 'gun', element: '__proto__' }]) {
    const S = Sim.solo(3, 'normal'), was = Match.print(S), c = Match.clean(bad); assert(!Sim.command(S, 0, c.at ? { ...c, id: -1 } : c).ok, JSON.stringify(bad)); assert.equal(Match.print(S), was);
  }
  // Ranked and daily rooms let only named moves through, so the server's list must hold every kind the rules know.
  { const kinds = text => [...text.matchAll(/case '(\w+)':/g)].map(m => m[1]).sort(), let_ = fs.readFileSync(require('path').join(__dirname, '../server/archive.blood'), 'utf8').match(/if m\.k != .*/)[0];
    const known = kinds(Match.clean.toString()); assert(known.includes('flare') && known.includes('dare')); assert.deepEqual([...let_.matchAll(/m\.k != "(\w+)"/g)].map(m => m[1]).sort(), known, 'ranked and daily rooms pass on every move'); }
  // 2. Seen from any seat it is the same match: you first, your ally next, then the rivals.
  { const S = Sim.solo(5, 'normal', 'kiln', 15); S.players[0].ai = 'normal'; for (let i = 0; i < 9000; i++) Sim.step(S, AI.drive), S.events.length = 0;
    for (let me = 0; me < 4; me++) { const V = Match.mirror(S, me); V.players.forEach((p, i) => { assert.equal(p.people, S.players[i ^ me].people); assert.equal(p.id, i); assert.equal(p.team, i >> 1); }); assert.equal(V.teams[0].core, S.teams[me >> 1].core); V.units.forEach((u, i) => assert.equal(u.lane, S.units[i].lane ^ me)); assert.equal(Match.print(Match.mirror(V, me)), Match.print(S), 'turning twice gives the match back'); V.units.forEach(u => { u.x = 99; }); assert(!S.units.some(u => u.x === 99), 'a view is a copy'); } }
  // 3. Four seats on one list of moves, each getting it in its own time, one saved and opened again.
  let checked = 0, shown = 0;
  for (const [seed, on] of [[11, [1, 0, 1, 0]], [12, [1, 1, 1, 0]]]) {
    const roll = dice(seed), start = { k: 'start', seed, waves: 15, seats: on.map((o, i) => ({ name: o ? 'P' + i : '', people: o ? KIN[(i + seed) % 4] : '', on: !!o })) }, list = [start], prints = {}; let tick = 0;
    if (seed === 11) { const p = Match.seat(start); assert.equal(p[1].people, p[3].people, 'in a duel both computer allies are the same people'); }
    const seats = on.flatMap((o, i) => o ? [i] : []).map(i => { const q = { i, got: 0, late: 0 }; q.match = q.make = null; const out = { move: s => q.sent.push(s), print: (w, h) => { (prints[w] = prints[w] || new Set()).add(h); checked++; }, end: h => { (prints.end = prints.end || new Set()).add(h); checked++; }, save: k => { q.kept = JSON.stringify(k); } }; q.sent = []; q.make = () => new Match(i, out); q.match = q.make(); return q; });
    while (seats.some(q => !q.match.S || q.match.S.phase !== 'over')) {
      tick++;
      for (const q of seats) {
        while (q.sent.length) list.push({ k: 'cmd', t: tick + Match.LEAD, p: q.i, s: q.sent.shift() });
        if (roll(4000) === 0 && q.kept) { q.match = q.make(); q.match.load(JSON.parse(q.kept)); q.got = q.match.lines; } // a reload
        if (roll(400) === 0) q.late = tick + roll(80); if (q.late > tick || tick % 5) continue;
        while (q.got < list.length) q.match.line(list[q.got++]); q.match.clock(tick);
        while (q.match.behind > 0 && q.match.S.phase !== 'over') q.match.step();
        if (tick % 10 === 0) { const c = think(q.match, roll); if (c) { const r = q.match.send(c); if (r.ok && c.k === 'build') { shown++; assert(q.match.look().units.some(u => u.f && u.lane === 0 && u.c === c.c && u.r0 === c.r), 'your fighter stands at once'); } } }
      }
      assert(tick < 2e5);
    }
    for (const k in prints) assert.equal(prints[k].size, 1, 'the same match on every screen, ' + k);
  }
  console.log('online ok,', checked, 'checks equal,', shown, 'fighters shown at once');
}

async function played() {
  const out = { matches: 0, people: 0, checks: 0, unequal: 0, moves: 0, refused: 0, drops: 0, reloads: 0, leaves: 0, away: 0, stopped: 0, unfinished: 0, wins: [0, 0, 0] }, t0 = Date.now(); let next = 0;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const play = async n => {
    const roll = dice(n * 7919 + +seed0), size = 2 + roll(3), prints = {}, crew = []; let code = null, left = size, finish; const over = new Promise(r => { finish = r; });
    const person = i => {
      const q = { i, store: null, ended: false }, keep = { get: () => q.store && JSON.parse(q.store), set: v => { q.store = v && JSON.stringify(v); } }, done = () => { if (!q.ended) { q.ended = true; clearInterval(q.beat); q.net.gone || q.net.leave(); if (!--left) finish(); } };
      const on = { card: c => { code = c.id; q.card = c; }, no: why => { q.why = why; if (why !== 'ended') console.log('turned away:', why); done(); }, refused: () => { out.refused++; }, begin: m => {
        if (m.watched) return; m.watched = true; const { print, end } = m.out, see = (k, h) => { (prints[k] = prints[k] || new Set()).add(h); out.checks++; if (prints[k].size > 1) out.unequal++; };
        m.out.print = (w, h) => { see(w, h); print(w, h); }; m.out.end = (h, win) => { see('end', h); if (!prints.won) { prints.won = 1; out.wins[win + 1]++; } end(h, win); };
        const line = m.line.bind(m); m.line = l => { if (l.k === 'bot' && q.i === 0) out.away++; line(l); };
      }, end: k => { if (k === 'split') out.stopped++; done(); } };
      q.join = () => { q.net = new Net(url, keep, on); }; q.join();
      q.beat = setInterval(() => {
        const m = q.net.match; if (!m || !m.S || q.ended) return; let k = 0;
        while (m.behind > 0 && m.S.phase !== 'over' && k++ < 400) m.step(); if (m.S.phase === 'over' || !q.net.live) return;
        if (m.behind < 40 && roll(4) === 0) { const c = think(m, roll); if (c && q.net.send(c).ok) out.moves++; }
        const luck = roll(5200);
        if (luck < 6) { out.drops++; q.net.ws.close(); }
        else if (luck < 10) { out.reloads++; const n = q.net; n.gone = true; clearInterval(n.pulse); clearTimeout(n.timer); const ws = n.ws; n.ws = null; ws && ws.close(); q.net = { live: false, gone: true, match: null, leave() { } }; setTimeout(() => { if (!q.ended) { q.join(); q.net.resume(); } }, roll(3000)); }
        else if (luck >= 10 && luck < 10 + +leavers && i && roll(3) === 0) { out.leaves++; done(); }
      }, 8);
      return q;
    };
    crew.push(person(0)); crew[0].net.make({ name: 'P0', people: KIN[roll(4)], n: +waves }); while (!code) await wait(5);
    for (let i = 1; i < size; i++) { const q = person(i); crew.push(q); q.net.join(code, { name: 'P' + i, people: KIN[roll(4)] }); while (!q.card) await wait(5); }
    crew[0].net.say({ k: 'go' }); await over; out.matches++; if (!prints.won) out.unfinished++; out.people += size;
  };
  const lane = async () => { while (next < +count) { await play(next++); if (out.matches % 10 === 0) console.error(JSON.stringify(out)); } };
  await Promise.all(Array.from({ length: +wide }, lane)); out.minutes = +((Date.now() - t0) / 6e4).toFixed(1); console.log(JSON.stringify(out)); process.exit(out.unequal || out.stopped || out.unfinished ? 1 : 0);
}
if (url === '--help') {
  console.log('node tests/online.js [ws://127.0.0.1:8123/ws] [matches=10] [at once=4] [seed=1] [waves=15] [leavers=1]\nnode tests/online.js --queue ws://127.0.0.1:8123/ws [matches=200] [at once=1] [seed=1] [accounts.json]\nQueue: local only, 4 reusable accounts/concurrent match, automatic paced registration; private account file must stay with its server DB. Exact done count, hashes, winners, drops and reloads checked. No account/room limiter bypass.\nnode tests/online.js --ranked /absolute/Linux/lampblack [matches=200] [at once=12] [tick_ms=2]\nnode tests/online.js --ranked-faults /absolute/Linux/lampblack [tick_ms=2]\nRanked: Node 24/Linux, isolated temporary DB, synthetic identities. Real sockets and match rules, exact fingerprints, SQL ratings reconciliation. Faults: early end, false winner/fingerprint, silence, leavers.');
} else if (url === '--ranked' || url === '--ranked-faults') {
  const [, , , binary, first, concurrent, tick] = process.argv;
  (url === '--ranked' ? require('./ranked.js')(binary, first, concurrent, tick) : require('./ranked.js')(binary, undefined, undefined, first, true))
    .catch(e => { console.error(e.message); process.exitCode = 1; });
} else if (url === '--queue') {
  (async () => {
    const Q = require('./queue.js'), [, , , server = 'ws://127.0.0.1:8123/ws', total = 200, concurrent = 1, seed = 1, filename] = process.argv;
    Q.localURL(server); const count = Q.positive(total, 'matches'), wide = Q.positive(concurrent, 'at once'), secrets = new Set(), wires = [];
    const accounts = await Q.accountsFor(server, 4 * Math.min(count, wide), filename, secrets, wires);
    const { stats } = await Q.runQueue({ url: server, count, wide, seed: Number(seed), accounts, secrets, wires }); console.log(JSON.stringify(stats));
  })().catch(e => { console.error(e.message); process.exitCode = 1; });
} else if (url) played(); else alone();
