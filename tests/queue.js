// Shared real-Net queue driver. Node 24; local servers only. See tests/online.js --help.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs');
const Sim = require('../js/sim.js'), AI = require('../js/ai.js'), Net = require('../js/net.js');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const positive = (value, name) => { const n = Number(value); assert(Number.isSafeInteger(n) && n > 0, `${name} must be a positive integer`); return n; };
function localURL(value, protocols = ['ws:']) {
  const u = new URL(value);
  assert(protocols.includes(u.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) && !u.username && !u.password, 'Use a loopback local server, not an external target');
  return u.href;
}
function stop(net) {
  if (!net) return;
  net.gone = true; clearTimeout(net.timer); clearInterval(net.pulse);
  const ws = net.ws; net.ws = null; if (ws) ws.close();
}
// Credentials travel once on issuance. Neither they nor seat keys may return in requests or ordinary broadcasts.
function watch(net, secrets, wires) {
  const say = net.say.bind(net), take = net.take.bind(net), issued = new Set();
  net.say = m => { wires.push(JSON.stringify(m)); return say(m); };
  net.take = m => {
    const copy = { ...m };
    if (m.k === 'credentials') {
      assert(!issued.has('credentials') && !secrets.has(m.key) && !secrets.has(m.recovery), 'Repeated credential issuance');
      issued.add('credentials');
      for (const key of ['key', 'recovery']) if (m[key]) { secrets.add(m[key]); delete copy[key]; }
    }
    if (m.k === 'room' && m.key) {
      secrets.add(m.key);
      if (!issued.has(m.id) && !(net.seat && net.seat.room === m.id)) delete copy.key;
      issued.add(m.id);
    }
    wires.push(JSON.stringify(copy)); return take(m);
  };
  return net;
}
function variants(secret) {
  const out = new Set([secret, secret.toLowerCase(), secret.replace(/-/g, ''), secret.replace(/-/g, '').toLowerCase()]);
  if (/^[a-f0-9]{64}$/i.test(secret)) { const b = Buffer.from(secret, 'hex'); out.add(b); out.add(b.toString('base64')); }
  return out;
}
function scanBytes(bytes, secrets, label) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  for (const secret of secrets) for (const v of variants(secret)) assert(!b.includes(v), `Plaintext credential found in ${label} (value withheld)`);
}
function scanWires(wires, secrets) { scanBytes(wires.join('\n'), secrets, 'non-issuance WebSocket traffic'); }
async function request(url, action, credential, secrets = new Set(), wires = []) {
  let net, timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`${action} timed out`)), 20000);
      const finish = m => resolve(m);
      net = watch(new Net(url, null, { credentials: finish, account: finish, no: why => reject(new Error(`${action}: ${why}`)) }), secrets, wires);
      Promise.resolve(action === 'register' ? net.register(credential) : action === 'recover' ? net.recover(credential) : net.auth(credential)).catch(reject);
    });
  } finally { clearTimeout(timer); stop(net); }
}
async function accountsFor(url, size, filename, secrets, wires, pace = 6500) {
  let accounts = [];
  if (filename && fs.existsSync(filename)) {
    const st = fs.statSync(filename); assert((st.mode & 0o077) === 0, 'Account file must be private (chmod 600)');
    try { accounts = JSON.parse(fs.readFileSync(filename, 'utf8')); } catch (_) { throw new Error('Cannot parse private account file (contents withheld)'); }
    assert(Array.isArray(accounts), 'Account file must contain an array');
  }
  for (const a of accounts) { assert(Number.isSafeInteger(a.id) && /^[0-9a-f]{64}$/.test(a.key), 'Invalid saved account'); secrets.add(a.key); if (a.recovery) secrets.add(a.recovery); }
  for (let i = accounts.length; i < size; i++) {
    if (i > 0) await wait(pace);
    const name = `Q${process.pid.toString(36)}${Date.now().toString(36).slice(-5)}${i.toString(36)}`.slice(0, 13);
    const m = await request(url, 'register', name, secrets, wires); accounts.push({ id: m.id, name: m.name, key: m.key, recovery: m.recovery });
    if (filename) {
      const temp = `${filename}.${process.pid}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(accounts), { mode: 0o600, flag: 'wx' }); fs.renameSync(temp, filename);
    }
  }
  return accounts.slice(0, size);
}
function think(match, random) {
  const view = match.look(); if (view.phase === 'over' || view.players[0].ai) return null;
  if (view.phase === 'battle' && view.players[0].wait <= 0) { const a = Sim.aim(view, 0); if (a.score > 0) return { k: 'skill', x: Math.max(0, Math.min(90, Math.round((a.x + Sim.CFG.FLARE.edge) * 10))), y: Math.max(0, Math.min(210, Math.round(a.y * 10))) }; }
  const v = structuredClone(view); v.events = []; v.players[0].ai = 'normal'; v.rng ^= random(1e9);
  return AI.next(v, 0) || (v.phase === 'build' && !v.players[0].ready ? { k: 'ready' } : null);
}
async function runQueue({ url, count = 200, wide = 1, seed = 1, accounts, secrets = new Set(), wires = [], disruptions = true, timeout = 600000, inspect, mode = 'queue', rotate = false, play = think, moveEvery = 300 }) {
  localURL(url); count = positive(count, 'matches'); wide = positive(wide, 'at once');
  assert(accounts.length >= 4 * (rotate ? count : Math.min(wide, count)), 'Need four accounts per match in each batch');
  const ranked = mode === 'ranked';
  assert(wide <= 30, 'At most 30 concurrent rooms per local network');
  const stats = { requested: count, finished: 0, people: 0, comparisons: 0, moves: 0, drops: 0, reloads: 0 }, results = [], created = [];
  const rng = { rng: seed | 0 }, random = n => Math.floor(Sim.rnd(rng) * n);
  while (stats.finished < count) {
    const number = Math.min(wide, count - stats.finished), rooms = new Map(), crew = []; let interval, deadline, fail, inspected = false;
    const offset = rotate ? 4 * stats.finished : 0, selected = accounts.slice(offset, offset + 4 * number);
    const batchSecrets = ranked ? new Set(selected.map(a => a.key)) : secrets;
    if (!ranked) {
      while (created.length && created[0] <= Date.now() - 61000) created.shift();
      if (created.length + number > 30) {
        await wait(created[created.length + number - 31] + 61000 - Date.now());
        while (created.length && created[0] <= Date.now() - 61000) created.shift();
      }
      for (let i = 0; i < number; i++) created.push(Date.now());
    }
    try {
      await new Promise((resolve, reject) => {
        fail = reject;
        deadline = setTimeout(() => reject(new Error(`Queue batch timed out; confirmed ${stats.finished}/${count}`)), timeout);
        const see = (q, key, hash) => {
          const room = rooms.get(q.room); assert(room, 'Fingerprint arrived before room');
          let checks = room.checks.get(key); if (!checks) room.checks.set(key, checks = new Map());
          for (const old of checks.values()) assert.equal(hash, old, `Queue room ${q.room}, ${key}: fingerprints disagree`);
          if (!checks.has(q.account.id) && checks.size) stats.comparisons++;
          checks.set(q.account.id, hash);
        };
        const open = (q, resume = false) => {
          const on = {
            rating: rating => { q.rating = rating; },
            waiting: m => { if (ranked && m.mode !== mode) fail(new Error(`Wrong ranked waiting mode: ${m.mode}`)); },
            back: () => { if (q.dropped || q.reloaded) q.resumed = true; },
            card: card => { try {
              assert.equal(card.mode, mode, 'Wrong queue room mode'); q.room = card.id; q.seat = card.you;
              if (!rooms.has(card.id)) rooms.set(card.id, { id: card.id, game: card.game, checks: new Map(), players: new Set(), done: new Map(), winner: null });
              const room = rooms.get(card.id);
              if (ranked) { assert(card.game, 'Missing ranked game ID on room card'); assert.equal(card.game, room.game); }
              room.players.add(q.account.id);
            } catch (e) { fail(e); } },
            begin: m => { if (m.queueWatched) return; m.queueWatched = true;
              const print = m.out.print, end = m.out.end;
              m.out.print = (wave, hash) => { try { see(q, `wave:${wave}`, hash); print(wave, hash); } catch (e) { fail(e); } };
              m.out.end = (hash, winner) => { try {
                see(q, 'end', hash); const room = rooms.get(q.room);
                if (room.winner !== null) assert.equal(winner, room.winner, 'Absolute winners disagree');
                room.winner = winner; assert([-1, 0, 1].includes(winner), 'Missing absolute winner'); end(hash, winner);
              } catch (e) { fail(e); } };
            },
            no: why => fail(new Error(`Queue rejected: ${why}`)),
            end: (how, m) => { try {
              assert.equal(how, 'done', 'Queue must finish with done, not split/disputed');
              const room = rooms.get(q.room); assert(room?.checks.get('end')?.has(q.account.id), 'done without local result');
              assert(!room.done.has(q.account.id), 'Duplicate match confirmation');
              if (ranked) {
                assert.equal(m.win, room.winner, 'Ranked done winner differs from local winner');
                assert.equal(m.match, room.game, 'Ranked done has wrong game ID');
                assert(q.rating && !q.rating.paused && !q.rating.blocked, 'Missing active ranked rating on auth');
                assert.equal(m.before, q.rating.mmr, 'Ranked done before differs from auth rating');
                assert.equal(m.played, q.rating.played + 1, 'Ranked done played not incremented');
                assert.equal(m.delta, m.after - m.before, 'Ranked done delta differs from before/after');
                assert.equal(m.reason, 'normal');
                if (disruptions && (q.dropped || q.reloaded)) assert(q.resumed, 'Disrupted seat did not resume');
                room.done.set(q.account.id, { ...m, seat: q.seat });
              } else room.done.set(q.account.id, m);
              q.ended = true; stop(q.net);
              if (crew.length === number * 4 && crew.every(p => p.ended)) resolve();
            } catch (e) { fail(e); } }
          };
          q.net = watch(new Net(url, q.keep, on, q.account), batchSecrets, wires);
          if (resume) assert(q.net.resume(), 'Reload must restore saved queue seat'); else q.net.queue(Object.keys(Sim.PEOPLES)[q.i % 4], mode);
        };
        for (let i = 0; i < selected.length; i++) {
          const q = { i, account: selected[i], store: null, ended: false, nextMove: 0, dropped: false, reloaded: false, loading: false };
          q.keep = { get: () => q.store && JSON.parse(q.store), set: value => { q.store = value && JSON.stringify(value); } };
          crew.push(q); open(q);
        }
        interval = setInterval(() => { try {
          for (const q of crew) {
            const m = q.net && q.net.match; if (q.ended || q.loading || !m || !m.S || (ranked && !q.net.live)) continue;
            // Yield to socket callbacks during catch-up, even on a loaded test host.
            const until = performance.now() + 8;
            while (m.behind > 0 && m.S.phase !== 'over' && performance.now() < until) m.step();
            if (!q.net.live || m.S.phase === 'over') continue;
            if (Date.now() >= q.nextMove) { q.nextMove = Date.now() + moveEvery; const cmd = play(m, random); if (cmd && q.net.send(cmd).ok) stats.moves++; }
            if (disruptions && (ranked ? q.seat : q.i % 4) === 0 && !q.dropped && m.S.tick >= 20) { q.dropped = true; stats.drops++; q.net.ws.close(); }
            else if (disruptions && (ranked ? q.seat : q.i % 4) === 1 && !q.reloaded && (ranked ? q.net.seat?.match : m.S.tick >= 40)) {
              q.reloaded = true; q.loading = true; stats.reloads++; stop(q.net);
              q.reloadTimer = setTimeout(() => { if (!q.ended) { try { open(q, true); q.loading = false; } catch (e) { fail(e); } } }, 120);
            }
          }
          if (!inspected && inspect && crew.every(q => q.net.match && q.net.match.S && q.net.match.S.tick >= 20)) {
            inspected = true; inspect(); scanWires(wires, batchSecrets);
          }
        } catch (e) { fail(e); } }, 20);
      });
      assert.equal(rooms.size, number, 'Exact requested queue match count');
      const batch = [];
      for (const room of rooms.values()) {
        assert.equal(room.players.size, 4, 'Four queued people per match'); assert.equal(room.done.size, 4, 'All four people received done');
        assert.equal(room.checks.get('end').size, 4, 'Four final fingerprints compared');
        assert([...room.checks.keys()].some(key => key.startsWith('wave:')), 'Wave comparisons required');
        const result = { room: room.id, winner: room.winner, hash: room.checks.get('end').values().next().value, players: [...room.players] };
        if (ranked) {
          assert([...room.checks.values()].every(check => check.size === 4), 'All ranked wave and final fingerprints must agree across all four seats');
          Object.assign(result, { game: room.game, checks: room.checks, done: room.done });
        }
        batch.push(result);
      }
      stats.finished += batch.length; stats.people += crew.length; results.push(...batch);
      scanWires(wires, batchSecrets); wires.length = 0;
      if (ranked) for (const secret of batchSecrets) secrets.add(secret);
      if (count > 1 && stats.finished % 10 === 0) console.error(JSON.stringify(stats));
    } finally {
      clearInterval(interval); clearTimeout(deadline); for (const q of crew) { clearTimeout(q.reloadTimer); stop(q.net); }
    }
  }
  assert.equal(stats.finished, count, 'Exact finished count');
  if (disruptions) {
    assert(stats.drops > 0, 'Missing connection-drop coverage'); assert(stats.reloads > 0, 'Missing reload coverage');
    if (ranked) { assert.equal(stats.drops, count, 'One drop per ranked room'); assert.equal(stats.reloads, count, 'One saved-game reload per ranked room'); }
  }
  return { stats, results };
}
module.exports = { wait, positive, localURL, stop, watch, scanBytes, scanWires, request, accountsFor, runQueue };
