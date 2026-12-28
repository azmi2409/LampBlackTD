// node tests/path-combat.js: both branches change real combat outcomes.
const assert = require('assert'), Sim = require('../js/sim.js');
function lab(people, type, path) {
  const S = Sim.solo(56, 'normal', people); S.players.forEach(p => { p.ai = null; p.brass = 1e7; });
  const id = Sim.command(S, 0, { k: 'build', type, c: 2, r: 3 }).id;
  assert(Sim.command(S, 0, { k: 'up', id }).ok); assert(Sim.command(S, 0, { k: 'up', id, path }).ok);
  const f = S.units.find(u => u.id === id); S.clock = 0; Sim.step(S); S.queue = []; f.element = [];
  const foe = (dx = 0, dy = -1, type = 'tick') => {
    const t = { id: S.nextId++, f: false, lane: 0, type, from: -1, x: f.x + dx, y: f.y + dy, r: .32, hp: 1e7, max: 1e7, dmg: 0, plate: 0, cdT: 1e6, tid: 0, stun: 1e6, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: 0, dead: false, element: null }; S.units.push(t); return t;
  };
  return { S, f, foe };
}
const step = (S, n) => { for (let i = 0; i < n; i++) Sim.step(S); };
const samples = (people, type, run) => [1, 2].map(path => run(lab(people, type, path), path));
{
  const pools = samples('kiln', 'gun', ({ S, f, foe }) => { const t = foe(); step(S, 8); f.stun = 100; const hp = t.hp; step(S, 10); return { rad: S.ground[0].rad, damage: hp - t.hp }; });
  assert(pools[0].rad > pools[1].rad, 'wide pool larger'); assert(pools[1].damage > pools[0].damage, 'hot pool stronger');
}
{
  const slams = samples('kiln', 'breaker', ({ S, f, foe }) => { const t = foe(), far = foe(2.8, 0); t.stun = 0; f.count = 2; step(S, 1); return { damage: far.max - far.hp, stun: t.stun }; });
  assert(slams[0].damage > slams[1].damage, 'wide slam reaches extra targets'); assert(slams[1].stun > slams[0].stun, 'deep impact stuns longer');
}
{
  const helpers = samples('due', 'burst', ({ S, f, foe }) => { for (let i = 0; i < 8; i++) foe(i * .01).hp = 1; foe(3); step(S, 12); return S.units.filter(u => u.helper); });
  assert.equal(helpers[0].length, 6); assert.equal(helpers[1].length, 3); assert(helpers[1][0].dmg > helpers[0][0].dmg);
}
{
  const rescues = samples('due', 'mender', ({ S, f, foe }) => { foe(); const ally = { ...f, id: S.nextId++, type: 'guard', hp: 0, max: 1000, dead: true, stun: 100 }; S.units.push(ally); step(S, 1); assert(!ally.dead); return { cost: f.max - f.hp, hp: ally.hp }; });
  assert(rescues[0].cost < rescues[1].cost, 'cheap rescue saves Nurse health'); assert(rescues[1].hp > rescues[0].hp, 'healthy rescue restores more');
}
{
  const reflections = samples('glass', 'guard', ({ S, f, foe }) => { const t = foe(); f.cdT = 100; t.stun = t.cdT = 0; t.dmg = 100; step(S, 1); return t.max - t.hp; });
  assert(reflections[0] > reflections[1], 'silver back reflects more');
}
{
  const haste = samples('night', 'burst', ({ S, f, foe }) => { foe(); const ally = { ...f, id: S.nextId++, type: 'gun', c: 3, x: f.x + 1.3, path: 0, element: [] }; S.units.push(ally); step(S, 1); return ally.cdT; });
  assert(haste[1] < haste[0], 'Double Time speeds nearby attacks more');
}
{
  const boss = samples('night', 'breaker', ({ S, foe }) => { const t = foe(0, -1, 'bailiff'); step(S, 1); return t.max - t.hp; });
  assert(boss[1] > boss[0], 'Big Job boosts boss damage');
}
{
  const sheltered = samples('glass', 'guard', ({ S, f, foe }) => {
    f.stun = 100;
    const ally = { ...f, id: S.nextId++, type: 'blade', c: 3, x: f.x + 1.3, path: 0, hp: 1000, max: 1000, plate: 0 };
    S.units.push(ally); const t = foe(1.3, -.2); t.tid = ally.id; t.look = 100; t.stun = t.cdT = 0; t.dmg = 100;
    step(S, 1); return ally.max - ally.hp;
  });
  assert(sheltered[1] < sheltered[0], 'Window Shelter reduces neighbors damage');
}
{
  const reach = samples('night', 'burst', ({ S, f, foe }) => {
    foe(); const ally = { ...f, id: S.nextId++, type: 'gun', c: 5, x: f.x + 5, path: 0, element: [] };
    S.units.push(ally); step(S, 1); return ally.cdT;
  });
  assert(reach[0] < reach[1], 'Long Call reaches distant crew');
}
for (const element of Sim.ELEMENTS) {
  const { S, f, foe } = lab('night', 'burst', 1), t = foe(); f.element = [element]; f.chain = 3;
  const ally = { ...f, id: S.nextId++, type: 'blade', hp: 1, path: 0, element: [], stun: 100 }; S.units.push(ally);
  const second = foe(2.6); const y = t.y; step(S, 6); // the ring needs a moment to land; second stands outside its splash
  if (element === 'Fire') assert(t.burns?.length, 'Siren ring burns');
  if (element === 'Water') assert(t.chill > 0, 'Siren ring slows');
  if (element === 'Thunder') assert(second.hp < second.max, 'Siren ring jumps');
  if (element === 'Rock') assert(ally.guard > 0, 'Siren pulse wards crew');
  if (element === 'Air') assert(t.y < y, 'Siren ring pushes');
  if (element === 'Leaf') assert(ally.hp > 1, 'Siren pulse heals crew');
}
{
  const lenses = samples('glass', 'gun', ({ f }) => Sim.reach(f));
  assert(lenses[0] > lenses[1], 'Long Lens extends beam beyond Focal Point');
  const focus = samples('glass', 'gun', ({ S, foe }) => { const t = foe(); step(S, 1); return t.max - t.hp; });
  assert(focus[1] > focus[0], 'Focal Point boosts first machine damage');
}
console.log('combat paths ok');
