import { defineConfig, devices } from '@playwright/test';

const useMockSupabase =
  !process.env.PLAYWRIGHT_BASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_URL === 'http://127.0.0.1:54321';

const nextWebServer = {
  command: 'npx next start -H 127.0.0.1 -p 3100',
  url: 'http://127.0.0.1:3100/api/health/live',
  reuseExistingServer: !process.env.CI,
  timeout: 120_000,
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
