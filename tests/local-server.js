// Local-only process harness shared by durability/browser checks. No packages; Node 24.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net'), { spawn } = require('node:child_process');
const { wait, scanBytes } = require('./queue.js');
async function freePort() {
  const s = net.createServer(); await new Promise((yes, no) => { s.once('error', no); s.listen(0, '127.0.0.1', yes); });
  const port = s.address().port; await new Promise(resolve => s.close(resolve)); return port;
}
async function localServer(binary, { port, tick = 5, grace = 30000, root } = {}) {
  assert(path.isAbsolute(binary) && fs.statSync(binary).isFile(), 'Supply absolute path to local server binary');
  tick = Number(tick); assert(Number.isSafeInteger(tick) && tick > 0, 'Invalid tick milliseconds');
  assert(Number.isSafeInteger(grace) && grace >= 0, 'Invalid grace milliseconds');
  root = root || fs.mkdtempSync(path.join(os.tmpdir(), 'lampblack-stress-')); fs.chmodSync(root, 0o700);
  const data = path.join(root, 'data'); fs.mkdirSync(data, { mode: 0o700 }); port = port || await freePort();
  let child, exit, log, generation = 0;
  const server = {
    root, data, port, url: `ws://127.0.0.1:${port}/ws`,
    async ok() {
      const response = await fetch(`http://127.0.0.1:${port}/ok`, { signal: AbortSignal.timeout(1000) });
      assert(response.ok, `GET /ok returned ${response.status}`);
      return response.json();
    },
    async start() {
      assert(!child, 'Server already running');
      log = fs.openSync(path.join(root, `server-${generation++}.log`), 'ax', 0o600);
      child = spawn(binary, [String(port), data, '*', String(grace), 'own', String(tick)], { stdio: ['ignore', log, log] });
      let spawnError;
      child.once('error', e => { spawnError = e; });
      exit = new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })));
      const until = Date.now() + 15000;
      while (Date.now() < until) {
        if (spawnError) throw spawnError;
        assert(child.exitCode === null && child.signalCode === null, 'Local server exited during startup; inspect private harness logs');
        try { const response = await fetch(`http://127.0.0.1:${port}/ok`, { signal: AbortSignal.timeout(500) }); if (response.ok) return; } catch (_) { }
        await wait(50);
      }
      throw new Error('Local server failed to answer /ok');
    },
    async kill() {
      if (!child) return;
      const killed = child.kill('SIGKILL'), result = await exit;
      fs.closeSync(log); child = null;
      assert(killed && result.signal === 'SIGKILL', 'Server must be killed, not already stopped');
    },
    scan(secrets) {
      const visit = dir => { for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, item.name); if (item.isDirectory()) visit(file); else if (item.isFile()) scanBytes(fs.readFileSync(file), secrets, `local persistence ${path.relative(root, file)}`);
      } };
      visit(data);
      for (const file of fs.readdirSync(root)) if (/^server-\d+\.log$/.test(file)) scanBytes(fs.readFileSync(path.join(root, file)), secrets, 'server stdout/stderr');
    },
    async close() { try { await server.kill(); } finally { fs.rmSync(root, { recursive: true, force: true }); } }
  };
  return server;
}
module.exports = { localServer, freePort };
