import { fileURLToPath } from 'node:url';
import { defineConfig } from '@neon/config/v1';
import { branch, project, providers, publicHex, signingKey } from './settings.ts';

const secret = (name: string) => ({ value: process.env[name], required: true });
const providerEnv = Object.fromEntries(providers.flatMap((id) => {
  const prefix = `AUTH_${id.toUpperCase()}`;
  const flag = process.env[`${prefix}_ENABLED`] || '0';
  if (flag !== '0' && flag !== '1') throw new Error(`Invalid ${prefix}_ENABLED`);
  return [
    [`${prefix}_ENABLED`, flag],
    ...['ID', 'SECRET'].map((field) => {
      const name = `${prefix}_${field}`;
      return [name, flag === '1' ? secret(name) : { value: undefined, required: false }];
    }),
  ];
}));

export default defineConfig({
  functions: {
    lampblackauth: {
      name: 'Lampblack sign-in', source: fileURLToPath(new URL('./index.ts', import.meta.url)),
      env: {
        AUTH_DATABASE_URL: secret('AUTH_DATABASE_URL'),
        AUTH_COOKIE_SECRET: secret('AUTH_COOKIE_SECRET'),
        AUTH_JWT_PRIVATE_KEY: secret('AUTH_JWT_PRIVATE_KEY'),
        ...providerEnv,
      },
    },
    lampblackcleanup: {
      name: 'Lampblack sign-in cleanup', source: fileURLToPath(new URL('./cleanup.ts', import.meta.url)),
      env: {
        AUTH_CLEANUP_DATABASE_URL: secret('AUTH_CLEANUP_DATABASE_URL'),
        AUTH_CLEANUP_PRIVATE_KEY: secret('AUTH_CLEANUP_PRIVATE_KEY'),
      },
    },
  },
  triggers: {
    'lampblack-auth-cleanup': { type: 'schedule', function: 'lampblackcleanup', cron: '* * * * *' },
  },
  branch: (target) => {
    if (target.id !== branch) throw new Error('Auth deploy is production-only. Use schema-only preview with local auth.');
    return { functions: { lampblackauth: { customDomains: ['auth.lampblack.web.id'] } } };
  },
  experimental: {
    hooks: {
      deploy: {
        before({ branch: target }) {
          if (target.projectId !== project || target.id !== branch) throw new Error('Auth deployment target not allowed');
          if (process.env.AUTH_PRODUCTION_DEPLOY !== `${project}/${branch}`) throw new Error('Explicit AUTH_PRODUCTION_DEPLOY required');
          const jwtKey = signingKey(process.env, 'AUTH_JWT_PRIVATE_KEY');
          const cleanupKey = signingKey(process.env, 'AUTH_CLEANUP_PRIVATE_KEY');
          if (publicHex(jwtKey) === publicHex(cleanupKey)) throw new Error('Use separate signing and cleanup keys');
        },
      },
    },
  },
});
