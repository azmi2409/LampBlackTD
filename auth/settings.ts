import { createHash, createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { Pool } from 'pg';

export const project = 'shiny-paper-86320485';
export const branch = 'br-little-star-brsbg7x2';
export const providers = ['google', 'twitter', 'github'] as const;
export type Provider = typeof providers[number];
export const hex64 = /^[0-9a-f]{64}$/;
export const subjectId = /^[A-Za-z0-9]{1,128}$/;
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export function required(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

export function production(env: NodeJS.ProcessEnv) {
  if (!env.NEON_BRANCH_ID) return false;
  if (env.NEON_BRANCH_ID !== branch) throw new Error('Auth deployment branch not allowed');
  return true;
}

export function authPool(connectionString: string) {
  return new Pool({ connectionString, max: 3, connectionTimeoutMillis: 30000, statement_timeout: 5000, enableChannelBinding: true });
}

export function runtimePool(env: NodeJS.ProcessEnv, kind: 'runtime' | 'cleanup') {
  const name = kind === 'runtime' ? 'AUTH_DATABASE_URL' : 'AUTH_CLEANUP_DATABASE_URL';
  const connectionString = required(env, name);
  if (production(env)) {
    const url = new URL(connectionString);
    if (url.username !== `lampblack_auth_${kind}` || url.pathname !== '/lampblack_identity' ||
        url.searchParams.get('sslmode') !== 'verify-full') throw new Error(`Invalid production ${name}`);
  }
  return authPool(connectionString);
}

export function signingKey(env: NodeJS.ProcessEnv, name: string) {
  const value = required(env, name);
  const key = createPrivateKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'pkcs8' });
  if (key.asymmetricKeyType !== 'ed25519') throw new Error(`${name} must be an Ed25519 private key`);
  return key;
}

export function publicHex(key: KeyObject) {
  return Buffer.from(createPublicKey(key).export({ format: 'jwk' }).x!, 'base64url').toString('hex');
}
