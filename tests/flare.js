// node tests/flare.js: the lamp flare, the dare, two elements meeting on one robot, and the result card.
const assert = require('assert'), Sim = require('../js/sim.js'), Match = require('../js/match.js'), Best = require('../js/best.js'), { CFG, FX, REACT, FOES } = Sim, { FLARE, DARE } = CFG;
const near = (a, b, what, tol = 1e-6) => assert(Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);
function fight(people = 'kiln', wave = 5) {
  const S = Sim.solo(71, 'normal', people); S.players.forEach(p => { p.ai = null; p.brass = 1e7; }); S.wave = wave;
  const id = Sim.command(S, 0, { k: 'build', type: 'guard', c: 0, r: 6 }).id; S.clock = 0; Sim.step(S); S.queue = []; S.units = S.units.filter(u => u.f); S.events.length = 0;
  const foe = (type, x, y, more = {}) => { const t = { id: S.nextId++, f: false, lane: 0, type, from: -1, x, y, px: x, py: y, r: FOES[type].r, hp: 1e7, max: 1e7, dmg: 0, plate: 0, cdT: 1e6, tid: 0, stun: 0, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: 1e6, wind: 0, wx: 0, wy: 1, used: 0, open: 0, dead: false, moving: false, ...more }; S.units.push(t); return t; };
  return { S, f: S.units.find(u => u.id === id), foe, throwAt: (x, y) => Sim.command(S, 0, { k: 'flare', x: Math.round((x + FLARE.edge) * 10), y: Math.round(y * 10) }) };
}
// The flare: one a wave, only on your own roof, and only during the wave.
{ const { S, foe, throwAt } = fight(), t = foe('tick', 0, 8), far = foe('tick', 3.5, 8), shell = foe('shutter', 1, 8), other = foe('tick', 0, 8, { lane: 1 });
  assert.equal(S.players[0].flares, 1); assert(throwAt(0, 8).ok); near(t.stun, FLARE.stun, 'it stuns'); assert.equal(far.stun, 0); assert.equal(other.stun, 0, 'your own roof only'); assert.equal(shell.used, 1, 'it opens a shell'); assert(!throwAt(0, 8).ok, 'one a wave');
  assert(!Sim.command(Sim.solo(1, 'normal', 'kiln'), 0, { k: 'flare', x: 1, y: 1 }).ok, 'not while building'); }
// Early it only stops the move. In the last moments it staggers the boss, which then takes more from every hit.
for (const [wind, good] of [[FLARE.perfect + 0.05, false], [FLARE.perfect, true], [0.05, true]]) {
  const { S, foe, throwAt } = fight(), b = foe('bailiff', 0, 9, { wind }); assert(throwAt(0, 9).ok); assert.equal(b.wind, 0, 'the move stops'); assert.equal(b.ringT, FOES.bailiff.move.every); assert.equal(S.events.find(e => e.e === 'flare').perfect, good); near(b.open, good ? FLARE.stagger : 0, 'open'); near(b.stun, good ? FLARE.stagger : FLARE.boss, 'stun');
  for (let i = 0; i < 20 * FLARE.stagger + 1; i++) Sim.step(S); assert(b.open <= 0, 'it closes again'); assert(!S.events.some(e => e.e === 'move'), 'no blow lands');
}
{ const hit = open => { const { S, f, foe } = fight('due'), b = foe('bailiff', f.x, f.y - 1.5, { open, stun: 1e6 }); f.element = []; f.dmg = 100; f.cdT = 0; Sim.step(S); return b.max - b.hp; }; assert(hit(0) > 0); near(hit(1) / hit(0), 1 + FLARE.more, 'an open boss takes more'); }
// A team that is clearly behind gets a second one, and nobody else does.
for (const [gap, n] of [[FLARE.behind - 1, 1], [FLARE.behind, 2]]) { const S = Sim.solo(3, 'normal', 'kiln'); S.teams[0].core -= gap; S.clock = 0; Sim.step(S); assert.deepEqual(S.players.map(p => p.flares), [n, n, 1, 1]); }

// The dare: tougher robots on your roof alone, paid only when none get past, and more for each one in a row.
{ const S = Sim.solo(3, 'normal', 'kiln'); assert(!Sim.command(S, 0, { k: 'dare' }).ok, 'not in the first wave'); S.wave = 2; assert(Sim.command(S, 0, { k: 'dare' }).ok && S.players[0].dare); Sim.command(S, 0, { k: 'dare' }); assert(!S.players[0].dare, 'it can be dropped'); Sim.command(S, 0, { k: 'dare' });
  S.clock = 0; while (S.queue.length || S.phase === 'build') Sim.step(S); const mine = S.units.filter(u => !u.f && u.lane === 0), theirs = S.units.filter(u => !u.f && u.lane === 1); assert(mine.length && theirs.length); near(mine[0].max, Math.round(theirs[0].max * DARE.hp), 'health'); near(mine[0].dmg, theirs[0].dmg * DARE.dmg, 'damage');
  for (const [leaks, pays, row] of [[0, 1, 1], [0, 1 + DARE.step, 2], [0, 1 + 2 * DARE.step, 3], [0, 1 + 3 * DARE.step, 4], [1, 0, 0]]) { const q = Sim.solo(3, 'normal', 'kiln'); q.wave = 2; q.players[0].dares = row ? row - 1 : 4; q.players[0].dare = true; q.clock = 0; Sim.step(q); q.queue = []; q.players[0].stats.leaks += leaks; Sim.step(q);
    const e = q.events.find(e => e.e === 'dare'); assert.equal(e.won, !leaks); near(e.got, Math.round(Sim.bountyPool(2) * DARE.pay * pays), 'pay'); assert.equal(q.players[0].dares, row); assert(!q.players[0].dare, 'each wave asks again'); } }

{ // it gets harder with each one won in a row, and whatever slips past a dare costs the lamp more
  const max = dares => { const S = Sim.solo(3, 'normal', 'kiln'); S.wave = 2; S.players[0].dares = dares; S.players[0].dare = true; S.clock = 0; while (S.queue.length || S.phase === 'build') Sim.step(S); return S.units.find(u => !u.f && u.lane === 0); };
  const a = max(0), b = max(2), c = max(9), d = max(3); assert(b.max > a.max * 1.2 && b.dmg > a.dmg); assert.equal(c.max, d.max, 'up to a point'); assert(a.bold);
  const cost = bold => { const S = Sim.solo(3, 'normal', 'kiln'); S.wave = 2; S.players.forEach(p => { p.ai = null; }); S.players[0].dare = bold; S.clock = 0; Sim.step(S); S.queue = S.queue.filter(q => q.lane === 0).slice(0, 1); while (S.phase === 'battle') Sim.step(S); return 2000 - S.teams[0].core; }; near(cost(true) / cost(false), DARE.lamp, 'the lamp pays more', 0.35);
}

// Two elements on one robot.
const burn = dmg => ({ left: 3, next: 1e9, dmg }), hitWith = (L, element, t) => { L.f.element = [element]; L.f.x = t.x; L.f.y = t.y + 1; L.f.cdT = 0; L.f.dmg = 1; Sim.step(L.S); };
{ const L = fight('due'), t = L.foe('tick', 0, 10, { stun: 1e6, burns: [burn(10), burn(10), burn(10)] }), by = L.foe('tick', 1, 10, { stun: 1e6 }), far = L.foe('tick', 3.5, 8, { stun: 1e6 }); hitWith(L, 'Water', t);
  assert(L.S.events.some(e => e.kind === 'steam')); assert.equal(t.burns.length, 0); assert(t.max - t.hp >= 90 && t.max - t.hp < 95); near(by.max - by.hp, 90 * REACT.steam.near, 'steam near it'); assert.equal(far.max, far.hp); }
{ const L = fight('due'), t = L.foe('tick', 0, 10, { stun: 1e6, burns: [burn(10), burn(10)] }); hitWith(L, 'Water', t); assert(!L.S.events.some(e => e.kind === 'steam'), 'two burns are not enough'); assert.equal(t.burns.length, 2); }
{ const L = fight('due'), t = L.foe('tick', 0, 10, { stun: 1e6, burns: [burn(7)] }), by = L.foe('tick', 1.2, 10, { stun: 1e6 }); hitWith(L, 'Air', t); assert(L.S.events.some(e => e.kind === 'fan')); assert.equal(by.burns.length, 1); near(by.burns[0].dmg, 7, 'the same fire'); }
for (const wet of [0, 2]) { const L = fight('due'), t = L.foe('tick', 0, 10, { stun: 1e6, wet }), others = [1, 2, 3].map(x => L.foe('tick', x, 10, { stun: 1e6, wet })); L.f.chain = FX.Thunder.every - 1; hitWith(L, 'Thunder', t); assert.equal(others.filter(o => o.hp < o.max).length, wet ? 3 : 1, 'a wet group shares the shock'); }
// A robot that steam kills is counted once.
{ const L = fight('due'), t = L.foe('tick', 0, 10, { stun: 1e6, hp: 20, burns: [burn(10), burn(10), burn(10)] }); hitWith(L, 'Water', t); assert.equal(L.S.players[0].stats.kills, 1); }

// What may come in from another browser.
assert.deepEqual(Match.clean({ k: 'flare', x: 12, y: 90, z: 1 }), { k: 'flare', x: 12, y: 90 }); for (const bad of [-1, 1.5, 91, '3', null, NaN]) assert.equal(Match.clean({ k: 'flare', x: bad, y: 5 }).x, -1); assert.deepEqual(Match.clean({ k: 'dare', on: 1 }), { k: 'dare' });

// The result card says what happened, and keeps the better run.
{ const kept = {}; globalThis.localStorage = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  const run = (win, us, them) => { const S = Sim.solo(3, 'normal', 'kiln', 15); Best.start(S); for (S.wave = 2; S.wave < 4; S.wave++) { S.teams[0].core -= 30; Best.bite(S, { team: 0, n: 30 }); Best.wave(S); } S.teams[0].core = us; S.teams[1].core = them; S.result = { win }; S.phase = 'over'; return Best.card(S, ''); };
  const best = () => JSON.parse(kept['lampblack-best'])[15];
  assert(/first finished match/.test(run(1, 0, 60)) && best().them === 60); assert(/As close as it gets: 60/.test(run(1, 0, 60))); assert(/Your best, the dashed line: lost with 60/.test(run(1, 0, 900)) && best().them === 60); assert(/Your best so far/.test(run(0, 200, 0)) && best().us === 200); assert(/dashed line: won with 200/.test(run(1, 0, 10))); assert(!/NaN|undefined|null/.test(run(-1, 0, 0)));
  { // where the lamp went: over whose roof, in which wave, to which robot, and which swarm
    const S = Sim.solo(3, 'normal', 'kiln', 15); Best.start(S); S.wave = 11; for (const [lane, type, n] of [[1, 'courier', 40], [1, 'courier', 40], [0, 'eye', 20], [1, 'tick', 5]]) Best.bite(S, { team: 0, lane, type, n }); S.wave = 15; S.sudden = true; S.swarm = 3; Best.bite(S, { team: 0, lane: 1, type: 'runner', n: 30 }); S.swarm = 5; Best.bite(S, { team: 0, lane: 0, type: 'stamp', n: 90 });
    const say = Best.why(S).join(' '); assert(/51% of the damage came over|about the same/.test(say), say); assert(/11 cost 105, mostly Night Couriers over Juno's roof/.test(say), say); assert(/Juno's roof broke first, in swarm 3\. Swarm 5 cost the most, 90/.test(say), say); assert(/Next time:<\/b> Night Couriers never stop/.test(say), say); assert(!/undefined|NaN/.test(say));
    for (const k of [...Object.keys(Sim.FOES), ...Object.keys(Sim.RAIDERS)]) assert(require('../js/info.js').beat[k], k + ' has advice'); Best.start(S); assert(/Nothing reached/.test(Best.why(S)[0])); }
  delete globalThis.localStorage; }
console.log('flare, dare, mixes and result card ok');
