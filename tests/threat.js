// node tests/threat.js [matches per people] [quick|full] [seat 0 style] [seed offset] [jobs]
// How dangerous every wave and boss is. Seat 0 plays the given style against the computer players of an online match.
'use strict';
const { isMainThread, parentPort, workerData, Worker } = require('node:worker_threads');
const Sim = require('../js/sim.js'), AI = require('../js/ai.js'), Match = require('../js/match.js');
const [N = 6, length = 'quick', style = 'hard', offset = 0, jobs = 4] = process.argv.slice(2), kins = Object.keys(Sim.PEOPLES), waves = length === 'quick' ? 15 : 25;
const zero = () => ({ roofs: 0, leaked: 0, all: 0, down: 0, crew: 0, wiped: 0 }), bossZero = () => ({ n: 0, time: [], through: 0, down: 0, crew: 0, moves: 0, broke: 0, lamp: 0 });
function play(seed, people) {
  const S = Match.seat({ k: 'start', seed, waves, seats: [0, 1, 2, 3].map(i => ({ on: !i, name: 'P', people: i ? '' : people })) });
  const S2 = Array.isArray(S) ? Sim.create(seed, S, waves) : S; S2.players.forEach(p => { p.ai = 'normal'; }); S2.players[0].ai = style;
  const out = { people: S2.players.map(p => p.people), wave: {}, boss: {} }; let live = new Map(), was = 'build', crew = [], lamps = [0, 0], w = 1, leaked = [];
  const G = S2;
  for (let n = 0; G.phase !== 'over' && n < 80000; n++) {
    const phase = G.phase, sudden = G.sudden; Sim.step(G, AI.drive);
    if (phase === 'build' && G.phase === 'battle' && !G.sudden) { w = G.wave; crew = [0, 1, 2, 3].map(l => Sim.fightersOf(G, l).length); leaked = [0, 0, 0, 0]; live = new Map(); }
    if (!sudden && (G.phase === 'battle' || phase === 'battle')) {
      for (const u of G.units) if (!u.f && u.from < 0 && Sim.FOES[u.type].boss && !live.has(u.id)) live.set(u.id, { type: u.type + w, lane: u.lane, start: 0, end: 0, moves: 0, broke: 0 });
      for (const e of G.events) {
        const b = live.get(e.id);
        if (e.e === 'hit' && b && !b.start) b.start = G.tick;
        if (e.e === 'die' && b) b.end = G.tick;
        if (e.e === 'leak') { leaked[e.lane]++; if (b) b.through = 1; }
        if (e.e === 'move' && b) b.moves++;
        if (e.e === 'broke' && b) b.broke++;
      }
      const down = [0, 1, 2, 3].map(l => G.units.filter(u => u.f && !u.helper && u.lane === l && u.dead).length);
      if (G.phase === 'battle') out.last = down;
      if (phase === 'battle' && G.phase !== 'battle') {
        const q = out.wave[w] ||= zero();
        for (let l = 0; l < 4; l++) { q.roofs++; q.all += leaked[l]; q.leaked += leaked[l] > 0; q.down += out.last[l]; q.crew += crew[l]; q.wiped += out.last[l] >= crew[l]; }
        for (const b of live.values()) { const r = out.boss[b.type] ||= bossZero(); r.n++; r.moves += b.moves; r.broke += b.broke; r.through += b.through || 0; if (b.end && b.start && !b.through) r.time.push((b.end - b.start) * 0.05); r.down += out.last[b.lane]; r.crew += crew[b.lane]; }
      }
    }
    G.events.length = 0;
  }
  delete out.last; return Object.assign(out, { win: G.result.win, sudden: G.sudden, minutes: G.tick * 0.05 / 60, waves: G.wave });
}
if (!isMainThread) { const { from, step, total } = workerData; for (let i = from; i < total; i += step) parentPort.postMessage(play(7000 + +offset + Math.floor(i / 4) * 131, kins[i % 4])); }
else {
  const total = N * 4, all = []; let left = +jobs;
  for (let j = 0; j < jobs; j++) new Worker(__filename, { argv: process.argv.slice(2), workerData: { from: j, step: +jobs, total } }).on('message', r => all.push(r)).on('error', e => { throw e; }).on('exit', () => { if (!--left) report(); });
  const pc = (a, b) => b ? Math.round(100 * a / b) + '%' : '-', mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const add = (a, b) => { for (const k in b) if (Array.isArray(b[k])) a[k].push(...b[k]); else a[k] += b[k]; return a; };
  function report() {
    const wave = {}, boss = {}, kin = {};
    for (const r of all) {
      for (const w in r.wave) add(wave[w] ||= zero(), r.wave[w]); for (const b in r.boss) add(boss[b] ||= bossZero(), r.boss[b]);
      r.people.forEach((p, i) => { const k = kin[p] ||= { n: 0, won: 0, mine: 0, mineWon: 0 }; k.n++; k.won += r.win === i >> 1; if (!i) { k.mine++; k.mineWon += r.win === 0; } });
    }
    console.log(`${all.length} ${length} matches, seat 0 ${style}: seat 0 won ${pc(all.filter(r => r.win === 0).length, all.length)}, ${mean(all.map(r => r.minutes)).toFixed(1)} min, sudden death ${pc(all.filter(r => r.sudden).length, all.length)}`);
    console.log('peoples won (seat 0 won): ' + Object.entries(kin).map(([k, v]) => `${k} ${pc(v.won, v.n)} (${pc(v.mineWon, v.mine)})`).join(', '));
    for (const w in wave) { const q = wave[w]; console.log(`wave ${w.padStart(2)} ${Sim.WAVES[w - 1].trait.padEnd(8)} roofs leaking ${pc(q.leaked, q.roofs).padStart(4)}  crew down ${pc(q.down, q.crew).padStart(4)}  roofs wiped ${pc(q.wiped, q.roofs).padStart(4)}`); }
    for (const b in boss) { const q = boss[b], t = q.time.sort((a, b) => a - b); console.log(`${b.padEnd(11)} time ${mean(t).toFixed(1)}s (fastest ${t[0]?.toFixed(1)})  through ${pc(q.through, q.n)}  crew down ${pc(q.down, q.crew)}  moves ${(q.moves / q.n).toFixed(1)}  broken off ${(q.broke / q.n).toFixed(1)}`); }
  }
}
