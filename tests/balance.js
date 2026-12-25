// node tests/balance.js [matches] [seat0] [difficulty|all] [seed offset] [people|all] [--json] [--quick]
// --json emits one aggregate JSON document; seed offsets partition parallel runs.
const Sim = require('../js/sim.js'), AI = require('../js/ai.js');
const args = process.argv.slice(2), positional = args.filter(a => !a.startsWith('--'));
const N = Number(positional[0] || 12), me = positional[1] || 'normal', riv = positional[2] || 'normal', off = Number(positional[3] || 0);
const peoples = Object.keys(Sim.PEOPLES), people = positional[4], json = args.includes('--json'), waves = args.includes('--quick') ? 15 : 25, results = [];
if (args.some(a => a.startsWith('--') && !['--json', '--quick'].includes(a))) throw new Error('unknown option; supported: --json --quick');
if (!Number.isInteger(N) || N < 1 || !Number.isFinite(off)) throw new Error('matches must be a positive integer; seed offset must be finite');
if (riv !== 'all' && !Sim.MODES[riv]) throw new Error('unknown difficulty: ' + riv);
if (people && people !== 'all' && !Sim.PEOPLES[people]) throw new Error('unknown people: ' + people);
const BOTS = {
  novice(S) {
    const r = Sim.rnd(S);
    if (S.phase !== 'build' || S.tick % 40) return;
    const types = Object.keys(Sim.FIGHTERS), mine = Sim.fightersOf(S, 0);
    if (r < 0.12 && S.wave < 9) return Sim.command(S, 0, { k: 'mill' });
    if (r < 0.2) return Sim.command(S, 0, { k: 'raid', type: 'bat', target: 2 });
    if (r < 0.45 && mine.length) {
      const f = mine[Math.floor(Sim.rnd(S) * mine.length)];
      return Sim.command(S, 0, { k: 'up', id: f.id, ...(f.lvl === 2 && Sim.PATHS[S.players[0].people]?.[f.type] ? { path: Sim.rnd(S) < 0.5 ? 1 : 2 } : {}) });
    }
    Sim.command(S, 0, { k: 'build', type: types[Math.floor(Sim.rnd(S) * types.length)], c: Math.floor(Sim.rnd(S) * Sim.CFG.COLS), r: Math.floor(Sim.rnd(S) * Sim.CFG.ROWS) });
  },
  steady(S) {
    const p = S.players[0]; if (S.phase !== 'build' || S.tick % 30) return;
    const mine = Sim.fightersOf(S, 0), plan = ['guard', 'blade', 'gun', 'blade', 'guard', 'burst', 'gun', 'mender', 'breaker', 'burst', 'gun', 'blade', 'guard', 'breaker', 'gun', 'burst'], row = { front: 0, strike: 1, back: 3 };
    if (S.wave > 1 && S.wave < 9 && p.mills < S.wave - 1 && p.mills < 5 && mine.length > S.wave) return void Sim.command(S, 0, { k: 'mill' });
    if (mine.length < Math.min(16, 3 + S.wave * 1.3)) { const type = plan[mine.length % plan.length]; for (let r = row[Sim.FIGHTERS[type].role]; r < Sim.CFG.ROWS; r++) for (const c of [2, 3, 1, 4, 0, 5].filter(c => c < Sim.CFG.COLS)) if (Sim.command(S, 0, { k: 'build', type, c, r }).ok) return; return; }
    const f = mine.filter(f => f.lvl < Sim.CFG.LEVEL.length).sort((a, b) => a.lvl - b.lvl || a.id - b.id)[0];
    if (f) Sim.command(S, 0, { k: 'up', id: f.id, ...(f.lvl === 2 && Sim.PATHS[p.people]?.[f.type] ? { path: Sim.rnd(S) < 0.5 ? 1 : 2 } : {}) });
  },
  idle() {}
};
if (!BOTS[me] && !['easy', 'normal', 'hard'].includes(me)) throw new Error('unknown seat0 AI: ' + me);
const average = a => a.length ? a.reduce((s, n) => s + n, 0) / a.length : 0;
const summary = a => a.length ? `${average(a).toFixed(2)} [${Math.min(...a).toFixed(2)}..${Math.max(...a).toFixed(2)}] n=${a.length}` : 'n/a';
function leader(S) {
  const diff = S.teams[0].core - S.teams[1].core;
  return diff > 0 ? 0 : diff < 0 ? 1 : -1;
}
const tally = () => ({ count: 0, wins: 0, draws: 0 });
function record(row, win, team) { row.count++; if (win === team) row.wins++; if (win < 0) row.draws++; }
for (const difficulty of riv === 'all' ? Object.keys(Sim.MODES) : [riv]) {
  const out = { win: 0, lose: 0, draw: 0, reasons: {}, minutes: [], regular: [], sudden: [], suddenShare: [], waves: [], core: [[], []], leak: Array(waves + 1).fill(0), battle: Array.from({ length: waves + 1 }, () => []), suddenLeaks: 0, peaks: [], roofPeaks: [], leaderWins: 0, leaderDecided: 0, leaderTies: 0, suddenMatches: 0, ms: 0, bolts: 0, types: {}, ppl: {}, elements: {} };
  const count = people === 'all' ? N * peoples.length : N;
  for (let i = 0; i < count; i++) {
    const chosen = people && people !== 'all' ? people : peoples[i % peoples.length];
    const seed = 1000 + off + (people === 'all' ? Math.floor(i / peoples.length) : i) * 77;
    const S = Sim.solo(seed, difficulty, chosen, waves), bot = BOTS[me];
    S.players[0].ai = bot ? null : me;
    const picks = [], earns = [], pathPicks = [], pickedPaths = new Set(), pickedWaves = new Set();
    let n = 0, suddenAt = null, regularLeader = -1, battleAt = null, battleWave = 0, peak = 0;
    const roofPeaks = S.players.map(() => 0), start = Date.now();
    while (S.phase !== 'over' && n++ < Math.ceil(60 * 60 / Sim.CFG.DT)) {
      if (bot) bot(S);
      // Capture finalized choices before step can finish battle and clear p.pick.
      if (!S.sudden && S.phase === 'battle' && S.offers[S.wave] && !pickedWaves.has(S.wave)) {
        pickedWaves.add(S.wave);
        S.players.forEach(p => picks.push({ lane: p.id, wave: S.wave, element: p.pick || S.offers[S.wave][0] }));
      }
      Sim.step(S, AI.drive);
      if (S.phase === 'build' || S.events.some(e => e.e === 'wave')) for (const f of S.units) if (f.f && f.path && !pickedPaths.has(f.id)) {
        pickedPaths.add(f.id);
        pathPicks.push({ lane: f.lane, people: S.players[f.lane].people, type: f.type, path: f.path, wave: S.wave });
      }
      if (S.sudden && suddenAt === null) { suddenAt = S.tick; regularLeader = leader(S); }
      if (S.phase === 'build' && !S.events.length) continue;
      const alive = S.players.map(() => 0);
      for (const u of S.units) if (!u.dead && u.hp > 0) alive[u.lane]++;
      peak = Math.max(peak, alive.reduce((a, b) => a + b, 0));
      alive.forEach((v, lane) => { roofPeaks[lane] = Math.max(roofPeaks[lane], v); });
      for (const e of S.events) {
        if (e.e === 'leak') { if (S.sudden) out.suddenLeaks++; else out.leak[S.wave]++; }
        if (e.e === 'bolt') out.bolts++;
        if (e.e === 'shard') {
          const pick = picks.filter(p => p.lane === e.lane).pop();
          earns.push({ lane: e.lane, wave: pick ? pick.wave : S.wave, element: e.element });
        }
        if (e.e === 'wave' && !S.sudden) { battleAt = S.tick; battleWave = S.wave; }
      }
      if (battleAt !== null && (S.phase !== 'battle' || S.sudden)) { out.battle[battleWave].push((S.tick - battleAt) * Sim.CFG.DT); battleAt = null; }
      S.events.length = 0;
    }
    if (S.phase !== 'over') throw new Error(`match did not end: seed=${seed} difficulty=${difficulty} people=${chosen}`);
    const elapsed = Date.now() - start;
    out.ms += elapsed;
    if (!out.matchTimes) out.matchTimes = [];
    out.matchTimes.push({ seed, people: chosen, milliseconds: elapsed, seconds: S.tick * Sim.CFG.DT, winner: S.result.win, paths: pathPicks });
    if (!out.paths) out.paths = {};
    for (const pick of pathPicks) {
      const key = pick.people + ':' + pick.type;
      if (!out.paths[key]) out.paths[key] = { 1: tally(), 2: tally() };
      record(out.paths[key][pick.path], S.result.win, S.players[pick.lane].team);
    }
    const seconds = S.tick * Sim.CFG.DT, suddenSeconds = suddenAt === null ? 0 : (S.tick - suddenAt) * Sim.CFG.DT;
    if (!out.shards) { out.shards = []; out.firstBoss = { earned: tally(), lost: tally() }; }
    for (const element of Sim.ELEMENTS) if (!out.elements[element]) out.elements[element] = { picked: tally(), earned: tally() };
    for (const pick of picks) record(out.elements[pick.element].picked, S.result.win, S.players[pick.lane].team);
    for (const earn of earns) record(out.elements[earn.element].earned, S.result.win, S.players[earn.lane].team);
    S.players.forEach(p => {
      out.shards.push(p.stats.shards);
      const first = picks.find(pick => pick.lane === p.id);
      if (first) record(out.firstBoss[earns.some(e => e.lane === p.id && e.wave === first.wave) ? 'earned' : 'lost'], S.result.win, p.team);
    });
    out.minutes.push(seconds / 60); out.sudden.push(suddenSeconds / 60); out.suddenShare.push(seconds ? 100 * suddenSeconds / seconds : 0);
    if (suddenAt !== null) {
      out.regular.push(suddenAt * Sim.CFG.DT / 60); out.suddenMatches++;
      if (regularLeader < 0) out.leaderTies++;
      else if (S.result.win >= 0) { out.leaderDecided++; if (regularLeader === S.result.win) out.leaderWins++; }
    }
    out[S.result.win === 0 ? 'win' : S.result.win === 1 ? 'lose' : 'draw']++;
    out.reasons[S.result.by] = (out.reasons[S.result.by] || 0) + 1;
    out.waves.push(S.result.wave); out.peaks.push(peak); out.roofPeaks.push(roofPeaks);
    S.teams.forEach((t, team) => out.core[team].push(t.core));
    S.players.forEach(p => {
      const w = out.ppl[p.people] || (out.ppl[p.people] = { played: 0, won: 0, leaks: [] });
      w.played++; if (S.result.win === p.team) w.won++; w.leaks.push(p.stats.leaks);
    });
    for (const u of S.units) if (u.f) { const k = u.type + u.lvl; out.types[k] = (out.types[k] || 0) + 1; }
  }
  const rate = row => Object.assign(row, { winShare: row.count ? row.wins / row.count : null });
  for (const row of Object.values(out.elements)) { rate(row.picked); rate(row.earned); }
  for (const row of Object.values(out.firstBoss)) rate(row);
  for (const row of Object.values(out.ppl)) row.winShare = row.won / row.played;
  for (const pair of Object.values(out.paths || {})) for (const row of Object.values(pair)) rate(row);
  results.push({ difficulty, seat0: me, matches: count, seedOffset: off, people: people || 'rotating', length: waves === 15 ? 'quick' : 'full', plannedWaves: waves, ...out });
  if (json) continue;
  console.log(`\n${me} vs ${difficulty}: matches ${count}, win ${out.win} lose ${out.lose} draw ${out.draw}; result ${JSON.stringify(out.reasons)}`);
  console.log('averages [min..max]: match minutes', summary(out.minutes), '| end wave', summary(out.waves));
  console.log(`${waves} waves minutes (completed only)`, summary(out.regular), '| sudden matches', `${out.suddenMatches}/${count}`, '| sudden minutes (including last build, reached only)', summary(out.sudden.filter(Boolean)), '| sudden share %', summary(out.suddenShare));
  console.log('regular leader wins (leader and result ties excluded)', `${out.leaderWins}/${out.leaderDecided}`, '| tied regular leaders', out.leaderTies);
  console.log('core us', summary(out.core[0]), '| them', summary(out.core[1]));
  console.log('alive peak all roofs', summary(out.peaks), '| per roof', out.roofPeaks[0].map((_, lane) => `${lane}: ${summary(out.roofPeaks.map(p => p[lane]))}`).join(' | '));
  console.log('leaks/wave total', out.leak.slice(1).join(' '), '| sudden leaks', out.suddenLeaks, '| battle seconds/wave', out.battle.slice(1).map(summary).join(' | '), '| bolts', out.bolts);
  console.log('army', JSON.stringify(out.types), '| ms/match', (out.ms / count).toFixed(0));
  console.log('peoples won/played; leaks', Object.entries(out.ppl).map(([k, w]) => `${k} ${w.won}/${w.played}; ${summary(w.leaks)}`).join(' | '));
  console.log('elements picked/earned and eventual wins', JSON.stringify(out.elements));
  console.log('paths picked and eventual wins', JSON.stringify(out.paths || {}));
  console.log('shards/player', summary(out.shards), '| first boss earned/lost eventual wins', JSON.stringify(out.firstBoss));
}
if (json) console.log(JSON.stringify({ version: 1, runs: results }));
