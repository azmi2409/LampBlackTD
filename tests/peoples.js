// node tests/peoples.js: peoples' combat specials in controlled real fights.
const assert = require('assert'), Sim = require('../js/sim.js');
function lab(people, type, sudden = false) {
  const S = Sim.solo(9, 'normal', people); S.players.forEach(p => { p.ai = null; p.brass = 1e6; });
  const q = Sim.command(S, 0, { k: 'build', type, c: 2, r: 3 }); assert(q.ok);
  const f = S.units.find(u => u.id === q.id); f.element = [];
  S.clock = 0; Sim.step(S); S.queue = []; if (sudden) { S.sudden = true; S.started = S.tick; S.swarm = 1; }
  const foe = (type = 'tick', dx = 0) => { const t = { id: S.nextId++, f: false, lane: 0, type, from: -1, x: f.x + dx, y: f.y - 1, px: f.x + dx, py: f.y - 1, r: .32, hp: 1e7, max: 1e7, dmg: 0, plate: 0, cdT: 1e6, tid: 0, stun: 1e6, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: 0, dead: false, element: null }; S.units.push(t); return t; };
  return { S, f, foe };
}
const steps = (S, n) => { for (let i = 0; i < n; i++) Sim.step(S); };
{
  const { S, f, foe } = lab('kiln', 'blade'), t = foe();
  t.stun = 0; t.dmg = 1;
  for (let i = 0; i < 12; i++) { t.cdT = 0; Sim.step(S); }
  f.cdT = 0; const hp = t.hp; Sim.step(S);
  assert(Math.abs(hp - t.hp - f.dmg * (1 + Sim.PEOPLES.kiln.rageMax)) < 1e-6, 'incoming hits stop adding rage at the cap');
  S.units = [f]; Sim.step(S); assert.equal(f.rage, 0);
}
{
  const { S, f, foe } = lab('kiln', 'breaker'), primary = foe(), other = foe('tick', 1.3);
  Sim.step(S); assert(primary.hp < primary.max && other.hp < other.max, 'Kiln breaker slams around self');
}
{
  const { S, f, foe } = lab('kiln', 'gun'), t = foe();
  steps(S, 8); f.stun = 100; const hp = t.hp; steps(S, 10);
  assert(t.hp < hp, 'Kiln gunner ground keeps burning after projectile');
}
{
  const { S, f, foe } = lab('kiln', 'mender');
  const ally = { ...f, id: S.nextId++, type: 'guard', hp: 10, max: 1000, stun: 100, element: [] }; S.units.push(ally); foe();
  Sim.step(S); assert.equal(ally.hp, 10, 'Kiln boiler shields without healing');
  assert(ally.shield > 0, 'Kiln boiler grants shield');
  const shield = ally.shield; f.cdT = 0; Sim.step(S); assert.equal(ally.shield, shield, 'shield does not stack');
}
for (const sudden of [false, true]) {
  const { S, f, foe } = lab('due', 'burst', sudden);
  for (let i = 0; i < 6; i++) foe('tick', i * .1).hp = 1;
  foe('tick', 3);
  steps(S, 10); const helpers = S.units.filter(u => u.helper && u.lane === 0);
  assert(helpers.length === Sim.PEOPLES.due.helper.cap, 'Due burster summons capped helpers, also in sudden');
  assert(helpers.every(u => u.type === 'blade'), 'helpers are blades');
  steps(S, 130); assert(!S.units.some(u => u.helper));
}
for (const sudden of [false, true]) {
  const { S, f, foe } = lab('due', 'mender', sudden); foe();
  const ally = { ...f, id: S.nextId++, type: 'guard', hp: 0, dead: true, max: 1000, stun: 100, element: [] }; S.units.push(ally);
  steps(S, 4); assert.equal(ally.dead, sudden, 'Nurse revival disabled only in sudden');
  if (!sudden) { assert(Math.abs(f.hp - f.max * .8) < 1e-6); assert(ally.hp > 0 && ally.hp <= 350); ally.dead = true; ally.hp = 0; f.cdT = 0; steps(S, 4); assert(ally.dead, 'Nurse revives each target once per wave'); }
  const live = { ...ally, id: S.nextId++, hp: 1, dead: false }; S.units.push(live); f.cdT = 0; steps(S, 4); assert(live.hp > 1, 'Nurse still heals living allies');
}
{
  const { S, f, foe } = lab('due', 'blade', true), t = foe(); f.hp = 1; t.dmg = 1000; t.stun = t.cdT = 0; f.cdT = 100;
  Sim.step(S); assert(f.dead && !f.rose, 'Due self-rise disabled in sudden');
}
console.log('peoples ok');
