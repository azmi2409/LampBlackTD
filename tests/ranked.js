// Node 24/Linux, disposable server only. See tests/online.js --help.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs');
const Q = require('./queue.js'), R = require('./ranked-helpers.js'), Net = require('../js/net.js');
const { localServer } = require('./local-server.js');
const replay = require('./replay.js');

async function leaderboard(server, account, done, secrets, wires) {
  let net;
  try {
    const m = await new Promise((resolve, reject) => {
      net = Q.watch(new Net(server.url, null, { leaderboard: resolve, no: why => reject(new Error(`Leaderboard rejected: ${why}`)) }, account), secrets, wires);
      net.leaderboard();
      const signal = AbortSignal.timeout(8000);
      signal.addEventListener('abort', () => reject(new Error('Leaderboard reply timed out')), { once: true });
    });
    assert.deepEqual(m, { k: 'leaderboard', top: [], me: { place: 0, name: account.name, mmr: done.after, played: done.played } });
  } finally { Q.stop(net); }
}

async function stress(server, total, wide, secrets, wires) {
  // Wait for the first pass so reused identities stay in one real rating band.
  // No pair has faced off more than once before the second pass.
  const repeat = Math.min(wide, Math.floor(total / 5)), first = total - repeat;
  const accounts = R.seedAccounts(server, 4 * first, secrets), byID = new Map(accounts.map(a => [a.id, a]));
  const run = (count, accounts) => Q.runQueue({ url: server.url, count, wide, accounts, secrets, wires, mode: 'ranked', rotate: true,
    play: R.play, moveEvery: 40, timeout: 180000 });
  const primary = await run(first, accounts), results = primary.results;
  for (const r of results) for (const [id, change] of R.expectedChanges([...r.done].map(([id, m]) => [m.seat, id]), r.winner)) {
    const { before, after, reason, played } = r.done.get(id);
    assert.deepEqual({ before, after, reason, played }, change, 'First 2v2 differs from reference MMR');
  }
  const totals = { ...primary.stats, uniqueAccounts: accounts.length, reusedAccounts: 4 * repeat };
  if (repeat) {
    const bands = new Map();
    for (const r of results) for (const [id, done] of r.done) {
      if (!bands.has(done.after)) bands.set(done.after, []);
      bands.get(done.after).push(byID.get(id));
    }
    const band = [...bands.values()].reduce((a, b) => a.length > b.length ? a : b);
    assert(band.length >= 4 * repeat, 'Not enough accounts in same second-pass rating band');
    const followup = await run(repeat, band.slice(0, 4 * repeat));
    for (const key of Object.keys(primary.stats)) totals[key] += followup.stats[key];
    results.push(...followup.results);
  }
  const exact = results.map(r => {
    const seats = [...r.done].map(([id, m]) => [m.seat, id]), ids = new Map(seats);
    return { game: r.game, room: r.room, winner: r.winner, seats, changes: r.done, checkArchive: rows => {
      assert.equal(rows.at(-1).winner, r.winner);
      for (const k of ['flare', 'dare']) assert(rows.some(m => m.k === 'cmd' && JSON.parse(m.s).k === k), `Ranked archive has no ${k}`);
      const seen = new Set();
      for (const m of rows) {
        if (m.k !== 'fp' && m.k !== 'end') continue;
        const key = m.k === 'end' ? 'end' : `wave:${m.w}`;
        assert(r.checks.get(key)?.has(ids.get(m.p)), 'Unexpected report in ranked archive');
        assert.equal(m.h, r.checks.get(key).get(ids.get(m.p)), 'Archived hash differs from exact client fingerprint');
        if (m.k === 'end') assert.equal(m.win, r.winner);
        seen.add(`${m.p}/${key}`);
      }
      assert.equal(seen.size, 4 * r.checks.size, 'Ranked archive missing fingerprints');
    } };
  });
  assert.equal(results.length, total);
  R.reconcile(server, exact);
  const [id, done] = results.at(-1).done.entries().next().value;
  await leaderboard(server, byID.get(id), done, secrets, wires);
  Q.scanWires(wires, secrets); server.scan(secrets);
  return { ...totals, ratingChanges: results.reduce((n, r) => n + r.done.size, 0) };
}

async function terminal(group, clients, kind, why, timeout = 65000) {
  await R.until(() => {
    for (const q of clients) assert.equal(q.failure, undefined);
    return clients.every(q => q.terminal.length);
  }, `No ranked ${kind}: ${why}`, timeout);
  for (const q of clients) {
    assert.equal(q.terminal.length, 1);
    const m = q.terminal[0]; assert.equal(m.k, kind);
    if (m.match !== undefined || kind === 'disputed') assert.equal(m.match, group.game);
    if (why) assert.equal(m.reason, why);
  }
}

async function changedClients(server, secrets, wires) {
  const cases = ['early', 'winner', 'fingerprint', 'silent', 'losing leaver', 'winning leaver'];
  const accounts = R.seedAccounts(server, 4 * cases.length, secrets), groups = [];
  const launch = async (which, i) => {
    const group = await R.openRanked(server, accounts.slice(4 * i, 4 * (i + 1)), secrets, wires);
    groups.push(group);
    return group;
  };
  async function scenario(which, g) {
    const { clients, room, game, seats } = g;
    const result = { room, game, seats };
    let reports, silent, dispute = 'mismatch';
    if (which === 'early') {
      const forged = { k: 'end', h: 'EarlyFraud', win: 0 };
      assert(clients[0].net.say(forged)); reports = [[0, forged]];
      assert(clients.every(q => q.net.match.S.wave === 1 && q.net.match.S.phase === 'build'));
      const rival = clients[2];
      assert(rival.net.send({ k: 'build', type: 'gun', c: 2, r: 2 }).ok, 'Rival still playing after forged end');
      await R.until(() => {
        const m = rival.net.match;
        while (m.behind > 0 && m.S.phase !== 'over' && !m.S.players[m.seat].stats.built) m.step();
        assert(m.S.players[m.seat].stats.built || m.S.phase !== 'over', 'Match ended before the honest build arrived');
        return m.S.players[m.seat].stats.built;
      }, 'Early end stopped the honest rival from playing');
      dispute = 'missing';
    } else if (which === 'fingerprint') {
      const [q, honest] = clients;
      q.holdPrints = true;
      await R.until(() => {
        for (const p of clients) {
          const m = p.net.match;
          while (m.behind > 0 && m.S.phase !== 'over' && !p.prints.size) m.step();
          assert(p.prints.size || m.S.phase !== 'over', 'Match ended without a wave fingerprint');
          if (m.S.phase === 'build' && !p.prints.size && !m.S.players[m.seat].ready && m.pending.length === 0) assert(p.net.send({ k: 'ready' }).ok);
        }
        return q.prints.size && honest.prints.size;
      }, 'No honest fingerprint to contradict', 15000);
      const [w, h] = honest.prints.entries().next().value; assert.equal(q.prints.get(w), h);
      const honestReport = { k: 'fp', w, h }, forged = { k: 'fp', w, h: `${h}bad` };
      assert(q.net.say(forged)); reports = [[honest.net.card.you, honestReport], [0, forged]];
    } else {
      const win = await R.finishLocally(g);
      if (which.endsWith('leaver')) {
        assert([0, 1].includes(win), 'Scripted match must have decisive winner for leaver test');
        const leaver = clients[2 * (which === 'winning leaver' ? win : 1 - win)], seat = leaver.net.card.you;
        const survivors = clients.filter(q => q !== leaver), left = new Set([seat]), changes = R.expectedChanges(seats, win, left);
        assert(leaver.net.say({ k: 'out' }));
        await R.until(() => survivors.every(q => q.net.here[seat] === false), 'Explicit leaver not removed');
        for (const q of survivors) assert(q.net.say(q.final));
        await terminal(g, survivors, 'done');
        for (const q of survivors) R.assertDone(q, win, changes.get(q.account.id), game);
        return { ...result, winner: win, left, changes };
      }
      const attacker = clients[win === 0 ? 2 : 0];
      if (which === 'silent') {
        silent = attacker; dispute = 'missing'; reports = [];
        for (const q of clients) if (q !== silent) {
          assert(q.net.say(q.final)); reports.push([q.net.card.you, q.final]);
        }
      } else {
        const honest = clients.find(q => q !== attacker);
        assert(honest.net.say(honest.final));
        await R.until(() => fs.readFileSync(R.journal(server, room), 'utf8').includes('"k":"end"'), 'Honest final report not received');
        const forged = { ...attacker.final, win: attacker.net.card.you >> 1 };
        assert(attacker.net.say(forged)); reports = [[honest.net.card.you, honest.final], [attacker.net.card.you, forged]];
      }
    }
    await terminal(g, clients, 'disputed', dispute);
    return { ...result, dispute, checkArchive: rows => {
      assert.equal(rows.at(-1).reason, dispute);
      for (const [p, report] of reports) assert(rows.some(m => m.k === report.k && m.p === p && m.h === report.h && (report.k === 'end' ? m.win === report.win : m.w === report.w)), 'Archive lost disputed report');
      const evidence = records => replay(records.map(m => JSON.stringify(m)).join('\n') + '\n');
      if (which === 'early') {
        // At receipt there is no final simulation evidence. Fast test ticks can
        // carry the archived timeline to a genuine finish before the wall-clock timeout.
        const reportAt = rows.findIndex(m => m.k === 'end');
        const out = evidence(rows.slice(0, reportAt + 1));
        assert.equal(out.evidence, 'incomplete'); assert.equal(out.seats[0].end, 'unverified');
      } else {
        const out = evidence(rows);
        assert.equal(out.recorded.status, 'disputed');
        if (which === 'fingerprint') {
          assert.deepEqual(out.seats[0].waves.wrong, [reports[1][1].w]);
          assert.deepEqual(out.seats[reports[0][0]].waves.wrong, []);
        } else {
          assert.equal(out.evidence, 'simulation');
          const p = silent ? silent.net.card.you : reports[1][0];
          assert.equal(out.seats[p].end, silent ? 'missing' : 'wrong');
          assert.equal(out.seats[reports[0][0]].end, 'ok');
        }
      }
    } };
  }
  const tasks = [];
  try {
    // Form each quartet in sequence, then overlap play and the two real deadline waits.
    for (const [i, which] of cases.entries()) {
      const group = await launch(which, i);
      tasks.push(scenario(which, group).then(value => ({ value }), error => ({ error })).finally(group.stop));
    }
    const outcomes = await Promise.all(tasks);
    const results = outcomes.map(({ value, error }) => { if (error) throw error; return value; });
    R.reconcile(server, results);
    Q.scanWires(wires, secrets); server.scan(secrets);
    return { disputes: results.filter(r => r.dispute).length, verifiedLeavers: results.filter(r => r.left).length };
  } finally { for (const g of groups) g.stop(); }
}

async function ranked(binary, count = 200, wide = 12, tick = 2, faults = false) {
  assert.equal(process.platform, 'linux', 'Run Linux server binary and harness together on Linux');
  const server = await localServer(binary, { tick }), secrets = new Set(), wires = [];
  try {
    await server.start();
    const result = faults ? await changedClients(server, secrets, wires) : await stress(server, Q.positive(count, 'matches'), Q.positive(wide, 'at once'), secrets, wires);
    console.log(JSON.stringify(result));
  } finally { await server.close(); }
}

module.exports = ranked;
