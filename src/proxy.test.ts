import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockProfileSingle = vi.fn();

const mockCreateServerClient = vi.fn(() => ({
  auth: { getUser: mockGetUser },
  from: () => ({
    select: () => ({
      eq: () => ({
        single: mockProfileSingle,
      }),
    }),
  }),
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => mockCreateServerClient(),
}));

import { proxy, shouldSkipProxyAuth } from './proxy';

describe('proxy security and routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.upstash.io';
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    mockProfileSingle.mockResolvedValue({ data: { is_admin: false } });
  });

  it('attaches matching CSP nonce on both forwarded request and response headers', async () => {
    const res = await proxy(new NextRequest('http://localhost:3000/'));
    const csp = res.headers.get('Content-Security-Policy') || '';
    const forwardedCsp = res.headers.get('x-middleware-request-content-security-policy');
    const forwardedNonce = res.headers.get('x-middleware-request-x-nonce');

    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('redis.upstash.io');
    expect(csp).not.toContain('challenges.cloudflare.com');
    expect(forwardedCsp).toBe(csp);
    expect(forwardedNonce).toBeTruthy();
    expect(csp).toContain(`'nonce-${forwardedNonce}'`);
  });

  it('maps local http Supabase URLs to ws in CSP connect-src', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
    const res = await proxy(new NextRequest('http://localhost:3000/'));
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toMatch(/connect-src [^;]*http:\/\/127\.0\.0\.1:54321/);
    expect(csp).toMatch(/connect-src [^;]*ws:\/\/127\.0\.0\.1:54321/);
  });

  it('preserves forwarded CSP header when clearing stale refresh cookies on public routes', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'refresh_token_not_found' },
    });

    const req = new NextRequest('http://localhost:3000/', {
      headers: { cookie: 'sb-test-auth-token=stale' },
    });
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(
      res.headers.get('Content-Security-Policy')
    );
  });

  it('allowlists Cloudflare Turnstile in CSP when site key is configured', async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = '0x4AAAAAA-test-key';
    const res = await proxy(new NextRequest('http://localhost:3000/'));
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toMatch(/script-src [^;]*https:\/\/challenges\.cloudflare\.com/);
    expect(csp).toMatch(/frame-src 'self' https:\/\/challenges\.cloudflare\.com/);
    expect(csp).toMatch(/connect-src [^;]*https:\/\/challenges\.cloudflare\.com/);
  });

  it('skips Supabase auth on cookie-less guest public routes and redirects cookie-less protected routes', async () => {
    const publicRes = await proxy(new NextRequest('http://localhost:3000/'));
    expect(publicRes.status).toBe(200);
    expect(publicRes.headers.get('x-middleware-request-content-security-policy')).toBe(
      publicRes.headers.get('Content-Security-Policy')
    );

    const shopRes = await proxy(new NextRequest('http://localhost:3000/shop'));
    expect(shopRes.status).toBe(307);
    expect(shopRes.headers.get('location')).toBe('http://localhost:3000/login?returnTo=%2Fshop');

    expect(mockCreateServerClient).not.toHaveBeenCalled();
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it('redirects unauthenticated requests with stale cookies on protected routes to /login with returnTo', async () => {
    const res = await proxy(
      new NextRequest('http://localhost:3000/shop', {
        headers: { cookie: 'sb-test-auth-token=expired' },
      })
    );
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/login?returnTo=%2Fshop');
    expect(mockGetUser).toHaveBeenCalledTimes(1);
  });

  it('clears auth cookies and redirects protected routes on refresh_token_not_found', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'refresh_token_not_found' },
    });

    const req = new NextRequest('http://localhost:3000/customize', {
      headers: { cookie: 'sb-test-auth-token=stale' },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/login?returnTo=%2Fcustomize');
  });

  it('blocks non-admin authenticated users from /admin and redirects to /', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    mockProfileSingle.mockResolvedValue({ data: { is_admin: false } });

    const res = await proxy(
      new NextRequest('http://localhost:3000/admin', {
        headers: { cookie: 'sb-test-auth-token=valid' },
      })
    );
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/');
  });

  it('redirects authenticated users away from /login to /account', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });

    const res = await proxy(
      new NextRequest('http://localhost:3000/login', {
        headers: { cookie: 'sb-test-auth-token=valid' },
      })
    );
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/account');
  });

  it('allows authenticated recovery sessions on /reset-password and keeps /forgot-password and /privacy accessible with CSP', async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = '0x4AAAAAA-test-key';
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });

    const resetRes = await proxy(
      new NextRequest('http://localhost:3000/reset-password', {
        headers: { cookie: 'sb-test-auth-token=recovery' },
      })
    );
    expect(resetRes.status).toBe(200);
    expect(resetRes.headers.get('Content-Security-Policy') || '').toContain(
      "script-src 'self' 'nonce-"
    );

    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    for (const path of ['/forgot-password', '/privacy']) {
      const res = await proxy(new NextRequest(`http://localhost:3000${path}`));
      expect(res.status).toBe(200);
      const csp = res.headers.get('Content-Security-Policy') || '';
      expect(csp).toMatch(/script-src [^;]*https:\/\/challenges\.cloudflare\.com/);
      expect(csp).toMatch(/frame-src 'self' https:\/\/challenges\.cloudflare\.com/);
    }
  });

  it('skips Supabase auth calls on public stateless API routes while keeping CSP nonces', async () => {
    const publicRequests = [
      new NextRequest('http://localhost:3000/api/health/live'),
      new NextRequest('http://localhost:3000/api/health/ready'),
      new NextRequest('http://localhost:3000/api/word-pool?language=en'),
      new NextRequest('http://localhost:3000/api/leaderboard?duration=30'),
      new NextRequest('http://localhost:3000/api/chat/cleanup', { method: 'POST' }),
      new NextRequest('http://localhost:3000/api/active-users'),
      new NextRequest('http://localhost:3000/api/chat'),
    ];

    for (const req of publicRequests) {
      const res = await proxy(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Security-Policy') || '').toContain(
        "script-src 'self' 'nonce-"
      );
    }

    expect(mockCreateServerClient).not.toHaveBeenCalled();
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it('still runs Supabase auth refresh on mutating chat and active-users API routes with auth cookies', async () => {
    expect(shouldSkipProxyAuth('/api/chat', 'POST')).toBe(false);
    expect(shouldSkipProxyAuth('/api/chat', 'DELETE')).toBe(false);
    expect(shouldSkipProxyAuth('/api/active-users', 'POST')).toBe(false);
    expect(shouldSkipProxyAuth('/api/me', 'GET')).toBe(false);

    await proxy(
      new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { cookie: 'sb-test-auth-token=valid' },
      })
    );
    expect(mockCreateServerClient).toHaveBeenCalledTimes(1);
    expect(mockGetUser).toHaveBeenCalledTimes(1);
  });
});
