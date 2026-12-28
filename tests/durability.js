// Node 24 on Linux: node tests/durability.js /absolute/path/to/lampblack [cycles=50] [tick_ms=5]
// Example from host: docker cp tests CONTAINER:/work/tests; docker cp js CONTAINER:/work/js; docker exec CONTAINER node /work/tests/durability.js /server/lampblack 50 5
// Isolated private /tmp data, local loopback only. At least 50 acknowledged account creations and 50 confirmed real-Net queue results,
// each immediately followed by SIGKILL + restart; reuse registered accounts. No registration limiter reset bypass: >=6500ms between registrations.
// No server needed until invoked with binary argv. Does not build/install anything. Temporary DB/logs/credentials removed on success/failure.
'use strict';
const assert = require('node:assert/strict'), path = require('node:path');
const Q = require('./queue.js'), { localServer } = require('./local-server.js'), Match = require('../js/match.js');
async function main() {
  if (process.argv[2] === '--help') { console.log('node tests/durability.js /absolute/Linux/lampblack [cycles=50, minimum 50] [tick_ms=5]\nRun on Node 24/Linux. Isolated /tmp DB. 50+ account ACK/SIGKILL/restart/auth cycles, recovery rotation, 50+ real queue done/SIGKILL/restart/SQL checks. Registration paced across restarts; accounts reused for matches. DB/WAL/logs/WS scanned for plaintext credentials. No secrets printed.'); return; }
  assert.equal(process.platform, 'linux', 'Run Linux server binary and this harness together on Linux');
  const cycles = Q.positive(process.argv[3] || 50, 'cycles'); assert(cycles >= 50, 'Durability stress requires at least 50 cycles');
  const server = await localServer(process.argv[2], { tick: process.argv[4] || 5 });
  const { DatabaseSync } = require('node:sqlite'), secrets = new Set(), wires = [], accounts = [], confirmed = [];
  let nextRegistration = 0, kills = 0;
  const dbRead = check => { const db = new DatabaseSync(path.join(server.data, 'lampblack.db'), { readOnly: true }); try { check(db); } finally { db.close(); } };
  const checkAccounts = () => dbRead(db => {
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok', 'SQLite integrity after SIGKILL');
    for (const account of accounts) {
      const row = db.prepare('SELECT id,name,blocked,deleted_at,devices.key_hash,recovery_hash FROM players JOIN devices ON player_id=id WHERE id=?').get(account.id);
      assert(row, 'Acknowledged account missing after crash'); assert.equal(row.name, account.name); assert.equal(row.blocked, 0); assert.equal(row.deleted_at, null);
      assert(row.key_hash && row.recovery_hash, 'Credential verifiers missing after crash');
    }
  });
  const checkResults = () => dbRead(db => {
    assert.equal(db.prepare("SELECT count(*) AS n FROM matches WHERE mode='queue' AND status='done'").get().n, confirmed.length, 'Exact durable result count');
    for (const result of confirmed) {
      const rows = db.prepare("SELECT * FROM matches WHERE room=? AND mode='queue' AND status='done'").all(result.room);
      assert.equal(rows.length, 1, 'Confirmed room must persist exactly one result'); const row = rows[0];
      assert.equal(row.winner, result.winner, 'Persisted winner differs from all clients'); assert.equal(row.rules_version, Match.VERSION);
      assert(row.waves > 0 && row.started_at > 0 && row.ended_at >= row.started_at, 'Result metadata must persist');
      const people = db.prepare('SELECT * FROM match_players WHERE match_id=? ORDER BY seat').all(row.id);
      assert.equal(people.length, 4); assert.deepEqual(people.map(p => p.seat), [0, 1, 2, 3]);
      assert.deepEqual(people.map(p => p.player_id).sort((a, b) => a - b), [...result.players].sort((a, b) => a - b));
      for (const p of people) { assert.equal(p.side, p.seat >> 1); assert.equal(p.is_bot, 0); assert(['kiln', 'glass', 'night', 'due'].includes(p.people)); }
    }
  });
  const crash = async () => { await server.kill(); kills++; server.scan(secrets); Q.scanWires(wires, secrets); wires.length = 0; await server.start(); checkAccounts(); checkResults(); };
  try {
    await server.start();
    for (let i = 0; i < cycles; i++) {
      await Q.wait(Math.max(0, nextRegistration - Date.now())); nextRegistration = Date.now() + 6500;
      const credentials = await Q.request(server.url, 'register', `D${process.pid.toString(36)}${i.toString(36)}`, secrets, wires);
      secrets.add(credentials.key); secrets.add(credentials.recovery);
      const account = { id: credentials.id, name: credentials.name, key: credentials.key, recovery: credentials.recovery }; accounts.push(account);
      await crash(); const authenticated = await Q.request(server.url, 'auth', account, secrets, wires);
      assert.equal(authenticated.id, account.id); assert.equal(authenticated.name, account.name);
    }
    // Recovery rotation is another acknowledged write: kill before using newly issued seed.
    const recovered = await Q.request(server.url, 'recover', accounts[0].recovery, secrets, wires);
    assert.equal(recovered.id, accounts[0].id); assert(recovered.key !== accounts[0].key, 'Recovery must rotate signing seed');
    const oldKey = accounts[0].key, oldRecovery = accounts[0].recovery; accounts[0] = { id: recovered.id, name: recovered.name, key: recovered.key, recovery: recovered.recovery };
    await crash(); assert.equal((await Q.request(server.url, 'auth', accounts[0], secrets, wires)).id, accounts[0].id);
    await assert.rejects(Q.request(server.url, 'auth', { id: accounts[0].id, key: oldKey }, secrets, wires), /invalid/, 'Recovery must revoke old seed');
    await assert.rejects(Q.request(server.url, 'recover', oldRecovery, secrets, wires), /invalid/, 'Recovery must revoke old recovery code');
    for (let i = 0; i < cycles; i++) {
      const { stats, results } = await Q.runQueue({ url: server.url, count: 1, wide: 1, seed: i + 1, accounts: accounts.slice(0, 4), secrets, wires, inspect: () => server.scan(secrets) });
      assert.equal(stats.finished, 1); confirmed.push(...results); await crash();
      for (const account of accounts.slice(0, 4)) assert.equal((await Q.request(server.url, 'auth', account, secrets, wires)).id, account.id);
      // Room limiter is not reset as a load tactic: keep normal 30 rooms/min spacing even across SIGKILL.
      if (i + 1 < cycles) await Q.wait(2200);
    }
    for (const account of accounts) assert.equal((await Q.request(server.url, 'auth', account, secrets, wires)).id, account.id);
    await server.kill(); server.scan(secrets); Q.scanWires(wires, secrets); checkAccounts(); checkResults();
    console.log(JSON.stringify({ accounts: accounts.length, confirmedResults: confirmed.length, sigkills: kills, recoveryRotation: true, plaintextScans: 'DB/WAL/logs/non-issuance WS clean' }));
  } finally { await server.close(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
