import { NextRequest, NextResponse } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_ERROR_REGISTRY,
  ApiError,
  createRateLimitApiError,
  errorResponse,
  resolveRequestId,
  verifyOrigin,
  withApiHandler,
} from './apiHandler';

describe('ApiError and errorResponse', () => {
  it('maps closed error codes to expected HTTP status and envelope', async () => {
    const err = new ApiError('RATE_LIMITED', 'Slow down', { retryAfter: 17 });
    const res = errorResponse(err, 'req_12345678', { noStore: true });

    expect(res.status).toBe(API_ERROR_REGISTRY.RATE_LIMITED.status);
    expect(res.headers.get('X-Request-Id')).toBe('req_12345678');
    expect(res.headers.get('Retry-After')).toBe('17');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    await expect(res.json()).resolves.toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'Slow down',
        requestId: 'req_12345678',
      },
    });
  });
});

describe('resolveRequestId', () => {
  it('preserves a valid inbound X-Request-Id and replaces malformed or missing ones', () => {
    const validReq = new Request('http://localhost:3000/api/health/live', {
      headers: { 'x-request-id': 'trace_abc-123.456' },
    });
    const invalidReq = new Request('http://localhost:3000/api/health/live', {
      headers: { 'x-request-id': 'bad id with spaces!' },
    });
    const missingReq = new Request('http://localhost:3000/api/health/live');

    expect(resolveRequestId(validReq)).toBe('trace_abc-123.456');
    expect(resolveRequestId(invalidReq)).not.toBe('bad id with spaces!');
    expect(resolveRequestId(invalidReq).length).toBeGreaterThanOrEqual(8);
    expect(resolveRequestId(missingReq).length).toBeGreaterThanOrEqual(8);
  });
});

describe('verifyOrigin', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('allows safe methods and matching same-origin mutations', () => {
    expect(verifyOrigin(new Request('https://wordrush.app/api/me', { method: 'GET' }))).toBe(true);
    expect(
      verifyOrigin(
        new Request('https://wordrush.app/api/admin/users', {
          method: 'PATCH',
          headers: { origin: 'https://wordrush.app', cookie: 'sb-token=1' },
        })
      )
    ).toBe(true);
  });

  it('allows NEXT_PUBLIC_SITE_URL origin behind proxies and valid referer fallback', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://wordrush.app');
    expect(
      verifyOrigin(
        new Request('http://127.0.0.1:3000/api/admin/users', {
          method: 'DELETE',
          headers: { origin: 'https://wordrush.app', cookie: 'sb-token=1' },
        })
      )
    ).toBe(true);
    expect(
      verifyOrigin(
        new Request('https://wordrush.app/api/admin/users', {
          method: 'DELETE',
          headers: { referer: 'https://wordrush.app/admin', cookie: 'sb-token=1' },
        })
      )
    ).toBe(true);
  });

  it('rejects cross-site origins, cross-site Sec-Fetch-Site, and cookie mutations without origin/referer', () => {
    expect(
      verifyOrigin(
        new Request('https://wordrush.app/api/admin/users', {
          method: 'PATCH',
          headers: { origin: 'https://evil.example', cookie: 'sb-token=1' },
        })
      )
    ).toBe(false);
    expect(
      verifyOrigin(
        new Request('https://wordrush.app/api/admin/users', {
          method: 'POST',
          headers: {
            origin: 'https://wordrush.app',
            'sec-fetch-site': 'cross-site',
          },
        })
      )
    ).toBe(false);
    expect(
      verifyOrigin(
        new Request('https://wordrush.app/api/admin/users', {
          method: 'DELETE',
          headers: { cookie: 'sb-token=1' },
        })
      )
    ).toBe(false);
  });
});

describe('withApiHandler', () => {
  it('propagates X-Request-Id, Cache-Control, CSRF rejections, and masks unexpected errors', async () => {
    const csrfProtected = withApiHandler(async () => NextResponse.json({ ok: true }), {
      noStore: true,
      checkOrigin: true,
    });
    const csrfRes = await csrfProtected(
      new NextRequest('https://wordrush.app/api/test', {
        method: 'POST',
        headers: { origin: 'https://evil.example', 'x-request-id': 'req_csrf_0001' },
      })
    );
    expect(csrfRes.status).toBe(403);
    expect(csrfRes.headers.get('X-Request-Id')).toBe('req_csrf_0001');
    expect(csrfRes.headers.get('Cache-Control')).toBe('no-store');

    const crashing = withApiHandler(
      async () => {
        throw new Error('secret db connection string');
      },
      { noStore: true }
    );
    const crashRes = await crashing(
      new NextRequest('https://wordrush.app/api/test', {
        headers: { 'x-request-id': 'req_crash_001' },
      })
    );
    expect(crashRes.status).toBe(500);
    await expect(crashRes.json()).resolves.toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
        requestId: 'req_crash_001',
      },
    });
  });

  it('forwards dynamic route params and emits rate-limit headers from createRateLimitApiError', async () => {
    const paramRoute = withApiHandler<{ matchId: string }>(async (_req, { params }) => {
      const { matchId } = await params;
      return NextResponse.json({ matchId });
    });
    const okRes = await paramRoute(new NextRequest('https://wordrush.app/api/matches/abc'), {
      params: Promise.resolve({ matchId: 'abc' }),
    });
    expect(okRes.status).toBe(200);
    await expect(okRes.json()).resolves.toEqual({ matchId: 'abc' });

    const limitedRoute = withApiHandler(async () => {
      throw createRateLimitApiError(
        { limit: 30, remaining: 0, reset: Date.now() + 12000, error: 'Too many requests' },
        'Slow down'
      );
    });
    const limitedRes = await limitedRoute(
      new NextRequest('https://wordrush.app/api/test', {
        headers: { 'x-request-id': 'req_limit_001' },
      })
    );
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get('X-RateLimit-Limit')).toBe('30');
    expect(limitedRes.headers.get('X-RateLimit-Remaining')).toBe('0');
    expect(Number(limitedRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    await expect(limitedRes.json()).resolves.toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'Slow down',
        requestId: 'req_limit_001',
      },
    });
  });
});
