// node tests/aggro.js [matches] : melee fighters hold their ground, yet never stand idle while a machine passes or beats on them or a neighbor
const assert = require('assert'), Sim = require(process.argv[3] || '../js/sim.js'); global.Sim = Sim; const AI = require('../js/ai.js'), { CFG, FIGHTERS } = Sim;
const N = +process.argv[2] || 6; let busy = 0, idle = 0, worst = 0, out = 0, seen = 0; const run = {};
for (let m = 0; m < N; m++) {
  const S = Sim.solo(400 + m * 31, 'normal', Object.keys(Sim.PEOPLES)[m % 4]); S.players[0].ai = 'normal'; let hits = new Map();
  while (S.phase !== 'over') {
    AI.drive(S); Sim.step(S);
    if (S.phase === 'battle') {
      const foes = S.units.filter(u => !u.f && !u.dead && !(u.run > 0));
      for (const u of S.units) if (u.f && !u.dead && !FIGHTERS[u.type].shot) {
        const d = FIGHTERS[u.type], hx = Sim.cellX(u.c), hy = Sim.cellY(u.r0); seen++; out += Math.hypot(u.x - hx, u.y - hy);
        const due = foes.some(t => t.lane === u.lane && (d.air || !Sim.defOf(t).fly) && (t.y > hy || (t.tid && S.units.some(o => o.id === t.tid && Math.hypot(o.x - u.x, o.y - u.y) < 1.5) && Math.hypot(t.x - u.x, t.y - u.y) < 3)));
        const still = due && !u.moving && !u.tid && !(u.stun > 0); run[u.id] = still ? (run[u.id] || 0) + CFG.DT : 0; busy += due; idle += still; worst = Math.max(worst, run[u.id]);
      }
    }
    S.events.length = 0;
  }
}
console.log(`melee fighters stand ${(out / seen / CFG.CELL).toFixed(2)} tiles from their tile on average; idle when needed ${(idle / busy * 100).toFixed(2)}% of the time, longest ${worst.toFixed(2)} s`);
if (!process.argv[3]) { assert(idle / busy < 0.02, 'too often idle'); assert(worst < 1.7, 'idle for too long'); }

// Shooters stop far from the back rows. Ranged fighters must answer them while the front row still stands.
for (const people of Object.keys(Sim.PEOPLES)) {
  const S = Sim.create(5, [0, 1, 2, 3].map(() => ({ name: '', people }))); S.wave = 7; S.elements = S.elements.map(() => null); S.players.forEach(p => { p.brass = 1e6; });
  const put = (type, c, r) => Sim.command(S, 0, { k: 'build', type, c, r }).id, guns = [put('gun', 2, 4), put('gun', 3, 4)], guards = [put('guard', 2, 0), put('guard', 3, 0)]; put('mender', 2, 6);
  S.clock = 0.01; let first = null, stood = false;
  for (let i = 0; i < 1200 && first === null; i++) { Sim.step(S); if (S.events.some(e => e.e === 'atk' && guns.includes(e.id))) { first = S.battleT; stood = guards.some(id => S.units.some(u => u.id === id && !u.dead)); } S.events.length = 0; }
  assert(first !== null && first < 7 && stood, `${people}: Gunners left the front row alone against shooters (first shot at ${first})`);
}
console.log('ranged fighters answer shooters');
