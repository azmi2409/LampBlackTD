// Node 24/Linux, GNU /usr/bin/time, disposable SQLite state. Defaults to 200 jobs.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { execFileSync, spawn } = require('node:child_process'), { DatabaseSync } = require('node:sqlite');
const { localServer } = require('./local-server.js');
const R = require('./ranked-helpers.js'), Q = require('./queue.js'), Match = require('../js/match.js');

const time = '/usr/bin/time', format = '%e %U %S %M';
const fixture = path.resolve(__dirname, '../server/recordings/quick.jsonl');
const report = file => {
  const [wallSeconds, userSeconds, systemSeconds, maxRSSKiB] = fs.readFileSync(file, 'utf8').trim().split(/\s+/).map(Number);
  const values = { wallSeconds, cpuSeconds: userSeconds + systemSeconds, userSeconds, systemSeconds, maxRSSKiB };
  assert(Object.values(values).every(x => Number.isFinite(x) && x >= 0) && maxRSSKiB > 0, 'GNU time did not return usable metrics');
  return values;
};
function readProc(pid, suffix) {
  try { return fs.readFileSync(`/proc/${pid}/${suffix}`, 'utf8'); }
  catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ESRCH') throw e; return ''; }
}
const children = pid => readProc(pid, `task/${pid}/children`).trim().split(/\s+/).filter(Boolean).map(Number);
function killIfRunning(pid) {
  try { process.kill(pid, 'SIGKILL'); }
  catch (e) { if (e.code !== 'ESRCH') throw e; }
}
function rssTree(pid) {
  const own = Number(readProc(pid, 'status').match(/^VmRSS:\s+(\d+)/m)?.[1] || 0);
  return children(pid).reduce((n, child) => n + rssTree(child), own);
}
const query = (server, sql) => {
  const db = new DatabaseSync(R.dbFile(server), { readOnly: true });
  try { return db.prepare(sql).all().map(row => ({ ...row })); } finally { db.close(); }
};

function longest(source) {
  if (!fs.statSync(source).isDirectory()) return source;
  let best;
  for (const name of fs.readdirSync(source).filter(f => f.endsWith('.json')).sort()) {
    const answer = JSON.parse(fs.readFileSync(path.join(source, name), 'utf8'));
    if (answer.version !== Match.VERSION || answer.evidence !== 'simulation' || !answer.simulation?.ended || answer.truncated || !answer.recorded) continue;
    if (!best || best.tick < answer.simulation.tick) best = { name, tick: answer.simulation.tick };
  }
  assert(best, 'Corpus has no completed current-version benchmark input');
  return path.join(source, best.name.slice(0, -5) + '.jsonl');
}
function single(root, name, command, file) {
  const metrics = path.join(root, `${name}.time`);
  const answer = JSON.parse(execFileSync(time, ['-q', '-f', format, '-o', metrics, ...command, file], { encoding: 'utf8', timeout: 60000 }));
  assert.equal(answer.version, Match.VERSION);
  assert.equal(answer.evidence, 'simulation');
  assert(answer.simulation.ended && !answer.truncated && answer.recorded, 'Benchmark fixture must be complete');
  return { ...report(metrics), file, ticks: answer.simulation.tick, waves: answer.simulation.completed, winner: answer.simulation.winner, fingerprint: answer.simulation.final.h };
}

function restoreDisputes(server, file, count, players) {
  const rows = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
  const meta = JSON.parse(rows.shift()), final = JSON.parse(rows.pop()), start = JSON.parse(rows[0]);
  assert.equal(meta.v, Match.VERSION);
  assert.equal(final.k, 'result');
  assert(Number.isSafeInteger(final.t), 'Bench fixture needs a terminal clock');
  assert.equal(start.k, 'start');
  assert(start.seats.every(s => s.on), 'Bench quick fixture needs four humans');
  // Model a crash after writing terminal journals but before archiving/saving them.
  // The server creates all disputes/jobs and sanitized archives via normal recovery.
  const now = Math.floor(Date.now() / 1000), body = rows.join('\n');
  for (let i = 0; i < count; i++) {
    const seats = start.seats.map((s, p) => ({ player: players[4 * i + p].id, people: s.people, bot: false, left: 0 }));
    const id = (i + 1).toString(16).padStart(32, '0');
    const room = `b${i.toString(36).padStart(4, '0')}`;
    const kept = { k: 'kept', id: room, game: id, v: meta.v, waves: start.waves, mode: 'ranked', started: now - 1,
      keys: Array(4).fill(''), players: seats.map(s => s.player) };
    const result = { id, room, version: meta.v, mode: 'ranked', waves: start.waves, winner: 9,
      status: 'disputed', start: now - 1, end: now, reason: 'mismatch', tick: final.t, seats };
    fs.writeFileSync(R.journal(server, room), `${JSON.stringify(kept)}\n${body}\nresult:${JSON.stringify(result)}\n`, { mode: 0o600 });
  }
}

async function main(args) {
  assert.equal(process.platform, 'linux');
  assert(args.length >= 3 && args.length <= 6,
    'Usage: node tests/judge-bench.js /abs/lampblack /abs/judge-worker /abs/judge [count [quick.jsonl [longest.jsonl | corpus-dir]]]');
  const [binary, worker, judge, n = '200', quickFile = fixture, longSource = path.dirname(path.resolve(quickFile))] = args;
  assert([binary, worker, judge].every(path.isAbsolute), 'Supply absolute binary paths');
  const count = Q.positive(n, 'jobs');
  assert(count < 36 ** 4, 'Too many jobs for unique room codes');
  assert.equal(execFileSync(judge, ['--version'], { encoding: 'utf8' }).trim(), Match.VERSION);
  const tickMS = 50, maxLateUS = Q.positive(process.env.JUDGE_BENCH_MAX_LATE_US || tickMS * 1000, 'late_max_us ceiling');
  const server = await localServer(binary, { tick: tickMS });
  const registry = path.join(server.root, 'judges'), exe = path.join(registry, Match.VERSION, 'judge');
  const metrics = path.join(server.root, 'worker.time');
  fs.mkdirSync(path.dirname(exe), { recursive: true, mode: 0o700 });
  fs.copyFileSync(judge, exe); fs.chmodSync(exe, 0o700);
  let live, timed, exit;
  try {
    const quick = single(server.root, 'quick', [judge], path.resolve(quickFile));
    const nodeQuick = single(server.root, 'node-quick', [process.execPath, require.resolve('./replay.js')], quick.file);
    assert.equal(quick.fingerprint, nodeQuick.fingerprint, 'Native benchmark diverged from Node replay');
    const longestMatch = single(server.root, 'longest', [judge], longest(path.resolve(longSource)));
    assert(longestMatch.ticks >= quick.ticks, 'Longest input must not finish before quick input');
    await server.start();
    const secrets = new Set(), wires = [], accounts = R.seedAccounts(server, 4 + 4 * count, secrets);
    await server.kill();
    restoreDisputes(server, quickFile, count, accounts.slice(4));
    await server.start();
    const jobs = () => query(server, `SELECT state,count(*) AS n FROM judge_jobs WHERE kind='dispute' GROUP BY state`);
    assert.equal(jobs().reduce((sum, row) => sum + row.n, 0), count, 'Recovery did not queue every journal');

    live = await R.openRanked(server, accounts.slice(0, 4), secrets, wires);
    assert(live.clients[0].net.send({ k: 'build', type: 'gun', c: 2, r: 2 }).ok);
    const baseline = await server.ok();
    assert.equal(baseline.matches, 1);
    await Q.wait(500);
    const before = await server.ok();
    assert.equal(before.matches, 1); assert(before.ticks > baseline.ticks);
    let echo = false;
    const active = live.clients[0].net.match;
    while (active.behind > 0 && !echo) { active.step(); echo = active.S.players[0].stats.built > 0; }
    assert(echo, 'Live socket did not echo build command before backlog');

    // GNU time measures worker + waited native children; do not kill the timing parent.
    timed = spawn(time, ['-q', '-f', format, '-o', metrics, 'nice', '-n', '15', worker, server.data, registry],
      { stdio: ['ignore', 'inherit', 'inherit'] });
    let result;
    exit = new Promise(resolve => {
      timed.once('error', error => { result = { error }; resolve(result); });
      timed.once('close', (code, signal) => { result = { code, signal }; resolve(result); });
    });
    const workerPID = await R.until(() => children(timed.pid)[0], 'GNU time did not start worker');
    assert(live.clients[1].net.send({ k: 'build', type: 'gun', c: 2, r: 2 }).ok);
    const deadline = Date.now() + Math.max(30000, count * (1000 + 5000 * quick.wallSeconds));
    let peak = 0, samples = 0, last, during = false;
    const witness = live.clients[1].net.match;
    for (;;) {
      assert.equal(result, undefined, 'Worker exited while backlog was running');
      peak = Math.max(peak, rssTree(workerPID));
      last = await server.ok(); samples++;
      assert.equal(last.matches, 1, 'Live match stopped while judge was running');
      assert.equal(last.players, 4, 'Live sockets dropped while judge was running');
      for (const q of live.clients) { assert.equal(q.failure, undefined); assert.equal(q.terminal.length, 0); }
      while (witness.behind > 0 && !during) { witness.step(); during = witness.S.players[1].stats.built > 0; }
      const states = jobs();
      assert(!states.some(row => row.state === 'failed'), `Judge failed backlog job: ${JSON.stringify(states)}`);
      if (states.some(row => row.state === 'done' && row.n === count)) break;
      assert(Date.now() < deadline, `Judge backlog timed out: ${JSON.stringify(states)}`);
      await Q.wait(50);
    }
    process.kill(workerPID, 'SIGTERM');
    const ended = await exit;
    timed = null;
    assert(ended.code === 0 || ended.code === 143 || ended.signal === 'SIGTERM', 'Unexpected worker exit');
    const work = report(metrics), cpuPerJob = work.cpuSeconds / count;
    assert(cpuPerJob > 0 && peak > 0);
    // Finish observing the move's regular tick even when a one-job smoke run drains sooner.
    await R.until(() => {
      while (witness.behind > 0 && !during) { witness.step(); during = witness.S.players[1].stats.built > 0; }
      return during;
    }, 'Live server did not echo the move sent while worker ran');
    assert(last.ticks > before.ticks && samples > 1 && last.moves > before.moves, 'No live tick/move observation during jobs');
    assert.deepEqual(query(server, 'SELECT attempts,count(*) AS n FROM judge_jobs GROUP BY attempts'), [{ attempts: 1, n: count }]);
    assert.deepEqual(query(server, `SELECT status,winner,count(*) AS n FROM matches GROUP BY status,winner`),
      [{ status: 'done', winner: quick.winner, n: count }]);
    assert.deepEqual(query(server, 'SELECT played,count(*) AS n FROM ratings GROUP BY played'), [{ played: 1, n: 4 * count }]);
    assert.deepEqual(query(server, 'SELECT count(*) AS n FROM rating_changes'), [{ n: 4 * count }]);
    assert.deepEqual(query(server, 'SELECT count(*) AS n FROM disputes WHERE settled_at IS NULL'), [{ n: 0 }]);
    // CPUQuota=15% caps the worker at 540 of the host's 720 sustained CPU-seconds/hour.
    const cpuLimitedJobsPerHour = Math.floor(540 / cpuPerJob);
    const serialWallLimitedJobsPerHour = Math.floor(count * 3600 / work.wallSeconds);
    const summary = {
      quick, nodeQuick, longest: longestMatch,
      backlog: { jobs: count, ...work, cpuSecondsPerJob: cpuPerJob, peakSampledAggregateRSSKiB: peak },
      lightsail: { sustainedCPUSecondsPerHour: 720, workerCPUSecondsPerHour: 540, cpuLimitedJobsPerHour, serialWallLimitedJobsPerHour,
        estimatedJobsPerHour: Math.min(cpuLimitedJobsPerHour, serialWallLimitedJobsPerHour), replayAllCPUSecondsPer1000RankedMatches: 1000 * cpuPerJob },
      live: { tickMS, samples, ticks: last.ticks - before.ticks, baselineLateMaxUS: before.late_max_us, lateMaxUS: last.late_max_us, maxLateUS }
    };
    console.log(JSON.stringify(summary));
    assert(last.late_max_us <= maxLateUS, 'Live late_max_us exceeded configured ceiling');
  } finally {
    live?.stop();
    try {
      if (timed) {
        for (const pid of children(timed.pid)) { for (const judgePID of children(pid)) killIfRunning(judgePID); killIfRunning(pid); }
        timed.kill('SIGKILL');
        await exit;
      }
    } finally { await server.close(); }
  }
}

main(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
