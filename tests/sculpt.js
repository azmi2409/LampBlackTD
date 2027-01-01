// The sculpted bodies, robots, bosses, oil pump, and city architecture (js/sculpt.js) are whole: every mesh is present and its packed bytes and indices add up.
const fs = require('fs'), path = require('path'); require('../js/sculpt.js');
const asked = new Set(fs.readFileSync(path.join(__dirname, '../js/fighters.js'), 'utf8').match(/'(?:kiln|glass|night|due|bat|hog|rat)_[a-z]+'/g).map(s => s.slice(1, -1))), bad = [];
const asBuf = x => x instanceof Uint8Array ? Buffer.from(x.buffer, x.byteOffset, x.byteLength) : Buffer.from(x, 'base64');
for (const name of asked) if (!Sculpted[name]) bad.push(name + ' is missing');
for (const name in Sculpted) {
  const [n, tris, text] = Sculpted[name], d = asBuf(text); if (!asked.has(name)) bad.push(name + ' is not used');
  if (d.length !== n * 16 + tris * 6) { bad.push(name + ' has the wrong size'); continue; }
  const edges = new Map(); let out = 0, bone = 0;
  for (let i = 0; i < n; i++) if (d[n * 12 + i * 4] > 15 || d[n * 12 + i * 4 + 1] > 15 || d[n * 12 + i * 4 + 3] > 6) bone++;
  for (let t = 0; t < tris; t++) { const p = [0, 1, 2].map(k => d.readUInt16LE(n * 16 + t * 6 + k * 2)); for (let k = 0; k < 3; k++) { if (p[k] >= n) out++; const e = [p[k], p[(k + 1) % 3]].sort((a, b) => a - b).join(); edges.set(e, (edges.get(e) || 0) + 1); } }
  const open = [...edges.values()].filter(v => v % 2).length; if (out || bone || open) bad.push(`${name}: ${out} points out of range, ${bone} unknown bones or materials, ${open} open edges`);
}
const wantBots = ['tick', 'runner', 'eye', 'shutter', 'stamp', 'courier', 'clerk', 'mortar', 'puller', 'wrecker', 'bailiff', 'eviction', 'auditor', 'bailiff_wreck', 'eviction_wreck', 'auditor_wreck'];
for (const name of wantBots) if (!SculptedRobots[name]) bad.push('robot ' + name + ' is missing');
for (const name in SculptedRobots) {
  const [n, tris, isWreck, text] = SculptedRobots[name], d = asBuf(text);
  const nb = d.readUInt16LE(0), nw = d.readUInt16LE(2);
  const wantLen = 4 + nb * 26 + nw * 16 + n * (isWreck ? 16 : 14) + tris * 6;
  if (d.length !== wantLen) { bad.push(`robot ${name} wrong size (${d.length} != ${wantLen})`); continue; }
  const oIdx = wantLen - tris * 6; let out = 0;
  for (let t = 0; t < tris * 3; t++) if (d.readUInt16LE(oIdx + t * 2) >= n) out++;
  if (out) bad.push(`robot ${name}: ${out} indices out of range`);
}
if (!SculptedModels.mill) bad.push('model mill is missing');
else {
  const [n, tris, text] = SculptedModels.mill, d = asBuf(text);
  if (d.length !== n * 26 || n !== tris * 3) bad.push('model mill has the wrong size');
}
const wantCity = ['city_0_low', 'city_0_high', 'city_1_low', 'city_1_high', 'city_far', 'city_siren', 'home_kiln_low', 'home_kiln_high', 'home_glass_low', 'home_glass_high', 'home_night_low', 'home_night_high', 'home_due_low', 'home_due_high'];
for (const name of wantCity) if (!SculptedCity[name]) bad.push('city ' + name + ' is missing');
for (const name in SculptedCity) {
  const [n, tris, , text] = SculptedCity[name], d = asBuf(text);
  if (d.length !== n * 12 || n !== tris * 3) bad.push(`city ${name} wrong size`);
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('sculpt ok,', asked.size, 'bodies,', Object.keys(SculptedRobots).length, 'robots,', Object.keys(SculptedModels).length, 'models,', Object.keys(SculptedCity).length, 'city meshes');
