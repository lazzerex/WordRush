import { describe, expect, it } from 'vitest';
import { checkReadiness, probeWithTimeout } from './health';

describe('probeWithTimeout', () => {
  it('returns ok on healthy probe and error on false or thrown error', async () => {
    const ok = await probeWithTimeout(async () => true, 100);
    const bad = await probeWithTimeout(async () => false, 100);
    const thrown = await probeWithTimeout(async () => {
      throw new Error('boom');
    }, 100);

    expect(ok.status).toBe('ok');
    expect(bad.status).toBe('error');
    expect(thrown.status).toBe('error');
  });

  it('returns timeout when probe exceeds deadline', async () => {
    const slow = await probeWithTimeout(
      () => new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 200)),
      20
    );

    expect(slow.status).toBe('timeout');
  });
});

describe('checkReadiness', () => {
  it('returns 200 when supabase is ok and redis is ok or unconfigured', async () => {
    const bothOk = await checkReadiness({
      supabase: async () => true,
      redis: async () => true,
    });
    const noRedis = await checkReadiness({
      supabase: async () => true,
      redis: null,
    });

    expect(bothOk).toEqual({
      status: 'ok',
      httpStatus: 200,
      checks: { supabase: 'ok', redis: 'ok' },
    });
    expect(noRedis).toEqual({
      status: 'ok',
      httpStatus: 200,
      checks: { supabase: 'ok', redis: 'unconfigured' },
    });
  });

  it('returns 503 when supabase or redis fails or times out', async () => {
    const dbDown = await checkReadiness({
      supabase: async () => false,
      redis: async () => true,
    });
    const redisTimeout = await checkReadiness(
      {
        supabase: async () => true,
        redis: () => new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 200)),
      },
      20
    );

    expect(dbDown).toEqual({
      status: 'degraded',
      httpStatus: 503,
      checks: { supabase: 'error', redis: 'ok' },
    });
    expect(redisTimeout).toEqual({
      status: 'degraded',
      httpStatus: 503,
      checks: { supabase: 'ok', redis: 'timeout' },
    });
  });
});
