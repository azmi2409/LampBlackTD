// node tests/balance.js [matches] [seat0] [rivals]  : full matches without graphics
const Sim = require('../js/sim.js'), AI = require('../js/ai.js');
const N = +process.argv[2] || 12, me = process.argv[3] || 'normal', riv = process.argv[4] || 'normal', off = +process.argv[5] || 0;
const BOTS = {
  // A careless first-timer: random fighters, random tiles, few upgrades, no plan.
  novice(S) {
    const p = S.players[0], r = Sim.rnd(S);
    if (S.phase !== 'build' || S.tick % 40) return;
    const types = Object.keys(Sim.FIGHTERS), mine = Sim.fightersOf(S, 0);
    if (r < 0.12 && S.wave < 9) return Sim.command(S, 0, { k: 'mill' });
    if (r < 0.2) return Sim.command(S, 0, { k: 'raid', type: 'bat', target: 2 });
    if (r < 0.45 && mine.length) return Sim.command(S, 0, { k: 'up', id: mine[Math.floor(Sim.rnd(S) * mine.length)].id });
    Sim.command(S, 0, { k: 'build', type: types[Math.floor(Sim.rnd(S) * 6)], c: Math.floor(Sim.rnd(S) * 6), r: Math.floor(Sim.rnd(S) * 7) });
  },
  // A sensible beginner: front row, shooters behind, a windmill now and then, upgrades later. No raids.
  steady(S) {
    const p = S.players[0]; if (S.phase !== 'build' || S.tick % 30) return;
    const mine = Sim.fightersOf(S, 0), plan = ['guard', 'blade', 'gun', 'blade', 'guard', 'burst', 'gun', 'mender', 'breaker', 'burst', 'gun', 'blade', 'guard', 'breaker', 'gun', 'burst'], row = { front: 0, strike: 1, back: 3 };
    if (S.wave > 1 && S.wave < 9 && p.mills < S.wave - 1 && p.mills < 5 && mine.length > S.wave) return void Sim.command(S, 0, { k: 'mill' });
    if (mine.length < Math.min(16, 3 + S.wave * 1.3)) { const type = plan[mine.length % plan.length]; for (let r = row[Sim.FIGHTERS[type].role]; r < 7; r++) for (const c of [2, 3, 1, 4, 0, 5]) if (Sim.command(S, 0, { k: 'build', type, c, r }).ok) return; return; }
    const f = mine.filter(f => f.lvl < 3).sort((a, b) => a.lvl - b.lvl || a.id - b.id)[0]; if (f) Sim.command(S, 0, { k: 'up', id: f.id });
  },
  idle() {}
};
const out = { win: 0, lose: 0, draw: 0, byTime: 0, waves: [], mins: [], core: [[], []], leak: Array(16).fill(0), battle: Array(16).fill(0), cnt: Array(16).fill(0), mills: [], raids: [], plunder: [], ms: 0, bolts: 0, left: [] , types: {}, ppl: {} };
for (let i = 0; i < N; i++) {
  const bot = BOTS[me];
  const S = Sim.solo(1000 + off + i * 77, riv, process.argv[6] || Object.keys(Sim.PEOPLES)[i % 4]); S.players[0].ai = bot ? null : me;
  let n = 0, t0 = Date.now(), last = 0;
  while (S.phase !== 'over' && n++ < 60 * 20 * 60) {
    if (bot) bot(S); AI.drive(S); Sim.step(S);
    for (const e of S.events) { if (e.e === 'leak') out.leak[S.wave]++; if (e.e === 'bolt') out.bolts++; if (e.e === 'pay' && e.lane === 0) { out.battle[last] += S.battleT; out.cnt[last]++; } }
    S.events.length = 0; last = S.wave;
  }
  if (S.phase !== 'over') throw new Error('match did not end');
  out.ms += Date.now() - t0;
  S.players.forEach(p => { const w = out.ppl[p.people] = out.ppl[p.people] || [0, 0, 0]; w[0]++; if (S.result.win === p.team) w[1]++; w[2] += p.stats.leaks; });
  out[S.result.win === 0 ? 'win' : S.result.win === 1 ? 'lose' : 'draw']++; if (S.result.by === 'time') out.byTime++;
  out.waves.push(S.result.wave); out.mins.push(+(S.tick * 0.05 / 60).toFixed(1)); out.core[0].push(S.teams[0].core); out.core[1].push(S.teams[1].core);
  out.mills.push(S.players.map(p => p.mills).join('/')); out.raids.push(S.players.map(p => p.stats.raids).join('/')); out.plunder.push(S.players.map(p => p.stats.plunder).join('/'));
  for (const u of S.units) if (u.f) { const k = u.type + u.lvl; out.types[k] = (out.types[k] || 0) + 1; }
}
console.log(`${me} vs ${riv}: win ${out.win} lose ${out.lose} draw ${out.draw} | on time ${out.byTime} | end wave ${out.waves} | min ${out.mins}`);
console.log('core us', out.core[0].join(' '), '| them', out.core[1].join(' '));
console.log('leaks/wave', out.leak.slice(1).join(' '), '| battle s', out.battle.slice(1).map((b, i) => (b / (out.cnt[i + 1] || 1)).toFixed(0)).join(' '), '| bolts', out.bolts);
console.log('mills', out.mills.slice(0, 5).join(' '), '| raids', out.raids.slice(0, 5).join(' '), '| plunder', out.plunder.slice(0, 5).join(' '), '| ms/match', (out.ms / N).toFixed(0));
console.log('army', JSON.stringify(out.types));
console.log('peoples won/played, leaks each', Object.entries(out.ppl).map(([k, w]) => `${k} ${w[1]}/${w[0]} ${(w[2] / w[0]).toFixed(0)}`).join('  '));
