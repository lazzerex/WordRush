import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockAdminRpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    rpc: (...args: unknown[]) => mockAdminRpc(...args),
  })),
}));

vi.mock('@/lib/ratelimit', () => ({
  purchaseLimiter: null,
  getRateLimitIdentifier: () => 'user:u1',
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

import { POST } from './route';

const THEME_ID = '550e8400-e29b-41d4-a716-446655440000';

function makeRequest(body: unknown, origin = 'http://localhost:3000') {
  return new NextRequest('http://localhost:3000/api/shop/purchase', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/shop/purchase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    mockCheckRateLimit.mockResolvedValue({ success: true, limit: 10, remaining: 9, reset: 0 });
    mockAdminRpc.mockResolvedValue({ data: { new_balance: 50 }, error: null });
  });

  it('rejects cross-origin requests with 403', async () => {
    const res = await POST(makeRequest({ themeId: THEME_ID }, 'https://evil.example'));
    expect(res.status).toBe(403);
  });

  it('rejects unauthenticated requests with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await POST(makeRequest({ themeId: THEME_ID }));
    expect(res.status).toBe(401);
  });

  it('returns 429 with Retry-After when rate limited', async () => {
    mockCheckRateLimit.mockResolvedValue({
      success: false,
      reset: Date.now() + 20_000,
      error: 'Too fast',
    });
    const res = await POST(makeRequest({ themeId: THEME_ID }));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBeTruthy();
  });

  it('validates themeId and maps business errors from RPC', async () => {
    const badId = await POST(makeRequest({ themeId: 'not-uuid' }));
    expect(badId.status).toBe(400);

    mockAdminRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'INSUFFICIENT_COINS' },
    });
    const insufficient = await POST(makeRequest({ themeId: THEME_ID }));
    expect(insufficient.status).toBe(400);
  });

  it('completes valid purchase with no-store and X-Request-Id headers', async () => {
    const res = await POST(makeRequest({ themeId: THEME_ID }));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    const json = await res.json();
    expect(json).toEqual({ success: true, data: { new_balance: 50 } });
  });
});
