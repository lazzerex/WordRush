import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  css: {
    postcss: {
      plugins: [],
    },
  },
  oxc: {
    jsx: {
      runtime: 'automatic',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/lib/**/*.ts', 'src/utils/**/*.ts', 'src/services/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/index.ts',
        'src/lib/supabase/**',
        'src/lib/redis.ts',
        'src/lib/wordPool.ts',
        'src/lib/ui-events.ts',
        'src/lib/uuid.ts',
        'src/lib/theme.ts',
        'src/lib/typingResults.ts',
        'src/lib/leaderboard.ts',
        'src/lib/admin.ts',
        'src/services/multiplayerService.ts',
        'src/services/typingResultsService.ts',
        'src/services/wordPoolService.ts',
      ],
      thresholds: {
        lines: 70,
        functions: 70,
        statements: 70,
        'src/lib/redirect.ts': {
          branches: 90,
        },
        'src/lib/queryParams.ts': {
          branches: 90,
        },
        'src/lib/submitResultValidation.ts': {
          branches: 90,
        },
        'src/lib/multiplayerValidation.ts': {
          branches: 90,
        },
        'src/lib/ratelimit.ts': {
          branches: 90,
        },
        'src/lib/shopValidation.ts': {
          branches: 90,
        },
        'src/lib/logger.ts': {
          branches: 90,
        },
      },
    },
  },
});
