#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const Daily = require('../js/daily.js'), Net = require('../js/net.js'), Match = require('../js/match.js');

// A lethal wave reached the lamp but does not count as completed. A draw uses lamp damage even before sudden death.
const S = { phase: 'over', wave: 2, waves: 15, sudden: false, teams: [{ core: 0 }, { core: 0 }], result: { win: -1 }, players: [{ stats: { leaks: 3 } }] };
const track = { lamps: '', core: 2000 };
Daily.mark(track, { teams: [{ core: 2000 }] });
const draw = Daily.result(S, track);
assert.equal(draw.score, 3500);
assert.equal(draw.lamps, '210000000000000');
assert.equal(Daily.result(S, track, false).score, 100);
S.result.win = 1; S.teams[1].core = 10;
assert.equal(Daily.result(S, track).score, 100);
S.sudden = true; S.wave = 15;
assert.equal(Daily.result(S, track).score, 3490);
const checked = { ...draw, state: 'checked', eligible: true, place: 7 };
assert.deepEqual(Daily.parts({ ...checked, draw: undefined }), [['Match points', 1500], ['Damage to rival lamp', 2000]]);
assert.equal(Daily.place({ ...checked, state: 'pending' }), 0);
assert.equal(Daily.place({ ...checked, eligible: false }), 0);
assert.equal(Daily.place(checked), 7);
const canvas = { getContext: () => ({ createLinearGradient: () => ({ addColorStop() {} }), fillRect() {}, fillText() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {} }) };
const pendingText = Daily.card(canvas, { ...checked, state: 'pending' }, '28 December 2026', 'Kiln Union');
assert.deepEqual([canvas.width, canvas.height], [1080, 1350]);
assert.doesNotMatch(pendingText, /#7/);
assert.match(pendingText, /Being checked\nhttps:\/\/play\.lampblack\.web\.id\/\?daily=share$/);
assert.match(Daily.card(canvas, checked, '28 December 2026', 'Kiln Union', 'My name'), /#7\nMy name\n/);

// Start is sent once. Losing its reply reads the board instead of silently sending another start.
(async () => {
  let kept = null;
  const sent = [], observed = [];
  const net = new Net('unused', { get: () => kept, set: v => { kept = v; } }, { checking: r => observed.push(r.game) });
  const ws = { readyState: 1, send: json => sent.push(JSON.parse(json)), close() {} };
  net.gone = false; net.authenticated = true; net.ws = ws;
  net.dailyStart(17);
  assert.deepEqual(sent.shift(), { k: 'dailyStart', v: Match.VERSION, n: 17 });
  net.drop(ws);
  clearTimeout(net.timer);
  net.ws = ws; net.authenticated = true;
  await net.flush();
  assert.deepEqual(sent.shift(), { k: 'daily', n: 17 });
  net.take({ k: 'daily', board: 17 });
  net.dailyResume();
  assert.deepEqual(sent.shift(), { k: 'dailyResume', v: Match.VERSION });
  net.take({ k: 'room', mode: 'daily', game: 'run', n: 17, id: 'ABCDE', you: 0, key: 'token', on: true });
  net.take({ k: 'start', seed: 7, waves: 15, seats: [{ on: true, name: 'Player', people: 'kiln' }, {}, {}, {}] });
  const match = net.match;
  assert.equal(match.daily().score, 0);
  assert.equal(kept.board, 17);
  net.finishDaily();
  assert.equal(kept.out, true);
  assert.deepEqual(sent.shift(), { k: 'out' });
  net.take({ k: 'checking', game: 'run', n: 17 });
  assert.equal(kept, null);
  assert.equal(net.match, null);
  assert.deepEqual(observed, ['run']);
  net.leave(false);
})().catch(error => { console.error(error); process.exitCode = 1; });
