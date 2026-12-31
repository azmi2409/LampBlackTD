'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { createHash, generateKeyPairSync } = require('node:crypto'), { DatabaseSync } = require('node:sqlite');
const Net = require('../js/net.js'), Match = require('../js/match.js'), Q = require('./queue.js');
const Sim = require('../js/sim.js'), PEOPLES = Object.keys(Sim.PEOPLES);

const dbFile = server => path.join(server.data, 'lampblack.db');
const journal = (server, room) => path.join(server.data, `${room}.log`);
const matchId = (server, room) => JSON.parse(fs.readFileSync(journal(server, room), 'utf8').split('\n', 1)[0]).game;
function seedAccounts(server, count, secrets) {
  // Only seed identities in the disposable DB. No match, rating or limiter state is written.
  const db = new DatabaseSync(dbFile(server));
  try {
    assert.equal(db.prepare('SELECT count(*) AS n FROM players').get().n, 0, 'Seed only into an empty local server');
    const add = db.prepare('INSERT INTO players(name,name_folded,created_at,last_seen) VALUES(?,?,?,?) RETURNING id');
    const device = db.prepare('INSERT INTO devices(player_id,key_hash) VALUES(?,?)');
    const now = Math.floor(Date.now() / 1000), accounts = [];
    db.exec('BEGIN IMMEDIATE');
    for (let i = 0; i < count; i++) {
      const { privateKey, publicKey } = generateKeyPairSync('ed25519');
      const key = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32).toString('hex');
      const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
      const hash = createHash('sha256').update(pub).digest('hex'), name = `Rank${i.toString(36).padStart(5, '0')}`;
      const { id } = add.get(name, name.toLowerCase(), now, now);
      device.run(id, hash);
      secrets.add(key); accounts.push({ id, key, name });
    }
    db.exec('COMMIT'); return accounts;
  } finally { db.close(); }
}

async function until(check, label, timeout = 8000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = check(); if (value) return value;
    assert(Date.now() < deadline, label);
    await Q.wait(10);
  }
}

async function openRanked(server, accounts, secrets, wires) {
  Q.localURL(server.url);
  const clients = accounts.map((account, i) => {
    const q = { account, terminal: [], prints: new Map(), final: null };
    q.net = Q.watch(new Net(server.url, null, {
      rating: m => { q.rating = m; },
      no: why => { q.failure = why; },
      end: (_, m) => { q.terminal.push(m); },
      begin: m => {
        const print = m.out.print;
        m.out.print = (w, h) => { q.prints.set(w, h); if (!q.holdPrints) print(w, h); };
        m.out.end = (h, win) => { q.final = { k: 'end', h, win }; }; // submit explicitly in fault scenarios
      }
    }, account), secrets, wires);
    q.net.queue(PEOPLES[i % PEOPLES.length], 'ranked');
    return q;
  });
  const stop = () => { for (const q of clients) Q.stop(q.net); };
  try {
    await until(() => {
      const refused = clients.find(q => q.failure); assert(!refused, `Ranked queue rejected: ${refused?.failure}`);
      return clients.every(q => q.net.match?.S && q.rating);
    }, 'Ranked clients did not all start');
    const { id: room } = clients[0].net.card;
    clients.sort((a, b) => a.net.card.you - b.net.card.you);
    for (const q of clients) {
      const { card } = q.net;
      assert.equal(card.id, room); assert.equal(card.mode, 'ranked'); assert.equal(card.waves, 15);
      assert.deepEqual(q.rating, { k: 'rating', mmr: 1000, played: 0, paused: false, blocked: false });
    }
    assert.deepEqual(clients.map(q => q.net.card.you), accounts.length === 4 ? [0, 1, 2, 3] : [0, 2]);
    const game = matchId(server, room), seats = clients.map(q => [q.net.card.you, q.account.id]);
    assert(game, 'Ranked journal missing stable match ID');
    for (const q of clients) assert.equal(q.net.card.game, game);
    return { clients, room, game, seats, stop };
  } catch (e) { stop(); throw e; }
}

function archive(server, row) {
  const text = fs.readFileSync(path.join(server.data, 'ranked', `${row.ended_at}-${row.id}.jsonl`), 'utf8');
  const rows = text.trimEnd().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(rows[0], { k: 'meta', v: Match.VERSION, game: row.id });
  assert.equal(rows[1].k, 'start');
  assert(rows[1].seats.every(s => !s.on || s.name === ''), 'Ranked archive disclosed a player name');
  assert.equal(rows.at(-1).k, 'result');
  assert.equal(rows.at(-1).status, row.status);
  return rows;
}

function dbRead(server, check) {
  const db = new DatabaseSync(dbFile(server), { readOnly: true });
  try { return check(db); } finally { db.close(); }
}

function reconcile(server, expected) {
  dbRead(server, db => {
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [], 'Foreign-key violations after ranked saves');
    const matches = db.prepare('SELECT * FROM matches ORDER BY rowid').all();
    assert.equal(matches.length, expected.length, 'Missing or duplicate ranked result');
    const byGame = new Map(expected.map(r => [r.game, r])), ratings = new Map();
    assert.equal(byGame.size, expected.length, 'Duplicate test match ID');
    const people = db.prepare('SELECT seat,side,player_id,people,is_bot,left_at FROM match_players WHERE match_id=? ORDER BY seat');
    const changes = db.prepare('SELECT player_id,before,after,reason FROM rating_changes WHERE match_id=? ORDER BY player_id');
    const dispute = db.prepare('SELECT reason,settled_at FROM disputes WHERE match_id=?');
    assert.equal(db.prepare('SELECT count(*) AS n FROM match_players').get().n, 4 * matches.length);
    let changeCount = 0, disputeCount = 0;
    for (const row of matches) {
      const r = byGame.get(row.id); assert(r, 'Unexpected result ID');
      assert.equal(row.room, r.room); assert.equal(row.mode, 'ranked'); assert.equal(row.rules_version, Match.VERSION);
      assert.equal(row.waves, 15); assert(row.started_at > 0 && row.ended_at >= row.started_at);
      assert.equal(row.status, r.dispute ? 'disputed' : 'done'); assert.equal(row.winner, r.dispute ? null : r.winner);
      const played = people.all(row.id), seats = new Map(r.seats);
      assert.equal(played.length, 4);
      for (const [i, p] of played.entries()) {
        assert.equal(p.seat, i); assert.equal(p.side, i >> 1); assert(PEOPLES.includes(p.people));
        assert.equal(p.player_id, seats.get(i) ?? null); assert.equal(p.is_bot, Number(!seats.has(i)));
        if (r.left?.has(i)) assert(p.left_at >= row.started_at && p.left_at <= row.ended_at, 'Missing permanent departure');
        else assert.equal(p.left_at, null, 'Non-leaver marked as departed');
      }
      const saved = changes.all(row.id), issue = dispute.get(row.id);
      if (r.dispute) { assert.deepEqual({ ...issue }, { reason: r.dispute, settled_at: null }); disputeCount++; }
      else assert.equal(issue, undefined, 'Rated result cannot be disputed');
      assert.equal(saved.length, r.changes?.size ?? 0, 'Wrong number of ratings for result');
      changeCount += saved.length;
      for (const { player_id, before, after, reason } of saved) {
        const want = r.changes.get(player_id); assert(want, 'Rating saved for wrong player');
        assert.deepEqual({ before, after, reason }, { before: want.before, after: want.after, reason: want.reason });
        const previous = ratings.get(player_id) ?? { mmr: 1000, played: 0, delta: 0 };
        assert.equal(before, previous.mmr, 'Rating history does not chain');
        const next = { mmr: after, played: previous.played + 1, delta: previous.delta + after - before };
        if (want.played !== undefined) assert.equal(next.played, want.played, 'Saved played differs from confirmation');
        ratings.set(player_id, next);
      }
      if (r.checkArchive) r.checkArchive(archive(server, row));
    }
    assert.equal(db.prepare('SELECT count(*) AS n FROM rating_changes').get().n, changeCount);
    assert.equal(db.prepare('SELECT count(*) AS n FROM disputes').get().n, disputeCount);
    const current = db.prepare('SELECT player_id,mu,sigma,played FROM ratings').all();
    assert.equal(current.length, ratings.size, 'Disputed-only players must not gain rating rows');
    for (const { player_id, mu, sigma, played } of current) {
      const last = ratings.get(player_id); assert(last, 'Rating without history');
      assert(Number.isFinite(mu) && Number.isFinite(sigma) && sigma > 0, 'Invalid stored skill');
      const mmr = Math.round(1000 + 40 * (mu - 3 * sigma));
      assert.equal(mmr, last.mmr); assert.equal(mmr, 1000 + last.delta); assert.equal(played, last.played);
    }
  });
}

function expectedChanges(seats, winner, left = new Set(), forfeit = false) {
  assert([-1, 0, 1].includes(winner), 'Invalid absolute winner');
  const win = seats.length === 4 ? 1097 : 1138, loss = seats.length === 4 ? 940 : 927;
  return new Map(seats.map(([seat, player]) => {
    const side = seat >> 1, gone = left.has(seat), protectedAlly = !gone && winner >= 0 && side !== winner && [...left].some(i => (i >> 1) === side);
    const after = gone ? loss : winner === -1 ? 1019 : side === winner ? win : protectedAlly ? 1000 + Math.trunc((loss - 1000) / 2) : loss;
    return [player, { before: 1000, after, played: 1, reason: gone ? 'leaver' : protectedAlly ? 'protected' : forfeit ? 'forfeit' : 'normal' }];
  }));
}

function assertDone(q, win, expected, game) {
  assert.equal(q.terminal.length, 1, 'Expected exactly one ranked terminal response');
  const m = q.terminal[0];
  assert.equal(m.match, game);
  assert.deepEqual({ k: m.k, win: m.win, before: m.before, after: m.after, delta: m.delta, reason: m.reason, played: m.played },
    { k: 'done', win, ...expected, delta: expected.after - expected.before });
}

// Cheap scripted players: legal commands through Match/Net, not test-only state.
// Skip forecasts to leave CPU for dozens of concurrent deterministic simulations.
function play(match) {
  const { S, seat } = match, me = S.players[seat];
  if (me.ai || match.pending.length) return null;
  // A flare and a dare change the fight, so the shared fingerprints prove that ranked rooms pass them on.
  if (S.phase === 'battle' && me.flares > 0 && S.units.some(u => !u.f && u.lane === seat && u.y > 8)) return { k: 'flare', x: 45, y: 100 };
  const lead = S.phase === 'battle' && me.wait <= 0 && S.tick % 6 === 0 && Sim.championOf(S, seat), spot = lead && !lead.act && !(lead.stun > 0) && Sim.aim(S, seat);
  if (spot && spot.score > 0) return { k: 'skill', x: Math.max(0, Math.min(90, Math.round((spot.x + Sim.CFG.FLARE.edge) * 10))), y: Math.max(0, Math.min(210, Math.round(spot.y * 10))) };
  if (S.phase !== 'build' || me.ready) return null;
  if (S.wave >= Sim.CFG.DARE.from && !S.sudden && !me.dare) return { k: 'dare' };
  if (seat < 2) {
    if (!me.stats.built) return { k: 'build', type: 'gun', c: 2, r: 2 };
    if (!Sim.championOf(S, seat) && !S.sudden && me.brass >= Sim.cost('champ', me.people)) return { k: 'build', type: 'champ', c: 3, r: 2 };
    const rival = S.players[seat ^ 2];
    if (S.wave >= 2 && rival.incoming.length < 3 && me.brass >= Sim.raidCost('rat', S.wave)) return { k: 'raid', type: 'rat', target: 2 };
  }
  return { k: 'ready' };
}

async function finishLocally(group) {
  await until(() => {
    for (const q of group.clients) {
      assert.equal(q.failure, undefined); assert.equal(q.terminal.length, 0, 'Server ended before final reports');
      const m = q.net.match;
      while (m.behind > 0 && !q.final) m.step();
      if (q.final || Date.now() < (q.nextMove || 0)) continue;
      q.nextMove = Date.now() + 40;
      const command = play(m); if (command) assert(q.net.send(command).ok);
    }
    return group.clients.every(q => q.final);
  }, 'Honest clients did not finish locally', 120000);
  const { h, win } = group.clients[0].final;
  assert(group.clients[0].prints.size > 0, 'No genuine wave fingerprints');
  for (const q of group.clients) {
    assert.equal(q.final.h, h); assert.equal(q.final.win, win);
    assert.deepEqual(q.prints, group.clients[0].prints);
  }
  return win;
}

module.exports = { dbFile, journal, seedAccounts, until, openRanked, reconcile, expectedChanges, assertDone, play, finishLocally };
