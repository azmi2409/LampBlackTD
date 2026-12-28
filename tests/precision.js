// node tests/precision.js: Vitrine precision, Night Shift formation, and special attacks.
const assert = require('assert'), Sim = require('../js/sim.js');
function lab(people, type, path = 0) {
  const S = Sim.solo(71, 'normal', people); S.players.forEach(p => { p.ai = null; p.brass = 1e7; });
  const q = Sim.command(S, 0, { k: 'build', type, c: 2, r: 3 }); assert(q.ok);
  const f = S.units.find(u => u.id === q.id);
  if (path) { assert(Sim.command(S, 0, { k: 'up', id: f.id }).ok); assert(Sim.command(S, 0, { k: 'up', id: f.id, path }).ok); }
  S.clock = 0; Sim.step(S); S.queue = []; f.element = [];
  const foe = (x = f.x, y = f.y - 1, type = 'tick') => {
    const t = { id: S.nextId++, f: false, lane: 0, type, from: -1, x, y, px: x, py: y, r: .32, hp: 1e7, max: 1e7, dmg: 0, plate: 0, cdT: 1e6, tid: 0, stun: 1e6, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: 0, dead: false, element: null };
    S.units.push(t); return t;
  };
  return { S, f, foe };
}
const step = (S, n = 1) => { for (let i = 0; i < n; i++) Sim.step(S); };
{
  const { S, f, foe } = lab('glass', 'blade'), t = foe(); step(S);
  assert(Math.abs(t.max - t.hp - f.dmg * (1 + Sim.PEOPLES.glass.precision)) < 1e-6, 'full health grants precision damage');
  f.hp--; f.cdT = 0; const hp = t.hp; step(S);
  assert(Math.abs(hp - t.hp - f.dmg) < 1e-6, 'precision lost immediately when wounded');
  assert.equal(f.haste, 1, 'old Vitrine haste removed');
  for (const people of ['kiln', 'due', 'night']) assert(f.max < Sim.fighterStats('blade', people, 1).hp, 'Vitrine lowest health');
}
for (const path of [1, 2]) {
  const { S, f, foe } = lab('glass', 'gun', path), front = foe(f.x, f.y - 2), back = foe(f.x, f.y - 4);
  step(S, 12);
  assert(front.hp < front.max && back.hp < back.max, 'Lens beam pierces aligned machines');
  assert(Sim.reach(f) > Sim.FIGHTERS.gun.range, 'Vitrine ranged reach increased');
}
for (const path of [1, 2]) {
  const { S, f, foe } = lab('glass', 'guard', path), t = foe(); f.cdT = 100; t.stun = t.cdT = 0; t.dmg = 100;
  step(S); assert(t.hp < t.max, 'Pane Bearer reflects incoming hit');
}
{
  const alone = lab('night', 'blade'), group = lab('night', 'blade');
  for (const L of [alone, group]) L.foe();
  const ally = { ...group.f, id: group.S.nextId++, c: 3, x: group.f.x + Sim.CFG.CELL, px: group.f.x + Sim.CFG.CELL, stun: 100, mesh: 0 };
  group.S.units.push(ally); group.f.mesh = 1; step(alone.S); step(group.S);
  assert(group.f.cdT < alone.f.cdT, 'live neighbor boosts Night Shift attack speed');
  assert(Math.abs(alone.f.cdT / group.f.cdT - (1 + Sim.CFG.MESH * 2)) < 1e-6, 'Night Shift doubles side-by-side bonus');
  // Kill through combat so formation membership changes through the real death path.
  const t = group.S.units.find(u => !u.f); ally.hp = 1; ally.stun = 100;
  t.x = ally.x; t.y = ally.y - .2; t.tid = ally.id; t.stun = t.cdT = 0; t.dmg = 1e6;
  step(group.S); assert(ally.dead); assert.equal(group.f.mesh, 0, 'fallen neighbor loses formation bonus');
}
for (const path of [1, 2]) {
  const { S, f, foe } = lab('night', 'burst', path), t = foe(); step(S, 30);
  assert(t.hp < t.max, 'Siren Crank hits'); assert(f.fy < 0, 'Siren Crank faces its target');
}
for (const path of [1, 2]) {
  const { S, f, foe } = lab('night', 'breaker', path), t = foe(); t.plate = 1e5; step(S);
  assert(Math.abs(t.max - t.hp - f.dmg) < 1e-6, 'Drill Hand ignores plate');
  if (path === 1) assert(t.plate < 1e5, 'stripping path lowers plate for allies');
}
// Every fighter of every people hurts a robot beside it, and answers one that shoots it from farther away than its own reach.
for (const people of Object.keys(Sim.PEOPLES)) for (const type of Object.keys(Sim.FIGHTERS)) for (const path of Sim.PEOPLES[people].jobs.includes(type) ? [0, 1, 2] : [0]) {
  const who = `${Sim.PEOPLES[people].units[type]}${path ? ' path ' + path : ''}`;
  { const { S, f, foe } = lab(people, type, path), t = foe(); step(S, 60); assert(t.hp < t.max, who + ' never hits'); }
  if (!Sim.FIGHTERS[type].shot) continue;
  const { S, f, foe } = lab(people, type, path), t = foe(f.x, f.y - Sim.reach(f) - f.r - 1.5); f.call = t.id; f.callT = S.battleT + 9; step(S, 120);
  assert(t.hp < t.max, who + ' does not answer a robot that outranges it');
}
{ // Reach and strength: a Siren Crank hits flyers and whole clusters, for its own share of a Burster's damage.
  const { S, f, foe } = lab('night', 'burst'), t = foe(), beside = foe(f.x + 1), flyer = foe(f.x, f.y - 1.3, 'eye'); f.cdT = 0; step(S, 6);
  assert(Math.abs(t.max - t.hp - Sim.fighterStats('burst', 'night', 1).dmg) < 1e-6, 'one full hit'); assert(beside.hp < beside.max && flyer.hp < flyer.max, 'Siren ring hits the cluster and flyers');
  assert(Math.abs(f.dmg - Sim.FIGHTERS.burst.dmg * Sim.PEOPLES.night.dmg * Sim.PEOPLES.night.aura.hit) < 1e-6, 'share of Burster damage');
}
console.log('precision and formation ok');
