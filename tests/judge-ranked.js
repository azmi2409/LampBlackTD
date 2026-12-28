// Node 24/Linux. Disposable server and real worker/judges; no production data.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { execFileSync, spawn } = require('node:child_process'), { DatabaseSync } = require('node:sqlite');
const { localServer } = require('./local-server.js');
const R = require('./ranked-helpers.js'), Q = require('./queue.js');
const Match = require('../js/match.js'), Net = require('../js/net.js');

function query(server, sql, ...args) {
  const db = new DatabaseSync(R.dbFile(server), { readOnly: true });
  try { return db.prepare(sql).all(...args).map(row => ({ ...row })); } finally { db.close(); }
}
const job = (server, game) => query(server, 'SELECT * FROM judge_jobs WHERE game=?', game)[0];
const match = (server, game) => query(server, 'SELECT * FROM matches WHERE id=?', game)[0];
const archive = (server, row) => path.join(server.data, 'ranked', `${row.ended_at}-${row.id}.jsonl`);
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const versionOf = binary => execFileSync(binary, ['--version'], { encoding: 'utf8' }).trim();
function install(registry, version, binary) {
  assert.match(version, /^[a-z0-9]{1,24}$/i);
  const dir = path.join(registry, version);
  fs.mkdirSync(dir, { mode: 0o700 });
  fs.copyFileSync(binary, path.join(dir, 'judge'), fs.constants.COPYFILE_EXCL);
  fs.chmodSync(path.join(dir, 'judge'), 0o700);
}

async function openVersioned(server, accounts, secrets, wires, version) {
  const current = Match.VERSION;
  try {
    Match.VERSION = version;
    return await R.openRanked(server, accounts, secrets, wires);
  } finally { Match.VERSION = current; }
}

async function dispute(server, g, which, version = Match.VERSION) {
  try {
    const clients = g.clients;
    g.seat = { ...clients[0].net.seat, match: null };
    g.journal = R.journal(server, g.room);
    g.kept = fs.readFileSync(g.journal, 'utf8').split('\n', 1)[0];
    g.wrong = [];
    const submit = async (p, report, first) => {
      assert(clients[p].net.say(report));
      if (first) {
        await R.until(() => fs.readFileSync(g.journal, 'utf8').split('\n').some(row => {
          if (!row.includes(`"k":"${report.k}"`)) return false;
          const m = JSON.parse(row);
          return m.p === p && m.h === report.h;
        }), `Seat ${p} report wasn't journaled for ${which}`);
      }
    };
    if (which === 'unproven') {
      assert(clients.every(q => q.net.match.S.wave === 1 && q.net.match.S.phase === 'build'));
      await submit(0, { k: 'fp', w: 2, h: 'tooEarly' }, true);
      await submit(2, { k: 'fp', w: 2, h: 'alsoEarly' });
      g.winner = null;
    } else {
      g.winner = await R.finishLocally(g);
      const wrongWinner = g.winner === 0 ? 1 : 0;
      if (which === 'two-liars') {
        await submit(0, { ...clients[0].final, h: 'firstForgery', win: wrongWinner }, true);
        await submit(2, { ...clients[2].final, h: 'secondForgery', win: wrongWinner });
        g.wrong = [0, 2];
      } else {
        for (const p of [1, 2, 3]) await submit(p, clients[p].final, true);
        if (which !== 'missing-report') {
          await submit(0, { ...clients[0].final, win: wrongWinner });
          g.wrong = [0];
        }
      }
    }
    const reason = which === 'missing-report' ? 'missing' : 'mismatch';
    await R.until(() => clients.every(q => q.terminal.length), `No disputed WebSocket result for ${which}`, 30000);
    for (const q of clients) assert.deepEqual(q.terminal, [{ k: 'disputed', match: g.game, reason }]);
    const row = match(server, g.game);
    assert.equal(row.rules_version, version);
    g.file = archive(server, row);
    g.which = which;
    return g;
  } finally { g.stop(); }
}

async function settled(server, g, attempts = 1, error) {
  const out = await R.until(() => {
    const row = job(server, g.game);
    return ['done', 'failed'].includes(row?.state) ? row : null;
  }, `${g.which} did not reach a final job state`, 30000);
  assert.equal(out.attempts, attempts, g.which);
  const row = match(server, g.game);
  const [d] = query(server, 'SELECT * FROM disputes WHERE match_id=?', g.game);
  const changes = query(server, 'SELECT player_id,before,after,reason FROM rating_changes WHERE match_id=? ORDER BY player_id', g.game);
  const wrong = query(server, 'SELECT seat FROM wrong_reports WHERE match_id=? ORDER BY seat', g.game).map(r => r.seat);
  if (error) {
    assert.equal(out.state, 'failed', g.which);
    assert.equal(out.error, error, g.which);
    assert.equal(d.settled_at, null);
    assert.equal(row.status, 'disputed'); assert.equal(row.winner, null);
    assert.deepEqual(changes, []); assert.deepEqual(wrong, []);
    return;
  }
  assert.equal(out.state, 'done', g.which);
  assert(d.settled_at > 0, g.which);
  assert.deepEqual(wrong, g.wrong, g.which);
  if (g.winner === null) {
    assert.equal(row.status, 'void'); assert.equal(row.winner, null); assert.deepEqual(changes, []);
  } else {
    assert.equal(row.status, 'done'); assert.equal(row.winner, g.winner);
    assert.deepEqual(changes, [...R.expectedChanges(g.seats, g.winner)].sort(([a], [b]) => a - b)
      .map(([player_id, { before, after }]) => ({ player_id, before, after, reason: 'settled' })), g.which);
  }
  if (g.which === 'missing-report') {
    const answer = JSON.parse(out.answer);
    assert.equal(answer.seats.find(s => s.p === 0).end, 'missing');
    assert(answer.seats.filter(s => s.p !== 0).every(s => s.end === 'ok'));
  }
}

async function reconnect(server, g, secrets, wires) {
  const account = g.clients[0].account;
  const q = { account, terminal: [] };
  q.net = Q.watch(new Net(server.url, { get: () => g.seat, set() {} }, {
    end: (_, m) => q.terminal.push(m), rating: m => { q.rating = m; }, no: why => { q.failure = why; }
  }, account), secrets, wires);
  try {
    assert(q.net.resume());
    await R.until(() => { assert.equal(q.failure, undefined); return q.terminal.length; }, 'Settled socket reconnect did not return its result');
    const want = R.expectedChanges(g.seats, g.winner).get(account.id);
    R.assertDone(q, g.winner, { ...want, reason: 'settled' }, g.game);
    assert.deepEqual(q.rating, { k: 'rating', mmr: want.after, played: 1, paused: false, blocked: false });
  } finally { Q.stop(q.net); }
}

async function main(args) {
  assert.equal(process.platform, 'linux');
  assert.equal(args.length, 4, 'Usage: node tests/judge-ranked.js /abs/lampblack /abs/judge-worker /abs/judge /abs/judge-history');
  assert(args.every(path.isAbsolute), 'Supply absolute binary paths');
  const [binary, workerBinary, judge, historyJudge] = args;
  assert.equal(versionOf(judge), Match.VERSION);
  const historyVersion = versionOf(historyJudge);
  assert.notEqual(historyVersion, Match.VERSION, 'History judge must have a distinct rules version (same gameplay rules)');
  const server = await localServer(binary, { tick: 2, grace: 250 });
  const registry = path.join(server.root, 'judges'), request = path.join(server.data, 'judge', 'request');
  fs.mkdirSync(registry, { mode: 0o700 });
  install(registry, Match.VERSION, judge);
  const secrets = new Set(), wires = [];
  let worker, workerExit, missing;
  const admin = (...args) => execFileSync(binary, ['admin', server.data, ...args], { encoding: 'utf8' });
  function startWorker(timeout = 60000) {
    assert(!worker);
    worker = spawn(workerBinary, [server.data, registry, String(timeout)], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] });
    workerExit = new Promise(resolve => {
      worker.once('error', resolve);
      worker.once('close', (code, signal) => resolve({ code, signal }));
    });
  }
  async function stopWorker() {
    if (!worker) return;
    try { if (worker.pid) process.kill(-worker.pid, 'SIGKILL'); }
    catch (e) { if (e.code !== 'ESRCH') throw e; }
    const result = await workerExit;
    worker = null;
    assert.equal(result.signal, 'SIGKILL', `Worker exited before stop: ${result.code ?? result}`);
  }
  try {
    await server.start();
    const accounts = R.seedAccounts(server, 36, secrets);
    const open = (i, version = Match.VERSION) => openVersioned(server, accounts.slice(4 * i, 4 * i + 4), secrets, wires, version);
    const run = async (i, which, version) => dispute(server, await open(i, version), which, version);
    const crash = await run(0, 'crash');
    const claimed = await R.until(() => fs.existsSync(request) && json(request), 'Server did not dispatch the crash case');
    assert.equal(claimed.game, crash.game);
    startWorker();
    // Kill both actual processes after the replay exec; a service cgroup would kill both.
    const running = `/proc/${worker.pid}/task/${worker.pid}/children`;
    const executable = path.join(registry, Match.VERSION, 'judge');
    const until = Date.now() + 8000;
    let caught = false;
    while (!caught && Date.now() < until) {
      const pids = fs.readFileSync(running, 'utf8').trim().split(/\s+/).filter(Boolean);
      for (const pid of pids) {
        try {
          if (fs.readlinkSync(`/proc/${pid}/exe`) !== executable) continue;
          process.kill(-worker.pid, 'SIGSTOP');
          caught = true;
          break;
        } catch (e) { if (!['ENOENT', 'ESRCH'].includes(e.code)) throw e; }
      }
      if (!caught) await Q.wait(1);
    }
    assert(caught, 'Did not catch native judge executing the crash case');
    await stopWorker();
    assert.equal((await server.ok()).ok, true, 'Child crash stopped socket server');
    assert.equal(job(server, crash.game).state, 'running');
    await server.kill();
    await server.start();
    startWorker();
    await settled(server, crash, 2);
    await stopWorker();

    // Form quartets sequentially; overlap the actual 20-second missing-report deadline.
    missing = dispute(server, await open(1), 'missing-report').then(value => ({ value }), error => ({ error }));
    const one = await run(2, 'one-liar');
    await R.until(() => fs.existsSync(request) && json(request).kind === 'dispute', 'No in-flight dispute before daily enqueue');
    const daily = 'dailytest';
    const dailyLog = [
      { k: 'meta', v: Match.VERSION, game: daily },
      { k: 'start', seed: 99, waves: 15, seats: Array.from({ length: 4 }, (_, p) => ({ on: p === 0, name: '', people: 'kiln' })) },
      { k: 'bot', p: 0, t: 3 },
      { k: 'result', t: 90000, status: 'done', winner: 9, reason: 'normal' }
    ].map(row => JSON.stringify(row)).join('\n') + '\n';
    fs.writeFileSync(path.join(server.data, 'runs', `${daily}.jsonl`), dailyLog, { mode: 0o600 });
    admin('enqueue', 'daily', daily, daily, Match.VERSION);
    const earlier = job(server, daily);
    assert.equal(earlier.state, 'queued', 'Daily run displaced in-flight dispute');
    await R.until(() => Math.floor(Date.now() / 1000) > earlier.queued_at, 'Daily enqueue clock did not advance');
    const two = await run(3, 'two-liars');
    assert(job(server, two.game).queued_at > earlier.queued_at);
    const unproven = await run(4, 'unproven');
    const damaged = await run(5, 'damaged');
    const oldMissing = await run(6, 'old-missing', historyVersion);
    const evidence = fs.readFileSync(damaged.file, 'utf8');
    fs.writeFileSync(damaged.file, evidence.replace('\n', '\n{broken JSON}\n'));
    startWorker();
    await settled(server, two);
    assert.equal(job(server, daily).state, 'queued', 'Older daily run jumped ahead of ranked disputes');
    await Promise.all([settled(server, one), settled(server, unproven),
      settled(server, damaged, 3, 'invalid-evidence'), settled(server, oldMissing, 3, 'missing-judge')]);
    const dailyJob = await R.until(() => {
      const row = job(server, daily);
      assert.notEqual(row.state, 'failed', `Daily job failed: ${row.error}`);
      return row.state === 'done' ? row : null;
    }, 'Native daily run did not finish');
    assert.equal(dailyJob.attempts, 1);
    const dailyAnswer = JSON.parse(JSON.parse(admin('jobs', daily)).answer);
    assert.deepEqual(dailyAnswer, JSON.parse(dailyJob.answer));
    assert.equal(dailyAnswer.game, daily);
    assert(dailyAnswer.simulation.ended);
    assert.deepEqual(dailyAnswer, require('./replay.js')(dailyLog));
    assert.equal(match(server, daily), undefined, 'Daily job touched ranked ledger');
    const { value, error } = await missing;
    if (error) throw error;
    await settled(server, value);

    install(registry, historyVersion, historyJudge);
    const oldLoaded = await run(7, 'old-loaded', historyVersion);
    await settled(server, oldLoaded);
    await settled(server, oldMissing, 3, 'missing-judge');
    const rated = one;
    await reconnect(server, rated, secrets, wires);

    await stopWorker();
    const timeout = await run(8, 'timeout');
    startWorker(1);
    await settled(server, timeout, 3, 'timeout');
    assert.equal((await server.ok()).ok, true, 'Judge timeout stopped socket server');
    const failed = job(server, timeout.game);
    await stopWorker();
    admin('retry', timeout.game);
    startWorker();
    await settled(server, timeout);
    assert.equal(job(server, timeout.game).attempt, failed.attempt + 1, 'Retry reused stale attempt generation');

    // Crash-window duplicate: put the already-settled terminal journal back on disk.
    await stopWorker();
    await server.kill();
    const previousJob = job(server, rated.game);
    const previousMatch = match(server, rated.game);
    const seats = query(server, 'SELECT player_id AS player,people,is_bot AS bot,left_at AS left FROM match_players WHERE match_id=? ORDER BY seat', rated.game)
      .map(s => ({ ...s, bot: Boolean(s.bot), left: s.left ?? 0, player: s.player ?? 0 }));
    const archived = fs.readFileSync(rated.file, 'utf8').trimEnd().split('\n');
    const result = JSON.parse(archived.pop());
    const outcome = { id: rated.game, room: rated.room, version: previousMatch.rules_version, mode: 'ranked', waves: previousMatch.waves,
      winner: result.winner, status: result.status, reason: result.reason, tick: result.t,
      start: previousMatch.started_at, end: previousMatch.ended_at, seats };
    fs.writeFileSync(rated.journal, [rated.kept, ...archived.slice(1), `result:${JSON.stringify(outcome)}`, ''].join('\n'), { mode: 0o600 });
    await server.start();
    assert.equal(fs.existsSync(rated.journal), false, 'Recovered journal not retired');
    assert.deepEqual(match(server, rated.game), previousMatch);
    assert.deepEqual(job(server, rated.game), previousJob, 'Settled replay requeued');
    await settled(server, rated);
    const [counts] = query(server, `SELECT (SELECT count(*) FROM matches) AS matches,
      (SELECT count(*) FROM judge_jobs WHERE kind<>'candidate') AS jobs, (SELECT count(*) FROM ranked_blocks) AS blocks,
      (SELECT count(*) FROM ratings WHERE played <> 1) AS repeated`);
    assert.deepEqual(counts, { matches: 9, jobs: 10, blocks: 0, repeated: 0 });
    assert.deepEqual(query(server, 'PRAGMA integrity_check'), [{ integrity_check: 'ok' }]);
    assert.deepEqual(query(server, 'PRAGMA foreign_key_check'), []);
    Q.scanWires(wires, secrets);
    server.scan(secrets);
    console.log(JSON.stringify({ disputes: 9, settled: 7, manual: 2, crashAttempts: 2, timeoutAttempts: 3, daily: 1, repeatedRatings: 0 }));
  } finally {
    try { await stopWorker(); } finally { await server.close(); }
    if (missing) await missing;
  }
}

main(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
