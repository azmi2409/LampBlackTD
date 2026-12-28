// node tests/browser-queue.js /absolute/path/to/lampblack [matches=1] [tick_ms=50] [screenshots_dir]
// Host browsers + Linux Docker server: node tests/browser-queue.js ws://127.0.0.1:8123/ws [matches=1] [tick_ms_unused=50] [screenshots_dir]
// URL mode requires caller-owned isolated local DB and delegates persistence scans to tests/durability.js.
// Recommended UI clock: ./lampblack 8123 /tmp/PRIVATE-DATA '*' 30000 own 50 (TICK_MS=50; normal game speed).
// Queue headless integration/durability may use TICK_MS=5; browser completion intentionally keeps normal render/game pacing.
// Node 24, locally installed playwright plus real Google Chrome and Firefox. No installation/download performed here.
// Two isolated profiles: Chrome phone and Firefox desktop. Real UI registration, queue and results.
// All networking stays on loopback. New private server DB; no external target/live game. Screenshots never contain recovery/seat seeds.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http');
const Q = require('./queue.js'), { localServer } = require('./local-server.js');
const ROOT = path.resolve(__dirname, '..');
const ranked = process.argv.includes('--ranked');
async function main() {
  if (process.argv[2] === '--help') { console.log('node tests/browser-queue.js /absolute/local/lampblack [matches=1] [tick_ms=50] [screenshots_dir]\nnode tests/browser-queue.js ws://127.0.0.1:8123/ws [matches=1] [unused=50] [screenshots_dir]\nRequires existing playwright, Google Chrome (channel chrome; CHROME_EXECUTABLE_PATH optional), Firefox (FIREFOX_EXECUTABLE_PATH optional). Chrome phone and Firefox desktop, real queue to completion. UI-only actions, screen bounds/PNG checks, final hash and winner comparison, plaintext WS scans. Binary mode creates/deletes isolated DB and scans DB/logs. URL mode uses caller-owned isolated local server (e.g. Docker); run durability.js for persistence scans. Redacted screenshots retained. Allow 35 minutes/match at normal server clock. UI requires server port8123.'); return; }
  const count = Q.positive(process.argv[3] || 1, 'matches'), screenshots = process.argv[5] ? path.resolve(process.argv[5]) : fs.mkdtempSync(path.join(os.tmpdir(), 'lampblack-browser-screens-'));
  fs.mkdirSync(screenshots, { recursive: true, mode: 0o700 });
  const { chromium, firefox } = require('playwright'), target = process.argv[2];
  const server = target && target.startsWith('ws:') ? null : await localServer(target, { port: 8123, tick: process.argv[4] || 50 });
  if (!server) { const url = new URL(Q.localURL(target)); assert.equal(url.port, '8123', 'UI uses local server port8123'); assert.equal(url.pathname, '/ws'); }
  const secrets = new Set(), wires = [], browsers = [], crew = [], errors = [];
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' };
  const web = http.createServer((req, res) => {
    let file;
    try { file = path.resolve(ROOT, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname)); } catch (_) { res.writeHead(400).end(); return; }
    if (file === ROOT) file = path.join(ROOT, 'index.html');
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream'); res.setHeader('Cache-Control', 'no-store');
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    });
  });
  const screen = async (q, label, controls) => {
    const page = q.page;
    const state = await page.evaluate(ids => {
      const visible = el => !!el && !el.hidden && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
      return { width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth > innerWidth + 1,
        controls: ids.map(id => { const el = document.querySelector(id), b = el && el.getBoundingClientRect(); return { id, visible: visible(el), x: b && b.x, y: b && b.y, right: b && b.right, bottom: b && b.bottom }; }) };
    }, controls);
    assert.equal(state.width, q.viewport.width); assert.equal(state.height, q.viewport.height); assert(!state.overflow, `${q.tag}/${label}: horizontal overflow`);
    for (const c of state.controls) assert(c.visible && c.x >= -1 && c.y >= -1 && c.right <= state.width + 1 && c.bottom <= state.height + 1, `${q.tag}/${label}: ${c.id} outside screen`);
    // Recovery and private account details are always masked, including any future accidental overlay.
    const image = await page.screenshot({ path: path.join(screenshots, `${q.tag}-${label}.png`), fullPage: false, mask: [page.locator('#recoveryCode'), page.locator('#recoverCode')] });
    assert.equal(image.readUInt32BE(16), q.viewport.width); assert.equal(image.readUInt32BE(20), q.viewport.height); assert(image.length > 4000, `${q.tag}/${label}: empty screenshot`);
    q.images.set(label, image);
  };
  const observe = q => q.page.on('websocket', ws => {
    if (new URL(ws.url()).hostname !== '127.0.0.1') errors.push('Browser WS left local target');
    const frame = (direction, event) => {
      let m; try { m = JSON.parse(String(event.payload)); } catch (_) { errors.push('Non-JSON WS frame'); return; }
      if (direction === 'in' && m.k === 'credentials') {
        if (secrets.has(m.key) || secrets.has(m.recovery)) errors.push('Repeated credential issuance');
        for (const field of ['key', 'recovery']) if (m[field]) { secrets.add(m[field]); if (field === 'recovery') q.recovery = m[field]; delete m[field]; }
      }
      if (direction === 'in' && m.k === 'room') {
        if (m.key) { secrets.add(m.key); if (q.room !== m.id) delete m.key; }
        q.room = m.id; q.side = m.you >> 1; if (m.mode !== (ranked ? 'ranked' : 'queue')) errors.push('Wrong match mode');
      }
      if (direction === 'out' && (m.k === 'fp' || m.k === 'end')) q.checks.set(m.k === 'fp' ? `wave:${m.w}` : 'end', { hash: m.h, winner: m.win });
      if (direction === 'in' && m.k === 'done') { q.done++; q.result = m; }
      if (direction === 'in' && m.k === 'disputed') errors.push('Disputed browser match');
      if (direction === 'in' && m.k === 'leaderboard') q.board = m;
      if (direction === 'in' && (m.k === 'split' || m.k === 'no')) errors.push(`Server ${m.k}: ${m.why || ''}`);
      wires.push(JSON.stringify(m));
    };
    ws.on('framesent', event => frame('out', event)); ws.on('framereceived', event => frame('in', event));
  });
  try {
    if (server) await server.start();
    await new Promise((resolve, reject) => { web.once('error', reject); web.listen(0, '127.0.0.1', resolve); });
    const origin = `http://127.0.0.1:${web.address().port}`;
    browsers.push(await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROME_EXECUTABLE_PATH ? { executablePath: process.env.CHROME_EXECUTABLE_PATH } : { channel: 'chrome' }) }));
    browsers.push(await firefox.launch({ firefoxUserPrefs: { 'webgl.force-enabled': true }, ...(process.env.FIREFOX_EXECUTABLE_PATH ? { executablePath: process.env.FIREFOX_EXECUTABLE_PATH } : {}) }));
    let registration = 0;
    for (let b = 0; b < browsers.length; b++) {
      const viewport = b ? { width: 1280, height: 800 } : { width: 390, height: 780 };
      const context = await browsers[b].newContext({ viewport, deviceScaleFactor: 1 }), page = await context.newPage();
      const q = { tag: `${b ? 'firefox' : 'chrome'}-${viewport.width}`, viewport, context, page, done: 0, checks: new Map(), images: new Map() }; crew.push(q); observe(q);
      page.setDefaultTimeout(90000);
      page.on('pageerror', err => errors.push(`${q.tag}: ${err.name} on page`));
      // Prevent accidental external requests instead of relying on page content to stay local.
      await context.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.pathname.endsWith('/three@0.149.0/build/three.min.js')) return route.fulfill({ path: path.join(path.dirname(require.resolve('three')), 'three.min.js'), contentType: 'text/javascript' });
        return ['127.0.0.1', 'localhost'].includes(u.hostname) ? route.continue() : route.abort();
      });
      await page.goto(origin); await page.locator('#enter').waitFor();
      if (await page.locator('#fail').isVisible()) throw Error(`${q.tag}: ${await page.locator('#fail').innerText()}`);
      await page.locator('#enter').click(); await page.locator('#load').waitFor({ state: 'hidden' });
      await page.locator('#play').click(); await page.locator('#guestB').click(); await screen(q, 'register', ['#myName', '#registerB']);
      if (registration) await Q.wait(Math.max(0, registration + 6500 - Date.now())); registration = Date.now();
      await page.locator('#myName').fill(`B${process.pid.toString(36)}${crew.length}`); await page.locator('#registerB').click();
      await page.locator('#credentialsDoneB').waitFor(); assert(q.recovery, 'One-time recovery must be issued');
      const persisted = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
      Q.scanBytes(JSON.stringify(persisted), new Set([q.recovery]), 'browser storage recovery');
      assert(persisted.local['lampblack-account'], 'Registered account must persist for reload');
      await screen(q, 'issued', ['#copyRecoveryB', '#credentialsDoneB']);
      await page.locator('#copyRecoveryB').click();
      await page.getByRole('button', { name: /Copied|Select the code to copy/ }).waitFor();
      await page.locator('#credentialsDoneB').click(); await screen(q, 'account', ['#queueB']);
      if (ranked) {
        await page.locator('#rankedB').click();
        await screen(q, 'ranked', ['#rankedB', '#unrankedB', '#queueB', '#leaderboardB']);
        assert.match(await page.locator('.rating-line').innerText(), /1000 MMR/);
      }
      console.log(q.tag, 'registered');
    }
    for (let n = 0; n < count; n++) {
      for (const q of crew) { q.checks.clear(); q.room = null; }
      const expected = n + 1;
      await crew[0].page.locator('#queueB').click();
      await crew[0].page.locator('#waitTime').waitFor();
      await screen(crew[0], 'waiting', ['#waitTime', '#cancelB']);
      await crew[1].page.locator('#queueB').click();
      await Promise.all(crew.map(q => q.page.waitForFunction(() => window.Lampblack && window.Lampblack.playing, null, { timeout: 30000 })));
      if (ranked) for (const key of ['1', 'ArrowRight', 'Enter']) await crew[0].page.keyboard.press(key);
      await Promise.all(crew.map(q => screen(q, `match-${n + 1}`, ['#stage'])));
      if (server) server.scan(secrets);
      Q.scanWires(wires, secrets);
      const until = Date.now() + 35 * 60 * 1000;
      while (crew.some(q => q.done < expected)) {
        assert(Date.now() < until, 'Real browser queue did not complete within 35 minutes'); assert.equal(errors.length, 0, errors[0]);
        await Q.wait(250);
      }
      assert.equal(new Set(crew.map(q => q.room)).size, 1, 'Real browsers must share one queue room');
      const keys = new Set(crew.flatMap(q => [...q.checks.keys()])); assert(keys.has('end')); assert([...keys].some(key => key.startsWith('wave:')));
      let comparisons = 0;
      for (const key of keys) {
        const reports = crew.map(q => q.checks.get(key)).filter(Boolean); assert(reports.length >= 2, 'Need cross-browser fingerprint reports');
        for (const report of reports.slice(1)) { assert.equal(report.hash, reports[0].hash, `Cross-browser ${key} mismatch`); comparisons++; }
        if (key === 'end') { assert.equal(reports.length, crew.length); assert([-1, 0, 1].includes(reports[0].winner)); for (const r of reports) assert.equal(r.winner, reports[0].winner); }
      }
      for (const q of crew) {
        assert.equal(q.done, expected, 'Exact browser finished count'); await q.page.locator('#queueAgainB').waitFor(); await screen(q, `result-${n + 1}`, ['#queueAgainB', '#toMenu']);
        assert(!q.images.get(`match-${n + 1}`).equals(q.images.get(`result-${n + 1}`)), 'Match/result screens must differ');
        if (ranked) {
          const { before, after, delta, win, played } = q.result;
          assert.equal(win, q.checks.get('end').winner); assert.equal(after - before, delta); assert.equal(played, expected);
          if (!n) assert.equal(after, win === -1 ? 1032 : win === q.side ? 1138 : 927);
          const text = await q.page.locator('#ratingDelta').innerText();
          assert(text.includes(`${before} to ${after} MMR (${delta > 0 ? '+' : ''}${delta})`), 'Wrong MMR shown');
          await q.page.locator('#over #leaderboardB').click();
          await q.page.locator('#leaderboard .your-place').waitFor();
          await screen(q, `board-${expected}`, ['.your-place', '#boardBackB']);
          assert.equal(q.board.me.mmr, after); assert.equal(q.board.me.played, expected);
          assert.equal(q.board.me.place, 0); assert((await q.page.locator('.your-place').innerText()).includes(`${after} MMR`));
          assert.deepEqual(await q.page.locator('#leaderboard tbody th').allTextContents(), q.board.top.map(row => row.name));
          console.log(q.tag, { before, after, delta, played, placed: q.board.top.length });
          await q.page.locator('#boardBackB').click();
        } else await q.page.locator('#queueAgainB').click();
      }
      Q.scanWires(wires, secrets); wires.length = 0; console.log(JSON.stringify({ finished: n + 1, comparisons, browsers: crew.length }));
      if (n + 1 < count) await Q.wait(2200);
    }
    for (const q of crew) {
      const { page } = q, original = q.recovery;
      await page.locator('#accountB').click(); await screen(q, 'recover', ['#deleteB', '#recoverCode', '#recoverB']);
      await page.locator('#recoverCode').fill(original); await page.locator('#recoverB').click();
      await page.locator('#credentialsDoneB').waitFor(); assert(q.recovery !== original, 'Recovery must rotate credentials');
      await page.locator('#credentialsDoneB').click(); await page.locator('#accountB').click(); await page.locator('#deleteB').click();
      await screen(q, 'delete', ['#deleteConfirmB']); await page.locator('#deleteConfirmB').click(); await page.locator('#guestB').waitFor();
      assert(await page.evaluate(() => !localStorage.getItem('lampblack-account')), 'Deletion must clear local credentials');
    }
    assert.equal(errors.length, 0, errors[0]);
    if (server) { await server.kill(); server.scan(secrets); }
    Q.scanWires(wires, secrets);
    console.log(JSON.stringify({ finished: count, screens: screenshots, profiles: crew.map(q => q.tag) }));
  } finally {
    for (const browser of browsers) await browser.close(); if (web.listening) await new Promise(resolve => web.close(resolve)); if (server) await server.close();
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
