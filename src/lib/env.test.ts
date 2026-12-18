import { describe, expect, it, vi } from 'vitest';
import {
  isPlaceholderEnvValue,
  isValidHttpUrl,
  shouldEnforceStrictEnv,
  validateServerEnv,
} from './env';

const VALID_PROD_ENV: Record<string, string> = {
  NODE_ENV: 'production',
  VERCEL_ENV: 'production',
  NEXT_PUBLIC_SITE_URL: 'https://wordrush-io.vercel.app',
  NEXT_PUBLIC_SUPABASE_URL: 'https://proj.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiJ9.real-anon',
  SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiJ9.real-service',
  CRON_SECRET: 'super-secret-cron-token',
  UPSTASH_REDIS_REST_URL: 'https://redis-instance.upstash.io',
  UPSTASH_REDIS_REST_TOKEN: 'AX123realUpstashToken',
};

describe('env helpers', () => {
  it('detects placeholder values and validates http/https URLs', () => {
    expect(isPlaceholderEnvValue('')).toBe(true);
    expect(isPlaceholderEnvValue('your-project-url')).toBe(true);
    expect(isPlaceholderEnvValue('your_upstash_redis_rest_url')).toBe(true);
    expect(isPlaceholderEnvValue('https://placeholder.supabase.co')).toBe(true);
    expect(isPlaceholderEnvValue('<secret>')).toBe(true);
    expect(isPlaceholderEnvValue('https://real.supabase.co')).toBe(false);

    expect(isValidHttpUrl('https://real.supabase.co')).toBe(true);
    expect(isValidHttpUrl('http://127.0.0.1:54321')).toBe(true);
    expect(isValidHttpUrl('ftp://example.com')).toBe(false);
    expect(isValidHttpUrl('not-a-url')).toBe(false);
  });

  it('determines strict enforcement for production runtime vs build/CI/local', () => {
    expect(shouldEnforceStrictEnv({ NODE_ENV: 'development' })).toBe(false);
    expect(
      shouldEnforceStrictEnv({
        NODE_ENV: 'production',
        NEXT_PHASE: 'phase-production-build',
        VERCEL_ENV: 'production',
      })
    ).toBe(false);
    expect(
      shouldEnforceStrictEnv({
        NODE_ENV: 'production',
        CI: 'true',
        NEXT_PUBLIC_SITE_URL: 'https://wordrush-io.vercel.app',
      })
    ).toBe(false);
    expect(
      shouldEnforceStrictEnv({
        NODE_ENV: 'production',
        NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3100',
      })
    ).toBe(false);
    expect(
      shouldEnforceStrictEnv({
        NODE_ENV: 'production',
        VERCEL_ENV: 'production',
      })
    ).toBe(true);
    expect(
      shouldEnforceStrictEnv({
        NODE_ENV: 'production',
        NEXT_PUBLIC_SITE_URL: 'https://wordrush-io.vercel.app',
      })
    ).toBe(true);
    expect(shouldEnforceStrictEnv({ STRICT_ENV_VALIDATION: 'true' })).toBe(true);
  });
});

describe('validateServerEnv', () => {
  it('succeeds when all required production env vars are valid', () => {
    expect(validateServerEnv(VALID_PROD_ENV)).toEqual({
      valid: true,
      missing: [],
      invalid: [],
    });
  });

  it('throws in strict production mode when Upstash Redis or Supabase vars are missing', () => {
    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const withoutRedis = { ...VALID_PROD_ENV };
    delete withoutRedis.UPSTASH_REDIS_REST_URL;
    delete withoutRedis.UPSTASH_REDIS_REST_TOKEN;

    expect(() => validateServerEnv(withoutRedis)).toThrow(
      /UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN/
    );
    warnSpy.mockRestore();
  });

  it('rejects placeholder values and malformed URLs without leaking secret values', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const badEnv = {
      ...VALID_PROD_ENV,
      CRON_SECRET: 'your_cron_secret_here',
      UPSTASH_REDIS_REST_URL: 'not-a-valid-url',
    };

    expect(() => validateServerEnv(badEnv, { strict: true })).toThrow(
      /CRON_SECRET \(placeholder value\), UPSTASH_REDIS_REST_URL \(invalid URL\)/
    );
    errSpy.mockRestore();
  });

  it('warns without throwing in non-strict mode', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = validateServerEnv({ NODE_ENV: 'development' });

    expect(result.valid).toBe(false);
    expect(result.missing).toContain('UPSTASH_REDIS_REST_URL');
    expect(result.missing).toContain('NEXT_PUBLIC_SUPABASE_URL');
    warnSpy.mockRestore();
  });
});
