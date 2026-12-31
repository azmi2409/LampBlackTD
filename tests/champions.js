// node tests/champions.js: what each champion's skill does, when it is refused, and how a champion grows.
const assert = require('assert'), Sim = require('../js/sim.js'), AI = require('../js/ai.js'), Info = require('../js/info.js'), Match = require('../js/match.js'), { CFG, CHAMPS } = Sim;
let n = 0; const ok = (v, m) => { assert(v, m); n++; }, at = (x, y) => ({ k: 'skill', x: Math.round((x + CFG.FLARE.edge) * 10), y: Math.round(y * 10) });
// A fight on one roof: the champion on its tile, and still robots where the test wants them.
function scene(people, spots, { path = 0, hp = 1e5, boss = '' } = {}) {
  const S = Sim.solo(5, 'normal', people, 15), p = S.players[0]; p.brass = 5000; for (const q of S.players) if (q.id) q.ai = 'normal';
  const r = Sim.command(S, 0, { k: 'build', type: 'champ', c: 2, r: 2 }); ok(r.ok, r.why); const c = Sim.championOf(S, 0); c.lvl = path ? 3 : 1; c.path = path; for (const q of S.players) S.clock = 0;
  let t = 0; while (S.phase !== 'battle' && t++ < 400) Sim.step(S, () => null); ok(S.phase === 'battle', 'a fight starts');
  while (!S.units.some(u => !u.f && u.lane === 0) && t++ < 900) Sim.step(S, () => null); const seed = S.units.find(u => !u.f && u.lane === 0); S.queue = S.queue.filter(q => q.lane); S.units = S.units.filter(u => u.f || u.lane);
  const foes = spots.map(([x, y], i) => { const u = JSON.parse(JSON.stringify(seed)); Object.assign(u, { id: 9000 + i, x, y, px: x, py: y, hp, max: hp, stun: 30, plate: 0, run: 0, dead: false, element: [] }); if (boss) u.type = boss; S.units.push(u); return u; }); S.nextId = 9100; p.wait = 0;
  return { S, p, c, foes, run: s => { for (let i = 0; i < s / CFG.DT - 1e-6; i++) Sim.step(S, () => null); } };
}
for (const people of Object.keys(CHAMPS)) {
  const m = CHAMPS[people].skill, S = Sim.solo(5, 'normal', people, 15), p = S.players[0]; p.brass = 139; ok(!Sim.command(S, 0, { k: 'build', type: 'champ', c: 0, r: 0 }).ok, 'it costs oil'); p.brass = 1000;
  ok(Sim.command(S, 0, { k: 'build', type: 'champ', c: 0, r: 0 }).ok && p.brass === 1000 - CHAMPS[people].cost, 'called once'); ok(!Sim.command(S, 0, { k: 'build', type: 'champ', c: 1, r: 0 }).ok, 'and only once');
  const c = Sim.championOf(S, 0); ok(!Sim.command(S, 0, { k: 'up', id: c.id }).ok, 'oil does not level it'); ok(!Sim.command(S, 0, at(0, 5)).ok, 'no skill between waves'); ok(!Sim.command(S, 0, { k: 'path', id: c.id, path: 1 }).ok, 'no choice before level 3');
  for (const lvl of [1, 3, 5]) for (const path of [0, 1, 2]) { const q = Info.fighter('champ', people, lvl, path), d = Info.deed(people, lvl, path); ok(!/undefined|NaN|null/.test(JSON.stringify([q.name, q.how, q.skill, q.hp, q.dmg, d])), 'its text is whole'); ok(q.skill.includes(m.name), 'and names the skill'); }
}
{ // Bessemer lands on a crowd
  const q = scene('kiln', [[0, 9], [1, 9.5], [0, 15]]), was = q.foes.map(f => f.hp); q.foes.forEach(f => { f.stun = 0; f.slow = 0; }); q.foes[2].stun = 30; const x = q.foes[0].x, y = q.foes[0].y;
  ok(Sim.command(q.S, 0, at(x, y)).ok, 'a leap'); ok(q.p.wait > 10, 'then it cools down'); ok(!Sim.command(q.S, 0, at(x, y)).ok, 'and is refused until then'); q.run(0.6);
  const hit = q.c.dmg * CHAMPS.kiln.skill.mult; ok(q.foes[0].hp <= was[0] - hit * 0.7, 'hits hard'); ok(q.foes[1].hp < was[1] - hit * 0.7, 'and next to it'); ok(q.foes[2].hp === was[2], 'but not far off'); ok(q.foes[0].stun > 0.5, 'and stuns'); ok(Math.hypot(q.c.x - x, q.c.y - y) < 1.6, 'he stands there now');
  const two = scene('kiln', [[0, 9]], { path: 1 }), one = scene('kiln', [[0, 9]], { path: 2 }); for (const s of [two, one]) { s.run(0.05); Sim.command(s.S, 0, at(0, 9)); s.run(1.6); } ok(1e5 - two.foes[0].hp > (1e5 - one.foes[0].hp) * 1.3, 'the second blow follows'); ok(one.c.brace > 0, 'or he holds his ground');
}
{ // Cullet cuts a line
  const q = scene('glass', [[-1, 5], [-1, 8], [3, 6]]), c = q.c; q.foes[0].x = q.foes[0].px = q.foes[1].x = q.foes[1].px = c.x; q.foes[2].x = q.foes[2].px = c.x + 4; q.foes[0].y = q.foes[0].py = c.y + 2.5; q.foes[1].y = q.foes[1].py = c.y + 5; q.foes[2].y = c.y + 4;
  ok(Sim.command(q.S, 0, at(c.x, c.y + 7)).ok, 'a dash'); q.run(0.35); const d = q.foes.map(f => 1e5 - f.hp), hit = c.dmg * CHAMPS.glass.skill.mult; ok(d[0] > hit * 0.7 && d[1] > hit * 0.7, 'cuts everyone on the line'); ok(d[2] < 1, 'and nobody beside it');
  const k = scene('glass', [[0, 9]], { hp: 5 }); k.foes[0].x = k.foes[0].px = k.c.x; k.foes[0].y = k.foes[0].py = k.c.y + 3; Sim.command(k.S, 0, at(k.c.x, k.c.y + 5)); k.run(0.3); ok(k.p.wait < CHAMPS.glass.skill.wait - 2, 'a robot that falls to it brings it back sooner');
}
{ // Captain Fuse waits for the powder
  const q = scene('night', [[0, 12]]); q.foes[0].stun = 0.2; q.c.stun = 5; const z = scene('night', [[0, 12]]); z.c.stun = 0; Sim.command(z.S, 0, at(0, 12)); z.run(0.5); const early = z.foes[0].hp; z.run(0.6); ok(early - z.foes[0].hp > z.c.dmg * CHAMPS.night.skill.mult, 'it lands a moment later, harder on one that is stunned');
  ok(!Sim.command(q.S, 0, at(0, 12)).ok, 'a stunned champion can\'t');
}
{ // Mister Arrears calls the fallen
  const q = scene('due', [[0, 12]]); ok(!Sim.command(q.S, 0, at(0, 12)).ok && q.p.wait <= 0, 'nobody there, nothing spent'); for (let i = 0; i < 9; i++) q.S.graves.push({ lane: 0, x: i * 0.2 - 1, y: 12, at: q.S.battleT, type: 'clerk' });
  ok(Sim.command(q.S, 0, at(0, 12)).ok, 'back to work'); ok(q.S.units.filter(u => u.risen).length === CHAMPS.due.skill.n, 'no more than its number'); q.run(CHAMPS.due.skill.time + 0.3); ok(!q.S.units.some(u => u.risen && !u.dead), 'and only for a while');
}
{ // It grows by fighting, and both computers of a match agree on all of it
  const make = () => Sim.solo(77, 'hard', 'glass', 15), A = make(), B = make(); for (const S of [A, B]) S.players[0].ai = 'hard'; let grew = 0, casts = 0;
  for (let i = 0; i < 22000 && A.phase !== 'over' && A.wave < 7; i++) { Sim.step(A, AI.drive); Sim.step(B, AI.drive); for (const e of A.events) { if (e.e === 'grown') grew++; if (e.e === 'skill') casts++; } A.events.length = B.events.length = 0; if (i % 400 === 0) assert.strictEqual(JSON.stringify(Match.digest(A)), JSON.stringify(Match.digest(B))); }
  ok(grew > 4 && casts > 10, `champions grow (${grew}) and use their skills (${casts})`); const f = Match.digest(A), one = JSON.stringify(f); const c = A.units.find(u => u.type === 'champ'); c.xp += 0.5; ok(JSON.stringify(Match.digest(A)) !== one, 'the fingerprint sees experience'); A.players[0].wait += 1; n++;
}
console.log('champions ok,', n, 'checks');
