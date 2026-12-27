import assert from 'node:assert/strict';
import { createPublicKey, generateKeyPairSync, randomBytes, verify } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { jwtVerify, SignJWT } from 'jose';
import WebSocket, { WebSocketServer } from 'ws';
import { createAuth } from './auth.ts';
import cleanup, { purgeUsers } from './cleanup.ts';
import { createService } from './index.ts';
import { authPool, branch, publicHex, sha256 } from './settings.ts';

const authOrigin = 'http://localhost:3000';
const game = 'http://localhost:8000';
const startBody = 'application/x-www-form-urlencoded';
const signingPair = generateKeyPairSync('ed25519');
const env = {
  AUTH_COOKIE_SECRET: randomBytes(32).toString('hex'),
  AUTH_JWT_PRIVATE_KEY: signingPair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  AUTH_GOOGLE_ENABLED: '1', AUTH_GOOGLE_ID: 'google-id', AUTH_GOOGLE_SECRET: 'google-secret',
  AUTH_TWITTER_ENABLED: '1', AUTH_TWITTER_ID: 'twitter-id', AUTH_TWITTER_SECRET: 'twitter-secret',
  AUTH_GITHUB_ENABLED: '1', AUTH_GITHUB_ID: 'github-id', AUTH_GITHUB_SECRET: 'github-secret',
};

function post(path: string, contentType: string, body: string, headers: Record<string, string> = {}) {
  return new Request(`${authOrigin}${path}`, {
    method: 'POST', headers: { Origin: game, 'Content-Type': contentType, ...headers }, body,
  });
}

function oauthForm(provider: string, verifier: string) {
  return new URLSearchParams({ provider, challenge: sha256(verifier) }).toString();
}

test('public routes deny direct auth APIs, cross-origin login and credentialed redemption', async () => {
  const pool = authPool('postgres://test@localhost:1/test');
  try {
    const service = createService(pool, { ...env, AUTH_TWITTER_ENABLED: '0' });
    const prodService = createService(pool, { ...env, NEON_BRANCH_ID: branch });
    assert.throws(() => createService(pool, { ...env, NEON_BRANCH_ID: 'br-preview-other' }), /branch not allowed/);
    const nativeUrl = 'https://native.neon.tech/providers';
    assert.equal((await prodService(new Request(nativeUrl))).status, 404);
    assert.equal((await prodService(new Request(nativeUrl, { headers: {
      'x-forwarded-host': 'auth.lampblack.web.id', Origin: game,
    } }))).status, 403);
    const show = await service(new Request(`${authOrigin}/providers`, { headers: { Origin: game } }));
    assert.deepEqual(await show.json(), { providers: ['google', 'github'] });
    assert.equal(show.headers.get('Access-Control-Allow-Origin'), game);
    assert.equal(show.headers.get('Access-Control-Allow-Credentials'), null);
    assert.equal(show.headers.get('Cache-Control'), 'no-store');
    const start = oauthForm('google', 'a'.repeat(64));
    assert.equal((await service(post('/api/auth/sign-in/social', startBody, start))).status, 404);
    for (const path of ['/api/auth/token', '/api/auth/jwks', '/api/auth/get-session']) {
      assert.equal((await service(new Request(`${authOrigin}${path}`))).status, 404);
    }
    for (const origin of ['null', 'https://evil.invalid', `${game}.evil.invalid`]) {
      const denied = await service(post('/start', startBody, start, { Origin: origin }));
      assert.equal(denied.status, 403);
      assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null);
    }
    assert.equal((await service(post('/start', startBody, start, { 'Sec-Fetch-Mode': 'cors' }))).status, 403);
    assert.equal((await service(post('/start', startBody, `${start}&provider=github`))).status, 400);
    assert.equal((await service(post('/start', startBody, oauthForm('twitter', 'a'.repeat(64))))).status, 400);
    assert.equal((await service(post('/start', startBody, 'a'.repeat(513)))).status, 400);
    assert.equal((await service(post('/redeem', 'application/json', '{}', { Cookie: 'test=1' }))).status, 403);
    assert.equal((await service(post('/redeem', 'text/plain', '{}'))).status, 415);
    assert.equal((await service(post('/redeem', 'application/json', '{"verifier":"bad"}'))).status, 400);
    const preflight = (requestedHeaders: string) => service(new Request(`${authOrigin}/redeem`, {
      method: 'OPTIONS', headers: { Origin: game, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': requestedHeaders },
    }));
    assert.equal((await preflight('authorization, content-type')).status, 403);
    assert.equal((await preflight('content-type')).status, 204);
    const fakeTrigger = new Request(`${authOrigin}/`, {
      method: 'POST', body: JSON.stringify({ invocation_id: 'spoof' }),
    });
    assert.equal((await cleanup.fetch(fakeTrigger)).status, 403);
  } finally {
    await pool.end();
  }
});

const testDatabase = process.env.AUTH_TEST_DATABASE_URL;
test('real Better Auth callbacks bind one verifier and persist only minimal identity', { skip: !testDatabase }, async (t) => {
  const adminUrl = new URL(testDatabase!);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(adminUrl.hostname), 'Use disposable local PostgreSQL');
  const admin = authPool(adminUrl.href);
  t.after(() => admin.end());
  const db = `auth_test_${randomBytes(8).toString('hex')}`;
  await admin.query(`CREATE DATABASE ${db}`);
  const appUrl = new URL(adminUrl);
  appUrl.pathname = `/${db}`;
  const pool = authPool(appUrl.href);
  t.after(async () => {
    await pool.end();
    // Keep teardown independent from the admin pool hook order.
    const cleanupPool = authPool(adminUrl.href);
    try { await cleanupPool.query(`DROP DATABASE ${db}`); } finally { await cleanupPool.end(); }
  });
  for (const path of ['better-auth.sql', 'handoff.sql']) {
    await pool.query(await readFile(new URL(path, import.meta.url), 'utf8'));
  }

  const spy = (['error', 'warn', 'log'] as const).map((level) => t.mock.method(console, level, () => {}));
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const providerJwt = (aud: string) => new SignJWT({ email: 'private@external.invalid', name: 'Private Name', picture: 'private-image' })
    .setProtectedHeader({ alg: 'RS256', kid: 'test' }).setSubject('42').setIssuedAt()
    .setIssuer('https://accounts.google.com').setAudience(aud).setExpirationTime('5m').sign(rsa.privateKey);
  const validIdToken = await providerJwt('google-id');
  const badIdToken = await providerJwt('another-client');
  const profile = { id: 42, email: 'private@external.invalid', name: 'Private Name', avatar_url: 'private-image' };
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const href = input instanceof Request ? input.url : input.toString();
    requests.push(href);
    const tokens = { access_token: 'provider-bearer', refresh_token: 'provider-refresh', expires_in: 3600, scope: 'provider-scope' };
    if (href === 'https://oauth2.googleapis.com/token') {
      return Response.json({ ...tokens, id_token: `${init?.body}`.includes('wrong-aud') ? badIdToken : validIdToken });
    }
    if (href === 'https://github.com/login/oauth/access_token' || href === 'https://api.x.com/2/oauth2/token') return Response.json(tokens);
    if (href === 'https://api.github.com/user') return Response.json(profile);
    if (href === 'https://api.x.com/2/users/me') return Response.json({ data: { ...profile, id: '42' } });
    if (href === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [{ ...rsa.publicKey.export({ format: 'jwk' }), kid: 'test' }] });
    throw new Error('Unexpected provider request');
  });

  const service = createService(pool, env);
  const begin = async (provider: string) => {
    const verifier = randomBytes(32).toString('hex');
    const raw = oauthForm(provider, verifier);
    const res = await service(post('/start', startBody, raw, { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' }));
    assert.equal(res.status, 303);
    const url = new URL(res.headers.get('Location')!);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.searchParams.get('redirect_uri'), `${authOrigin}/api/auth/callback/${provider}`);
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(!url.searchParams.get('scope')?.includes('email'));
    assert.ok(!url.href.includes(verifier));
    assert.match(res.headers.get('Set-Cookie')!, /lampblack\.state=.*Path=\/api\/auth\/callback;.*HttpOnly; SameSite=Lax/i);
    assert.equal(res.headers.getSetCookie().length, 1);
    return { verifier, raw, provider, state: url.searchParams.get('state')!, cookie: res.headers.get('Set-Cookie')!.split(';')[0] };
  };
  const redeem = (verifier: string) => service(post('/redeem', 'application/json', JSON.stringify({ verifier })));
  const complete = (flow: { provider: string; state: string; cookie: string }, options: { provider?: string; cookie?: string; code?: string } = {}) =>
    service(new Request(`${authOrigin}/api/auth/callback/${options.provider ?? flow.provider}?${new URLSearchParams({
      state: flow.state, code: options.code ?? 'provider-code',
    })}`, { headers: { Cookie: options.cookie ?? flow.cookie } }));

  const google = await begin('google');
  assert.equal((await redeem(google.verifier)).status, 202);
  assert.equal((await redeem(sha256(google.verifier))).status, 410);
  const duplicateStart = await service(post('/start', startBody, google.raw));
  assert.equal(duplicateStart.headers.get('Location'), `${game}/?signin=error`);
  assert.equal((await complete(google, { provider: 'github' })).headers.get('Location'), `${game}/?signin=error`);
  assert.equal((await complete(google, { cookie: 'wrong-cookie=1' })).headers.get('Location'), `${game}/?signin=error`);
  assert.equal(requests.length, 0);
  const callback = await complete(google);
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get('Location'), `${game}/?signin=return`);
  assert.ok(!callback.headers.getSetCookie().some((cookie) => cookie.includes('session_token')));
  assert.equal((await complete(google)).headers.get('Location'), `${game}/?signin=error`);
  const results = await Promise.all([redeem(google.verifier), redeem(google.verifier)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 410]);
  const { token } = await results.find((r) => r.ok)!.json();
  const { payload, protectedHeader } = await jwtVerify(token, signingPair.publicKey, {
    issuer: authOrigin, audience: 'lampblack-game', algorithms: ['EdDSA'],
  });
  assert.deepEqual(protectedHeader, { alg: 'EdDSA' });
  assert.deepEqual(Object.keys(payload).sort(), ['aud', 'exp', 'iat', 'iss', 'jti', 'sub']);
  assert.match(payload.sub!, /^[A-Za-z0-9]{1,128}$/);
  assert.match(payload.jti!, /^[0-9a-f]{32}$/);
  assert.equal(payload.exp! - payload.iat!, 60);
  assert.equal((await pool.query('SELECT id FROM lampblack_auth.session')).rowCount, 0);

  const rejectedGoogle = await begin('google');
  assert.equal((await complete(rejectedGoogle, { code: 'wrong-aud' })).headers.get('Location'), `${game}/?signin=error`);
  assert.equal((await redeem(rejectedGoogle.verifier)).status, 202);
  await pool.query(`UPDATE lampblack_auth.handoff SET expires_at = now() - interval '1 second' WHERE challenge = $1`, [sha256(rejectedGoogle.verifier)]);
  assert.equal((await redeem(rejectedGoogle.verifier)).status, 410);

  for (const provider of ['github', 'twitter']) {
    const flow = await begin(provider);
    assert.equal((await complete(flow)).headers.get('Location'), `${game}/?signin=return`);
    assert.equal((await redeem(flow.verifier)).status, 200);
  }
  assert.deepEqual(requests.filter((url) => url.includes('/users/me')), ['https://api.x.com/2/users/me']);
  assert.ok(!requests.some((url) => url.includes('/emails') || url.includes('userinfo')));
  const accounts = await pool.query('SELECT * FROM lampblack_auth.account ORDER BY "providerId"');
  assert.deepEqual(accounts.rows.map(({ providerId }) => providerId), ['github', 'google', 'twitter']);
  const { auth } = createAuth(pool, env, authOrigin, game);
  await (await auth.$context).internalAdapter.updateAccount(accounts.rows[0].id, { accessToken: 'must-not-store', refreshToken: 'must-not-store' });
  for (const account of (await pool.query('SELECT * FROM lampblack_auth.account')).rows) {
    assert.equal(account.accountId, '42');
    for (const column of ['accessToken', 'refreshToken', 'idToken', 'accessTokenExpiresAt', 'refreshTokenExpiresAt', 'scope', 'password']) {
      assert.equal(account[column], null);
    }
  }
  assert.equal((await pool.query(`SELECT to_regclass('lampblack_auth.jwks') AS jwks`)).rows[0].jwks, null);
  const users = await pool.query('SELECT id, name, email, "emailVerified", image FROM lampblack_auth."user"');
  assert.equal(users.rowCount, 3);
  for (const user of users.rows) {
    assert.equal(user.name, '');
    assert.equal(user.image, null);
    assert.equal(user.emailVerified, false);
    assert.match(user.email, /^(google|twitter|github)-[0-9a-f]{64}@lampblack\.invalid$/);
  }
  assert.ok(spy.every(({ mock }) => mock.callCount() === 0));

  const recreated = await begin('google');
  assert.equal((await complete(recreated)).headers.get('Location'), `${game}/?signin=return`);
  const cleanupPair = generateKeyPairSync('ed25519');
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = `ws://127.0.0.1:${address.port}`;
  let acked = 0;
  server.on('connection', (socket) => {
    let nonce = randomBytes(32).toString('hex');
    let purged = false;
    const rotate = () => {
      nonce = randomBytes(32).toString('hex');
      socket.send(JSON.stringify({ k: 'challenge', nonce }));
    };
    socket.send(JSON.stringify({ k: 'hi' }));
    rotate();
    socket.on('message', (data) => {
      const { k, publicKey, proof, subject } = JSON.parse(data.toString());
      const message = k === 'ack' ? `lampblack:ack:${nonce}:${subject}` : `lampblack:cleanup:${nonce}`;
      assert.equal(publicKey, publicHex(cleanupPair.privateKey));
      assert.ok(verify(null, Buffer.from(message), createPublicKey(cleanupPair.privateKey), Buffer.from(proof, 'hex')));
      if (k === 'ack') {
        assert.equal(subject, payload.sub);
        acked++;
        purged = true;
        socket.send(JSON.stringify({ k: 'acked' }));
      } else {
        assert.equal(k, 'cleanup');
        socket.send(JSON.stringify({ k: 'purge', subject: purged ? '' : payload.sub }));
      }
      rotate();
    });
  });
  await purgeUsers(pool, cleanupPair.privateKey, new WebSocket(url));
  await purgeUsers(pool, cleanupPair.privateKey, new WebSocket(url));
  assert.equal(acked, 2, 'redelivery succeeds even after prior delete');
  assert.equal((await pool.query('SELECT id FROM lampblack_auth."user" WHERE id = $1', [payload.sub])).rowCount, 0);
  assert.equal((await pool.query('SELECT id FROM lampblack_auth.account WHERE "userId" = $1', [payload.sub])).rowCount, 0);
  assert.equal((await pool.query('SELECT id FROM lampblack_auth.session WHERE "userId" = $1', [payload.sub])).rowCount, 0);
  assert.equal((await redeem(recreated.verifier)).status, 410);
});
