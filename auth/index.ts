import { attachDatabasePool } from '@neon/functions';
import type { Pool } from 'pg';
import { createAuth } from './auth.ts';
import { hex64, production, runtimePool, sha256, type Provider } from './settings.ts';

const callback = /^\/api\/auth\/callback\/(google|twitter|github)$/;
const limits = { start: 120, callback: 180, redeem: 1200 };

async function allowed(pool: Pool, route: keyof typeof limits) {
  const result = await pool.query(
    `WITH bucket AS (SELECT date_trunc('minute', now()) AS minute)
     INSERT INTO lampblack_auth.rate (route, minute, hits) SELECT $1, minute, 1 FROM bucket
     ON CONFLICT (route, minute) DO UPDATE SET hits = rate.hits + 1 WHERE rate.hits < $2
     RETURNING hits`,
    [route, limits[route]],
  );
  return !!result.rowCount;
}

async function prune(pool: Pool) {
  await pool.query(`WITH expired_sessions AS (
      DELETE FROM lampblack_auth.session WHERE "expiresAt" <= now()
    ), expired_state AS (
      DELETE FROM lampblack_auth.verification WHERE "expiresAt" <= now()
    )
    DELETE FROM lampblack_auth.handoff WHERE expires_at <= now() AND session_id IS NULL`);
  await pool.query(`DELETE FROM lampblack_auth.rate WHERE minute < now() - interval '10 minutes'`);
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0, data = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return data + decoder.decode();
      length += value.byteLength;
      if (length > 512) {
        await reader.cancel();
        return null;
      }
      data += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function response(status: number, { data, headers }: { data?: unknown; headers?: HeadersInit } = {}) {
  const out = new Headers(headers);
  out.set('Cache-Control', 'no-store');
  out.set('Referrer-Policy', 'no-referrer');
  out.set('X-Content-Type-Options', 'nosniff');
  out.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  return data === undefined ? new Response(null, { status, headers: out }) : Response.json(data, { status, headers: out });
}

export function createService(pool: Pool, env: NodeJS.ProcessEnv) {
  const prod = production(env);
  const base = prod ? 'https://auth.lampblack.web.id' : 'http://localhost:3000';
  const game = prod ? 'https://play.lampblack.web.id' : 'http://localhost:8000';
  const success = `${game}/?signin=return`;
  const failure = `${game}/?signin=error`;
  const stateCookie = `${prod ? '__Secure-' : ''}lampblack.state=`;
  const { auth, enabled, sign } = createAuth(pool, env, base, game);

  return async (request: Request) => {
    const url = new URL(request.url);
    if (prod ? request.headers.get('x-forwarded-host') !== new URL(base).host : url.origin !== base) return response(404);
    const path = url.pathname;
    const origin = request.headers.get('Origin');
    const cross = { Vary: 'Origin', ...(origin === game ? { 'Access-Control-Allow-Origin': game } : {}) };
    const reply = (status: number, data?: unknown) => response(status, { data, headers: cross });
    const redirect = (location: string, cookies?: Headers) => {
      const headers = new Headers({ Location: location });
      for (const cookie of cookies?.getSetCookie() ?? []) {
        if (cookie.startsWith(stateCookie)) headers.append('Set-Cookie', cookie);
      }
      return response(303, { headers });
    };
    const limited = () => response(429, { headers: { ...cross, 'Retry-After': '60' } });
    const media = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    try {
      if (path === '/providers' && request.method === 'GET') {
        if (origin !== null && origin !== game) return reply(403);
        return reply(200, { providers: enabled });
      }
      if (path === '/start' && request.method === 'POST') {
        if (origin !== game) return reply(403);
        const mode = request.headers.get('Sec-Fetch-Mode');
        const destination = request.headers.get('Sec-Fetch-Dest');
        if ((mode && mode !== 'navigate') || (destination && destination !== 'document')) return reply(403);
        if (media !== 'application/x-www-form-urlencoded') return reply(415);
        const raw = await readBody(request);
        if (raw === null) return reply(400);
        const form = new URLSearchParams(raw);
        const provider = form.get('provider') as Provider | null;
        const challenge = form.get('challenge');
        if (form.size !== 2 || !provider || !enabled.includes(provider) || !challenge || !hex64.test(challenge)) return reply(400);
        if (!await allowed(pool, 'start')) return limited();
        await prune(pool);
        const result = await auth.api.signInSocial({
          body: { provider, callbackURL: success, errorCallbackURL: failure, disableRedirect: true },
          asResponse: true,
        });
        if (!result.ok) return redirect(failure);
        const body = await result.json() as { url?: string };
        if (!body.url) return redirect(failure);
        const state = new URL(body.url).searchParams.get('state');
        if (!state) return redirect(failure);
        const inserted = await pool.query(
          `INSERT INTO lampblack_auth.handoff (challenge, oauth_state, provider, expires_at)
           VALUES ($1, $2, $3, now() + interval '5 minutes') ON CONFLICT DO NOTHING`,
          [challenge, state, provider],
        );
        return inserted.rowCount ? redirect(body.url, result.headers) : redirect(failure);
      }
      const provider = callback.exec(path)?.[1] as Provider | undefined;
      if (provider && request.method === 'GET') {
        if (!enabled.includes(provider) || url.search.length > 4096) return redirect(failure);
        const states = url.searchParams.getAll('state');
        const state = states[0];
        if (states.length !== 1 || !/^[A-Za-z0-9_-]{32}$/.test(state)) return redirect(failure);
        if (!await allowed(pool, 'callback')) return redirect(failure);
        const pending = await pool.query(
          `SELECT 1 FROM lampblack_auth.handoff WHERE oauth_state = $1 AND provider = $2 AND expires_at > now()
           AND session_id IS NULL AND NOT consumed`, [state, provider],
        );
        if (!pending.rowCount) return redirect(failure);
        const headers = new Headers({ 'x-lampblack-internal-ip': '127.0.0.1' });
        const cookie = request.headers.get('cookie');
        if (cookie) headers.set('cookie', cookie);
        const result = await auth.handler(new Request(`${base}${path}${url.search}`, { headers }));
        return redirect(result.headers.get('location') === success ? success : failure, result.headers);
      }
      if (path === '/redeem' && request.method === 'OPTIONS') {
        if (origin !== game || request.headers.get('Access-Control-Request-Method') !== 'POST' ||
            request.headers.get('Access-Control-Request-Headers')?.toLowerCase().trim() !== 'content-type') return reply(403);
        return response(204, { headers: {
          ...cross, Vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
          'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type',
        } });
      }
      if (path === '/redeem' && request.method === 'POST') {
        if (origin !== game || request.headers.has('Cookie')) return reply(403);
        if (media !== 'application/json') return reply(415);
        let data: unknown;
        try { data = JSON.parse(await readBody(request) ?? ''); } catch { return reply(400); }
        const verifier = (data as { verifier?: unknown } | null)?.verifier;
        if (typeof verifier !== 'string' || !hex64.test(verifier)) return reply(400);
        if (Object.keys(data as object).length !== 1) return reply(400);
        if (!await allowed(pool, 'redeem')) return limited();
        const challenge = sha256(verifier);
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const { rows: [handoff] } = await client.query<{ session_id: string | null }>(
            `SELECT session_id FROM lampblack_auth.handoff WHERE challenge = $1 AND expires_at > now()
             AND NOT consumed FOR UPDATE`, [challenge],
          );
          if (!handoff?.session_id) {
            await client.query('COMMIT');
            return reply(handoff ? 202 : 410);
          }
          await client.query(
            `UPDATE lampblack_auth.handoff SET session_id = NULL, consumed = true WHERE challenge = $1`, [challenge],
          );
          const { rows: [session] } = await client.query<{ userId: string }>(
            `DELETE FROM lampblack_auth.session WHERE id = $1 AND "expiresAt" > now() RETURNING "userId"`,
            [handoff.session_id],
          );
          const token = session && await sign(session.userId);
          await client.query('COMMIT');
          return token ? reply(200, { token }) : reply(410);
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      }
      return reply(404);
    } catch {
      // Provider errors and HTTP/SQL diagnostics can contain OAuth material.
      return (request.method === 'GET' && callback.test(path)) || path === '/start' ? redirect(failure) : reply(503);
    }
  };
}

let serve: ((request: Request) => Promise<Response>) | undefined;
export default {
  async fetch(request: Request) {
    try {
      if (!serve) {
        const pool = runtimePool(process.env, 'runtime');
        serve = createService(pool, process.env);
        attachDatabasePool(pool, { onUnexpectedError: () => console.error('Lampblack auth database connection error') });
      }
      return await serve(request);
    } catch {
      return response(503);
    }
  },
};
