import type { Ratelimit } from '@upstash/ratelimit';
import { describe, expect, it, vi } from 'vitest';
import {
  checkRateLimit,
  createRateLimitResponse,
  generalLimiter,
  getRateLimitIdentifier,
  leaderboardLimiter,
} from './ratelimit';

describe('checkRateLimit fallback', () => {
  it('enforces the in-memory limit when Redis limiter is null', async () => {
    const id = `test-null-${Date.now()}-${Math.random()}`;
    const first = await checkRateLimit(null, id, 2);
    const second = await checkRateLimit(null, id, 2);
    const third = await checkRateLimit(null, id, 2);

    expect(first.success).toBe(true);
    expect(first.remaining).toBe(1);
    expect(second.success).toBe(true);
    expect(second.remaining).toBe(0);
    expect(third.success).toBe(false);
    expect(third.remaining).toBe(0);
    expect(third.error).toBeDefined();
    expect(third.reset).toBeGreaterThan(Date.now());
  });

  it('isolates fallback buckets per identifier', async () => {
    const idA = `test-a-${Date.now()}-${Math.random()}`;
    const idB = `test-b-${Date.now()}-${Math.random()}`;

    await checkRateLimit(null, idA, 1);
    const blockedA = await checkRateLimit(null, idA, 1);
    const allowedB = await checkRateLimit(null, idB, 1);

    expect(blockedA.success).toBe(false);
    expect(allowedB.success).toBe(true);
  });

  it('isolates fallback buckets per limiter prefix when Redis is off', async () => {
    const id = `ip:shared-${Date.now()}-${Math.random()}`;

    await checkRateLimit(generalLimiter, id, 2);
    await checkRateLimit(generalLimiter, id, 2);
    const blockedGeneral = await checkRateLimit(generalLimiter, id, 2);
    const allowedLeaderboard = await checkRateLimit(leaderboardLimiter, id, 2);

    expect(blockedGeneral.success).toBe(false);
    expect(allowedLeaderboard.success).toBe(true);
    expect(allowedLeaderboard.remaining).toBe(1);
  });

  it('falls back to in-memory limiter when Redis throws', async () => {
    const id = `test-err-${Date.now()}-${Math.random()}`;
    const brokenLimiter = {
      limit: vi.fn().mockRejectedValue(new Error('redis down')),
    } as unknown as Ratelimit;

    const first = await checkRateLimit(brokenLimiter, id, 1);
    const second = await checkRateLimit(brokenLimiter, id, 1);

    expect(first.success).toBe(true);
    expect(second.success).toBe(false);
  });

  it('returns Redis limiter responses for both allowed and blocked requests', async () => {
    const allowedLimiter = {
      limit: vi.fn().mockResolvedValue({ success: true, limit: 20, remaining: 19, reset: 9999 }),
    } as unknown as Ratelimit;
    const blockedLimiter = {
      limit: vi.fn().mockResolvedValue({ success: false, limit: 20, remaining: 0, reset: 9999 }),
    } as unknown as Ratelimit;

    const allowed = await checkRateLimit(allowedLimiter, 'user:ok', 20);
    expect(allowed).toEqual({
      success: true,
      limit: 20,
      remaining: 19,
      reset: 9999,
      error: undefined,
    });

    const blocked = await checkRateLimit(blockedLimiter, 'user:no', 20);
    expect(blocked.success).toBe(false);
    expect(blocked.error).toBe('Rate limit exceeded. Please try again later.');
  });
});

describe('getRateLimitIdentifier', () => {
  it('prefers userId over IP headers', () => {
    const req = new Request('http://localhost/api/test', {
      headers: { 'x-forwarded-for': '203.0.113.10' },
    });
    expect(getRateLimitIdentifier(req, 'user-1')).toBe('user:user-1');
  });

  it('prefers verified edge headers over x-forwarded-for and falls back to unknown', () => {
    const vercel = new Request('http://localhost/api/test', {
      headers: {
        'x-vercel-forwarded-for': ' 198.51.100.9 , 10.0.0.1 ',
        'x-forwarded-for': '203.0.113.1',
      },
    });
    const cloudflare = new Request('http://localhost/api/test', {
      headers: {
        'cf-connecting-ip': ' 198.51.100.7 ',
        'x-forwarded-for': '203.0.113.1',
      },
    });
    const realIp = new Request('http://localhost/api/test', {
      headers: {
        'x-real-ip': ' 192.0.2.5 ',
        'x-forwarded-for': '203.0.113.1',
      },
    });
    const forwarded = new Request('http://localhost/api/test', {
      headers: { 'x-forwarded-for': ' 198.51.100.2 , 10.0.0.1 ' },
    });
    const unknown = new Request('http://localhost/api/test');

    expect(getRateLimitIdentifier(vercel)).toBe('ip:198.51.100.9');
    expect(getRateLimitIdentifier(cloudflare)).toBe('ip:198.51.100.7');
    expect(getRateLimitIdentifier(realIp)).toBe('ip:192.0.2.5');
    expect(getRateLimitIdentifier(forwarded)).toBe('ip:198.51.100.2');
    expect(getRateLimitIdentifier(unknown)).toBe('ip:unknown');
  });
});

describe('createRateLimitResponse', () => {
  it('returns 429 with Retry-After and rate limit headers', () => {
    const res = createRateLimitResponse({
      limit: 30,
      remaining: 0,
      reset: Date.now() + 15000,
      error: 'Too many requests',
    });

    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    expect(res.headers.get('X-RateLimit-Limit')).toBe('30');
    expect(res.headers.get('X-RateLimit-Remaining')).toBe('0');

    const defaults = createRateLimitResponse({});
    expect(defaults.status).toBe(429);
    expect(defaults.headers.get('Retry-After')).toBe('60');
    expect(defaults.headers.get('X-RateLimit-Limit')).toBe('0');
  });

  it('initializes Upstash Ratelimit instances when Redis is configured', async () => {
    vi.resetModules();
    vi.doMock('./redis', () => ({
      isRedisConfigured: () => true,
      redis: {},
    }));
    const mod = await import('./ratelimit');
    expect(mod.testSubmissionLimiter.client).not.toBeNull();
    expect(mod.adminLimiter.client).not.toBeNull();
    expect(mod.multiplayerProgressLimiter.client).not.toBeNull();
    expect(
      (mod.generalLimiter.client as unknown as { analytics?: unknown })?.analytics
    ).toBeUndefined();
    vi.doUnmock('./redis');
    vi.resetModules();
  });
});
