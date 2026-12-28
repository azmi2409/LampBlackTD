'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs');
const { randomBytes, sign } = require('node:crypto'), { DatabaseSync } = require('node:sqlite');
const { DAY, EPOCH, PEOPLE, Match, R, Q, TIMEOUT, harness, db, row, job, board, evidence, setting, waitRow, client, ready, auth, summary, send, action, start, resume, advance, leave, checked, verify } = require('./daily-helpers.js');
const { drive } = require('./daily-load.js');

function compareSetup(a, b) {
  assert.equal(a.match.start.seed, b.match.start.seed);
  const setup = c => ({
    people: c.match.S.players.map(p => [p.people, p.ai]),
    offers: c.match.S.offers, elements: c.match.S.elements
  });
  assert.deepEqual(setup(a), setup(b));
  assert.deepEqual(setup(a).people.map(([, ai]) => ai), [null, 'normal', 'normal', 'normal']);
  assert(setup(a).offers[5].length === 3 && setup(a).offers[10].length === 3 && setup(a).offers[15].length === 3);
}
function captureRobots(c) {
  const waves = new Map(), seen = new Set(); let prev;
  c.trace = S => {
    if (S.phase === 'battle' && !S.sudden) {
      if (prev !== 'battle') waves.set(S.wave, { order: S.queue.filter(r => r.from == null).map(r => [r.lane, r.type]), landing: [[], [], [], []] });
      for (const robot of S.units) if (!robot.f && robot.from === -1 && !seen.has(robot.id)) {
        seen.add(robot.id);
        // Ignore the chosen boss-wave element: the choices, not the chosen one, are fixed.
        waves.get(S.wave).landing[robot.lane].push([robot.type, robot.px, robot.py, S.offers[S.wave] ? null : robot.element]);
      }
    }
    prev = S.phase;
  };
  return waves;
}
const final = c => !!c.final;
const stored = (h, c) => waitRow(h.server, c.game, r => r.state !== 'active', 'Missing terminal daily row');
const finish = async (h, c) => { leave(c); await checked(h, c); return verify(h, c); };

function signinToken(key, sub) {
  const iat = Math.floor(Date.now() / 1000), encode = json => Buffer.from(JSON.stringify(json)).toString('base64url');
  const input = `${encode({ alg: 'EdDSA' })}.${encode({ iss: 'https://auth.lampblack.web.id', aud: 'lampblack-game', sub, iat, exp: iat + 60, jti: randomBytes(16).toString('hex') })}`;
  return `${input}.${sign(null, Buffer.from(input), key).toString('base64url')}`;
}
async function exchange(h, account, command, expect, token) {
  const c = client(h, account);
  if (token) h.secrets.add(token);
  try {
    if (command === 'delete') c.net.deleteAccount(); else c.net.signIn(token, command === 'link');
    await R.until(() => c.frames.get(expect) || c.frames.get('no'), `No ${command} response`);
    assert(c.frames.has(expect), `${command} failed: ${c.frames.get('no')?.why}`);
    const reply = c.frames.get(expect);
    if (expect === 'credentials') h.secrets.add(reply.key);
    return reply;
  } finally { c.close(); }
}

async function accountsAndProof(args, key) {
  const h = await harness({ ...args, tick: 2, count: 6 });
  try {
    const [a, b, crash, deleted, banned, witness] = h.accounts;
    const today = await summary(h);
    assert.equal(today.now, h.at); assert.equal(today.day, EPOCH); assert.equal(today.people, PEOPLE[EPOCH % 4]);
    assert.deepEqual(today.top, []); assert.equal(today.me, null); assert.equal(today.played, 0);
    const unauth = client(h); unauth.net.activate();
    await R.until(() => unauth.net.ws?.readyState === 1, 'No unauthenticated socket');
    send(unauth, { k: 'dailyStart', v: Match.VERSION, n: today.board });
    await R.until(() => unauth.frames.has('no'), 'Anonymous daily start not rejected');
    assert.equal(unauth.frames.get('no').why, 'invalid'); unauth.close();

    const tabs = await Promise.all(Array.from({ length: 50 }, () => auth(client(h, a))));
    // All challenges resolved before any start frame is sent.
    for (const c of tabs) send(c, { k: 'dailyStart', v: Match.VERSION, n: today.board });
    await R.until(() => tabs.every(c => ready(c) || c.frames.has('no') || c.frames.has('daily')), 'Start race did not resolve');
    const won = tabs.filter(ready); assert.equal(won.length, 1, 'Multiple tabs started the same daily');
    assert.deepEqual(db(h.server, 'SELECT game FROM daily_runs WHERE board=? AND player=?', today.board, a.id), [{ game: won[0].game }]);
    for (const c of tabs) if (c !== won[0]) c.close();
    let first = won[0];
    const second = await start(h, b, today.board); compareSetup(first, second);
    const lead = first.match.S.tick, marker = 'must-not-enter-daily-log';
    send(first, { k: 'cmd', s: JSON.stringify({ k: 'build', type: 'gun', c: 2, r: 5, private: marker }) });
    await advance([first], c => c.match.S.tick > lead + 20 && c.match.S.players[0].stats.built === 1);
    send(first, { k: 'end', win: 0, h: 'forgeearly', score: 999999 });
    await R.until(() => first.frames.has('checking'), 'Missing early end acknowledgment');
    assert.equal((await stored(h, first)).state, 'pending');
    assert.equal((await summary(h, a)).me.state, 'pending');
    h.startWorker();
    await waitRow(h.server, first.game, r => r.state === 'active', 'Early result ended run instead of resuming it');
    assert.equal((await summary(h, a)).me.place, 0);
    first = await resume(h, first);
    const ar = captureRobots(first), br = captureRobots(second);
    await advance([first, second], c => c.match.S.wave >= 5 || final(c), c => drive(c, { style: c.identity.id, strong: true }));
    const common = [...ar.keys()].filter(n => ar.has(n) && br.has(n) && n < 5);
    assert(common.length >= 3, 'Need multiple completed shared waves for robot comparison');
    for (const w of common) {
      assert(ar.get(w).landing.every(a => a.length > 0));
      assert.deepEqual(ar.get(w), br.get(w), `Daily robot stream diverged in wave ${w}`);
    }
    const fighters = c => c.match.S.units.filter(u => u.f && u.lane === 0).map(u => [u.type, u.c, u.r0]);
    assert.notDeepEqual(fighters(first), fighters(second), 'Distinct test strategies built identical roofs');
    if (!final(first)) leave(first);
    await checked(h, first);
    const guest = await summary(h, a), guestArchive = verify(h, first);
    assert(!guest.me.eligible && guest.me.place > 0, 'Guest missing hypothetical place');
    assert(!guest.top.some(r => r.name === a.name), 'Guest leaked onto public board');
    assert(guestArchive.lines.some(r => r.k === 'cmd' && JSON.parse(r.s).type === 'gun'), 'Normalized legal command did not reach log');
    assert(!JSON.stringify(guestArchive.lines).includes(marker), 'Untrusted move fields reached archive');
    assert(!JSON.stringify(guestArchive.lines).includes('forgeearly'), 'Early report persisted as a final result');
    await exchange(h, a, 'link', 'linked', signinToken(key, 'guestLinksAfterRun'));
    const linked = await summary(h, a);
    assert(linked.me.eligible && linked.me.place > 0 && linked.top.some(r => r.name === a.name), 'Same-day link did not promote checked guest result');
    assert.equal(linked.me.score, guest.me.score);
    await exchange(h, b, 'link', 'linked', signinToken(key, 'dailySecondDevice'));
    const device = await exchange(h, null, 'signin', 'credentials', signinToken(key, 'dailySecondDevice'));
    assert.equal(device.id, b.id); assert(device.key !== b.key, 'Second device did not get separate key');
    // Linking is refused from the socket holding a seat, not a separate authenticated tab.
    const continued = await resume(h, second, { identity: device, tamperEnd: true, takeover: true });
    await advance([continued], final, c => drive(c, { style: 1, strong: true }));
    await checked(h, continued);
    const adjudicated = verify(h, continued);
    assert(adjudicated.saved.mismatch, 'Final mismatch was not recorded');
    assert.deepEqual(adjudicated.result.simulation.final, { h: continued.final.h, win: continued.final.win });
    assert((await summary(h, b)).me.mismatch, 'Final mismatch not visible to player');

    await exchange(h, deleted, 'link', 'linked', signinToken(key, 'dailyDeletedActive'));
    const deleting = await start(h, deleted, today.board);
    await exchange(h, deleted, 'delete', 'deleted');
    await stored(h, deleting); await checked(h, deleting); verify(h, deleting);
    assert(!(await summary(h)).top.some(r => r.name === deleted.name), 'Deleted account on board');
    await assert.rejects(Q.request(h.server.url, 'auth', deleted), /auth: invalid/);
    deleting.close();

    await exchange(h, banned, 'link', 'linked', signinToken(key, 'dailyBlockedPlayer'));
    const blockRun = await start(h, banned, today.board); await finish(h, blockRun); blockRun.close();
    assert((await summary(h)).top.some(r => r.name === banned.name));
    h.admin('block', banned.id);
    assert(!(await summary(h)).top.some(r => r.name === banned.name), 'Blocked player cached on board');
    await assert.rejects(Q.request(h.server.url, 'auth', banned), /auth: invalid|auth: blocked/);
    h.admin('daily-remove', first.game);
    const removed = await summary(h, a);
    assert(removed.me.removed && !removed.top.some(r => r.name === a.name), 'Admin removal did not invalidate cached board');
    assert.equal(removed.me.score, linked.me.score);

    const inMatch = await start(h, witness, today.board);
    const otherTab = await auth(client(h, witness));
    send(otherTab, { k: 'queue', v: Match.VERSION, people: 'kiln' });
    await R.until(() => otherTab.frames.has('no') || otherTab.counts.has('waiting'), 'No queue reply during daily');
    assert(!otherTab.counts.has('waiting'), 'Daily player could join an online queue concurrently');
    otherTab.close(); await finish(h, inMatch); inMatch.close();

    // Stop at the deterministic window after the DB commit, before any seat key/start was issued.
    await h.stopWorker();
    setting(h.server, 'crash-start', 1);
    const lost = client(h, crash); action(lost, 'dailyStart', Match.VERSION, today.board);
    const saved = await R.until(() => db(h.server, 'SELECT * FROM daily_runs WHERE player=?', crash.id)[0], 'Run not persisted before interrupted start');
    assert.equal(saved.state, 'active'); assert.equal(saved.issued, 0); assert(!lost.counts.has('start'));
    await h.server.kill(); setting(h.server, 'crash-start', null); await h.server.start();
    const restored = await resume(h, { ...lost, game: saved.game });
    assert.equal(restored.room, saved.room); assert.equal(restored.net.card.n, today.board);
    h.startWorker(); await finish(h, restored); restored.close();
    assert.equal(db(h.server, 'SELECT count(*) n FROM daily_runs')[0].n, h.accounts.length);
    h.server.scan(h.secrets);
  } finally { await h.close(); }
}

const candidates = (h, day) => db(h.server, `SELECT c.seed,c.ordinal,b.opened,j.id,j.state,j.ready,j.answer
  FROM daily_candidates c JOIN daily_boards b ON b.id=c.board JOIN judge_jobs j ON j.id=c.job WHERE b.day=? ORDER BY c.ordinal`, day);
const bumpForCandidates = async (h, day, picks) => {
  const draftAt = (day - 1) * DAY + 23 * 3600;
  for (let i = 0; i < 7; i++) {
    h.clock(draftAt + i);
    await summary(h);
    if (picks && candidates(h, day).every(r => r.ready || r.state !== 'queued') && candidates(h, day).length === 5) break;
    await Q.wait(1100);
  }
  return R.until(() => { const rows = candidates(h, day); return rows.length === 5 && rows; }, 'Missing next-day seed candidates');
};
function hidden(m, hiddenSeeds) {
  if (m == null || typeof m !== 'object') return;
  for (const [k, v] of Object.entries(m)) {
    assert(!/seed/i.test(k), 'Daily seed field leaked before start');
    if (typeof v === 'number') assert(!hiddenSeeds.includes(v), 'Daily seed value leaked before start');
    else if (v && typeof v === 'object') hidden(v, hiddenSeeds);
  }
}

async function calendar(args) {
  const day = EPOCH + 2, h = await harness({ ...args, tick: 2, count: 4, at: day * DAY + 12 * 3600 });
  try {
    const [a, b, c, d] = h.accounts, today = await summary(h);
    assert.equal(today.day, day); assert.equal(today.played, 0);
    const run = await start(h, a, today.board);
    // No worker for tonight's trials; today's run stays active over 00:00 UTC.
    const draft = await bumpForCandidates(h, day + 1, false);
    const seeds = draft.map(r => r.seed); assert.equal(new Set(seeds).size, 5); assert(draft.every(r => !r.opened));
    await summary(h, b, 0, m => hidden(m, [board(h.server, today.board).seed, ...seeds]));
    hidden(await h.server.ok(), seeds);
    h.clock((day + 1) * DAY);
    // The dispatch and a clock change can cross; query each time on a new socket.
    const after = await waitBoard(h, day + 1, b);
    assert.notEqual(after.board, today.board); assert.equal(after.people, PEOPLE[(day + 1) % 4]);
    assert(after.boards.some(r => r.board === today.board));
    assert(!((await summary(h, b, today.board)).final), 'Prior day final while active match remained');
    const fallback = board(h.server, after.board);
    assert.equal(fallback.seed, draft[0].seed); assert.equal(fallback.benchmark, null);
    const duplicate = await auth(client(h, a)); action(duplicate, 'dailyStart', Match.VERSION, after.board);
    await R.until(() => duplicate.frames.has('no') || ready(duplicate), 'Cross-midnight start did not resolve');
    assert(!ready(duplicate)); duplicate.close();
    const begun = await start(h, b, after.board);
    assert.equal(begun.match.start.seed, draft[0].seed);
    leave(run); await stored(h, run);
    assert.equal((await summary(h, a, today.board)).me.state, 'pending');
    assert(!((await summary(h, a, today.board)).final), 'Pending run finalized its board');
    leave(begun); await stored(h, begun);
    h.startWorker();
    await checked(h, run); await checked(h, begun);
    assert.equal(verify(h, run).saved.board, today.board); assert.equal(verify(h, begun).saved.board, after.board);
    assert((await summary(h, a, today.board)).final);
    assert.equal((await summary(h, b)).me.benchmark, null, 'Late judge changed an already opened fallback board');
    run.close(); begun.close();

    // First finish with worker running but exact rules executable missing: three
    // real worker failures, then restore and retry through normal admin CLI.
    await h.stopWorker();
    const judge = args.judges[0], exe = `${h.registry}/${Match.VERSION}/judge`;
    fs.unlinkSync(exe); h.startWorker();
    const failed = await start(h, c, after.board); leave(failed); await stored(h, failed);
    for (let attempt = 1; attempt <= 3; attempt++) {
      await R.until(() => { const j = job(h.server, failed.game); return j?.attempts === attempt && j.state !== 'running' && j.error === 'missing-judge'; }, `No missing-judge error for attempt ${attempt}`);
      if (attempt < 3) h.clock(h.at + 2);
    }
    await waitRow(h.server, failed.game, r => r.state === 'failed', 'Run missing failed status');
    const no = await summary(h, c);
    assert.equal(no.me.place, 0); assert.equal(no.me.state, 'failed');
    h.install(judge); h.admin('retry', failed.game);
    await checked(h, failed); verify(h, failed);
    assert((await summary(h, c)).me.place > 0, 'Recovered judge did not restore placement');
    const snapshot = row(h.server, failed.game);
    assert.throws(() => h.admin('retry', failed.game), /Expected failed job/);
    await h.restart(); assert.deepEqual(row(h.server, failed.game), snapshot, 'Repeated judge/startup changed saved result');
    assert.equal(job(h.server, failed.game).state, 'done'); failed.close();

    const future = day + 3;
    await bumpForCandidates(h, day + 2, true);
    h.clock((day + 2) * DAY + 3600);
    const empty = await waitBoard(h, day + 2);
    assert.deepEqual(empty.top, []); assert.equal(empty.played, 0);
    await bumpForCandidates(h, future, true);
    const trials = await R.until(() => {
      h.workerHealthy(); const all = candidates(h, future);
      assert(all.every(r => r.state !== 'failed'), 'Seed judge failed before deadline');
      return all.length === 5 && all.every(r => r.state === 'done') && all;
    }, 'Five seed decisions not ready', TIMEOUT);
    const pick = trials.map(r => {
      const s = JSON.parse(r.answer).simulation, won = s.ended && s.winner === 0;
      const score = won ? 3500 - s.lamps[1] + s.lamps[0] : s.ended && s.sudden ? 3500 - s.lamps[1] : s.completed * 100;
      return { seed: r.seed, score };
    }).sort((l, r) => Math.abs(l.score - 3500) - Math.abs(r.score - 3500))[0];
    h.clock(future * DAY);
    const picked = await waitBoard(h, future), oldEmpty = await summary(h, null, empty.board);
    assert.equal(oldEmpty.final, true); assert.equal(oldEmpty.played, 0);
    assert.deepEqual(picked.boards.map(r => r.day), [future, future - 1]);
    assert.equal(board(h.server, picked.board).seed, pick.seed); assert.equal(board(h.server, picked.board).benchmark, pick.score);
    const outcome = await start(h, d, picked.board);
    assert.equal((await summary(h, d)).me.benchmark, null, 'Benchmark visible before finished');
    await advance([outcome], final, c => drive(c));
    await checked(h, outcome);
    assert(verify(h, outcome).saved.finished);
    assert.equal((await summary(h, d)).me.benchmark, pick.score);
    const anon = client(h); anon.net.activate(); await R.until(() => anon.net.ws?.readyState === 1, 'No shared-card socket');
    send(anon, { k: 'cardOpen' }); anon.close();
    await R.until(() => db(h.server, 'SELECT opens FROM card_opens WHERE day=?', future)[0]?.opens === 1, 'Share open was not counted');
    const [disclaimer, header, ...counts] = h.admin('counts').trim().split('\n');
    assert.match(disclaimer, /Private rooms, tutorials and spectators are not counted/i);
    assert.equal(counts.length, 30);
    const todayCounts = Object.fromEntries(header.split('\t').map((key, i) => [key, counts[0].split('\t')[i]]));
    assert.deepEqual([todayCounts.daily_started, todayCounts.daily_finished, todayCounts.daily_on_board, todayCounts.card_opens], ['1', '1', '0', '1']);
    h.clock((future + 31) * DAY); await h.restart();
    assert(!fs.existsSync(evidence(h.server, run.game)), 'Old daily log not pruned');
    assert(!fs.existsSync(evidence(h.server, outcome.game)), 'Daily log older than 30 days not pruned');
    assert.equal(row(h.server, outcome.game).state, 'checked', 'Pruning removed daily score');
  } finally { await h.close(); }
}

async function waitBoard(h, day, account, version = Match.VERSION) {
  const deadline = Date.now() + 8000;
  for (;;) {
    const p = await summary(h, account); if (p.day === day && p.v === version) return p;
    assert(Date.now() < deadline, `Missing daily board for ${day}, ${version}`); await Q.wait(25);
  }
}

async function upgradesAndAway(args) {
  const awayMS = 5000, h = await harness({ ...args, tick: 2, count: 2, away: awayMS });
  try {
    const [a, b] = h.accounts, historical = h.versions[1];
    assert(historical && historical !== Match.VERSION, 'Supply distinct restamped historical judge with identical gameplay');
    setting(h.server, 'version', historical); await h.restart(); h.startWorker();
    const old = await waitBoard(h, EPOCH, a, historical), going = await start(h, a, old.board, {}, historical);
    await advance([going], c => c.match.S.tick >= 60, c => drive(c));
    const before = await summary(h, a);
    assert.equal(before.active.v, historical);
    await h.restart();
    const continuing = await resume(h, going, {}, historical);
    assert.equal((await summary(h, a)).board, old.board, 'Unchanged rules replaced daily board on restart');
    setting(h.server, 'version', Match.VERSION); await h.restart();
    const cur = await waitBoard(h, EPOCH, a);
    assert.notEqual(cur.board, old.board); assert.equal(cur.played, 0); assert.deepEqual(cur.top, []);
    assert(cur.boards.some(r => r.board === old.board && r.v === historical));
    assert.equal(cur.active.game, going.game); assert.equal(cur.active.v, historical);
    assert.notEqual(board(h.server, cur.board).seed, board(h.server, old.board).seed);
    const wrong = await auth(client(h, a)); action(wrong, 'dailyResume');
    assert.equal((await R.until(() => wrong.frames.get('no'), 'Wrong-version resume not rejected')).why, 'version'); wrong.close();
    const upgraded = await resume(h, continuing, {}, historical);
    await advance([upgraded], final, c => drive(c, { strong: true }));
    await checked(h, upgraded);
    assert.equal(verify(h, upgraded, historical).saved.board, old.board);
    assert.equal(job(h.server, upgraded.game).rules_version, historical);
    assert((await summary(h, a, old.board)).final, 'Superseded board missing final flag');
    assert.equal((await summary(h, a, old.board)).me.game, going.game);
    const newRun = await start(h, a, cur.board);
    assert.notEqual(newRun.game, going.game); assert.equal((await finish(h, newRun)).saved.board, cur.board);
    newRun.close(); upgraded.close();

    let away = await start(h, b, cur.board);
    await advance([away], c => c.match.S.tick > 65, c => drive(c, { readyUp: false }));
    const tick = away.frames.get('t').t;
    away.close(); await Q.wait(1000);
    away = await resume(h, away);
    assert(away.frames.get('now').t <= tick + 80, 'Disconnected daily clock advanced');
    await advance([away], c => c.match.S.tick > tick + 100);
    away.close(); await Q.wait(1150);
    await h.server.kill();
    // Longer than the whole test budget. Time while server down must not count.
    await Q.wait(awayMS + 100); await h.server.start();
    assert.equal(row(h.server, away.game).state, 'active');
    away = await resume(h, away);
    await advance([away], c => c.match.S.tick >= 160);
    away.close(); const lastDrop = Date.now();
    await waitRow(h.server, away.game, r => r.state !== 'active', 'Cumulative disconnect limit did not expire', awayMS + 3000);
    assert(Date.now() - lastDrop < awayMS - 450, 'Restart reset cumulative disconnect budget');
    await checked(h, away); const { result, saved } = verify(h, away);
    assert.equal(saved.finished, 0); assert(result.simulation.tick < 1000, 'Timeout advanced unattended run');
    const replay = client(h, b); action(replay, 'dailyResume');
    assert.equal((await R.until(() => replay.frames.get('no'), 'Expired run still resumable')).why, 'gone'); replay.close();
  } finally { await h.close(); }
}

async function nearSuddenDeath(args) {
  const h = await harness({ ...args, tick: 5, count: 1 });
  try {
    const p = await summary(h), conn = new DatabaseSync(R.dbFile(h.server));
    // Fixed ordinary Quick seed with scripted roof reaching wave 15; no run
    // state, judge reply or authoritative clock ever supplied by this fixture.
    try { conn.exec('PRAGMA busy_timeout=1000'); conn.prepare("UPDATE daily_boards SET seed=99,people='kiln' WHERE id=?").run(p.board); }
    finally { conn.close(); }
    h.startWorker();
    const c = await start(h, h.accounts[0], p.board);
    c.trace = S => {
      if (!c.left && S.wave === 15 && !S.sudden && S.phase === 'battle' && !S.queue.length && S.units.filter(u => !u.f).length === 1) {
        c.left = true; leave(c);
      }
    };
    await advance([c], q => q.left || final(q), q => { if (!q.left) drive(q, { strong: true }); });
    assert(c.left && !final(c), 'Fixture did not reach last robot before sudden death');
    await checked(h, c);
    const { saved } = verify(h, c);
    assert.equal(saved.finished, 0);
    assert(saved.completed >= 14 && saved.score === 100 * saved.completed, 'Leaving before sudden death gained lamp points');
  } finally { await h.close(); }
}

async function boundaries(args) {
  const h = await harness({ ...args, tick: 2, count: 1, maxClock: 300 });
  try {
    h.startWorker(); const p = await summary(h), a = await start(h, h.accounts[0], p.board);
    await R.until(() => a.frames.get('checking'), 'Match-time cap did not close occupied run');
    await checked(h, a);
    const r = verify(h, a); assert.equal(r.result.recorded.t, 300); assert.equal(r.saved.finished, 0);
  } finally { await h.close(); }
}

async function cases(args, key) {
  await accountsAndProof(args, key);
  await calendar(args);
  await upgradesAndAway(args);
  await boundaries(args);
  await nearSuddenDeath(args);
  console.log('Daily integration: account race, same setup, replay authority, devices, crash, calendar, judge outage, updates, and time limits passed');
}
module.exports = { cases };
