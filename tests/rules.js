// node tests/rules.js : checks the rules, that a match replays exactly, and that a saved match carries on the same
const assert = require('assert'), Sim = require('../js/sim.js'), AI = require('../js/ai.js');
const cmd = (S, c) => Sim.command(S, 0, c);
{ const S = Sim.solo(1, 'normal', 'glass'), p = S.players[0];
  const a = cmd(S, { k: 'build', type: 'guard', c: 0, r: 0 }); assert(a.ok); assert(!cmd(S, { k: 'build', type: 'gun', c: 0, r: 0 }).ok, 'one per tile');
  assert(!cmd(S, { k: 'build', type: 'gun', c: 6, r: 0 }).ok); assert(!cmd(S, { k: 'build', type: 'gun', c: 1.5, r: 0 }).ok); assert(!cmd(S, { k: 'build', type: 'nope', c: 1, r: 0 }).ok);
  assert(cmd(S, { k: 'up', id: a.id }).ok); assert.equal(p.brass, Sim.CFG.START - 90); cmd(S, { k: 'sell', id: a.id }); assert.equal(p.brass, Sim.CFG.START, 'full refund in the same wave');
  assert(!cmd(S, { k: 'raid', type: 'bat', target: 2 }).ok, 'no raids in wave 1'); assert(!Sim.command(S, 0, { k: 'sell', id: 999 }).ok);
  p.brass = 1000; const b = cmd(S, { k: 'build', type: 'gun', c: 2, r: 3 }); assert(!Sim.command(S, 1, { k: 'sell', id: b.id }).ok, 'only your own'); cmd(S, { k: 'ready' }); assert(S.clock <= 2);
  while (S.phase === 'build') Sim.step(S); assert(!cmd(S, { k: 'build', type: 'gun', c: 3, r: 3 }).ok, 'no building in battle'); assert(!cmd(S, { k: 'raid', type: 'bat', target: 1 }).ok, 'not your ally');
  assert(cmd(S, { k: 'raid', type: 'bat', target: 2 }).ok); while (S.phase === 'battle') Sim.step(S); const f = S.units.find(u => u.id === b.id); assert(!f.dead && f.hp === f.max, 'fighters recover'); const m = p.brass; cmd(S, { k: 'sell', id: b.id }); assert.equal(p.brass - m, Math.round(55 * 0.75)); }
{ const S = Sim.solo(1, 'normal', 'due'); const a = cmd(S, { k: 'build', type: 'blade', c: 2, r: 2 }); assert.equal(new Set(S.players.map(p => p.people)).size, 4, 'four peoples, one each');
  cmd(S, { k: 'ready' }); let rises = 0; for (let i = 0; i < 4000 && S.wave === 1; i++) { Sim.step(S); rises += S.events.filter(e => e.e === 'rise').length; S.events.length = 0; } assert.equal(rises, 1, 'the Overdue rise once a wave'); assert(S.units.find(u => u.id === a.id && !u.rose));
  const n = Sim.solo(1, 'normal', 'night'), k = Sim.solo(1, 'normal', 'kiln'); [n, k].forEach(m => cmd(m, { k: 'build', type: 'gun', c: 0, r: 0 })); assert.equal(Sim.upCost(n.units[0]), 50); assert.equal(Sim.upCost(k.units[0]), 55); assert.equal(k.units[0].max, 94);
  const old = { v: 1, players: [0, 1, 2, 3].map(() => ({ incoming: [{ type: 'magpie', from: 2 }] })), units: [{ f: true, lane: 0, type: 'kettle', lvl: 2, c: 0, r0: 0 }] }; Sim.upgrade(old); assert.equal(old.units[0].type, 'guard'); assert.equal(old.units[0].max, 555); assert.equal(old.players[0].incoming[0].type, 'bat'); }
const play = (S, n) => { for (let i = 0; i < n && S.phase !== 'over'; i++) { AI.drive(S); Sim.step(S); S.events.length = 0; } return S; };
const start = () => { const S = Sim.solo(99, 'hard'); S.players[0].ai = 'normal'; return S; };
{ const a = play(start(), 1e5), b = play(start(), 1e5); assert.equal(JSON.stringify(a), JSON.stringify(b), 'same seed, same match'); assert(a.result);
  const half = play(start(), 6000), c = play(JSON.parse(JSON.stringify(half)), 1e5); assert.equal(JSON.stringify(c), JSON.stringify(a), 'a saved match carries on the same'); }
{ const S = Sim.solo(3, 'normal'); S.players.forEach(p => { p.ai = null; }); let n = 0; while (S.phase !== 'over' && n++ < 1e5) Sim.step(S); assert.equal(S.phase, 'over', 'an idle match still ends'); assert(S.units.every(u => isFinite(u.x) && isFinite(u.y))); }
console.log('rules ok');
