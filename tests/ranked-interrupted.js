// Node 24/Linux: node tests/interrupted.js --ranked /absolute/Linux/lampblack [cycles=50]
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { localServer } = require('./local-server.js'), Q = require('./queue.js'), R = require('./ranked-helpers.js'), Net = require('../js/net.js');

async function confirmReplay(server, profiles, record, secrets, wires) {
  const peers = profiles.map(({ account, seat }) => {
    const q = { account, terminal: [] };
    q.net = Q.watch(new Net(server.url, { get: () => seat, set() {} }, {
      no: why => { q.failure = why; }, end: (_, m) => { q.terminal.push(m); }
    }, account), secrets, wires);
    return q;
  });
  try {
    for (const q of peers) assert(q.net.resume(), 'No retained seat for ranked replay');
    await R.until(() => {
      for (const q of peers) assert.equal(q.failure, undefined);
      return peers.every(q => q.terminal.length);
    }, 'Replayed ranked confirmation not returned to saved clients');
    for (const q of peers) R.assertDone(q, record.winner, record.changes.get(q.account.id), record.game);
  } finally { for (const q of peers) Q.stop(q.net); }
}

module.exports = async function interruptedRanked(binary, cycles = 50) {
  assert.equal(process.platform, 'linux', 'Run Linux server binary and harness together on Linux');
  cycles = Q.positive(cycles, 'cycles'); assert(cycles >= 50, 'Require at least 50 ranked save interruptions');
  const server = await localServer(binary), secrets = new Set(), wires = [], saved = [];
  try {
    await server.start();
    const accounts = R.seedAccounts(server, 4 * (cycles + 1), secrets);
    let replay, baseline;
    for (let i = 0; i <= cycles; i++) {
      const g = await R.openRanked(server, accounts.slice(4 * i, 4 * (i + 1)), secrets, wires);
      try {
        // Confirm one full honest match, and interrupt another after its final reports.
        // Early forfeits exercise the same ranked transaction for the remaining kills.
        const forfeit = i > 1, reason = forfeit ? 'forfeit' : 'normal';
        const winner = forfeit ? i % 2 : await R.finishLocally(g);
        const losers = forfeit ? g.clients.filter(q => (q.net.card.you >> 1) !== winner) : [];
        const present = g.clients.filter(q => !losers.includes(q));
        const profiles = present.map(q => ({ account: q.account, seat: structuredClone(q.net.seat) }));
        const left = new Set(losers.map(q => q.net.card.you)), changes = R.expectedChanges(g.seats, winner, left, forfeit);
        const journal = R.journal(server, g.room);
        const final = g.clients.map(q => q.final);
        const record = { game: g.game, room: g.room, winner, seats: g.seats, left, changes, checkArchive: rows => {
          assert.equal(rows.at(-1).reason, reason); assert.equal(rows.at(-1).winner, winner);
          assert.deepEqual(rows.filter(m => m.k === 'left').map(m => m.p).sort(), [...left].sort());
          if (!forfeit) for (const [p, report] of final.entries()) {
            assert(rows.some(m => m.k === 'end' && m.p === p && m.h === report.h && m.win === winner), 'Recovered log missing final report');
          }
        } };
        const submit = () => {
          for (const q of forfeit ? losers : present) assert(q.net.say(forfeit ? { k: 'out' } : q.final), 'Could not submit ranked terminal action');
        };
        if (i === 0) {
          submit();
          await R.until(() => present.every(q => q.terminal.length), 'Baseline match was not confirmed');
          for (const q of present) R.assertDone(q, winner, changes.get(q.account.id), g.game);
          saved.push(record); R.reconcile(server, saved); baseline = { profiles, record };
          Q.scanWires(wires, secrets); wires.length = 0;
          continue;
        }
        const lock = new DatabaseSync(R.dbFile(server));
        let raw;
        try {
          lock.exec('BEGIN IMMEDIATE');
          submit();
          // Complete terminal intent on disk plus a held writer means save is precommit.
          raw = await R.until(() => {
            const text = fs.readFileSync(journal, 'utf8');
            return /\nresult:\{[^\n]+\}\n$/.test(text) && text;
          }, 'No complete ranked terminal journal under writer lock', 3000);
          const pending = JSON.parse(raw.trimEnd().split('\n').at(-1).slice('result:'.length));
          assert.equal(pending.id, g.game); assert.equal(pending.status, 'done'); assert.equal(pending.reason, reason);
          assert.equal(lock.prepare('SELECT count(*) AS n FROM matches WHERE id=?').get(g.game).n, 0);
          assert.equal(lock.prepare('SELECT count(*) AS n FROM rating_changes WHERE match_id=?').get(g.game).n, 0);
          assert(g.clients.every(q => q.terminal.length === 0), 'Server confirmed while ranked result was locked');
          await server.kill();
          assert(g.clients.every(q => q.terminal.length === 0), 'Server confirmed uncommitted ranked result');
        } finally { lock.close(); }
        // Exercise both replay branches: current uncommitted file and genuine prior
        // journal left after commit (the postcommit/pre-retire crash window).
        g.stop();
        const duplicate = path.join(server.data, 'terminal-retry.log');
        if (replay) fs.writeFileSync(duplicate, replay, { flag: 'wx', mode: 0o600 });
        await server.start();
        assert(!fs.existsSync(journal), 'Replayed ranked journal still live');
        assert(!fs.existsSync(duplicate), 'Duplicate ranked journal still live');
        replay = raw;
        saved.push(record); R.reconcile(server, saved);
        await confirmReplay(server, profiles, record, secrets, wires);
        if (i === cycles) await confirmReplay(server, baseline.profiles, baseline.record, secrets, wires);
      } finally { g.stop(); }
      Q.scanWires(wires, secrets); wires.length = 0;
    }
    server.scan(secrets);
    console.log(JSON.stringify({ rankedSaveKills: cycles, confirmedBeforeKills: 1, recoveredResults: cycles, duplicateReplays: cycles - 1, ratingChanges: 4 * saved.length }));
  } finally { await server.close(); }
};
