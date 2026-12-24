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
