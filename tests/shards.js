// node tests/shards.js: shard ownership, lane choices, combat effects, and live save migration.
const assert = require('assert'), Sim = require('../js/sim.js');
const fresh = (people = 'night') => { const S = Sim.solo(87, 'normal', people); S.players.forEach(p => { p.ai = null; p.brass = 1e6; }); return S; };
const command = (S, c, lane = 0) => Sim.command(S, lane, c);
const build = (S, type = 'blade', c = 2) => { const q = command(S, { k: 'build', type, c, r: 3 }); assert(q.ok); return S.units.find(u => u.id === q.id); };
const battle = S => { S.clock = 0; Sim.step(S); S.queue = []; };
const dummy = (S, f, type = 'tick', x = f.x, y = f.y - 1) => {
  const u = { id: S.nextId++, f: false, lane: f.lane, type, from: -1, x, y, px: x, py: y, r: .32, hp: 1e7, max: 1e7, dmg: 0, plate: 0, cdT: 1e6, tid: 0, stun: 1e6, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: 0, dead: false, element: null };
  S.units.push(u); return u;
};
const advance = (S, n) => { for (let i = 0; i < n && S.phase !== 'over'; i++) { Sim.step(S); S.events.length = 0; } return S; };
{
  const S = fresh(), other = fresh(); assert.equal(S.v, 5); assert.deepEqual(S.offers, other.offers);
  assert.notDeepEqual(S.offers, Sim.solo(88, 'normal').offers);
  for (let w = 1; w <= 25; w++) {
    if (w % 5) assert(!S.offers[w]);
    else { assert.equal(S.offers[w].length, 3); assert.equal(new Set(S.offers[w]).size, 3); assert(S.offers[w].every(e => Sim.ELEMENTS.includes(e))); }
  }
  S.wave = 5; const offers = S.offers[5];
  assert(command(S, { k: 'boss', element: offers[1] }).ok);
  assert(command(S, { k: 'boss', element: offers[2] }, 1).ok);
  assert(!command(S, { k: 'boss', element: Sim.ELEMENTS.find(e => !offers.includes(e)) }).ok);
  assert.equal(Sim.waveElement(S, 0), offers[1]); assert.equal(Sim.waveElement(S, 1), offers[2]); assert.equal(Sim.waveElement(S, 2), offers[0]);
  S.clock = 0; Sim.step(S); advance(S, 80); assert(!command(S, { k: 'boss', element: offers[0] }).ok);
  assert.equal(S.units.filter(u => Sim.defOf(u).boss).length, 4);
  assert(S.units.filter(u => !u.f).every(u => u.element === Sim.waveElement(S, u.lane)));
}
{
  const S = fresh(), p = S.players[0], f = build(S), home = p.jobs.blade.length;
  const element = 'Fire'; p.shards.push(element, element, 'Water');
  assert.equal(Sim.bossScale(p, element), 1.5);
  assert(command(S, { k: 'shard', type: 'blade', element }).ok);
  assert.deepEqual(f.element, p.jobs.blade); assert.equal(Sim.bossScale(p, element), 1.5, 'spent shards still toughen bosses');
  if (home === 0) assert(command(S, { k: 'shard', type: 'blade', element }).ok);
  assert.equal(p.jobs.blade.length, 2); assert(!command(S, { k: 'shard', type: 'blade', element: 'Water' }).ok);
  const future = build(S, 'blade', 3); assert.deepEqual(future.element, f.element);
  command(S, { k: 'sell', id: f.id }); assert.equal(p.jobs.blade.length, 2, 'sale retains permanent job');
  assert(!command(S, { k: 'element', id: future.id, element: 'Water' }).ok, 'switch command removed');
  battle(S); assert(!command(S, { k: 'shard', type: 'gun', element: 'Water' }).ok);
}
{
  assert.equal(Sim.matchup(['Fire', 'Fire'], 'Leaf'), Sim.CFG.STRONG);
  assert.equal(Sim.matchup(['Fire', 'Water'], 'Leaf'), Sim.CFG.STRONG);
  assert.equal(Sim.matchup('Leaf', ['Fire', 'Water']), Sim.CFG.WEAK);
  assert.equal(Sim.matchup([], 'Leaf'), 1);
}
for (const wave of [5, 20, 25]) for (const lost of [0, 1]) {
  const S = fresh(); S.wave = wave;
  for (const p of S.players) {
    command(S, { k: 'build', type: 'blade', c: 2, r: 1 }, p.id);
    p.shards.push(S.offers[wave][0]);
  }
  S.clock = 0; Sim.step(S); advance(S, 30);
  S.queue = []; S.units = S.units.filter(u => u.f || Sim.defOf(u).boss);
  for (const p of S.players) {
    const f = S.units.find(u => u.f && u.lane === p.id);
    const bosses = S.units.filter(u => !u.f && u.lane === p.id);
    assert.equal(bosses.length, wave === 5 ? 1 : 2);
    for (const b of bosses) {
      assert.equal(b.max, Math.round(Sim.foeStats(Sim.defOf(b), wave).hp * 1.25));
      b.hp = 1; b.stun = 100; b.x = f.x; b.y = f.y - 1;
    }
    if (lost) bosses[0].run = .999;
  }
  S.events.length = 0;
  for (let i = 0; i < 80 && S.phase === 'battle'; i++) Sim.step(S);
  assert.equal(S.phase, 'build');
  for (const p of S.players) assert.equal(p.stats.shards, lost ? 0 : 1, `wave ${wave}, remaining ${lost}`);
  const earned = S.events.filter(e => e.e === 'shard'); assert.equal(earned.length, lost ? 0 : 4);
  if (!lost && wave === 25) assert(S.sudden && command(S, { k: 'shard', type: 'blade', element: earned[0].element }).ok);
  if (!lost) assert(S.events.findIndex(e => e.e === 'shard') < S.events.findIndex(e => e.e === 'build-phase'), 'reward before build');
}
for (const element of ['Fire', 'Water', 'Thunder', 'Air']) {
  const S = fresh(), f = build(S); battle(S); f.element = [element]; const t = dummy(S, f), second = dummy(S, f, 'tick', f.x + 1.5, f.y - 1);
  if (element === 'Thunder') f.chain = 3;
  const y = t.y; Sim.step(S);
  if (element === 'Fire') { const hp = t.hp; f.stun = 100; advance(S, 60); assert(Math.abs(hp - t.hp - f.dmg * .2) < 1e-6, 'Fire burns for 20%'); }
  if (element === 'Water') { t.stun = 0; f.stun = 100; t.y = 1; Sim.step(S); assert(Math.abs(t.y - 1 - .8 * Sim.FOES.tick.speed * Sim.CFG.DT) < 1e-6, 'Water slows movement'); }
  if (element === 'Thunder') assert(second.hp < second.max, 'Thunder chains fourth hit');
  if (element === 'Air') assert(t.y < y, 'Air pushes away from bridge');
}
for (const element of ['Rock', 'Leaf']) {
  const S = fresh(), f = build(S); battle(S); f.element = [element]; const t = dummy(S, f); f.hp = f.max / 2; f.stun = 100;
  if (element === 'Leaf') { const hp = f.hp; Sim.step(S); assert(f.hp > hp, 'Leaf regenerates'); }
  else { t.stun = t.cdT = 0; t.dmg = 50; Sim.step(S); assert(Math.abs(f.max / 2 - f.hp - 42.5) < 1e-6, 'Rock cuts incoming damage'); }
}
for (const version of [2, 3, 4]) {
  const old = require(`./lamp-v${version}.json`), S = Sim.upgrade(structuredClone(old));
  assert.equal(S.v, 5); assert.equal(S.waves, 25); assert.equal(S.phase, old.phase); assert.equal(S.wave, old.wave);
  assert(S.units.filter(u => u.f).every(u => Array.isArray(u.element)));
  assert(S.players.every(p => p.jobs && Array.isArray(p.shards) && !Object.hasOwn(p, 'switches')));
  const a = advance(structuredClone(S), 80), b = advance(Sim.upgrade(JSON.parse(JSON.stringify(S))), 80);
  assert.deepEqual(a, b, `live v${version} save resumes exactly`);
}
for (const people of ['kiln', 'due']) {
  const S = fresh(people), f = build(S), d = Sim.FIGHTERS.blade, who = Sim.PEOPLES[people];
  assert.equal(f.max, Math.round(d.hp * who.hp)); assert.equal(f.dmg, d.dmg * (who.dmg || 1) * (who.melee || 1));
  assert.equal(Sim.cost('blade', people), Math.round(d.cost * who.cost));
}
for (const elements of [['Fire', 'Fire'], ['Fire', 'Water']]) {
  const S = fresh(), f = build(S, 'mender'); battle(S); f.element = elements;
  const t = dummy(S, f); f.hp = 1; Sim.step(S); f.stun = 100;
  if (elements[1] === 'Water') assert.equal(t.chill, .2);
  advance(S, 60);
  assert(Math.abs(t.max - t.hp - f.dmg * (elements[1] === 'Fire' ? .4 : .2)) < 1e-6);
}
console.log('shards ok');
