// Offline daily seed calibration with the native judge. Two child processes at most.
'use strict';
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { promisify } = require('node:util');
const { VERSION } = require('../js/match.js');

const run = promisify(execFile);
const peoples = ['kiln', 'glass', 'night', 'due'];
const daysPerPeople = 100, choices = 5, target = 3500;
const empty = { on: false, name: '', people: '' };

async function candidate(judge, path, day, people, index, seed) {
  const game = `pick-${day}-${index}`;
  const rows = [
    { k: 'meta', game, v: VERSION },
    { k: 'start', seed, waves: 15, seats: [{ on: true, name: '', people }, empty, empty, empty] },
    { k: 'bot', p: 0, t: 3 },
    { k: 'result', status: 'abandoned', reason: 'empty', winner: 9, t: 99997 },
  ];
  writeFileSync(path, rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  const { stdout } = await run(judge, [path]);
  const answer = JSON.parse(stdout);
  const s = answer.simulation;
  assert(answer.game === game && answer.version === VERSION && answer.evidence === 'simulation' &&
    !answer.truncated && s.ended && [-1, 0, 1].includes(s.winner) && s.lamps.length === 2 &&
    s.lamps.every(h => Number.isInteger(h) && h >= 0 && h <= 2000) &&
    Number.isInteger(s.completed) && s.completed >= 0 && s.completed <= 15, `${game}: invalid judgment`);
  const won = s.winner === 0;
  const damage = 2000 - s.lamps[1];
  const score = won ? 1500 + damage + s.lamps[0] : s.sudden || s.winner === -1 ? 1500 + damage : 100 * s.completed;
  return { won, score, sudden: s.sudden, draw: s.winner === -1, gap: Math.abs(score - target) };
}

function summarize(matches) {
  const n = matches.length;
  const wins = matches.filter(m => m.won).length;
  const scores = matches.map(m => m.score).sort((a, b) => a - b);
  return {
    n, wins, winPct: +(100 * wins / n).toFixed(1),
    sudden: matches.filter(m => m.sudden).length, draws: matches.filter(m => m.draw).length,
    min: scores[0], median: (scores[(n - 1) >> 1] + scores[n >> 1]) / 2, max: scores[n - 1],
    meanGap: +(matches.reduce((sum, m) => sum + m.gap, 0) / n).toFixed(1),
  };
}

async function main() {
  assert(process.argv.length === 3, 'usage: node tests/daily-picks.js /path/to/judge');
  const judge = resolve(process.argv[2]);
  assert.equal((await run(judge, ['--version'])).stdout.trim(), VERSION, 'judge rules differ from checkout');
  const dir = mkdtempSync(join(tmpdir(), 'lamp-daily-picks-'));
  const results = peoples.map(() => ({ first: [], candidates: [], picked: [] }));
  let nextDay = 0, failed = false;
  async function lane(index) {
    const path = join(dir, `${index}.jsonl`);
    try {
      while (!failed && nextDay < daysPerPeople * peoples.length) {
        const day = nextDay++, p = day % peoples.length, seeds = new Set(), batch = [];
        // Fixed experiment stream for reproducibility, never used for live seeds.
        for (let i = 0; seeds.size < choices; i++) {
          seeds.add(createHash('sha256').update(`lampblack-daily-picks-v1:${day}:${i}`).digest().readUInt32LE());
        }
        for (const seed of seeds) {
          if (failed) return;
          batch.push(await candidate(judge, path, day, peoples[p], batch.length, seed));
        }
        const { first, candidates, picked } = results[p];
        first.push(batch[0]);
        candidates.push(...batch);
        picked.push(batch.reduce((best, m) => m.gap < best.gap ? m : best));
      }
    } catch (error) {
      failed = true;
      throw error;
    }
  }
  try {
    const lanes = await Promise.allSettled([lane(0), lane(1)]);
    for (const result of lanes) if (result.status === 'rejected') throw result.reason;
    const rows = [];
    for (const [p, { first, candidates, picked }] of results.entries()) {
      assert.equal(picked.length, daysPerPeople);
      assert.equal(candidates.length, daysPerPeople * choices);
      for (const [sample, matches] of Object.entries({ picked, first, candidates })) {
        rows.push({ people: peoples[p], sample, ...summarize(matches) });
      }
    }
    console.log(`Rules ${VERSION}. ${daysPerPeople} days per people, ${choices} native trials per day. Target ${target}.`);
    console.table(rows);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
