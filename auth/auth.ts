import { randomBytes } from 'node:crypto';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { createAuthMiddleware } from 'better-auth/api';
import { jwt } from 'better-auth/plugins/jwt';
import type { GithubProfile, GoogleProfile, TwitterProfile } from 'better-auth/social-providers';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import { PostgresDialect } from 'kysely';
import type { Pool } from 'pg';
import { providers, required, sha256, signingKey, subjectId, type Provider } from './settings.ts';

export const AUTH_SCHEMA = 'lampblack_auth';
const callbackPath = '/callback/:id';
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), { timeoutDuration: 5000 });
const oauthFields = {
  accessToken: null, refreshToken: null, idToken: null, scope: null,
  accessTokenExpiresAt: null, refreshTokenExpiresAt: null,
};

function identity(provider: Provider, id: string) {
  return { email: `${provider}-${sha256(id)}@lampblack.invalid`, emailVerified: false, name: '' };
}

async function fetchProfile(url: string, token?: string) {
  if (!token) return null;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'Lampblack' },
    redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    return null;
  }
  return response.json();
}

function socialProviders(env: NodeJS.ProcessEnv) {
  const clients = {} as NonNullable<BetterAuthOptions['socialProviders']>;
  const enabled: Provider[] = [];
  for (const provider of providers) {
    const prefix = `AUTH_${provider.toUpperCase()}`;
    const flag = env[`${prefix}_ENABLED`];
    if (!flag || flag === '0') continue;
    if (flag !== '1') throw new Error(`Invalid ${prefix}_ENABLED`);
    const config = {
      clientId: required(env, `${prefix}_ID`), clientSecret: required(env, `${prefix}_SECRET`),
      disableDefaultScope: true,
    };
    enabled.push(provider);
    switch (provider) {
      case 'google':
        clients.google = {
          ...config, scope: ['openid'], includeGrantedScopes: false,
          async getUserInfo({ idToken }) {
            if (!idToken) return null;
            try {
              const { payload } = await jwtVerify(idToken, googleKeys, {
                algorithms: ['RS256'], issuer: ['https://accounts.google.com', 'accounts.google.com'],
                audience: config.clientId, maxTokenAge: '10m', requiredClaims: ['sub', 'exp'],
              });
              const { sub, azp, aud } = payload;
              if (!sub || ((azp !== undefined || Array.isArray(aud) && aud.length > 1) && azp !== config.clientId)) return null;
              // Built-in accountSubject only uses sub. Never forward other claims.
              return { user: identity('google', sub), data: { sub } as GoogleProfile };
            } catch {
              return null;
            }
          },
        };
        break;
      case 'github':
        clients.github = {
          ...config, scope: ['read:user'],
          async getUserInfo({ accessToken }) {
            const profile = await fetchProfile('https://api.github.com/user', accessToken);
            const id = profile?.id;
            if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return null;
            return { user: identity('github', String(id)), data: { id: String(id) } as GithubProfile };
          },
        };
        break;
      case 'twitter':
        clients.twitter = {
          ...config, scope: ['users.read', 'tweet.read'],
          async getUserInfo({ accessToken }) {
            const profile = await fetchProfile('https://api.x.com/2/users/me', accessToken);
            const id = profile?.data?.id;
            if (typeof id !== 'string' || !/^[0-9]+$/.test(id)) return null;
            return { user: identity('twitter', id), data: { data: { id } } as TwitterProfile };
          },
        };
    }
  }
  return { clients, enabled };
}

function definePayload({ user }: { user: { id: string } }) {
  if (!subjectId.test(user.id)) throw new Error('Invalid Better Auth subject');
  return { sub: user.id, jti: randomBytes(16).toString('hex') };
}

export function createAuth(pool: Pool, env: NodeJS.ProcessEnv, baseURL: string, game: string) {
  const secret = required(env, 'AUTH_COOKIE_SECRET');
  if (!/^[0-9a-f]{64}$/.test(secret)) throw new Error('Invalid AUTH_COOKIE_SECRET');
  const key = signingKey(env, 'AUTH_JWT_PRIVATE_KEY');
  const { clients, enabled } = socialProviders(env);
  const auth = betterAuth({
    appName: 'Lampblack', baseURL, secret,
    database: { dialect: new PostgresDialect({ pool }), type: 'postgres', schemaName: AUTH_SCHEMA, transaction: true },
    socialProviders: clients,
    trustedOrigins: [game],
    emailAndPassword: { enabled: false },
    account: {
      accountLinking: { enabled: false, disableImplicitLinking: true },
      storeStateStrategy: 'database', storeAccountCookie: false, updateAccountOnSignIn: false,
    },
    session: { expiresIn: 600, disableSessionRefresh: true, storeSessionInDatabase: true },
    databaseHooks: {
      account: {
        create: { before: async (row) => ({ data: { ...row, ...oauthFields } }) },
        update: { before: async (row) => ({ data: { ...row, ...oauthFields } }) },
      },
      session: {
        create: { before: async (row) => ({ data: { ...row, ipAddress: null, userAgent: null } }) },
      },
    },
    advanced: {
      useSecureCookies: baseURL.startsWith('https:'), cookiePrefix: 'lampblack',
      defaultCookieAttributes: { sameSite: 'lax', httpOnly: true },
      cookies: { state: { attributes: { path: '/api/auth/callback' } } },
      ipAddress: { ipAddressHeaders: ['x-lampblack-internal-ip'] },
    },
    // The wrapper sets a fixed internal address, never trusts a client-supplied IP,
    // and keeps its own route limits. No IP addresses are collected.
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 200 },
    logger: { disabled: true },
    telemetry: { enabled: false },
    onAPIError: { errorURL: `${game}/?signin=error` },
    plugins: [{ ...jwt({
      disableSettingJwtHeader: true,
      // Better Auth requires a remote URL for an external signer. Its HTTP JWKS endpoint
      // is blocked; Blood verifies pinned public keys, never this URL.
      jwks: { remoteUrl: `${baseURL}/api/auth/jwks`, keyPairConfig: { alg: 'EdDSA', crv: 'Ed25519' } },
      jwt: {
        issuer: baseURL, audience: 'lampblack-game', expirationTime: '60s', definePayload,
        sign: (payload) => new SignJWT(payload).setProtectedHeader({ alg: 'EdDSA' }).sign(key),
      },
    }), schema: {} }],
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== callbackPath || !ctx.context.newSession) return;
        const { session } = ctx.context.newSession;
        const result = await pool.query(
          `UPDATE lampblack_auth.handoff SET session_id = $1, expires_at = now() + interval '2 minutes'
           WHERE oauth_state = $2 AND provider = $3 AND expires_at > now() AND session_id IS NULL AND NOT consumed`,
          [session.id, ctx.query?.state, ctx.params?.id],
        );
        if (!result.rowCount) {
          await ctx.context.internalAdapter.deleteSession(session.token);
          throw ctx.redirect(`${game}/?signin=error`);
        }
      }),
    },
  });

  return {
    auth, enabled,
    sign: async (subject: string) => (
      await auth.api.signJWT({ body: { payload: {
        ...definePayload({ user: { id: subject } }), iat: Math.floor(Date.now() / 1000),
      } } })
    ).token,
  };
}

