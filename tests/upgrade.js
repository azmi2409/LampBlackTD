// Node 24/Linux. Build the unmodified online-stage-2 server separately, then pass both binary paths.
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { localServer } = require('./local-server.js'), Q = require('./queue.js'), Net = require('../js/net.js');
async function main() {
  const [old, current] = process.argv.slice(2);
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'lampblack-upgrade-'));
  const executable = path.join(root, 'server');
  fs.copyFileSync(old, executable);
  const server = await localServer(executable, { root, tick: 50 });
  const clients = [], seats = [null, null], accounts = [], errors = [];
  const read = sql => {
    const db = new DatabaseSync(path.join(server.data, 'lampblack.db'), { readOnly: true });
    try { return db.prepare(sql).all(); } finally { db.close(); }
  };
  const until = async test => {
    const deadline = Date.now() + 15000;
    while (!test()) { assert.deepEqual(errors, []); assert(Date.now() < deadline, 'Upgrade timed out'); await Q.wait(25); }
  };
  function open(i, resume) {
    const client = new Net(server.url, { get: () => seats[i], set: v => { seats[i] = v; } }, {
      no: why => errors.push(why), end: kind => { client.result = kind; }
    }, accounts[i]);
    clients[i] = client;
    if (resume) assert(client.resume()); else client.queue(i ? 'kiln' : 'glass');
  }
  try {
    await server.start();
    for (const name of ['Mica', 'Onyx']) accounts.push(await Q.request(server.url, 'register', name));
    for (const i of [0, 1]) open(i, false);
    await until(() => clients.every(c => c.match));
    for (const c of clients) c.say({ k: 'end', h: 'old', win: 0 });
    await until(() => clients.every(c => c.result === 'done'));
    clients.forEach(Q.stop);
    for (const i of [0, 1]) open(i, false);
    await until(() => clients.every(c => c.match));
    const seed = clients[0].match.start.seed;
    clients[0].say({ k: 'cmd', s: '{"k":"mill"}' });
    await until(() => clients.every(c => c.match.lines === 2));
    await server.kill(); clients.forEach(Q.stop);
    const history = read('SELECT * FROM matches'); assert.equal(history.length, 1);
    const checksums = read('SELECT * FROM schema_migrations ORDER BY version'); assert.equal(checksums.length, 3);
    const directory = path.join(server.data, 'ranked'); fs.mkdirSync(directory, { mode: 0o700 });
    const expired = path.join(directory, '1000-old.jsonl'); fs.writeFileSync(expired, '');
    fs.copyFileSync(current, executable);
    await server.start();
    assert(!fs.existsSync(expired));
    for (const i of [0, 1]) open(i, true);
    await until(() => clients.every(c => c.live && c.match && c.match.lines === 2));
    for (const c of clients) {
      assert.equal(c.match.start.seed, seed); assert.equal(c.card.mode, 'queue');
      assert.equal(JSON.parse(c.match.queue[0].s).k, 'mill'); c.say({ k: 'end', h: 'new', win: 1 });
    }
    await until(() => clients.every(c => c.result === 'done'));
    assert.deepEqual(read('SELECT * FROM schema_migrations WHERE version<=3 ORDER BY version'), checksums);
    assert.deepEqual(read('SELECT * FROM matches ORDER BY rowid').slice(0, 1), history);
    assert.equal(read('SELECT * FROM matches').length, 2);
    assert.equal(read('SELECT * FROM ratings').length, 0);
    assert.equal(read('SELECT * FROM match_players WHERE left_at IS NOT NULL').length, 0);
    console.log('Stage 2 migration: old checksums, accounts, result and running match preserved; neither rated, expired log removed');
  } finally { clients.forEach(Q.stop); await server.close(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
