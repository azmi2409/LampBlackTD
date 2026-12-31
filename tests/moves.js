// node tests/moves.js: every move the rules know reaches them online too. A move that Match.clean doesn't know would answer "Unknown command" there.
const assert = require('assert'), Sim = require('../js/sim.js'), Match = require('../js/match.js');
const known = [...new Set([...Sim.command.toString().matchAll(/cmd\.k === '(\w+)'/g)].map(m => m[1]))];
assert(known.length > 14 && known.includes('over') && known.includes('dare') && known.includes('move'), known.join());
for (const k of known) assert.equal(Match.clean({ k, at: [0, 0], c: 1, r: 1, x: 5, y: 5, type: 'guard', item: 'ember', element: 'Fire', target: 2 }).k, k, `"${k}" is dropped online`);
console.log('moves ok,', known.length, 'kinds:', known.join(' '));
