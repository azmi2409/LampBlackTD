// node tests/replay-test.js
'use strict';
const assert = require('node:assert/strict');
const Match = require('../js/match.js');
const replay = require('./replay.js');
const jsonl = rows => rows.map(row => JSON.stringify(row)).join('\n') + '\n';
const meta = { k: 'meta', v: Match.VERSION, game: 'crosscheck' };
const start = { k: 'start', t: 0, seed: 99, waves: 15, seats: ['glass', 'night', 'kiln', 'due'].map(people => ({ name: '', people, on: true })) };
const build = (p, t, type) => ({ k: 'cmd', p, t, s: JSON.stringify({ k: 'build', type, c: 2, r: 5 }) });
const moves = [
  { k: 'bot', p: 0, t: 3 }, build(0, 3, 'guard'), { k: 'back', p: 0, t: 3 }, build(0, 3, 'gun'), build(1, 8, 'gun')
];
const prefix = [meta, start, ...moves.slice(0, 4), { k: 't', t: 5 }, moves[4]];
const prints = [], ends = [];
const reference = new Match(2, {
  print: (w, h) => prints.push({ w, h, tick: reference.S.tick }),
  end: (h, win) => ends.push({ h, win })
});
reference.fast = true;
reference.line({ ...start, seats: start.seats.map((s, p) => ({ ...s, name: `Original ${p}` })) });
for (const move of moves) reference.line(move);
while (reference.S.tick < 15_000 && !ends.length) reference.step();
assert(prints.length && ends.length, 'fixture must reach at least one wave report and a final report');
const [{ w, h, tick }] = prints, [last] = ends;
const first = { w, h };
const cutoff = reference.S.tick - Match.LEAD;
const before = Math.floor((cutoff - 1) / 5) * 5;
const wrong = h => h === 'bad' ? 'other' : 'bad';
const result = { k: 'result', status: 'disputed', winner: 9, reason: 'mismatch' };
const waveDispute = replay(jsonl([...prefix,
  { k: 'fp', p: 0, ...first }, { k: 'fp', p: 1, ...first, h: wrong(first.h) }, { ...result, t: tick - Match.LEAD }
]));
assert.equal(waveDispute.evidence, 'incomplete');
assert.deepEqual(waveDispute.seats[0].waves.wrong, []);
assert.deepEqual(waveDispute.seats[1].waves.wrong, [first.w]);
assert.deepEqual(waveDispute.seats[2].waves.missing, [first.w]);

const tail = [
  { k: 't', t: before },
  { k: 'end', p: 0, ...last }, { k: 'end', p: 1, ...last, win: last.win === 0 ? 1 : 0 },
  { ...result, t: cutoff }
];
const complete = replay(jsonl([...prefix, ...tail]));
assert.equal(complete.evidence, 'simulation');
assert.deepEqual(complete.simulation.final, last);
assert.equal(complete.simulation.tick, reference.S.tick);
assert.equal(complete.recorded.winner, null);
assert.deepEqual(complete.seats[3].waves.missing, prints.map(r => r.w));
assert.deepEqual(complete.seats.map(s => s.end), ['ok', 'wrong', 'missing', 'missing']);
const badHash = replay(jsonl([...prefix, tail[0], tail[1], { k: 'end', p: 2, ...last, h: wrong(last.h) }, tail[3]]));
assert.equal(badHash.seats[2].end, 'wrong');

const noClock = replay(jsonl([...prefix, ...tail.slice(0, -1), { ...tail.at(-1), t: undefined }]));
assert.equal(noClock.simulation.tick, before + Match.LEAD);
assert.equal(noClock.evidence, 'incomplete');
assert.equal(noClock.seats[1].end, 'unverified');
const left = { k: 'left', p: 0, t: 1_800_000_000 };
const short = [...prefix, left, { k: 'fp', p: 1, ...first }, { k: 'end', p: 1, ...last }];
const truncated = replay(jsonl(short) + '{"k":"result"');
assert.equal(truncated.truncated, true);
assert.equal(truncated.evidence, 'incomplete');
assert.equal(truncated.simulation.tick, 8);
assert.equal(truncated.simulation.final, null);
assert.deepEqual(truncated.seats[1].waves.unverified, [first.w]);
const forfeit = replay(jsonl([...short, { k: 'result', status: 'done', winner: 1, reason: 'forfeit', t: 7 }]));
assert.equal(forfeit.evidence, 'forfeit');
assert.equal(forfeit.recorded.winner, 1);
assert.equal(forfeit.simulation.tick, 10);
assert.equal(forfeit.simulation.final, null);
assert.equal(forfeit.seats[0].left, left.t);

const secret = 'never-echo-this';
assert.throws(() => replay(jsonl([{ ...meta, v: secret }, start])), e => /rules version mismatch/.test(e.message) && !e.message.includes(secret));
assert(!JSON.stringify(replay(jsonl([{ ...meta, key: secret }, start, { ...moves[1], s: JSON.stringify({ k: 'ready', proof: secret }) }]))).includes(secret));
assert.throws(() => replay(jsonl([meta, start, { k: 't', t: 1e9 }])), /invalid clock/);
assert.throws(() => replay(jsonl([meta, start, { ...moves[0], n: 2 }])), /invalid move order/);
console.log('dispute replay ok');
