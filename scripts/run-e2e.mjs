import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const GUARDED_VARS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'UPSTASH_REDIS_REST_URL',
  'NEXT_PUBLIC_SITE_URL',
  'PLAYWRIGHT_BASE_URL',
];

function isLocalHostUrl(rawUrl) {
  if (!rawUrl || rawUrl.trim().length === 0) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    return LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function assertNonProduction(env) {
  if (env.ALLOW_PRODUCTION_TARGET === 'true') {
    return;
  }
  const remoteTargets = GUARDED_VARS.filter((name) => !isLocalHostUrl(env[name]));
  if (remoteTargets.length > 0) {
    throw new Error(
      `Refusing to run E2E against remote targets (${remoteTargets.join(', ')}). Set ALLOW_PRODUCTION_TARGET=true to override.`
    );
  }
}

function runCommand(command, args, env) {
  const isWin = process.platform === 'win32';
  const result = isWin
    ? spawnSync('cmd.exe', ['/c', command, ...args], { stdio: 'inherit', env })
    : spawnSync(command, args, { stdio: 'inherit', env });
  if (result.error) {
    throw result.error;
  }
  return result.status ?? 1;
}

assertNonProduction(process.env);

const allowProd = process.env.ALLOW_PRODUCTION_TARGET === 'true';
const distDir = process.env.WORDRUSH_DIST_DIR || '.next-e2e';
const e2eEnv = allowProd
  ? { ...process.env, WORDRUSH_DIST_DIR: distDir }
  : {
      ...process.env,
      WORDRUSH_DIST_DIR: distDir,
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321',
      NEXT_PUBLIC_SUPABASE_ANON_KEY:
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
      SUPABASE_SERVICE_ROLE_KEY:
        process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-role-key',
      NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || 'http://127.0.0.1:3100',
      UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL || '',
      UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN || '',
      CRON_SECRET: process.env.CRON_SECRET || 'placeholder-cron-secret',
      NEXT_PUBLIC_SENTRY_DSN: '',
      SENTRY_ORG: '',
      SENTRY_PROJECT: '',
      SENTRY_AUTH_TOKEN: '',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: '',
      TURNSTILE_SECRET_KEY: '',
    };

assertNonProduction(e2eEnv);

if (!process.env.PLAYWRIGHT_BASE_URL && process.env.E2E_SKIP_BUILD !== 'true') {
  const tsconfigPath = path.resolve(process.cwd(), 'tsconfig.json');
  const originalTsconfig = readFileSync(tsconfigPath, 'utf8');
  let buildStatus = 1;
  try {
    buildStatus = runCommand('npx', ['next', 'build'], e2eEnv);
  } finally {
    const currentTsconfig = readFileSync(tsconfigPath, 'utf8');
    if (currentTsconfig !== originalTsconfig) {
      writeFileSync(tsconfigPath, originalTsconfig, 'utf8');
    }
  }
  if (buildStatus !== 0) {
    process.exit(buildStatus);
  }
}

const playwrightArgs = ['playwright', 'test', ...process.argv.slice(2)];
process.exit(runCommand('npx', playwrightArgs, e2eEnv));
