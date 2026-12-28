// node tests/info.js : watches real fights and checks that the descriptions say what the game does
const assert = require('assert'), Sim = require('../js/sim.js'), Info = require('../js/info.js'), { CFG, FIGHTERS, PEOPLES, FOES, RAIDERS } = Sim;
const lab = (type, people, lvl) => { // one fighter against a frozen dummy with no plate
  const S = Sim.solo(5, 'normal', people); S.players.forEach(p => { p.ai = null; }); S.players[0].brass = 1e6;
  const id = Sim.command(S, 0, { k: 'build', type, c: 2, r: 3 }).id; for (let l = 1; l < lvl; l++) assert(Sim.command(S, 0, { k: 'up', id, ...(l === 2 && PEOPLES[people].jobs.includes(type) ? { path: type === 'burst' ? 2 : 1 } : {}) }).ok);
  Sim.command(S, 0, { k: 'ready' }); while (S.phase === 'build') Sim.step(S); S.queue = []; S.events.length = 0;
  const f = S.units.find(u => u.id === id), foe = (x, y, t = 'tick') => { const u = Object.assign({ id: S.nextId++, f: false, lane: 0, type: t, from: -1, x, y, px: x, py: y, r: 0.32, hp: 1e7, max: 1e7, dmg: 0, plate: 0, cdT: 1e9, tid: 0, stun: 1e6, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: 0, dead: false }); S.units.push(u); return u; };
  f.element = []; // Neutral lab measures base job skills, not earned shards or home effects.
  return { S, f, foe };
};
let checks = 0; const near = (a, b, tol, what) => { checks++; assert(Math.abs(a - b) <= tol, `${what}: game ${a}, text ${b}`); };
for (const people of ['night']) for (const type of Object.keys(FIGHTERS).filter(type => type === 'burst' || !PEOPLES[people].jobs.includes(type))) for (const lvl of [1, 2, 3, 4, 5]) {
  const v = Info.fighter(type, people, lvl), d = FIGHTERS[type], who = `${v.name} ${lvl}`, { S, f, foe } = lab(type, people, lvl), gap = d.shot ? PEOPLES[people].reach && type !== 'burst' ? Sim.reach(f) + f.r - 0.01 : 5.6 : CFG.AGGRO.fighterMelee + 0.3, t = foe(f.x, f.y - gap), far = foe(f.x + 0.1, f.y - gap - (type === 'gun' ? 0 : 0.55));
  assert.equal(v.aggro, Info.tiles(Math.max(Sim.aggroOf(d, true), d.shot ? Sim.reach(f) + f.r : 0)));
  near(f.max, v.hp, 0, who + ' health'); let hits = [], n = 0, was = t.hp, reach = 0;
  while (hits.length < 13 && n++ < 1200) { Sim.step(S); if (S.events.some(e => e.e === 'atk' && e.id === f.id)) { reach = Math.max(reach, Math.hypot(t.x - f.x, t.y - f.y) - t.r - f.r); if (!d.shot) hits.push([S.battleT, was - t.hp]); } if (d.shot && was - t.hp > 1) hits.push([S.battleT, was - t.hp]); was = t.hp; S.events.length = 0; }
  assert(hits.length === 13, who + ' attacks'); assert.equal(v.kind === 'Ranged', reach > 2, who + ' melee or ranged');
  assert(reach <= Sim.reach(f) + 0.02 && reach > Sim.reach(f) - 0.4, `${who} reach: game ${reach}`); assert.equal(v.reach, Info.tiles(Sim.reach(f)));
  const every = (hits[12][0] - hits[0][0]) / 12; near(every, parseFloat(v.every), 0.09, who + ' attack time');
  const plain = Math.min(...hits.map(h => h[1])), best = Math.max(...hits.map(h => h[1])); near(plain, +v.dmg, 0.51, who + ' damage');
  if (type === 'blade' && lvl >= 3) near(best, +v.skill.match(/: (\d+)/)[1], 1, who + ' skill'); else near(best, plain, 0.01, who + ' has no hidden skill');
  if (type === 'gun') assert.equal(far.hp < 1e7 && lvl >= 3 && S.units.includes(far), lvl >= 3, who + ' second target');
  if (type === 'burst') { assert(far.hp < 1e7, who + ' hits the cluster'); assert.equal(t.slow > 0, lvl >= 3, who + ' slows'); }
}
{ const { S, f } = lab('mender', 'night', 3), g = Object.assign({}, f, { id: 9999, type: 'guard', x: f.x + 1, c: 3, hp: 10, max: 5000, tid: 0 }); S.units.push(g); S.units.push({ id: 9998, f: false, lane: 0, type: 'tick', from: -1, x: 0, y: -50, r: 0.3, hp: 1e6, max: 1e6, plate: 0, stun: 1e6, dead: false, run: 0 }); let got = 0; while (!got) { const h = g.hp; Sim.step(S); got = g.hp - h; } near(got, +Info.fighter('mender', 'night', 3).heal, 0.51, 'healing'); assert.equal(g.guard > 1.9, true); }
for (const k in FOES) for (const w of Info.machine(k, 1).waves) { const v = Info.machine(k, w); assert.equal(v.wave, w); checks++; assert.equal(v.fly, !!FOES[k].fly); }
{ // machines as they really walk out of the gate
  const S = Sim.solo(9, 'normal', 'kiln'); S.players.forEach(p => { p.ai = null; }); S.wave = 9; S.players[0].incoming = Object.keys(RAIDERS).map(type => ({ type, from: 2, cost: 0 })); S.clock = 0.01; const seen = {};
  for (let i = 0; i < 400; i++) { Sim.step(S); S.units.forEach(u => { if (!u.f && u.lane === 0) seen[u.type] = u; }); S.events.length = 0; if (S.phase === 'over') break; }
  for (const k in seen) { const v = seen[k].from >= 0 ? Info.raider(k, 9) : Info.machine(k, 9); near(seen[k].max, v.hp, 0, k + ' health'); near(seen[k].dmg, +v.dmg, 0.51, k + ' damage'); } assert.equal(Object.keys(seen).length, 6);
}
for (const people of ['kiln', 'due']) for (const type of ['guard', 'blade', 'breaker']) { // melee: holds just outside its aggro range, moves just inside, and answers a hit
  const a = CFG.AGGRO.fighterMelee, moved = (dist, then) => { const { S, f, foe } = lab(type, people, 1), t = foe(f.x, f.y - dist), y = f.y; if (then) then(S, f, t); for (let i = 0; i < 20; i++) Sim.step(S); return y - f.y > 0.2; };
  assert(!moved(a + 0.32 + 0.1), type + ' holds its ground'); assert(moved(a + 0.32 - 0.1), type + ' notices'); assert(moved(5, (S, f, t) => { f.call = t.id; f.callT = S.battleT + 9; }), type + ' answers a hit'); checks += 3;
  const { S, f, foe } = lab(type, people, 1), t = foe(f.x > 0 ? -3.6 : 3.6, f.y); for (let i = 0; i < 20; i++) Sim.step(S); assert(Math.abs(f.x - Sim.cellX(2)) > 0.3, type + ' goes for a machine passing beside it'); checks++;
}
{ // Each splash target rolls its own matchup after plate, including raiders.
  const { S, f, foe } = lab('burst', 'kiln', 5);
  const a = foe(f.x, f.y - 2), b = foe(f.x + 1, f.y - 2, 'hog');
  f.element = ['Air']; a.element = 'Leaf'; b.from = 2; b.element = Sim.DEFAULT.hog; a.plate = b.plate = 5;
  for (let i = 0; i < 10; i++) Sim.step(S);
  near(1e7 - a.hp, (f.dmg - 5) * CFG.WEAK, 1e-6, 'weak splash');
  near(1e7 - b.hp, (f.dmg - 5) * CFG.STRONG, 1e-6, 'strong splash');
}
{ const { S, f, foe } = lab('guard', 'night', 4), t = foe(f.x, f.y - 1, 'wrecker');
  f.element = ['Rock']; t.from = 2; t.element = Sim.DEFAULT.wrecker; t.stun = t.cdT = 0; t.dmg = 100;
  f.hits = 3; f.cdT = 10; Sim.step(S);
  near(f.max - f.hp, (100 - f.plate) * CFG.WEAK * (1 - Sim.FX.Rock.cut), 1e-6, 'raider into guard');
  near(1e7 - t.hp, f.dmg * FIGHTERS.guard.lash.mult * CFG.STRONG, 1e-6, 'lash into raider');
}
{ const { S, f, foe } = lab('blade', 'night', 5), t = foe(f.x, f.y - 1);
  f.element = ['Leaf']; t.element = 'Air'; f.count = 3; Sim.step(S);
  near(1e7 - t.hp, f.dmg * FIGHTERS.blade.crit.mult * CFG.STRONG, 1e-6, 'strong crit');
}
{ const { S, f, foe } = lab('mender', 'night', 5);
  const ally = { ...f, id: S.nextId++, hp: 1, element: 'Fire', stun: 5 }; S.units.push(ally); foe(f.x, f.y - 3);
  Sim.step(S); near(ally.hp - 1, FIGHTERS.mender.heal * CFG.LEVEL[4], 1e-6, 'neutral healing');
}
console.log('descriptions match the game,', checks, 'checks');
