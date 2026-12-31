// node tests/skills.js: each robot's skill, each boss's move, and each people's strength, in controlled fights.
const assert = require('assert'), Sim = require('../js/sim.js'), { CFG, FOES, FIGHTERS, PEOPLES, WAVES, ELEMENTS } = Sim;
const near = (a, b, what, tol = 1e-6) => assert(Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);
function lab(people, type, wave = 25, lvl = 1) {
  const S = Sim.solo(71, 'normal', people); S.players.forEach(p => { p.ai = null; p.brass = 1e7; });
  const q = Sim.command(S, 0, { k: 'build', type, c: 2, r: 3 }); assert(q.ok);
  const f = S.units.find(u => u.id === q.id); f.element = [];
  S.clock = 0; Sim.step(S); S.queue = []; S.units = S.units.filter(u => u.f); S.wave = wave; S.events.length = 0;
  const foe = (type = 'tick', x = f.x, y = f.y - 1, more = {}) => {
    const t = { id: S.nextId++, f: false, lane: 0, type, from: -1, x, y, px: x, py: y, r: .32, hp: 1e7, max: 1e7, dmg: 0, plate: 0, cdT: 1e6, tid: 0, stun: 1e6, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: 0, dead: false, element: null, wind: 0, wx: 0, wy: 0, used: 0, ...more };
    S.units.push(t); return t;
  };
  const ally = (type, x, y) => { const o = { ...f, id: S.nextId++, type, x, y, px: x, py: y, c: 0, hp: 1e6, max: 1e6, plate: 0, stun: 1e6, element: [], r: FIGHTERS[type].r }; S.units.push(o); return o; };
  const seen = [], step = (n = 1) => { for (let i = 0; i < n; i++) { Sim.step(S); seen.push(...S.events); S.events.length = 0; } };
  return { S, f, foe, ally, step, seen };
}
const lost = t => t.max - t.hp;

// Every skill sleeps until its wave, and every wave from 6 on has a robot whose skill is awake.
for (const [type, skill] of [['tick', 'huddle'], ['runner', 'vault'], ['eye', 'light'], ['shutter', 'shell'], ['stamp', 'crate']]) assert(FOES[type][skill].from >= 6 && FOES[type][skill].from < 15, type);
WAVES.forEach((w, i) => { if (i >= 5) assert(w.u.some(([type]) => FOES[type].move || ['huddle', 'vault', 'light', 'shell', 'crate', 'rush', 'mend', 'lob', 'jam'].some(k => FOES[type][k]?.from <= i + 1)), `wave ${i + 1} has a skill in it`); });

// Huddle: Ticks standing together take half from single hits, all of it from a Burster.
for (const [wave, n, share] of [[8, 2, .5], [8, 1, 1], [5, 2, 1]]) {
  const { f, foe, step } = lab('night', 'gun', wave), t = foe('tick', f.x, f.y - 2); for (let i = 0; i < n; i++) foe('tick', f.x + .3 * (i + 1), f.y - 2.2);
  step(9); near(lost(t), f.dmg * share, `huddle of ${n + 1} in wave ${wave}`);
}
{ const { f, foe, step } = lab('kiln', 'burst', 8), t = foe('tick', f.x, f.y - 2); foe('tick', f.x + .3, f.y - 2); foe('tick', f.x - .3, f.y - 2); step(9); assert(lost(t) >= f.dmg - 1e-6, 'a Burster goes through a huddle'); }
// Vault: a Runner lands behind the first fighter it meets, once.
for (const wave of [5, 6]) {
  const { f, foe, step, seen } = lab('night', 'guard', wave), t = foe('runner', f.x, f.y - 1.3, { stun: 0, cdT: 0, dmg: 1, r: .38 }); f.stun = 1e6;
  step(40); const n = seen.filter(e => e.e === 'vault').length; assert.equal(n, wave < 6 ? 0 : 1); assert.equal(t.y > f.y + .7, wave >= 6, 'a Runner vaults from wave 6'); assert.equal(!!t.used, wave >= 6);
}
// Spotlight: whoever a Watch Eye hits takes more from everything.
{ const taken = wave => { const { f, foe, step } = lab('night', 'guard', wave); foe('eye', f.x, f.y - 1, { stun: 0, cdT: 0, dmg: 100 }); f.stun = 1e6; f.hp = f.max = 1e6; step(2); assert.equal(f.lit > 0, wave >= 9); return lost(f); }; near(taken(9) / taken(8), 1 + FOES.eye.light.more, 'a lit fighter'); }
// Closed shell: shots do little until a Breaker's blow opens it, for good.
{ const { S, f, foe, step, seen } = lab('night', 'gun', 9), t = foe('shutter', f.x, f.y - 2); step(9); near(lost(t), f.dmg * (1 - FOES.shutter.shell.cut), 'a shot on a closed shell');
  const b = lab('night', 'breaker', 9), s = b.foe('shutter'); b.step(2); assert(s.used && b.seen.some(e => e.e === 'pry'), 'a Breaker opens a shell');
  t.used = 1; const was = lost(t); f.cdT = 0; step(9); near(lost(t) - was, f.dmg, 'a shot on an open shell'); }
// Bursting crate: every third shot of a Stamp Gun hits everyone around its target.
{ const { S, f, foe, ally, step, seen } = lab('night', 'guard', 7), o = ally('gun', f.x + 1, f.y), t = foe('stamp', f.x, f.y - 3, { stun: 0, cdT: 0, dmg: 50 }); f.stun = 1e6; f.hp = f.max = 1e6; const kinds = [];
  for (let i = 0; i < 160; i++) { step(); for (const s of S.shots) if (!s.seen) { s.seen = 1; kinds.push(s.kind); } } assert.deepEqual(kinds.slice(0, 3), ['spool', 'spool', 'crate']); assert(lost(o) > 0, 'the crate reaches the one beside'); }

// Night Courier: it rides past a fighter that hits it, all the way to the edge.
{ const { S, f, foe, step } = lab('night', 'guard', 9), t = foe('courier', f.x + .5, f.y - 2, { stun: 0, dmg: 50, r: .36 }); step(120); assert(lost(t) > 0, 'a fighter still hits it'); assert.equal(lost(f), 0, 'it never hits back'); assert(t.run > 0 || t.dead || t.y > CFG.END_Y - 1, 'and it gets to the edge'); assert.equal(S.players[0].stats.leaks, 1); }
// Patch Clerk: the most damaged robot in reach gets health back, a boss far less, and one out of reach none.
{ const { S, f, foe, step, seen } = lab('night', 'guard', 9), m = FOES.clerk.mend; f.x = f.px = 99; const c = foe('clerk', 0, 5, { stun: 0, ringT: 0 }), bad = foe('tick', 1, 5, { hp: 2e6 }), less = foe('tick', -1, 5, { hp: 6e6 }), far = foe('tick', 0, 5 + m.rad + 2, { hp: 1e6 }); step(); near(bad.hp, 2e6 + 1e7 * m.share, 'mends the worst off'); assert.equal(less.hp, 6e6); assert.equal(far.hp, 1e6); assert.equal(seen.filter(e => e.e === 'mend').length, 1);
  const b = lab('night', 'guard', 9); b.f.x = 99; b.foe('clerk', 0, 5, { stun: 0, ringT: 0 }); const big = b.foe('bailiff', 1, 5, { hp: 2e6 }); b.step(); near(big.hp, 2e6 + 1e7 * m.boss, 'a boss far less'); }
// Postal Mortar: shells the fighter farthest back and those beside it, and comes closer with each shot.
{ const { S, f, foe, ally, step } = lab('night', 'guard', 9); f.stun = 1e6; f.hp = f.max = 1e6; const back = ally('gun', f.x, f.y + 4), by = ally('gun', f.x + 1, f.y + 4), t = foe('mortar', f.x, f.y - 5, { stun: 0, cdT: 0, dmg: 50, r: .5 }); step(45); assert(lost(back) > 0 && lost(by) > 0, 'the back row is hit'); assert.equal(lost(f), 0, 'the front row is not'); const y = t.y; step(800); assert(t.y > y + .3, 'it creeps closer'); }
// Fuse Puller: items near it do nothing, and work again once it is gone.
{ const { S, f, foe, step } = lab('night', 'breaker', 9); f.items = ['keg', 'coil']; f.gear = Sim.gearOf(f.items); f.stun = 1e6; f.hp = f.max = 1e6; const t = foe('puller', f.x, f.y - 2); t.stun = 0; t.cdT = 1e6; step(4); assert(!f.gear.keg && !f.gear.coil && f.off.keg, 'switched off'); t.dead = true; step(8); assert(f.gear.keg && !f.off, 'and on again'); }

// Boss moves: announced, then landed where they were announced.
const boss = (type, setup) => { const L = lab('night', 'guard'), { f, foe, step, seen } = L; f.stun = 1e6; f.hp = f.max = 1e6; const t = foe(type, f.x, f.y - 2.6, { stun: 0, dmg: 40, r: FOES[type].r }); L.t = t; const more = setup ? setup(L) : {};
  let n = 0; while (!(t.wind > 0) && n++ < 100) step(); assert(t.wind > 0 && seen.some(e => e.e === 'wind'), type + ' announces its move'); const hp = lost(f); let w = 0; while (!seen.some(e => e.e === 'move') && w++ < 60) step(); near(w * CFG.DT, FOES[type].move.wind, type + ' gives warning', CFG.DT * 1.5); return { ...L, ...more, hit: lost(f) - hp }; };
{ const r = boss('bailiff', L => ({ back: L.ally('gun', L.f.x, L.f.y + 1.5), side: L.ally('gun', L.f.x + 2.2, L.f.y + 1) })); assert(r.hit > 0 && lost(r.back) > 0, 'the blow goes through the row'); assert.equal(lost(r.side), 0, 'beside the line is safe'); }
{ const r = boss('eviction', L => ({ blade: L.ally('blade', L.f.x + .9, L.f.y) })); assert(r.hit > 0); near(r.f.y, r.t.y + 2.6, 'a Guard holds its ground', .7); assert(r.blade.x ** 2 + r.blade.y ** 2 >= 0 && Math.hypot(r.blade.x - r.t.x, r.blade.y - r.t.y) > 3.5, 'the others are thrown'); r.step(30); assert(Math.abs(r.blade.x) <= CFG.HALF_W + 1e-6 && isFinite(r.blade.y), 'but stay on the roof'); }
{ const r = boss('auditor', L => { L.f.stun = 0; L.f.cdT = 1e6; L.t.hp -= 5e6; return { far: L.ally('gun', L.f.x, L.f.y + 3.5) }; }); assert.equal(r.hit, 0); assert(r.f.stun > 1, 'the alarm stuns'); assert(r.t.hp >= 5e6 + 1e7 * FOES.auditor.move.heal - 1e-6, 'and heals it for each one caught'); }
// A Breaker's stun breaks a move off.
{ const { f, foe, step, seen } = lab('night', 'breaker', 25, 3), t = foe('bailiff', f.x, f.y - 1.6, { stun: 0, dmg: 1, r: 1, ringT: 0 }); f.lvl = 3; f.hp = f.max = 1e6; f.cdT = 1e6; let n = 0; while (!(t.wind > 0) && n++ < 100) step(); f.cdT = 0; f.hits = FIGHTERS.breaker.stunEvery ? FIGHTERS.breaker.stunEvery - 1 : f.hits; for (let i = 0; i < 12; i++) { f.cdT = 0; step(); }
  assert(seen.some(e => e.e === 'broke'), 'a stun breaks it off'); assert(!seen.some(e => e.e === 'move')); }

// The peoples. Each has its strength from the first fighter on, and a weakness beside it.
const stats = (type, people) => Sim.fighterStats(type, people, 1);
for (const type of ['guard', 'blade', 'breaker']) for (const o of ['night', 'glass', 'due']) { assert(stats(type, 'kiln').hp > stats(type, o).hp); assert(stats(type, 'kiln').dmg > stats(type, o).dmg, 'orcs hit hardest up close'); }
for (const o of ['kiln', 'glass', 'due']) { assert(Sim.reach({ type: 'gun', people: 'night', lvl: 1 }) > Sim.reach({ type: 'gun', people: o, lvl: 1 }), 'humans shoot farthest'); const pump = people => { const S = Sim.solo(1, 'normal', people); return Sim.millCost(S.players[0]); }; assert(pump('night') < pump(o), 'and pay least for a pump'); }
for (const o of ['kiln', 'night', 'due']) assert(stats('blade', 'glass').haste > stats('blade', o).haste, 'elves strike fastest');
{ const { f, foe, step, seen } = lab('glass', 'guard'), t = foe('tick', f.x, f.y - 1, { stun: 0, dmg: 5 }); f.stun = 1e6; f.hp = f.max = 1e6; let hits = 0, was = 0; for (let i = 0; i < 10; i++) { t.cdT = 0; step(); if (lost(f) > was) hits++; was = lost(f); } assert.equal(hits, 8, 'every fifth hit misses an elf'); assert.equal(seen.filter(e => e.e === 'dodge').length, 2); }
{ const { f, foe, step, seen } = lab('due', 'guard'), t = foe('tick', f.x, f.y - 1, { stun: 0, dmg: 1e6 }); for (let i = 0; i < 60; i++) { t.cdT = 0; step(); if (f.rose) break; } assert(f.rose && !f.dead && seen.some(e => e.e === 'rise'), 'the undead rise once'); }
// Nobody is stuck: each people has fighters of its own against every side, and one of them can hit flyers.
for (const people in PEOPLES) for (const side of Sim.SIDES) { const e = ELEMENTS.find(k => Sim.side(k) === side), able = Object.keys(FIGHTERS).filter(type => type !== 'mender' && Sim.matchup(PEOPLES[people].kit[type], e) === CFG.STRONG); assert(able.length, `${people} has an answer to ${side}`); }
// A schedule: five waves of one side, then another.
for (let seed = 1; seed < 60; seed++) { const S = Sim.solo(seed, 'normal'); for (let w = 1; w <= 25; w++) { const side = Sim.side(S.elements[w]); if ((w - 1) % 5) assert.equal(side, Sim.side(S.elements[w - 1])); else if (w > 1) assert.notEqual(side, Sim.side(S.elements[w - 1])); } for (const w of [5, 10, 15, 20, 25]) assert.equal(new Set(S.offers[w].map(Sim.side)).size, 3, 'a boss of each side'); }
console.log('skills, moves and peoples ok');
