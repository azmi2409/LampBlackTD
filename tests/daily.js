// Node 24; disposable test binaries and loopback only. See --help.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs');
const { createPrivateKey, generateKeyPairSync } = require('node:crypto');
const { positive } = require('./queue.js');

const usage = `Usage:
  node tests/daily.js keygen PRIVATE_PEM                 # print throwaway JWT_PIN_1 public hex
  node tests/daily.js cases SERVER WORKER JUDGE OLD_JUDGE PRIVATE_PEM
  node tests/daily.js matrix SERVER WORKER JUDGE [300] [16]
  node tests/daily.js backlog SERVER WORKER JUDGE [100]

All binaries require absolute paths. SERVER is the isolated test build reading
DIR/clock (UTC epoch seconds), DIR/version, DIR/away (ms), DIR/max-clock (ticks)
and DIR/crash-start (pause after daily insert, before replying). Allow at least
300 daily starts per minute from loopback in this build. Cases need the keygen
pin and an OLD_JUDGE restamped to a distinct version, with unchanged JS rules.
Matrix uses DAILY_TICK_MS=4 by default. Backlog uses DAILY_LOAD_TICK_MS=50 and
fails above DAILY_LOAD_MAX_LATE_US=50000. Keep 50 ms for production pacing.
`;

async function main([mode, ...args]) {
  if (!mode || mode === '--help') { console.log(usage); return; }
  if (mode === 'keygen') {
    assert.equal(args.length, 1, usage);
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    fs.writeFileSync(args[0], privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
    console.log(publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'));
    return;
  }
  const [binary, worker, judge, fourth, fifth] = args;
  if (mode === 'cases') {
    assert.equal(args.length, 5, usage);
    assert((fs.statSync(fifth).mode & 0o077) === 0, 'Throwaway private key file must be mode 0600');
    const key = createPrivateKey(fs.readFileSync(fifth)); assert.equal(key.asymmetricKeyType, 'ed25519');
    return require('./daily-cases.js').cases({ binary, worker, judges: [judge, fourth] }, key);
  }
  if (mode === 'matrix' || mode === 'backlog') {
    assert(args.length >= 3 && args.length <= (mode === 'matrix' ? 5 : 4), usage);
    const n = fourth == null ? undefined : positive(fourth, 'runs'), width = fifth == null ? undefined : positive(fifth, 'batch width');
    return require('./daily-load.js')[mode]({ binary, worker, judges: [judge] }, n, width);
  }
  throw new Error(usage);
}

main(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
