// Offline: node tests/replay.js <sanitized.jsonl | -> (JSON summary on stdout).
'use strict';
const { createReadStream } = require('node:fs');
const Match = require('../js/match.js');

const MAX_BYTES = 16 * 1024 * 1024, MAX_ROWS = 100_000, MAX_TICKS = 100_000, MAX_MOVES_PER_TICK = 1024;
const statuses = ['done', 'disputed', 'abandoned'];
const reasons = ['normal', 'forfeit', 'missing', 'mismatch', 'restart', 'empty'];
const uint = (v, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= 0 && v <= max;
const hash = h => typeof h === 'string' && /^[a-z0-9]{1,24}$/i.test(h);
const winner = v => v === -1 || v === 0 || v === 1;
const numbers = set => [...set].sort((a, b) => a - b);
class ReplayError extends Error {}
function reject(n, why) { throw new ReplayError(n ? `line ${n}: ${why}` : why); }

function* records(text) {
  for (let at = 0, n = 1; at < text.length; n++) {
    const end = text.indexOf('\n', at);
    const stop = end < 0 ? text.length : end;
    if (n > MAX_ROWS || stop - at > 4096) reject(n, 'log limit exceeded');
    let m;
    try { m = JSON.parse(text.slice(at, stop)); } catch {
      if (end >= 0) reject(n, 'invalid JSON');
      yield [null, n]; // An interrupted append may leave half a JSON row.
      return;
    }
    if (!m || typeof m !== 'object' || Array.isArray(m)) reject(n, 'invalid record');
    yield [m, n];
    at = stop + 1;
  }
}

function replay(input, trace) {
  if ((Buffer.isBuffer(input) ? input.length : Buffer.byteLength(input)) > MAX_BYTES) reject(0, 'log limit exceeded');
  const waves = new Map(), waveLamps = {}, seats = [];
  let final = null, result = null, truncated = false, roomTick = 0, lastMove = -1, burst = 0;
  const match = new Match(-1, {
    print(w, h) {
      waves.set(w, h);
      waveLamps[w] = match.S.teams.map(t => t.core);
      trace?.(match.S);
    },
    end(h, win) { final = { h, win }; trace?.(match.S); }
  });
  match.fast = true;
  const advance = until => { while (match.S.tick < until && !final) match.step(); };
  const clock = t => { match.clock(t); advance(match.safe); };

  const rows = records(input.toString());
  const [meta] = rows.next().value || [];
  if (meta?.k !== 'meta' || typeof meta.game !== 'string' || !meta.game) reject(1, 'missing sanitized metadata');
  if (meta.v !== Match.VERSION) reject(1, `rules version mismatch (need ${Match.VERSION})`);
  const [start] = rows.next().value || [];
  if (start?.k !== 'start' || (start.t !== undefined && start.t !== 0) || (start.n !== undefined && start.n !== 0) || !uint(start.seed)
    || ![15, 25].includes(start.waves) || !Array.isArray(start.seats) || start.seats.length !== 4
    || !start.seats.every(s => s?.name === '' && typeof s.on === 'boolean' && typeof s.people === 'string')) {
    reject(2, 'invalid sanitized start');
  }
  match.line({ k: 'start', seed: start.seed, waves: start.waves, seats: start.seats.map(({ on, people }) => ({ on, people, name: '' })) });
  start.seats.forEach((s, p) => { if (s.on) seats[p] = { left: null, fp: [], end: [] }; });

  for (const [m, n] of rows) {
    if (result) reject(n, 'unexpected record after result');
    if (!m) { truncated = true; break; }
    const seat = uint(m.p, 3) && seats[m.p];
    switch (m.k) {
      case 'cmd': case 'bot': case 'back':
        if (!seat || !uint(m.t, MAX_TICKS) || m.t < roomTick + Match.LEAD
          || (m.n !== undefined && m.n !== match.lines)
          || (m.k === 'cmd' && (typeof m.s !== 'string' || Buffer.byteLength(m.s) > 240))) reject(n, 'invalid move order or fields');
        if (m.t !== lastMove) { lastMove = m.t; burst = 0; }
        if (++burst > MAX_MOVES_PER_TICK) reject(n, 'move limit exceeded');
        roomTick = m.t - Match.LEAD;
        // This mark proves all earlier-tick moves are in the log, not that same-tick moves are complete.
        advance(m.t);
        match.line({ k: m.k, p: m.p, t: m.t, s: m.k === 'cmd' ? m.s : '' });
        break;
      case 't':
        if (!uint(m.t, MAX_TICKS - Match.LEAD) || m.t < roomTick) reject(n, 'invalid clock');
        roomTick = m.t;
        clock(m.t);
        break;
      case 'fp':
        if (!seat || !uint(m.w) || !hash(m.h)) reject(n, 'invalid wave report');
        seat.fp.push({ w: m.w, h: m.h });
        break;
      case 'end':
        if (!seat || !hash(m.h) || !winner(m.win)) reject(n, 'invalid final report');
        seat.end.push({ h: m.h, win: m.win });
        break;
      case 'left':
        if (!seat || !uint(m.t)) reject(n, 'invalid departure');
        seat.left = m.t; // Wall time, not a simulation clock.
        break;
      case 'result':
        if (!statuses.includes(m.status) || !(winner(m.winner) || m.winner === 9)
          || (m.reason !== undefined && !reasons.includes(m.reason))) reject(n, 'invalid result');
        result = { status: m.status, winner: m.winner === 9 ? null : m.winner, reason: m.reason ?? null };
        if (m.t !== undefined) {
          if (!uint(m.t, MAX_TICKS - Match.LEAD) || m.t < roomTick) reject(n, 'invalid result clock');
          result.t = m.t;
          clock(m.t);
        }
        break;
      default: reject(n, 'unexpected record kind');
    }
  }

  const { tick, phase, wave, sudden, teams, players } = match.S;
  return {
    game: meta.game, version: meta.v,
    evidence: result?.reason === 'forfeit' ? 'forfeit' : final ? 'simulation' : 'incomplete',
    recorded: result,
    truncated,
    simulation: {
      tick, phase, waves: Object.fromEntries(waves), final,
      ended: phase === 'over', winner: match.S.result?.win ?? null, by: match.S.result?.by ?? null,
      wave, completed: waves.size, sudden,
      lamps: teams.map(t => t.core), leaks: teams.map(t => t.leaks),
      players: players.map(({ stats: { kills, leaks, raids, plunder, earned, shards } }) => ({ kills, leaks, raids, plunder, earned, shards })),
      waveLamps
    },
    seats: seats.flatMap((s, p) => {
      const seen = new Set(), wrong = new Set(), unverified = new Set();
      for (const { w, h } of s.fp) {
        seen.add(w);
        if (waves.has(w)) { if (waves.get(w) !== h) wrong.add(w); }
        else if (final || w < 2 || w > start.waves + 1) wrong.add(w);
        else unverified.add(w);
      }
      const missing = [...waves.keys()].filter(w => !seen.has(w));
      const end = !final ? (s.end.length ? 'unverified' : 'not-reached')
        : !s.end.length ? 'missing' : s.end.some(r => r.h !== final.h || r.win !== final.win) ? 'wrong' : 'ok';
      return [{ p, left: s.left, waves: { wrong: numbers(wrong), missing, unverified: numbers(unverified) }, end }];
    })
  };
}

async function main(args) {
  if (args.length !== 1) reject(0, 'usage: node tests/replay.js <file.jsonl | ->');
  const chunks = [];
  let size = 0;
  for await (const chunk of args[0] === '-' ? process.stdin : createReadStream(args[0])) {
    size += chunk.length;
    if (size > MAX_BYTES) reject(0, 'log limit exceeded');
    chunks.push(chunk);
  }
  console.log(JSON.stringify(replay(Buffer.concat(chunks, size)), null, 2));
}

if (require.main === module) main(process.argv.slice(2)).catch(err => {
  console.error(`Replay: ${err instanceof ReplayError ? err.message : 'could not read or replay log'}`);
  process.exitCode = 1;
});
module.exports = replay;
