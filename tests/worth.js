// How far does each army of equal cost get? Shows which fighters are too strong or weak.
const Sim = require('../js/sim.js');
const mk = (S, list) => { let i = 0; const rows = { front: 1, strike: 2, back: 4 }, used = new Set(); S.players[0].brass = 1e6;
  for (const [t, n, l] of list) for (let k = 0; k < n; k++) { let r = rows[Sim.FIGHTERS[t].role], c = 0; const cs = [2, 3, 1, 4, 0, 5]; while (used.has(cs[c] + ',' + r)) { if (++c > 5) { c = 0; r = (r + 1) % 7; } } used.add(cs[c] + ',' + r); const q = Sim.command(S, 0, { k: 'build', type: t, c: cs[c], r }); for (let u = 1; u < (l || 1); u++) Sim.command(S, 0, { k: 'up', id: q.id, ...(u === 2 && Sim.PEOPLES[S.players[0].people].jobs.includes(t) ? { path: 1 } : {}) }); } };
const total = list => list.reduce((s, [t, n, l]) => s + n * (Sim.cost(t, 'kiln') + Sim.CFG.UP_COST.slice(0, (l || 1) - 1).reduce((a, b) => a + Math.round(Sim.cost(t, 'kiln') * b), 0)), 0);
const armies = { guard: [['guard', 1]], blade: [['blade', 1]], gun: [['gun', 1]], burst: [['burst', 1]], mender: [['mender', 1]], breaker: [['breaker', 1]] };
const budget = +process.argv[2] || 900, lv = +process.argv[3] || 1, w0 = +process.argv[4] || 1;
const base = [['guard', 3, lv]];
for (const t of Object.keys(armies)) {
  const S = Sim.create(5, [0, 0, 0, 0].map(() => ({ name: '' })));
  const n = Math.round((budget - total(base)) / total([[t, 1, lv]])); mk(S, base.concat([[t, n, lv]]));
  const row = []; for (let w = w0; w < w0 + 8 && w <= S.waves; w++) { const f = Sim.forecast(S, 0, w); row.push(String(f.leaks).padStart(3) + '/' + f.time.toFixed(0)); }
  console.log(t.padEnd(7), n, row.join('  '));
}
const S = Sim.create(5, [0, 0, 0, 0].map(() => ({ name: '' }))); mk(S, [['guard', 3, lv], ['blade', 2, lv], ['gun', 3, lv], ['burst', 2, lv], ['mender', 1, lv], ['breaker', 1, lv]]);
console.log('mixed', total([['guard', 3, lv], ['blade', 2, lv], ['gun', 3, lv], ['burst', 2, lv], ['mender', 1, lv], ['breaker', 1, lv]]), Array.from({ length: 8 }, (_, i) => { if (w0 + i > S.waves) return ''; const f = Sim.forecast(S, 0, w0 + i); return f.leaks + '/' + f.time.toFixed(0); }).join('  '));
