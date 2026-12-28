// Build a disposable server, never the release tree. Only this binary reads test clocks or pauses after admission.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const root = path.resolve(process.argv[2]), pin = process.argv[3];
assert(/^[0-9a-f]{64}$/.test(pin), 'Pass a disposable sign-in public key');
const source = path.resolve(__dirname, '../server'), cwd = fs.mkdtempSync(path.join(root, 'daily-src-'));
for (const file of fs.readdirSync(source)) if (/\.blood$|^package.lock$/.test(file)) fs.copyFileSync(path.join(source, file), path.join(cwd, file));
function patch(file, changes) {
  const dest = path.join(cwd, file + '.blood');
  let s = fs.readFileSync(dest, 'utf8');
  for (const [from, to] of changes) {
    const result = s.replace(from, to);
    assert.notEqual(result, s, String(from)); s = result;
  }
  fs.writeFileSync(dest, s);
}
patch('signin_settings', [[/const JWT_PIN_1: str = "[^"]*"/, `const JWT_PIN_1: str = "${pin}"`]]);
patch('limits', [['kind == "dailyStart" { 30u64 }', 'kind == "dailyStart" { 5000u64 }']]);
patch('main', [
  ['namespace lampblack', `namespace lampblack
priv fn fixture(dir: str, name: str, fallback: u64) -> u64 needs { std.sys.Fs } {
    let raw = bounded_text("$dir/$name", 32) catch { _ => return fallback }
    std.num.parse_u64(raw.trim()) ?? fallback
}`],
  ['w.daily_version = RULES_VERSION', `w.daily_version = (bounded_text("$dir/version", 64) catch { _ => RULES_VERSION }).trim().clone()
    w.away_limit = fixture(dir, "away", 300000) * 1000000
    w.daily_limit = fixture(dir, "max-clock", 60000)`],
  [/w.daily_wall = w.wall/g, 'w.daily_wall = fixture(dir, "clock", w.wall)'],
  ['if w.daily_wall != w.wall {', 'if w.daily_wall != fixture(dir, "clock", w.wall) {'],
  ['daily_counts(now)?', 'daily_counts(fixture(dir, "clock", now))?'],
  ['take(mut net, mut w, slot, text, now, mut st)?', `take(mut net, mut w, slot, text, now, mut st)?
                        if w.rows.len() > 0 && w.rows[0].text.starts_with("{\\"k\\":\\"kept\\"") && std.sys.Fs.exists("$dir/crash-start")? { std.sys.Clock.sleep(std.time.millis(30000)) }`],
]);
for (const args of [['pkg', 'fetch'], ['build', '-o', path.join(root, 'daily-test')]]) execFileSync('blood', args, { cwd, stdio: 'inherit' });
