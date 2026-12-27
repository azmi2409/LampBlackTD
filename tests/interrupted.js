// Node 24/Linux. Hold SQLite's writer lock across a real save, kill before commit, then check replay.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite'), { once } = require('node:events');
const { localServer } = require('./local-server.js'), Q = require('./queue.js'), Net = require('../js/net.js');

async function main() {
  const server = await localServer(process.argv[2]), secrets = new Set(), wires = [];
  const file = path.join(server.data, 'lampblack.db');
  const open = () => new WebSocket(server.url);
  const send = (ws, m) => { const text = JSON.stringify(m); wires.push(text); ws.send(text); };
  async function expect(ws, kind) {
    const [e] = await once(ws, 'message', { signal: AbortSignal.timeout(5000) });
    const m = JSON.parse(e.data); assert.equal(m.k, kind);
    if (m.key) { secrets.add(m.key); delete m.key; }
    wires.push(JSON.stringify(m)); return m;
  }
  async function interrupt(action) {
    const db = new DatabaseSync(file);
    try {
      db.exec('BEGIN IMMEDIATE');
      await action();
      await server.kill();
    } finally { db.close(); }
    server.scan(secrets); Q.scanWires(wires, secrets); wires.length = 0;
    await server.start();
  }
  try {
    await server.start();
    const account = await Q.request(server.url, 'register', 'AshGuest', secrets, wires);
    let lastRoom = 0;
    for (let i = 0; i < 50; i++) {
      // Authentication writes last_seen. A following ping cannot be processed until the writer unblocks.
      const client = Q.watch(new Net(server.url, null, {}, account), secrets, wires);
      const sent = new Promise(resolve => { const say = client.say.bind(client); client.say = m => { const ok = say(m); if (ok && m.k === 'auth') resolve(); return ok; }; });
      await interrupt(async () => {
        client.auth(account); await sent; await Q.wait(40);
        assert(!client.authenticated, 'Account write acknowledged while locked'); Q.stop(client);
      });
      assert.equal((await Q.request(server.url, 'auth', account, secrets, wires)).id, account.id);
      await Q.wait(Math.max(0, lastRoom + 2100 - Date.now())); lastRoom = Date.now();
      const a = open(); await expect(a, 'challenge');
      send(a, { k: 'new', name: 'Ash', v: 'test', people: 'due' });
      const room = (await expect(a, 'room')).id;
      const b = open(); await expect(b, 'challenge');
      send(b, { k: 'join', room, name: 'Bea', v: 'test', people: 'night' }); await expect(b, 'room');
      const log = path.join(server.data, room + '.log');
      send(a, { k: 'go' });
      const until = Date.now() + 4000;
      while (!fs.existsSync(log)) { assert(Date.now() < until, 'Missing match log'); await Q.wait(5); }
      await interrupt(async () => {
        for (const ws of [a, b]) send(ws, { k: 'end', h: 'same', win: i % 2 });
        while (!fs.readFileSync(log, 'utf8').includes('\nresult:')) { assert(Date.now() < until, 'Missing terminal row'); await Q.wait(5); }
      });
      assert(!fs.existsSync(log), 'Committed log still pending');
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
        assert.equal(db.prepare('SELECT count(*) n FROM matches').get().n, i + 1);
        assert.equal(db.prepare('SELECT count(*) n FROM match_players').get().n, 4 * (i + 1));
        assert.equal(db.prepare('SELECT winner FROM matches ORDER BY rowid DESC LIMIT 1').get().winner, i % 2);
      } finally { db.close(); }
    }
    console.log('100 SIGKILLs with writer locked: 50 account updates, 50 results replayed once, 200 seats, integrity ok');
  } finally { await server.close(); }
}
if (process.argv[2] === '--help') {
  console.log('node tests/interrupted.js /absolute/Linux/lampblack\nnode tests/interrupted.js --ranked /absolute/Linux/lampblack [cycles=50]\nNode 24/Linux, temporary DB. Ranked: SIGKILL saves with SQLite writer locked; check confirmations and replay once.');
} else {
  (process.argv[2] === '--ranked' ? require('./ranked-interrupted.js')(process.argv[3], process.argv[4]) : main())
    .catch(e => { console.error(e.message); process.exitCode = 1; });
}
