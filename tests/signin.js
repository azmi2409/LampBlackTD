// Node 24 + Blood 0.0.23. Only disposable keys, databases and loopback sockets.
// node tests/signin.js /absolute/path/to/stage3
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHmac, generateKeyPairSync, randomBytes, sign } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { localServer } = require('./local-server.js'), Q = require('./queue.js'), Net = require('../js/net.js');

const pair = () => generateKeyPairSync('ed25519'), primary = pair(), second = pair(), worker = pair();
const raw = key => key.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
const base64 = data => Buffer.from(JSON.stringify(data)).toString('base64url');
const secrets = new Set();
function token(sub, changes = {}, key = primary, alg = 'EdDSA') {
  const iat = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://auth.lampblack.web.id', aud: 'lampblack-game', sub, iat, exp: iat + 60, jti: randomBytes(16).toString('hex'), ...changes };
  const data = `${base64({ alg })}.${base64(claims)}`;
  const signature = alg === 'none' ? Buffer.alloc(0) : alg === 'HS256' ? createHmac('sha256', raw(key)).update(data).digest() :
    sign(alg === 'RS256' ? 'sha256' : null, Buffer.from(data), key.privateKey);
  const value = `${data}.${signature.toString('base64url')}`;
  secrets.add(value); return value;
}
function build(root) {
  const src = path.resolve(__dirname, '../server'), cwd = path.join(root, 'src');
  fs.mkdirSync(cwd);
  for (const name of fs.readdirSync(src)) if (/\.blood$|^package.lock$/.test(name)) fs.copyFileSync(path.join(src, name), path.join(cwd, name));
  const settings = path.join(cwd, 'signin_settings.blood');
  let text = fs.readFileSync(settings, 'utf8');
  for (const [name, key] of Object.entries({ JWT_PIN_1: primary, JWT_PIN_2: second, CLEANUP_PIN: worker })) {
    text = text.replace(new RegExp(`const ${name}: str = "[^"]*"`), `const ${name}: str = "${raw(key).toString('hex')}"`);
  }
  fs.writeFileSync(settings, text);
  const binary = path.join(root, 'lampblack');
  for (const args of [['pkg', 'fetch'], ['build', '-o', binary]]) execFileSync('blood', args, { cwd, stdio: 'inherit' });
  return binary;
}

async function exchange(server, run, identity) {
  let net, timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Account reply timed out')), 10000);
      net = new Net(server.url, null, { no: why => resolve(why), credentials: resolve, linked: () => resolve('linked'), deleted: () => resolve('deleted') }, identity);
      run(net);
    });
  } finally { clearTimeout(timer); Q.stop(net); }
}
async function purge(server, key, ack) {
  const ws = new WebSocket(server.url);
  let subject, timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Cleanup timed out')), 5000);
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.k === 'challenge') {
          const k = subject ? 'ack' : 'cleanup';
          const data = `lampblack:${k}:${m.nonce}` + (subject ? ':' + subject : '');
          ws.send(JSON.stringify({ k, subject, publicKey: raw(key).toString('hex'), proof: sign(null, Buffer.from(data), key.privateKey).toString('hex') }));
        } else if (m.k === 'purge') {
          subject = m.subject; if (!ack || !subject) resolve(subject);
        } else if (m.k === 'acked') resolve(subject);
        else if (m.k === 'no') resolve(m.why);
      };
    });
  } finally { clearTimeout(timer); ws.close(); }
}

async function main() {
  const old = await localServer(process.argv[2]);
  let server;
  try {
    const binary = build(old.root);
    await old.start();
    const guest = await Q.request(old.url, 'register', 'Cinder', secrets), other = await Q.request(old.url, 'register', 'Ash', secrets);
    await old.kill();
    const snapshot = path.join(old.data, 'lampblack.db'), db = new DatabaseSync(snapshot);
    try {
      assert.equal(db.prepare('SELECT max(version) v FROM schema_migrations').get().v, 5);
      db.prepare('INSERT INTO ratings VALUES(?,31,6,12,1520)').run(guest.id);
      db.exec("INSERT INTO matches VALUES('test','ABCDE','old','ranked',15,0,'done',1,2)");
      db.prepare("INSERT INTO match_players VALUES('test',0,0,?,'kiln',0,NULL)").run(guest.id);
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } finally { db.close(); }
    server = await localServer(binary);
    const file = path.join(server.data, 'lampblack.db');
    fs.copyFileSync(snapshot, file);
    const read = sql => {
      const db = new DatabaseSync(file, { readOnly: true });
      try { return db.prepare(sql).get(); } finally { db.close(); }
    };
    const restart = async () => { await server.kill(); await server.start(); };
    const login = value => exchange(server, net => net.signIn(value));
    const link = (who, value) => exchange(server, net => net.signIn(value, true), who);
    const check = async who => assert.equal((await Q.request(server.url, 'auth', who)).id, who.id);
    await server.start();
    await check(guest); await check(other);
    assert.equal(read('SELECT max(version) v FROM schema_migrations').v, 6);
    assert.equal(read('SELECT count(*) n FROM devices').n, 2);
    assert.equal(read('SELECT count(key_hash) n FROM players').n, 0);
    const valid = token('Alpha');
    const [h, , s] = valid.split('.');
    const altered = `${h}.${token('Beta').split('.')[1]}.${s}`;
    const bad = [token('Alpha', { iat: 10, exp: 70 }), altered, token('Alpha', { iss: 'https://other.invalid' }),
      token('Alpha', { aud: 'other' }), token('Alpha', {}, pair()), token('Alpha', {}, primary, 'none'), token('Alpha', {}, primary, 'HS256'),
      token('Alpha', {}, generateKeyPairSync('rsa', { modulusLength: 2048 }), 'RS256'), token('Alpha', { iss: undefined }), token('Alpha', { exp: undefined })];
    for (let i = 0; i < bad.length; i++) {
      if (i === 5) { assert.equal(await login(valid), 'limited'); await restart(); }
      assert.equal(await login(bad[i]), 'signin', `Rejected token case ${i}`);
    }
    await restart();
    assert.equal(await link(guest, valid), 'linked');
    assert.equal(await link(guest, token('Beta', {}, second)), 'linked');
    assert.equal(await link(other, token('Alpha')), 'conflict');
    assert.equal(await link({ ...guest, key: other.key }, token('Gamma')), 'invalid');
    await restart();
    assert.equal(await login(valid), 'signin', 'Replay after restart');
    const another = await login(token('Beta'));
    assert.equal(another.id, guest.id); assert.equal(another.name, guest.name); assert(another.key !== guest.key && !another.recovery);
    secrets.add(another.key); await check(guest); await check(another);
    assert.equal(read('SELECT mmr FROM ratings').mmr, 1520);
    assert.equal(read('SELECT name FROM match_history').name, guest.name);
    const created = await exchange(server, net => {
      net.on.choose = () => net.register('Cinder');
      const no = net.on.no; net.on.no = why => why === 'taken' ? net.register('Quartz') : no(why);
      net.signIn(token('Gamma'));
    });
    assert.equal(created.name, 'Quartz'); assert(created.recovery && created.id !== guest.id);
    const recovered = await Q.request(server.url, 'recover', guest.recovery, secrets);
    await assert.rejects(check(guest), /auth: invalid/); await assert.rejects(check(another), /auth: invalid/);
    await check(recovered);
    assert.equal(await exchange(server, net => net.deleteAccount(), recovered), 'deleted');
    await restart();
    assert.equal(read('SELECT count(*) n FROM auth_links').n, 1);
    assert.equal(read(`SELECT count(*) n FROM devices WHERE player_id=${guest.id}`).n, 0);
    assert.equal(read('SELECT name FROM match_history').name, 'Deleted player');
    assert.equal(read('SELECT count(*) n FROM ratings').n, 0);
    assert.equal(await login(token('Alpha')), 'signin');
    assert.equal(await purge(server, primary, false), 'invalid');
    assert.equal(await purge(server, worker, false), 'Alpha');
    await restart();
    for (const subject of ['Alpha', 'Beta', '']) assert.equal(await purge(server, worker, true), subject);
    assert.equal(await login(token('Alpha')), 'signin');
    await check(other); await check(created);
    await server.kill(); server.scan(secrets);
    console.log('Sign-in: stage 3 copy, JWT validation, rate limit, replay, links, name retry, devices, recovery, deletion and retry passed');
  } finally { if (server) await server.close(); await old.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
