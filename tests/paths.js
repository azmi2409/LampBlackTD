// node tests/paths.js: permanent special paths, old saves, and both match lengths.
const assert = require('assert'), Sim = require('../js/sim.js');
const command = (S, c, lane = 0) => Sim.command(S, lane, c);
function fresh(people, waves = 25) {
  const S = Sim.solo(912, 'normal', people, waves);
  S.players.forEach(p => { p.ai = null; p.brass = 1e7; });
  return S;
}
for (const [people, who] of Object.entries(Sim.PEOPLES)) for (const type of who.jobs) for (const path of [1, 2]) {
  const S = fresh(people), p = S.players[0];
  const q = command(S, { k: 'build', type, c: 2, r: 3 }); assert(q.ok);
  const f = S.units.find(u => u.id === q.id);
  assert(command(S, { k: 'up', id: f.id }).ok);
  const brass = p.brass, price = Sim.upCost(f);
  for (const bad of [undefined, 0, 3, 1.5, '1']) {
    assert(!command(S, { k: 'up', id: f.id, path: bad }).ok, 'special level 3 needs valid path');
    assert.equal(f.lvl, 2); assert.equal(p.brass, brass);
  }
  assert(command(S, { k: 'up', id: f.id, path }).ok);
  assert.equal(f.lvl, 3); assert.equal(f.path, path); assert.equal(p.brass, brass - price);
  assert(!command(S, { k: 'path', id: f.id, path }, 1).ok, 'rival cannot choose path');
  assert(!command(S, { k: 'path', id: f.id, path: 3 - path }).ok, 'path cannot be replaced');
  assert(command(S, { k: 'up', id: f.id }).ok); assert.equal(f.path, path);
  const saved = Sim.upgrade(JSON.parse(JSON.stringify(S)));
  assert.equal(saved.units.find(u => u.id === f.id).path, path);
  assert.equal(Sim.PATHS[people][type].length, 2);
}
{
  const old = require('./lamp-v4.json'), S = Sim.upgrade(structuredClone(old));
  assert.equal(S.waves, 25, 'old saves remain Full');
  const f = S.units.find(u => u.f && u.people === 'glass' && u.type === 'gun' && u.lvl >= 3);
  assert(f, 'real old save includes upgraded special');
  S.phase = 'build'; const p = S.players[f.lane], brass = p.brass, lvl = f.lvl;
  assert(command(S, { k: 'path', id: f.id, path: 2 }, f.lane).ok);
  assert.equal(f.path, 2); assert.equal(f.lvl, lvl); assert.equal(p.brass, brass);
  assert(!command(S, { k: 'path', id: f.id, path: 1 }, f.lane).ok);
}
for (const waves of [15, 25]) {
  const S = fresh('night', waves); assert.equal(S.waves, waves);
  assert.equal(S.elements.length, waves + 1);
  assert.deepEqual(Object.keys(S.offers).map(Number), Array.from({ length: waves / 5 }, (_, i) => (i + 1) * 5));
  const restored = Sim.upgrade(JSON.parse(JSON.stringify(S))); assert.equal(restored.waves, waves);
  const finalRaid = fresh('night', waves); finalRaid.wave = waves;
  assert(command(finalRaid, { k: 'raid', type: 'bat', target: 2 }).ok, 'last build raids join final wave');
  finalRaid.clock = 0; Sim.step(finalRaid);
  const queued = finalRaid.players[2].incoming.length;
  assert(command(finalRaid, { k: 'raid', type: 'bat', target: 2 }).ok, 'final battle queues raid for first swarm');
  assert.equal(finalRaid.players[2].incoming.length, queued + 1);
  for (let i = 0; i < 2000 && !finalRaid.sudden; i++) {
    finalRaid.units = finalRaid.units.filter(u => u.f); Sim.step(finalRaid);
  }
  assert(finalRaid.sudden && finalRaid.phase === 'build');
  finalRaid.clock = 0; Sim.step(finalRaid);
  for (let i = 0; i < 80 && !finalRaid.units.some(u => !u.f && u.lane === 2 && u.from === 0 && u.type === 'bat'); i++) Sim.step(finalRaid);
  assert(finalRaid.units.some(u => !u.f && u.lane === 2 && u.from === 0 && u.type === 'bat'), 'queued final raid arrives in first swarm');
  // Clear each scheduled wave only after all its machines have spawned.
  for (let wave = 1; wave <= waves; wave++) {
    assert.equal(S.wave, wave); assert.equal(S.phase, 'build');
    S.clock = 0; Sim.step(S);
    const replay = Sim.upgrade(JSON.parse(JSON.stringify(S)));
    for (let i = 0; i < 5; i++) { Sim.step(S); Sim.step(replay); }
    assert.deepEqual(S, replay, `${waves}-wave schedule replay at wave ${wave}`);
    let ticks = 0;
    while (S.phase === 'battle' && ticks++ < 2000) {
      S.units = S.units.filter(u => u.f); Sim.step(S); S.events.length = 0;
    }
    assert(ticks < 2000, 'wave ends after its last machine');
  }
  assert(S.sudden && S.phase === 'build'); assert.equal(S.wave, waves);
  S.clock = 0; Sim.step(S); assert.equal(S.swarm, 1);
  assert(command(S, { k: 'raid', type: 'bat', target: 2 }).ok, 'both lengths allow immediate sudden death raids');
  assert.equal(S.units.at(-1).lane, 2);
  const copy = Sim.upgrade(JSON.parse(JSON.stringify(S)));
  for (let i = 0; i < 400 && S.phase !== 'over'; i++) { Sim.step(S); Sim.step(copy); }
  assert.deepEqual(S, copy, `${waves}-wave sudden death replay exact`);
  assert(!Object.hasOwn(Sim.CFG, 'WAVES'), 'match length belongs to state');
}
console.log('paths and Quick ok');
