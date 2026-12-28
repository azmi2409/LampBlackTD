// The sculpted bodies (js/sculpt.js) are whole: every one a fighter asks for is there, and its points, bones and triangles add up.
const fs = require('fs'), path = require('path'); require('../js/sculpt.js');
const asked = new Set(fs.readFileSync(path.join(__dirname, '../js/fighters.js'), 'utf8').match(/'(?:kiln|glass|night|due|bat|hog|rat)_[a-z]+'/g).map(s => s.slice(1, -1))), bad = [];
for (const name of asked) if (!Sculpted[name]) bad.push(name + ' is missing');
for (const name in Sculpted) {
  const [n, tris, text] = Sculpted[name], d = Buffer.from(text, 'base64'); if (!asked.has(name)) bad.push(name + ' is not used');
  if (d.length !== n * 16 + tris * 6) { bad.push(name + ' has the wrong size'); continue; }
  const edges = new Map(); let out = 0, bone = 0;
  for (let i = 0; i < n; i++) if (d[n * 12 + i * 4] > 15 || d[n * 12 + i * 4 + 1] > 15 || d[n * 12 + i * 4 + 3] > 6) bone++;
  for (let t = 0; t < tris; t++) { const p = [0, 1, 2].map(k => d.readUInt16LE(n * 16 + t * 6 + k * 2)); for (let k = 0; k < 3; k++) { if (p[k] >= n) out++; const e = [p[k], p[(k + 1) % 3]].sort((a, b) => a - b).join(); edges.set(e, (edges.get(e) || 0) + 1); } }
  const open = [...edges.values()].filter(v => v % 2).length; if (out || bone || open) bad.push(`${name}: ${out} points out of range, ${bone} unknown bones or materials, ${open} open edges`);
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); } console.log('sculpt ok,', asked.size, 'bodies');
