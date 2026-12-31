// Node recording checks and offline native differential driver. No network or server needed.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { join, resolve } = require('node:path');
const { promisify } = require('node:util');
const { isMainThread, parentPort, workerData, Worker } = require('node:worker_threads');
const Match = require('../js/match.js');
const Sim = require('../js/sim.js');
const AI = require('../js/ai.js');
const replay = require('./replay.js');

const fixtures = join(__dirname, '../server/recordings');
const concurrency = 3;
const peoples = Object.keys(Sim.PEOPLES);
const raiders = Object.keys(Sim.RAIDERS);
const fixtureNames = ['quick', 'full', 'partial'];
const run = promisify(execFile);
const read = path => JSON.parse(fs.readFileSync(path, 'utf8'));
const wrong = h => h === 'bad' ? 'wrong' : 'bad';

function plan(S, pid, style, weak, rnd) {
  const p = S.players[pid], units = Sim.fightersOf(S, pid), out = [];
  const main = { kiln: 'gun', glass: 'gun', night: 'burst', due: 'burst' }[p.people];
  const front = 2 + style % 2, back = front + 3;
  let oil = p.brass;
  function buy(cost, cmd) {
    if (cost > oil) return false;
    oil -= cost;
    out.push(cmd);
    return true;
  }
  if (weak && S.wave >= 2) return out;
  const at = new Set(units.map(f => f.c * Sim.CFG.ROWS + f.r0));
  function build(type, r) {
    const c0 = Math.floor(rnd() * Sim.CFG.COLS);
    for (let i = 0; i < Sim.CFG.COLS; i++) {
      const c = (i + c0) % Sim.CFG.COLS, cell = c * Sim.CFG.ROWS + r;
      if (at.has(cell)) continue;
      if (buy(Sim.cost(type, p.people), { k: 'build', type, c, r })) at.add(cell);
      return;
    }
  }
  if (S.wave === 1) {
    build('guard', front - 1);
    build(main, back);
    build(style % 3 === 0 ? 'blade' : 'gun', back - 1);
    buy(Sim.millCost(p), { k: 'mill' });
    return out;
  }
  if (S.offers[S.wave] && !S.sudden) {
    const list = S.offers[S.wave];
    out.push({ k: 'boss', element: list[Math.floor(rnd() * list.length)] });
  }
  // Items go on whoever comes up, so every one of them ends up on every kind of fighter somewhere.
  const any = list => list[Math.floor(rnd() * list.length)];
  if (units.length) {
    for (const item of p.bag) { const f = any(units); out.push({ k: 'wear', item, at: [f.c, f.r0] }); }
    if (rnd() < 0.15) { const f = any(units); if (f.items.length) out.push({ k: 'strip', item: any(f.items), at: [f.c, f.r0] }); }
    if (rnd() < 0.6 && !S.sudden) { const item = any(p.shop); if (buy(Sim.shopCost(S.wave), { k: 'buy', item })) { const f = any(units); out.push({ k: 'wear', item, at: [f.c, f.r0] }); } }
    if (rnd() < 0.3) { const f = any(units); out.push({ k: 'move', at: [f.c, f.r0], c: Math.floor(rnd() * Sim.CFG.COLS), r: 1 + Math.floor(rnd() * 5) }); }
    if (rnd() < 0.1) { const f = any(units); out.push({ k: 'sell', at: [f.c, f.r0] }); }
  }
  // A champion joins most armies, sometimes late. It learns by itself and only its path is a choice.
  const lead = units.find(f => f.type === 'champ');
  if (!lead && S.wave >= 2 && style % 5 && rnd() < 0.6) build('champ', Sim.CHAMPS[p.people].role === 'back' ? back : front);
  if (lead && lead.lvl >= 3 && !lead.path) out.push({ k: 'path', at: [lead.c, lead.r0], path: 1 + (style + S.wave & 1) });
  if (!S.sudden && S.wave <= S.waves - 5 && p.mills < Math.min(Sim.millMax(S), S.wave)) buy(Sim.millCost(p), { k: 'mill' });
  if (style % 4 === 0 && S.wave >= 3 && S.wave % 3 === 0) {
    const type = raiders[Math.floor(rnd() * raiders.length)];
    buy(Sim.raidCost(type, S.wave), { k: 'raid', type, target: (pid ^ 2) ^ (style & 1) });
  }
  const limit = S.wave <= 4 ? 2 : 3;
  const upgrades = units.filter(f => f.type !== 'champ' && f.lvl < Sim.CFG.LEVEL.length && (f.type !== 'guard' || f.lvl < 3 || S.wave > 8));
  upgrades.sort((a, b) => (b.type === main) - (a.type === main) || a.lvl - b.lvl);
  for (const f of upgrades.slice(0, limit)) {
    const special = Sim.PATHS[p.people][f.type];
    const path = f.lvl === 2 && special ? { path: 1 + ((style + f.c) & 1) } : {};
    buy(Sim.upCost(f), { k: 'up', at: [f.c, f.r0], ...path });
  }
  const types = [main, 'guard', 'blade', 'gun', 'burst', 'mender', 'breaker'];
  const troops = S.wave < 5 ? 4 : S.wave < 9 ? 7 : 10;
  for (let n = units.length; n < troops; n++) {
    const type = types[(n + style) % types.length];
    build(type, Sim.FIGHTERS[type].role === 'back' ? back : front);
  }
  return out;
}

// The simple plan above rarely lives to see sudden death. Here a person makes the moves a computer player would, as moves in the list.
function skilled(S, pid) {
  const copy = JSON.parse(JSON.stringify(S)), out = [];
  copy.events = []; copy.players[pid].ai = 'normal';
  for (let n = 0; n < 60; n++) {
    const cmd = AI.next(copy, pid);
    if (!cmd) break;
    const f = cmd.id && copy.units.find(u => u.id === cmd.id), at = f && [f.c, f.r0];
    if (!Sim.command(copy, pid, cmd)?.ok) continue;
    const { id, cost, ...rest } = cmd;
    out.push(at ? { ...rest, at } : rest);
  }
  return out;
}

function record(i) {
  const named = fixtureNames[i - 1];
  const id = named || (i === 0 ? 'draw' : `match-${String(i).padStart(4, '0')}`);
  const seed = i === 0 ? 16 : Math.imul(i, 0x9e3779b9) >>> 0;
  const variant = (i - 4) & 63;
  const partial = i === 3 || i >= 4 && variant % 8 === 0;
  const truncated = partial && (i === 3 || variant % 16 === 0);
  const solo = i === 3 || i >= 4 && variant === 63;
  const dropout = i === 1 || i >= 4 && variant % 16 === 4;
  const rejoin = dropout && (variant & 16) === 0 || i === 1;
  const daily = solo && !partial && (i & 64) !== 0;
  const full = i === 2 || i >= 4 && (i % 2 === 0 || variant === 63 && !daily);
  const long = i === 1 || i === 2 || solo || i >= 4 && variant % 8 === 1;
  const sparse = i >= 4 && !long && !dropout && !partial && variant % 8 >= 4;
  const stream = { rng: seed ^ 0x74322fb3 }, rnd = () => Sim.rnd(stream);
  const seats = peoples.map((_, p) => ({ on: !solo || p === 0, people: i === 0 ? 'night' : peoples[(i + p) % 4], name: '' }));
  const styles = seats.map(() => Math.floor(rnd() * 12));
  const have = new Set([full ? 'full' : 'quick', ...seats.filter(s => s.on).map(s => s.people)]);
  if (solo) have.add('solo');
  if (daily) have.add('daily');
  if (partial) have.add('partial');
  if (truncated) have.add('truncated');
  const start = { k: 'start', t: 0, n: 0, seed, waves: full ? 25 : 15, seats };
  const rows = [{ k: 'meta', game: id, v: Match.VERSION }, start];
  const prints = {}, lamps = {};
  let final = null, lastClock = 0, reload = false;
  let match = new Match(-1, {
    print(w, h) {
      prints[w] = h;
      lamps[w] = match.S.teams.map(t => t.core);
      for (const f of match.S.units) if (f.path) have.add(`path${f.path}`);
      if (!daily) {
        clock();
        for (const [p, seat] of seats.entries()) if (seat.on && !(partial && p === 2)) {
          rows.push({ k: 'fp', p, w, h: i % 13 === 0 && p === 1 ? wrong(h) : h });
        }
      }
      reload = w === 4 && (i === 1 || i === 2 || i >= 4 && variant % 8 === 1);
    },
    end(h, win) { final = { h, win }; }
  });
  match.fast = true;
  match.line(start);
  const clock = () => { lastClock = Math.max(lastClock, match.S.tick - Match.LEAD); rows.push({ k: 't', t: lastClock }); };
  function move(p, k, s) {
    lastClock = Math.max(lastClock, match.S.tick);
    const m = { k, p, t: match.S.tick + Match.LEAD, n: match.lines, ...(s ? { s: JSON.stringify(s) } : {}) };
    rows.push(m);
    match.line(m);
  }
  function disconnect(p) {
    rows.push({ k: 'left', p, t: 1_800_000_000 + i });
    move(p, 'bot');
    have.add('dropout');
  }
  if (daily) move(0, 'bot');
  let lastBuild = 0;
  while (!final && match.S.tick < 99_000) {
    const S = match.S;
    if (partial && S.wave === 2 + i % 4 && S.phase === 'battle' && S.battleT >= 2 && S.tick >= lastClock + Match.LEAD) break;
    if (S.phase === 'build') {
      const stage = S.sudden ? S.waves + 1 : S.wave;
      if (stage !== lastBuild && !daily) {
        lastBuild = stage;
        if (dropout && S.wave === 2) disconnect(0);
        if (rejoin && S.wave === 3) { move(0, 'back'); have.add('back'); }
        for (const [p, seat] of seats.entries()) {
          if (!seat.on || dropout && p === 0 && (rejoin ? S.wave === 2 : S.wave >= 2)) continue;
          const weak = !long && (p >> 1) === (i >> 1 & 1);
          if (i !== 0 && (!sparse || p === (i >> 2 & 3))) {
            for (const cmd of long && (i < 4 || i % 3) ? skilled(S, p) : plan(S, p, styles[p], weak, rnd)) move(p, 'cmd', cmd);
          }
          if (i !== 0 && !S.sudden && S.wave > 1 && rnd() < 0.3) { move(p, 'cmd', { k: 'dare' }); have.add('dare'); }
          move(p, 'cmd', { k: 'ready' });
        }
      }
    } else if (!daily && i !== 0 && !sparse) { // flares: at a boss about to strike, and now and then anywhere, also with none left
      for (const [p, seat] of seats.entries()) {
        if (!seat.on || S.players[p].ai) continue;
        if (S.players[p].charge >= Sim.OVER.need && rnd() < 0.02) { move(p, 'cmd', { k: 'over' }); have.add('over'); }
        // Skills: at the best spot, anywhere at all, or before it is ready.
        if (Sim.championOf(S, p) && rnd() < (S.players[p].wait <= 0 ? 0.05 : 0.001)) {
          const a = Sim.aim(S, p), good = a.score > 0 && rnd() < 0.8;
          const x = good ? Math.max(0, Math.min(90, Math.round((a.x + Sim.CFG.FLARE.edge) * 10))) : Math.floor(rnd() * 100), y = good ? Math.max(0, Math.min(210, Math.round(a.y * 10))) : Math.floor(rnd() * 220);
          move(p, 'cmd', { k: 'skill', x, y }); have.add('skill');
        }
        const boss = S.units.find(u => !u.f && !u.dead && u.lane === p && u.wind > 0);
        if (boss ? S.players[p].flares > 0 && rnd() < 0.06 : rnd() < 0.002) {
          const x = boss ? Math.round((boss.x + Sim.CFG.FLARE.edge) * 10) : Math.floor(rnd() * 100), y = boss ? Math.round(boss.y * 10) : 60 + Math.floor(rnd() * 160);
          move(p, 'cmd', { k: 'flare', x, y }); have.add('flare');
        }
      }
    }
    match.step();
    if (reload && !match.queue.length) { // a flare thrown in the wave's last moment lands first
      // A browser reload restores saved progress, not a new game or a replay from tick zero.
      const saved = JSON.parse(JSON.stringify(match.save()));
      match = new Match(-1, match.out);
      match.fast = true;
      match.load(saved);
      have.add('reload');
      reload = false;
    }
  }
  assert(final || partial && match.S.tick < 99_000, `${id} never reached its cutoff`);
  const S = match.S;
  if (final) {
    if (!daily) for (const [p, seat] of seats.entries()) if (seat.on && i % 7 !== p) {
      rows.push({ k: 'end', p, ...final, h: i % 23 === 0 && p === 1 ? wrong(final.h) : final.h });
    }
    rows.push({ k: 'result', t: Math.max(lastClock, daily ? 90_000 : S.tick - Match.LEAD), status: 'done', winner: final.win, reason: 'normal' });
  } else clock();
  const text = rows.map(r => JSON.stringify(r)).join('\n') + '\n' + (truncated ? '{"k":"t"' : '');
  const answer = replay(text);
  assert.deepEqual(answer.simulation.waves, prints, id);
  assert.deepEqual(answer.simulation.waveLamps, lamps, id);
  assert.deepEqual(answer.simulation.final, final, id);
  assert.deepEqual(answer.simulation.lamps, S.teams.map(t => t.core), id);
  assert.deepEqual(answer.simulation.leaks, S.teams.map(t => t.leaks), id);
  assert.equal(answer.simulation.tick, S.tick, id);
  assert.equal(answer.truncated, truncated, id);
  if (S.sudden) have.add('sudden');
  if (dropout || solo) have.add('bot');
  if (S.players.some(p => p.stats.raids)) have.add('raid');
  if (S.players.some(p => p.stats.items)) have.add('item');
  for (const f of S.units) for (const k of f.items || []) have.add(k);
  for (const f of S.units) if (f.type === 'champ') { have.add(`champ-${f.people}-${f.path || 0}`); if (f.lvl === 5) have.add('champ-5'); }
  if (S.players.some(p => p.casts > 5)) have.add('casts');
  for (let w = 1; w <= S.wave; w++) if (S.twists[w]) have.add(S.twists[w]);
  if (final?.win === -1) have.add('draw');
  return { id, text, answer, have };
}

function save(dir, { id, text, answer }) {
  fs.writeFileSync(join(dir, `${id}.jsonl`), text);
  fs.writeFileSync(join(dir, `${id}.json`), JSON.stringify(answer) + '\n');
}

function writeFixtures() {
  fs.mkdirSync(fixtures, { recursive: true });
  const games = [1, 2, 3].map(record);
  for (const { id, answer } of games) {
    assert.equal(answer.simulation.ended, id !== 'partial', id);
    if (id === 'quick') assert(answer.simulation.sudden, id);
  }
  for (const g of games) save(fixtures, g);
}

function checkFixtures() {
  for (const id of fixtureNames) {
    const file = join(fixtures, `${id}.jsonl`);
    assert.deepEqual(replay(fs.readFileSync(file)), read(join(fixtures, `${id}.json`)), file);
  }
  console.log(`Judge recordings: ${fixtureNames.length} match JavaScript rules ${Match.VERSION}`);
}

function recordBatch({ dir, count, slot }) {
  const totals = {};
  for (let i = slot; i < count; i += concurrency) {
    const game = record(i);
    if (i === 0) assert(game.have.has('draw'), 'designated draw seed no longer draws');
    save(dir, game);
    for (const key of game.have) totals[key] = (totals[key] || 0) + 1;
  }
  return totals;
}

async function recordCorpus(dir, count) {
  assert(Number.isSafeInteger(count) && count > 0, 'recording count must be a positive integer');
  fs.mkdirSync(dir, { recursive: true });
  assert.equal(fs.readdirSync(dir).length, 0, 'recording directory must be empty');
  const batches = await Promise.all(Array.from({ length: Math.min(count, concurrency) }, (_, slot) => new Promise((res, rej) => {
    const worker = new Worker(__filename, { workerData: { dir, count, slot } });
    worker.on('message', res);
    worker.on('error', rej);
    worker.on('exit', n => { if (n) rej(Error(`recorder exited ${n}`)); });
  })));
  const totals = {};
  for (const batch of batches) for (const [key, n] of Object.entries(batch)) totals[key] = (totals[key] || 0) + n;
  if (count >= 2000) for (const key of [...peoples, 'full', 'quick', 'sudden', 'draw', 'raid', 'item', 'dare', 'flare', 'over', ...Object.keys(Sim.ITEMS), ...Object.keys(Sim.FUSED), ...Object.keys(Sim.TWISTS), 'path1', 'path2', 'skill', 'casts', 'champ-5', ...peoples.flatMap(p => [1, 2].map(n => `champ-${p}-${n}`)), 'bot', 'dropout', 'back', 'reload', 'solo', 'daily', 'partial', 'truncated']) {
    assert(totals[key] > 0, `missing matrix coverage: ${key}`);
  }
  console.log(`Recorded ${count} games: ${JSON.stringify(totals)}`);
}

// Match.print hashes these exact bytes. Comparing parsed numbers alone misses e.g. 1.0 vs 1.
const canonical = state => JSON.stringify(Match.digest(state));
const tokens = text => JSON.parse(text, (_, v, context) => context?.source ?? v);
const describe = v => JSON.stringify(v)?.slice(0, 220) ?? '(missing)';
function firstField(a, b, path = '$', checkOrder = false) {
  if (a === b) return null;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) {
    return `${path}: expected ${describe(a)}, got ${describe(b)}`;
  }
  const keys = Object.keys(a), got = Object.keys(b);
  for (const [i, key] of keys.entries()) {
    const field = Array.isArray(a) ? `${path}[${key}]` : `${path}.${key}`;
    if (!Object.hasOwn(b, key)) return `${field}: expected ${describe(a[key])}, got (missing)`;
    if (checkOrder && key !== got[i]) return `${field}: expected key ${key}, got ${got[i]}`;
    const difference = firstField(a[key], b[key], field, checkOrder);
    if (difference) return difference;
  }
  const extra = got.find(key => !Object.hasOwn(a, key));
  return extra === undefined ? null : `${path}.${extra}: expected (missing), got ${describe(b[extra])}`;
}

async function diagnose(file, judge, expected) {
  const states = [], points = [];
  replay(fs.readFileSync(file), s => {
    states.push(canonical(s));
    points.push(`${s.phase === 'over' ? 'final, wave ' + s.wave : 'wave ' + (s.sudden ? s.waves + 1 : s.wave)}, tick ${s.tick}`);
  });
  const { stderr } = await run(judge, [file, '--trace'], { maxBuffer: 32 * 1024 * 1024, timeout: 120_000 });
  const native = stderr ? stderr.trimEnd().split('\n') : [];
  for (let i = 0; i < Math.max(states.length, native.length); i++) {
    const a = states[i], b = native[i], where = points[i] ?? `extra checkpoint ${i + 1}`;
    if (a === b) continue;
    if (a === undefined || b === undefined) return `${where}: ${a ? 'missing' : 'unexpected'} canonical state`;
    try {
      const diff = firstField(tokens(a), tokens(b), '$', true);
      if (diff) return `${where}, ${diff}`;
      let j = 0;
      while (a[j] === b[j]) j++;
      return `${where}, canonical JSON byte ${j}: expected ${describe(a.slice(j, j + 30))}, got ${describe(b.slice(j, j + 30))}`;
    } catch {
      return `${where}: judge trace is not canonical JSON`;
    }
  }
  return `all ${states.length} canonical states match (last wave ${expected.simulation.wave})`;
}

async function compare(dir, judge) {
  const logs = fs.readdirSync(dir).filter(name => name.endsWith('.jsonl')).sort();
  assert(logs.length, 'no recordings found');
  async function one(name) {
    const file = join(dir, name);
    const expected = read(join(dir, name.replace(/l$/, '')));
    assert.equal(expected.version, Match.VERSION, `${name}: stale JavaScript answer`);
    let result;
    try {
      const { stdout } = await run(judge, [file], { maxBuffer: 1024 * 1024, timeout: 120_000 });
      result = JSON.parse(stdout);
    } catch (err) {
      throw Error(`${name}: judge failed: ${err.stderr?.trim().slice(0, 300) || err.message}`);
    }
    const field = firstField(expected, result);
    if (field) {
      const trace = await diagnose(file, judge, expected).catch(err => `trace failed: ${err.message}`);
      throw Error(`${name}: ${trace}\nAnswer ${field}`);
    }
  }
  let next = 0, failure;
  await Promise.all(Array.from({ length: Math.min(logs.length, concurrency) }, async () => {
    while (!failure && next < logs.length) {
      const i = next++;
      try { await one(logs[i]); } catch (error) { if (!failure || i < failure.i) failure = { i, error }; }
    }
  }));
  if (failure) throw failure.error;
  console.log(`Judge parity: ${logs.length} answers match JavaScript rules ${Match.VERSION}`);
}

async function main([mode, dir, arg, ...rest]) {
  if (!mode) checkFixtures();
  else if (mode === '--write-fixtures' && !dir) writeFixtures();
  else if (mode === '--record' && dir && !rest.length) await recordCorpus(resolve(dir), arg === undefined ? 2000 : Number(arg));
  else if (mode === '--compare' && dir && arg && !rest.length) await compare(resolve(dir), resolve(arg));
  else throw Error('usage: node tests/judge.js [--write-fixtures | --record DIRECTORY [COUNT=2000] | --compare DIRECTORY JUDGE]');
}

if (!isMainThread) parentPort.postMessage(recordBatch(workerData));
else if (require.main === module) main(process.argv.slice(2)).catch(err => { console.error(err.message); process.exitCode = 1; });
module.exports = checkFixtures;
