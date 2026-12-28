// node tests/counters.js [matches per people] [waves]: the same matches played by a player who builds against each wave's side, and by one who ignores elements.
'use strict';
const { isMainThread, parentPort, workerData, Worker } = require('node:worker_threads');
const Sim = require('../js/sim.js'), AI = require('../js/ai.js'), Match = require('../js/match.js');
const [N = 20, waves = 15, jobs = 4] = process.argv.slice(2).map(Number), kins = Object.keys(Sim.PEOPLES), real = Sim.matchup;
function play(seed, people, how) {
  const S = Sim.create(seed, Match.seat({ seed, seats: [0, 1, 2, 3].map(i => ({ on: !i, name: 'P', people })) }), waves);
  let strong = 0, built = 0;
  for (let n = 0; S.phase !== 'over' && n < 80000; n++) {
    if (S.phase === 'build' && S.tick % 6 === 0 || S.phase === 'battle' && S.sudden && S.tick % 20 === 0) {
      Sim.matchup = how === 'ignores' ? () => 1 : how === 'backwards' ? (a, b) => 1 / real(a, b) : how === 'keen' ? (a, b) => real(a, b) ** 2 : real;
      S.players[0].ai = 'normal'; const c = AI.next(S, 0); S.players[0].ai = null; Sim.matchup = real;
      if (c) Sim.command(S, 0, c); else Sim.command(S, 0, { k: 'ready' });
    }
    const was = S.phase; Sim.step(S, AI.drive);
    if (was === 'build' && S.phase === 'battle' && !S.sudden) for (const f of Sim.fightersOf(S, 0)) { built++; strong += real(f.element, Sim.waveElement(S, 0)) > 1; }
    S.events.length = 0;
  }
  return { how, win: S.result.win === 0, leaks: S.players[0].stats.leaks, strong: strong / built, people };
}
if (!isMainThread) { for (let i = workerData; i < N * 4; i += jobs) for (const how of ['keen', 'counters', 'ignores', 'backwards']) parentPort.postMessage(play(31000 + (i >> 2) * 97, kins[i % 4], how)); }
else {
  const all = []; let left = jobs;
  for (let j = 0; j < jobs; j++) new Worker(__filename, { argv: process.argv.slice(2), workerData: j }).on('message', r => all.push(r)).on('error', e => { throw e; }).on('exit', () => {
    if (--left) return;
    for (const how of ['keen', 'counters', 'ignores', 'backwards']) for (const people of ['all', ...kins]) {
      const q = all.filter(r => r.how === how && (people === 'all' || r.people === people)), mean = k => q.reduce((n, r) => n + +r[k], 0) / q.length;
      console.log(`${how.padEnd(9)} ${people.padEnd(6)} won ${Math.round(100 * mean('win'))}% of ${q.length}, leaks ${mean('leaks').toFixed(1)}, strong fighters ${Math.round(100 * mean('strong'))}%`);
    }
  });
}
