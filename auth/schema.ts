import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { createAuth } from './auth.ts';
import { authPool, required } from './settings.ts';

const url = required(process.env, 'AUTH_SCHEMA_DATABASE_URL');
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)) {
  throw new Error('Generate Better Auth migrations against a disposable local database only');
}
const { privateKey } = generateKeyPairSync('ed25519');
export const { auth } = createAuth(authPool(url), {
  AUTH_COOKIE_SECRET: randomBytes(32).toString('hex'),
  AUTH_JWT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
}, 'http://localhost:3000', 'http://localhost:8000');
