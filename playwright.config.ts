import { defineConfig, devices } from '@playwright/test';
import { assertNonProductionTargets } from './src/lib/envSafety';

assertNonProductionTargets(process.env);

const distDir = process.env.WORDRUSH_DIST_DIR || '.next-e2e';
const allowProductionTarget = process.env.ALLOW_PRODUCTION_TARGET === 'true';
const effectiveSupabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || (allowProductionTarget ? '' : 'http://127.0.0.1:54321');
const useMockSupabase =
  !process.env.PLAYWRIGHT_BASE_URL && effectiveSupabaseUrl === 'http://127.0.0.1:54321';

const serverEnv: Record<string, string> = allowProductionTarget
  ? { WORDRUSH_DIST_DIR: distDir }
  : {
      WORDRUSH_DIST_DIR: distDir,
      NEXT_PUBLIC_SUPABASE_URL: effectiveSupabaseUrl,
      NEXT_PUBLIC_SUPABASE_ANON_KEY:
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
      SUPABASE_SERVICE_ROLE_KEY:
        process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-role-key',
      NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || 'http://127.0.0.1:3100',
      UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL || '',
      UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN || '',
      CRON_SECRET: process.env.CRON_SECRET || 'placeholder-cron-secret',
      NEXT_PUBLIC_SENTRY_DSN: '',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: '',
      TURNSTILE_SECRET_KEY: '',
    };

const nextWebServer = {
  command: 'npx next start -H 127.0.0.1 -p 3100',
  url: 'http://127.0.0.1:3100/api/health/live',
  reuseExistingServer: !process.env.CI,
  timeout: 120_000,
  env: serverEnv,
};

const mockSupabaseWebServer = {
  command: 'node e2e/mock-supabase.mjs',
  url: 'http://127.0.0.1:54321/health',
  reuseExistingServer: !process.env.CI,
  timeout: 30_000,
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3100',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : useMockSupabase
      ? [mockSupabaseWebServer, nextWebServer]
      : nextWebServer,
});
