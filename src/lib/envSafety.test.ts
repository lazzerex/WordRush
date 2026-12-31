import { describe, expect, it } from 'vitest';
import { assertNonProductionTargets, isLocalHostUrl } from './envSafety';

describe('isLocalHostUrl', () => {
  it('accepts empty values and loopback hosts', () => {
    expect(isLocalHostUrl(undefined)).toBe(true);
    expect(isLocalHostUrl('')).toBe(true);
    expect(isLocalHostUrl('http://localhost:54321')).toBe(true);
    expect(isLocalHostUrl('http://127.0.0.1:3000')).toBe(true);
    expect(isLocalHostUrl('http://[::1]:3000')).toBe(true);
  });

  it('rejects remote and malformed URLs', () => {
    expect(isLocalHostUrl('https://abcdef.supabase.co')).toBe(false);
    expect(isLocalHostUrl('https://redis-123.upstash.io')).toBe(false);
    expect(isLocalHostUrl('not-a-url')).toBe(false);
  });
});

describe('assertNonProductionTargets', () => {
  it('throws when Supabase, Upstash, or Playwright env vars point to remote hosts', () => {
    expect(() =>
      assertNonProductionTargets({
        NEXT_PUBLIC_SUPABASE_URL: 'https://prod.supabase.co',
        UPSTASH_REDIS_REST_URL: 'https://prod.upstash.io',
        PLAYWRIGHT_BASE_URL: 'https://wordrush-io.vercel.app',
      })
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL.*UPSTASH_REDIS_REST_URL.*PLAYWRIGHT_BASE_URL/);
  });

  it('passes for local URLs or explicit ALLOW_PRODUCTION_TARGET override', () => {
    expect(() =>
      assertNonProductionTargets({
        NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
        UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:8079',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
      })
    ).not.toThrow();

    expect(() =>
      assertNonProductionTargets({
        ALLOW_PRODUCTION_TARGET: 'true',
        NEXT_PUBLIC_SUPABASE_URL: 'https://prod.supabase.co',
      })
    ).not.toThrow();
  });
});
