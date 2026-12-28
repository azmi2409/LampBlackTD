'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { execFileSync, spawn } = require('node:child_process'), { DatabaseSync } = require('node:sqlite');
const { localServer } = require('./local-server.js'), Q = require('./queue.js'), R = require('./ranked-helpers.js');
const Net = require('../js/net.js'), Match = require('../js/match.js'), Sim = require('../js/sim.js');
const Daily = require('../js/daily.js'), replay = require('./replay.js');
const DAY = 86400, PEOPLE = ['kiln', 'glass', 'night', 'due'];
const EPOCH = Math.floor(Date.now() / (DAY * 1000)), GAME = /^[a-f0-9]{32}$/;
const TIMEOUT = 120000;

function db(server, sql, ...args) {
  const file = new DatabaseSync(R.dbFile(server), { readOnly: true });
  try { return file.prepare(sql).all(...args).map(row => ({ ...row })); } finally { file.close(); }
}
const row = (server, game) => db(server, 'SELECT * FROM daily_runs WHERE game=?', game)[0];
const board = (server, n) => db(server, 'SELECT * FROM daily_boards WHERE id=?', n)[0];
const job = (server, game) => db(server, 'SELECT * FROM judge_jobs WHERE id=?', game)[0];
const evidence = (server, game) => path.join(server.data, 'runs', `${game}.jsonl`);
const setting = (server, name, value) => {
  const file = path.join(server.data, name);
  if (value == null) fs.rmSync(file, { force: true });
  else { fs.writeFileSync(`${file}.tmp`, String(value), { mode: 0o600 }); fs.renameSync(`${file}.tmp`, file); }
};
const waitRow = (s, game, predicate, label, timeout = TIMEOUT) => R.until(() => {
  const r = row(s, game); return r && predicate(r) && r;
}, label, timeout);
const versionOf = exe => execFileSync(exe, ['--version'], { encoding: 'utf8', timeout: 5000 }).trim();

async function harness({ binary, worker, judges, tick, count, at, away, maxClock }) {
  for (const exe of [binary, worker, ...judges]) {
    assert(path.isAbsolute(exe), 'Supply absolute binary paths'); fs.accessSync(exe, fs.constants.X_OK);
  }
  const server = await localServer(binary, { tick }), registry = path.join(server.root, 'judges');
  const clients = new Set(), secrets = new Set();
  let workerChild, workerFailure, stopped = false;
  const install = exe => {
    const v = versionOf(exe); assert(/^[a-z0-9]+$/i.test(v), 'Bad judge version');
    const dest = path.join(registry, v, 'judge');
    fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
    fs.copyFileSync(exe, dest); fs.chmodSync(dest, 0o700);
    return v;
  };
  const h = {
    server, clients, secrets, registry, install, at,
    clock(now) { h.at = now; setting(server, 'clock', now); },
    admin: (...args) => execFileSync(binary, ['admin', server.data, ...args.map(String)], { encoding: 'utf8', timeout: 10000 }),
    async restart() { await server.kill(); await server.start(); },
    startWorker() {
      assert(!workerChild, 'Worker already started'); stopped = false; workerFailure = null;
      const log = fs.openSync(path.join(server.root, 'daily-worker.log'), 'a', 0o600);
      try { workerChild = spawn(worker, [server.data, registry], { stdio: ['ignore', log, log] }); }
      finally { fs.closeSync(log); }
      workerChild.once('error', error => { workerFailure = error; });
      workerChild.once('exit', (code, signal) => { if (!stopped) workerFailure = new Error(`Worker exited: ${code ?? signal}`); });
    },
    workerHealthy() { if (workerFailure) throw workerFailure; },
    async stopWorker() {
      if (!workerChild) return;
      stopped = true;
      const p = workerChild; workerChild = null;
      if (p.pid && p.exitCode == null && p.signalCode == null) {
        const exit = new Promise(resolve => p.once('exit', resolve)); p.kill('SIGTERM'); await exit;
      }
    },
    async close() {
      for (const c of clients) c.close();
      try { await h.stopWorker(); } finally { await server.close(); }
    }
  };
  try {
    h.versions = judges.map(install);
    assert.equal(h.versions[0], Match.VERSION, 'Current judge must agree with JS rules');
    h.clock(at ?? EPOCH * DAY + 12 * 3600);
    setting(server, 'away', away); setting(server, 'max-clock', maxClock);
    await server.start();
    h.accounts = R.seedAccounts(server, count, secrets);
    return h;
  } catch (error) { await h.close(); throw error; }
}

function client(h, identity, { keep = {}, capture, tamperEnd, suppressEnd = false } = {}) {
  const c = { identity, keep, net: null, frames: new Map(), counts: new Map(), game: null, match: null, final: null, capture };
  c.close = () => { Q.stop(c.net); h.clients.delete(c); };
  c.net = new Net(h.server.url, { get: () => keep.seat && JSON.parse(keep.seat), set: value => { keep.seat = value && JSON.stringify(value); } }, {
    begin(m) {
      c.match = m; m.fast = true;
      const send = m.out.end;
      m.out.end = (hash, won) => {
        c.final = { k: 'end', h: hash, win: won };
        if (!suppressEnd) {
          if (tamperEnd) c.net.say({ k: 'end', h: 'forgedfinal', win: won === 0 ? 1 : 0, score: 999999 });
          else send(hash, won);
        }
      };
    }
  }, identity);
  const take = c.net.take.bind(c.net);
  c.net.take = m => {
    c.capture?.(m);
    if (m.k === 'room' && m.mode === 'daily') { c.game = m.game; c.room = m.id; }
    if (['daily', 'account', 'checking', 'no', 'deleted', 'linked', 'credentials', 't', 'now'].includes(m.k)) c.frames.set(m.k, m);
    c.counts.set(m.k, (c.counts.get(m.k) || 0) + 1);
    take(m);
  };
  h.clients.add(c);
  return c;
}
const ready = c => c.net.live && c.match?.S;
const auth = async c => {
  await c.net.auth(c.identity);
  await R.until(() => c.net.authenticated, `Auth failed: ${c.frames.get('no')?.why || 'no reply'}`);
  return c;
};
async function summary(h, identity, n = 0, inspect) {
  const c = client(h, identity, { capture: inspect });
  try {
    c.net.daily(n);
    return await R.until(() => c.frames.get('daily'), 'No daily summary');
  } finally { c.close(); }
}
const send = (c, msg) => assert(c.net.say(msg), `Could not send ${msg.k}`);
function action(c, k, v = Match.VERSION, n) {
  c.net.dailyAction = { k, v, ...(n ? { n } : {}) }; c.net.activate(); c.net.flush();
}
async function start(h, identity, n, options = {}, v = Match.VERSION) {
  const c = client(h, identity, options); action(c, 'dailyStart', v, n);
  await R.until(() => ready(c) || c.frames.has('no'), 'Daily start did not open a match');
  assert(ready(c), `Daily start rejected: ${c.frames.get('no')?.why || 'missing room'}`);
  assert.equal(c.net.card.mode, 'daily'); assert.equal(c.net.card.you, 0); assert.equal(c.net.card.n, n);
  assert.match(c.game || '', GAME); assert.deepEqual(c.match.start.seats.map(s => s.on), [true, false, false, false]);
  assert.equal(c.match.S.waves, 15); return c;
}
async function resume(h, old, options = {}, v = Match.VERSION) {
  if (!options.takeover) old.close();
  const c = client(h, options.identity || old.identity, options);
  if (options.keep) assert(c.net.resume(), 'Saved daily seat rejected by Net');
  else action(c, 'dailyResume', v);
  await R.until(() => ready(c) || c.frames.has('no'), 'Daily resume did not reach match');
  assert(ready(c), `Daily resume rejected: ${c.frames.get('no')?.why || 'missing room'}`);
  assert.equal(c.game, old.game, 'Resume started another run');
  if (options.takeover) {
    const kicked = await R.until(() => old.frames.get('no'), 'Daily device handoff did not evict previous tab');
    assert.equal(kicked.why, 'elsewhere'); old.close();
  }
  return c;
}
function step(c, after) {
  const m = c.match;
  if (!ready(c) || c.frames.has('checking') || c.frames.has('no')) return;
  const limit = performance.now() + 10;
  while (m.behind > 0 && m.S.phase !== 'over' && performance.now() < limit) { m.step(); after?.(m.S); }
}
async function advance(clients, done, play, timeout = TIMEOUT) {
  await R.until(() => {
    for (const c of clients) {
      assert(!c.frames.has('no'), `Seat lost: ${c.frames.get('no')?.why}`);
      if (done(c)) continue;
      assert(!c.frames.has('checking'), `Server ended run before browser reached target: tick ${c.match.S.tick}, clock ${c.match.safe}, wave ${c.match.S.wave}`);
      step(c, c.trace); play?.(c);
    }
    return clients.every(done);
  }, 'Daily clients did not reach target state', timeout);
}
const leave = c => { assert(ready(c)); c.net.finishDaily(); };
const checked = (h, c, timeout) => waitRow(h.server, c.game, r => {
  h.workerHealthy(); assert.notEqual(r.state, 'failed', `Replay failed: ${job(h.server, c.game)?.error}`);
  return r.state === 'checked';
}, `Run not checked: ${c.game}`, timeout);

function verify(h, c, v = Match.VERSION) {
  const saved = row(h.server, c.game), raw = fs.readFileSync(evidence(h.server, c.game), 'utf8');
  const lines = raw.trimEnd().split('\n').map(JSON.parse);
  assert.equal(saved.state, 'checked'); assert.equal(lines[0].v, v); assert.equal(lines[0].game, saved.game);
  assert.deepEqual(lines[1].seats.map(s => s.name), ['', '', '', ''], 'Daily log exposes names');
  assert.deepEqual(lines[1].seats.map(s => s.on), [true, false, false, false]);
  const allowed = { meta: ['k', 'v', 'game'], start: ['k', 't', 'n', 'seed', 'waves', 'seats'], cmd: ['k', 't', 'n', 'p', 's'], t: ['k', 't'], fp: ['k', 'p', 'w', 'h', 'win'], end: ['k', 'p', 'w', 'h', 'win'], result: ['k', 't', 'status', 'reason', 'winner'] };
  for (const line of lines) {
    assert(allowed[line.k] && Object.keys(line).every(key => allowed[line.k].includes(key)), `Unexpected daily log fields or record kind ${line.k}`);
    if (line.k === 'start') assert(line.seats.every(s => Object.keys(s).every(key => ['name', 'on', 'people', 'here'].includes(key))));
    if (line.k === 'cmd') assert.equal(line.p, 0);
  }
  assert(lines.filter(r => r.k === 't').length <= 1, 'Checked log retained intermediate clocks');
  assert(lines.filter(r => r.k === 'end').length <= 1, 'Checked log retained stale terminal reports');
  // Historical fixture restamps the version without changing gameplay rules.
  const result = replay(v === Match.VERSION ? raw : raw.replace(JSON.stringify(v), JSON.stringify(Match.VERSION)));
  const s = result.simulation, finished = s.ended, won = finished && s.winner === 0, [own, rival] = s.lamps;
  let lamps = '', before = 2000;
  for (let n = 1; n <= Sim.CFG.QUICK; n++) {
    const core = s.waveLamps[n + 1]?.[0] ?? (s.wave === n && ['battle', 'over'].includes(s.phase) ? own : null);
    lamps += core == null ? '0' : core < before ? '1' : '2'; if (core != null) before = core;
  }
  const expect = { won, sudden: s.sudden, finished, completed: s.completed, own, rival };
  const score = Daily.parts(expect).reduce((sum, [, n]) => sum + n, 0);
  assert.deepEqual({ ...expect, score, lamps, leaks: s.players[0].leaks, mismatch: result.seats[0].end === 'wrong' }, {
    won: Boolean(saved.won), sudden: Boolean(saved.sudden), finished: Boolean(saved.finished), completed: saved.completed,
    own: saved.own, rival: saved.rival, score: saved.score, lamps: saved.lamps, leaks: saved.leaks, mismatch: Boolean(saved.mismatch)
  }, `Daily JS replay disagrees for ${saved.game}`);
  return { saved, result, lines };
}

module.exports = { DAY, EPOCH, PEOPLE, Match, Sim, TIMEOUT, R, Q, harness, db, row, board, job, evidence, setting, waitRow, client, ready, auth, summary, send, action, start, resume, step, advance, leave, checked, verify };
