// node tests/rules.js : checks the rules, that a match replays exactly, and that a saved match carries on the same
const assert = require('assert'), Sim = require('../js/sim.js'), AI = require('../js/ai.js');
const cmd = (S, c) => Sim.command(S, 0, c);
for (const sudden of [false, true]) {
  const run = noisy => {
    const S = Sim.solo(7, 'normal', 'night', 15);
    S.clock = 0; S.wave = sudden ? 15 : 6; S.sudden = sudden;
    if (noisy) { Sim.rnd(S); assert(cmd(S, { k: 'raid', type: 'bat', target: 2 }).ok); }
    const rng = S.rng;
    Sim.step(S);
    const order = S.queue.filter(q => q.from == null).map(q => [q.lane, q.type]);
    const robots = S.units.map(({ lane, type, px }) => [lane, type, px]);
    while (S.queue.length) {
      const id = S.nextId; Sim.step(S);
      for (const u of S.units) if (u.id >= id && u.from === -1) robots.push([u.lane, u.type, u.px]);
    }
    assert.equal(S.rng === rng, !noisy, 'only raiders use shared dice');
    assert.equal(new Set(S.robots.map(r => r.rng)).size, 4);
    return [order, robots];
  };
  assert.deepStrictEqual(run(true), run(false), 'shared draws cannot change robots');
}
{ const S = Sim.solo(1, 'normal', 'glass'), p = S.players[0];
  const a = cmd(S, { k: 'build', type: 'guard', c: 0, r: 0 }); assert(a.ok); assert(!cmd(S, { k: 'build', type: 'gun', c: 0, r: 0 }).ok, 'one per tile');
  assert(!cmd(S, { k: 'build', type: 'gun', c: 6, r: 0 }).ok); assert(!cmd(S, { k: 'build', type: 'gun', c: 1.5, r: 0 }).ok); assert(!cmd(S, { k: 'build', type: 'nope', c: 1, r: 0 }).ok);
  const spent = Sim.cost('guard', p.people) + Sim.upCost(S.units[0]);
  assert(cmd(S, { k: 'up', id: a.id }).ok); assert.equal(p.brass, Sim.CFG.START - spent); cmd(S, { k: 'sell', id: a.id }); assert.equal(p.brass, Sim.CFG.START, 'full refund in the same wave');
  assert(!cmd(S, { k: 'raid', type: 'bat', target: 2 }).ok, 'no raids in wave 1'); assert(!Sim.command(S, 0, { k: 'sell', id: 999 }).ok);
  p.brass = 1000; const b = cmd(S, { k: 'build', type: 'gun', c: 2, r: 3 }); assert(!Sim.command(S, 1, { k: 'sell', id: b.id }).ok, 'only your own'); cmd(S, { k: 'ready' }); assert(S.clock <= 2);
  while (S.phase === 'build') Sim.step(S); assert(!cmd(S, { k: 'build', type: 'gun', c: 3, r: 3 }).ok, 'no building in battle'); assert(!cmd(S, { k: 'raid', type: 'bat', target: 1 }).ok, 'not your ally');
  assert(cmd(S, { k: 'raid', type: 'bat', target: 2 }).ok); while (S.phase === 'battle') Sim.step(S); const f = S.units.find(u => u.id === b.id); assert(!f.dead && f.hp === f.max, 'fighters recover'); const m = p.brass; cmd(S, { k: 'sell', id: b.id }); assert.equal(p.brass - m, Math.round(Sim.cost('gun', p.people) * 0.75)); }
{ const S = Sim.solo(1, 'normal', 'due'); const a = cmd(S, { k: 'build', type: 'blade', c: 2, r: 2 }); assert.equal(new Set(S.players.map(p => p.people)).size, 4, 'four peoples, one each');
  cmd(S, { k: 'ready' }); let rises = 0; for (let i = 0; i < 4000 && S.wave === 1; i++) { Sim.step(S); rises += S.events.filter(e => e.e === 'rise').length; S.events.length = 0; } assert.equal(rises, 1, 'the Overdue rise once a wave'); assert(S.units.find(u => u.id === a.id && !u.rose));
  const n = Sim.solo(1, 'normal', 'night'), k = Sim.solo(1, 'normal', 'kiln'); [n, k].forEach(m => cmd(m, { k: 'build', type: 'gun', c: 0, r: 0 })); assert.equal(Sim.upCost(n.units[0]), Sim.cost('gun', 'night')); assert.equal(Sim.upCost(k.units[0]), Sim.cost('gun', 'kiln')); assert.equal(k.units[0].max, Math.round(85 * Sim.PEOPLES.kiln.hp));
  const old = { v: 1, players: [0, 1, 2, 3].map(() => ({ incoming: [{ type: 'magpie', from: 2 }] })), units: [{ f: true, lane: 0, type: 'kettle', lvl: 2, c: 0, r0: 0 }] }; Sim.upgrade(old); assert.equal(old.units[0].type, 'guard'); assert.equal(old.units[0].max, Sim.fighterStats('guard', 'night', 2).hp); assert.equal(old.players[0].incoming[0].type, 'bat'); }
const play = (S, n) => { for (let i = 0; i < n && S.phase !== 'over'; i++) { Sim.step(S, AI.drive); S.events.length = 0; } return S; };
const start = waves => { const S = Sim.solo(99, 'hard', 'night', waves); S.players[0].ai = 'normal'; return S; };
for (const waves of [15, 25]) { const a = play(start(waves), 1e5), b = play(start(waves), 1e5); assert.equal(JSON.stringify(a), JSON.stringify(b), 'same seed, same match'); assert(a.result);
  const half = play(start(waves), 6000), c = play(JSON.parse(JSON.stringify(half)), 1e5); assert.equal(JSON.stringify(c), JSON.stringify(a), 'a saved match carries on the same'); }
{ const S = Sim.solo(3, 'normal'); S.players.forEach(p => { p.ai = null; }); let n = 0; while (S.phase !== 'over' && n++ < 1e5) Sim.step(S); assert.equal(S.phase, 'over', 'an idle match still ends'); assert(S.units.every(u => isFinite(u.x) && isFinite(u.y))); }
const { CFG, ELEMENTS, matchup } = Sim;
const beats = { Forge: 'Wild', Wild: 'Tide', Tide: 'Forge' }; // a triangle: two elements on each side
for (const a of ELEMENTS) for (const b of ELEMENTS) {
  const x = Sim.side(a), y = Sim.side(b);
  assert.equal(matchup(a, b), x === y ? 1 : beats[x] === y ? CFG.STRONG : CFG.WEAK, a + ' against ' + b);
  assert.equal(beats[Sim.counter(a)], x); assert.equal(matchup(null, a), 1); assert.equal(matchup(a, null), 1);
}
for (const [k, side] of Object.entries({ Fire: 'Forge', Rock: 'Forge', Leaf: 'Wild', Thunder: 'Wild', Air: 'Tide', Water: 'Tide' })) assert.equal(Sim.side(k), side);
assert.equal(Sim.WAVES.length, 25);
Sim.WAVES.forEach((w, i) => assert.equal(w.u.reduce((n, [k, count]) => n + (Sim.FOES[k].boss ? count : 0), 0),
  (i + 1) % 5 ? 0 : i >= 19 ? 2 : 1));
require('./items.js');
require('./moves.js');
require('./skills.js');
require('./flare.js');
require('./peoples.js');
require('./paths.js');
require('./precision.js');
require('./path-combat.js');
function lastBuild() {
  const S = Sim.solo(444, 'normal', 'due'); S.wave = 25; S.clock = 0;
  cmd(S, { k: 'build', type: 'guard', c: 1, r: 1 }); Sim.step(S);
  S.queue = []; Sim.step(S); assert(S.sudden && S.phase === 'build');
  S.teams[0].core = 300; S.teams[1].core = 800; S.clock = 0;
  return S;
}
for (const equal of [false, true]) {
  CFG.EQUALIZE = equal; const S = lastBuild(); Sim.step(S);
  assert.deepEqual(S.teams.map(t => t.core), equal ? [2000, 2000] : [300, 800]);
}
{ const S = lastBuild(); Sim.step(S); const f = S.units[0];
  assert.equal(S.swarm, 1); assert(!cmd(S, { k: 'mill' }).ok);
  S.players[0].brass = 5000;
  for (const type of Object.keys(Sim.RAIDERS)) {
    assert(cmd(S, { k: 'raid', type, target: 2 }).ok);
    const u = S.units.at(-1); assert.equal(u.lane, 2); assert.equal(u.element, Sim.DEFAULT[type]);
  }
  const enemy = S.units.find(u => u.type === 'tick' && u.lane === 0); enemy.y = f.y; enemy.x = f.x; enemy.cdT = 0; f.hp = 1;
  Sim.step(S); assert(f.dead && !f.rose);
  const wounded = { ...f, id: S.nextId++, c: 3, dead: false, hp: 10 };
  S.units = [f, wounded, enemy]; enemy.stun = 100; wounded.stun = 100;
  const oil = S.players[0].brass;
  while (S.tick - S.started < 299) Sim.step(S);
  assert.equal(S.swarm, 1); Sim.step(S); assert.equal(S.swarm, 2);
  assert(f.dead); assert.equal(wounded.hp, 10); assert.equal(S.players[0].brass, oil);
  assert(S.units.includes(enemy)); assert.equal(S.units.length, 3 + 4 * (CFG.SWARM_SIZE + 1));
  S.tick = S.started + CFG.LIMIT / CFG.DT - 1; Sim.step(S); assert.equal(S.phase, 'over');
}
for (const [by, win] of [['leaks', 1], ['kills', 0], ['earned', 1], ['draw', -1]]) {
  const S = lastBuild(); S.teams[1].leaks = 100; Sim.step(S);
  S.teams.forEach(t => { t.core = 1; });
  S.players.forEach(p => { p.stats.earned = 0; });
  if (by === 'leaks') S.teams[0].leaks++;
  if (by === 'kills' || by === 'leaks') S.players[0].stats.kills++;
  if (by !== 'draw') S.players[3].stats.earned++;
  for (const lane of [0, 2]) S.units.find(u => !u.f && u.lane === lane).run = 0.999;
  Sim.step(S); assert.equal(S.result.by, by); assert.equal(S.result.win, win);
}
{ const a = lastBuild(), b = lastBuild(); play(a, 1e4); play(b, 315);
  const c = play(JSON.parse(JSON.stringify(b)), 1e4);
  assert(a.result && a.swarm > 1 && !a.bolted); assert.equal(JSON.stringify(a), JSON.stringify(c));
}
console.log('rules ok');
