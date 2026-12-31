'use strict';
const assert = require('node:assert/strict');
const { DAY, EPOCH, Sim, TIMEOUT, R, Q, harness, db, row, ready, summary, send, start, resume, step, advance, leave, verify } = require('./daily-helpers.js');

const AI = require('../js/ai.js'), mine0 = (S, id) => S.units.find(u => u.id === id);

// Build different roofs without copying candidate AI state into human seat or logs.
function drive(c, { style = 0, strong = false, readyUp = true, clever = false } = {}) {
  const m = c.match, S = m?.S;
  if (!S || m.pending.length || Date.now() < (c.moveAt || 0)) return;
  const p = S.players[0];
  if (S.phase === 'battle' && p.flares > 0 && S.units.some(u => !u.f && !u.lane && u.y > 8)) { c.moveAt = Date.now() + 40; c.net.send({ k: 'flare', x: 45, y: 100 }); return; }
  if (S.phase === 'battle' && p.wait <= 0 && Sim.championOf(S, 0)) { const a = Sim.aim(S, 0); if (a.score > 0) { c.moveAt = Date.now() + 40; c.net.send({ k: 'skill', x: Math.max(0, Math.min(90, Math.round((a.x + Sim.CFG.FLARE.edge) * 10))), y: Math.max(0, Math.min(210, Math.round(a.y * 10))) }); return; } }
  if (S.phase !== 'build' || p.ready) return;
  c.moveAt = Date.now() + 40;
  const move = cmd => c.net.send(cmd).ok;
  if (clever) { // the move a computer player would make, worked out on a copy
    const T = structuredClone({ ...S, events: [] }); T.players[0].ai = 'normal';
    const cmd = AI.next(T, 0) || { k: 'ready' }, f = cmd.id && mine0(S, cmd.id); c.moveAt = Date.now() + 10;
    move(f ? { ...cmd, at: [f.c, f.r0] } : cmd); return;
  }
  if (readyUp && S.wave >= Sim.CFG.DARE.from && !S.sudden && !p.dare && move({ k: 'dare' })) return;
  const mine = Sim.fightersOf(S, 0), ranged = style % 2 ? 'burst' : 'gun';
  if (!mine.length || strong && mine.length < 2) {
    const type = mine.length ? ranged : style % 2 ? 'guard' : 'gun';
    if (move({ k: 'build', type, c: 2 + style % 2, r: type === 'guard' ? 2 : 5 })) return;
  }
  if (strong) {
    const lead = Sim.championOf(S, 0);
    if (!lead && !S.sudden && S.wave > 1 && p.brass >= Sim.cost('champ', p.people) && !mine.some(f => f.c === 0 && f.r0 === 3) && move({ k: 'build', type: 'champ', c: 0, r: 3 })) return;
    if (lead && lead.lvl >= 3 && !lead.path && move({ k: 'path', at: [lead.c, lead.r0], path: 1 + style % 2 })) return;
    if (!S.sudden && p.mills < Math.min(S.wave, 7) && S.wave <= 8 && move({ k: 'mill' })) return;
    if (!S.sudden && S.offers[S.wave] && !p.pick && move({ k: 'boss', element: S.offers[S.wave][style % 3] })) return;
    const spare = p.bag.length && mine.find(f => f.items.length < Sim.CFG.WEAR && !f.gear[p.bag[0]]);
    if (spare && move({ k: 'wear', at: [spare.c, spare.r0], item: p.bag[0] })) return;
    for (const f of mine.slice().sort((a, b) => a.lvl - b.lvl || (a.type === 'guard') - (b.type === 'guard'))) {
      const path = f.lvl === 2 && Sim.PATHS[p.people][f.type] ? { path: 1 + style % 2 } : {};
      if (f.type !== 'champ' && f.lvl < Sim.CFG.LEVEL.length && move({ k: 'up', at: [f.c, f.r0], ...path })) return;
    }
    if (mine.length < 10) for (const r of [5, 4, 3, 2]) for (const col of [2, 3, 1, 4, 0, 5]) {
      const type = r < 4 ? 'guard' : ranged;
      if (p.brass >= Sim.cost(type, p.people) && !mine.some(f => f.c === col && f.r0 === r) && move({ k: 'build', type, c: col, r })) return;
    }
  }
  if (readyUp) move({ k: 'ready' });
}

async function matrix(args, count = 300, width = 16) {
  const tick = Q.positive(process.env.DAILY_TICK_MS || 4, 'matrix tick');
  const h = await harness({ ...args, count, tick });
  const stats = { runs: 0, partial: 0, finished: 0, drop: 0, reload: 0, closedTab: 0, secondDevice: 0, leave: 0, kill: 0 };
  // The cases suite tests separately-issued device credentials. Here tab/device
  // switches exercise a fresh authenticated transport with no saved seat state.
  try {
    h.startWorker(); const today = await summary(h), cids = new Set();
    for (let from = 0; from < count; from += width) {
      const group = await Promise.all(h.accounts.slice(from, from + width).map(a => start(h, a, today.board)));
      const tags = group.map((_, i) => (from + i) % 6);
      await advance(group, c => c.match.S.tick > 60, c => drive(c, { style: c.identity.id, readyUp: false }));
      for (const c of group) { assert(!cids.has(c.game)); cids.add(c.game); assert.equal(row(h.server, c.game).state, 'active'); }
      const dropped = group.filter((_, i) => tags[i] === 0);
      await Promise.all(dropped.map(c => {
        const before = c.counts.get('now') || 0;
        c.net.ws.close();
        return R.until(() => ready(c) && c.counts.get('now') > before, 'Live socket did not recover after drop');
      }));
      stats.drop += dropped.length;
      // Save a checkpoint before recreating the tab with its serialized storage.
      const reload = group.filter((_, i) => tags[i] === 1);
      await advance(reload, c => !!JSON.parse(c.keep.seat || 'null')?.match, c => drive(c));
      for (let i = 0; i < group.length; i++) {
        const c = group[i];
        if (tags[i] === 1) { group[i] = await resume(h, c, { keep: c.keep }); stats.reload++; }
        if (tags[i] === 2 || tags[i] === 3) {
          group[i] = await resume(h, c);
          stats[tags[i] === 2 ? 'closedTab' : 'secondDevice']++;
        }
      }
      if (tags.includes(5)) {
        const masks = group.map(c => c.counts.get('now') || 0);
        await h.restart();
        await Promise.all(group.map((c, i) => R.until(() => ready(c) && c.counts.get('now') > masks[i], 'Daily did not reconnect after server SIGKILL')));
        stats.kill++;
      }
      const early = group.filter((_, i) => tags[i] === 4), full = group.filter((_, i) => tags[i] !== 4);
      for (const c of early) leave(c);
      stats.leave += early.length;
      await advance(full, c => !!c.final, c => drive(c, { style: c.identity.id }), 60_000 * tick + TIMEOUT);
      await Promise.all(group.map(c => R.until(() => c.frames.get('checking'), 'Missing being-checked notification', TIMEOUT)));
      await R.until(() => {
        h.workerHealthy();
        const rows = db(h.server, 'SELECT game,state FROM daily_runs WHERE board=?', today.board).filter(r => cids.has(r.game));
        assert(!rows.some(r => r.state === 'failed'), 'Daily matrix replay failed');
        return rows.length === cids.size && rows.every(r => r.state === 'checked');
      }, 'Matrix batch did not finish judging', TIMEOUT);
      for (const c of group) {
        const { saved, result, lines } = verify(h, c);
        if (c.final) {
          assert.deepEqual(result.simulation.final, { h: c.final.h, win: c.final.win });
          assert.equal(saved.mismatch, 0);
          for (const k of ['flare', 'dare']) assert(lines.some(l => l.k === 'cmd' && JSON.parse(l.s).k === k), `Daily log has no ${k}`);
        }
        stats[saved.finished ? 'finished' : 'partial']++; stats.runs++; c.close();
      }
    }
    assert.equal(stats.runs, count);
    assert.equal(db(h.server, 'SELECT count(*) AS n FROM daily_runs')[0].n, count);
    if (count >= 6) for (const value of Object.values(stats)) assert(value > 0, 'Missing disruption or finish coverage');
    console.log(JSON.stringify({ matrix: stats, tickMS: tick, width }));
  } finally { await h.close(); }
}

async function backlog(args, count = 100) {
  const tick = Number(process.env.DAILY_LOAD_TICK_MS || 50), maxLateUS = Q.positive(process.env.DAILY_LOAD_MAX_LATE_US || 50000, 'late_max_us ceiling');
  const h = await harness({ ...args, count: count + 1, tick, at: EPOCH * DAY + 10 * 3600 });
  try {
    // Linked identities are fixtures only. All rooms, terminal records and judge
    // replies in this load check come from the normal real-server paths.
    const { DatabaseSync } = require('node:sqlite');
    const conn = new DatabaseSync(R.dbFile(h.server));
    try {
      conn.exec('PRAGMA busy_timeout=1000; BEGIN IMMEDIATE');
      const link = conn.prepare('INSERT INTO auth_links(subject,player_id) VALUES(?,?)');
      for (const { id } of h.accounts) link.run(`daily-load-${id}`, id);
      conn.exec('COMMIT');
    } finally { conn.close(); }
    const p = await summary(h);
    const group = [];
    for (const a of h.accounts.slice(0, count)) {
      group.push(await start(h, a, p.board, { suppressEnd: true }));
      await Q.wait(50);
    }
    // Don't report early or leave: keep naturally finished browser matches ready
    // to submit together, even if their independent clocks differ slightly.
    await advance(group, c => !!c.final, c => drive(c), 60_000 * tick + TIMEOUT);
    const live = await start(h, h.accounts[count], p.board);
    const before = await h.server.ok(), sent = Date.now();
    assert.equal(before.matches, count + 1);
    let lastSent;
    for (const c of group) {
      lastSent = Date.now(); send(c, c.final);
      await Q.wait(150);
    }
    await R.until(() => group.every(c => c.frames.has('checking')), 'Backlog did not accept all terminal reports', 30000);
    const queuedMs = Date.now() - sent;
    assert(queuedMs < 60000, 'Terminal submissions did not arrive in one real minute');
    const queued = () => db(h.server, 'SELECT game,state,ended FROM daily_runs WHERE player<>? ORDER BY game', live.identity.id);
    const pending = queued();
    assert.equal(pending.length, count); assert(pending.every(r => r.state === 'pending'), 'Judgment started before backlog measurement');
    assert.equal(new Set(pending.map(r => Math.floor(r.ended / 60))).size, 1, 'Runs did not end in the same UTC minute');
    const lastClient = group.at(-1), state = () => queued().reduce((out, r) => (out[r.state] = (out[r.state] || 0) + 1, out), {});
    for (const c of group) c.close();
    h.startWorker(); let samples = 0, current, last, place = null, liveTurns = 0;
    const deadline = sent + Math.max(TIMEOUT, count * 5000);
    while (true) {
      h.workerHealthy(); current = state();
      assert(!current.failed, 'Judge failed a backlog result');
      assert(Date.now() < deadline, `Daily backlog timed out: ${JSON.stringify(current)}`);
      last = await h.server.ok(); samples++;
      assert.equal(last.matches, 1, 'Live match stopped during judging backlog');
      assert.equal(last.players, 1, 'Live seat disconnected during judging backlog');
      assert(!live.frames.has('no'), `Live seat lost: ${live.frames.get('no')?.why}`);
      step(live); if (!liveTurns && live.net.send({ k: 'mill' }).ok) liveTurns++;
      if (current.checked === count) {
        place = (await summary(h, lastClient.identity, p.board)).me;
        assert(place?.place > 0 && place.state === 'checked', 'Tail player place not visible after backlog'); break;
      }
      await Q.wait(100);
    }
    const tailVisibleMS = Date.now() - sent;
    assert(last.ticks > before.ticks && live.match.S.tick > 0 && liveTurns && live.match.S.players[0].mills === 1,
      'Live socket did not progress and echo a move during backlog');
    const publicBoard = await summary(h, null, p.board);
    assert.equal(publicBoard.played, count + 1);
    const standings = group.map(c => {
      const { saved } = verify(h, c); assert(saved.finished, 'Backlog contains non-finished browser match');
      return { id: c.identity.id, name: c.identity.name, score: saved.score, won: Boolean(saved.won), leaks: saved.leaks };
    });
    const rank = (a, b) => b.score - a.score || b.won - a.won || a.leaks - b.leaks;
    const placeOf = r => 1 + standings.filter(s => rank(s, r) < 0).length;
    const expected = standings.sort((a, b) => rank(a, b) || a.id - b.id).slice(0, 100).map(({ id, ...r }) => ({ ...r, place: placeOf(r) }));
    assert.deepEqual(publicBoard.top, expected);
    assert.equal(place.place, placeOf(standings.find(r => r.id === lastClient.identity.id)), 'Tail player place disagrees with full leaderboard');
    console.log(JSON.stringify({ backlog: { runs: count, queuedMs, firstSubmissionToPlaceMS: tailVisibleMS,
      lastSubmissionToPlaceMS: sent + tailVisibleMS - lastSent, place: place.place }, live: {
      tickMS: tick, samples, ticks: last.ticks - before.ticks, baselineLateMaxUS: before.late_max_us, lateMaxUS: last.late_max_us, maxLateUS
    } }));
    assert(last.late_max_us <= maxLateUS, 'Live late_max_us exceeded configured ceiling');
  } finally { await h.close(); }
}

module.exports = { drive, matrix, backlog };
