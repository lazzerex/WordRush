import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockProfileMaybeSingle = vi.fn();
const mockAdminInsertSingle = vi.fn();
const mockSelectQuery = vi.fn();
const mockDeleteEq = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockVerifyTurnstileToken = vi.fn();

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    from: (table: string) => {
      if (table === 'chat_messages') {
        return {
          insert: (data: unknown) => ({
            select: () => ({
              single: () => mockAdminInsertSingle(data),
            }),
          }),
        };
      }
      throw new Error(`Unexpected admin table: ${table}`);
    },
  })),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: (table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: mockProfileMaybeSingle,
            }),
          }),
        };
      }
      return {
        select: () => ({
          or: () => ({
            order: () => ({
              limit: () => {
                const base = Promise.resolve(mockSelectQuery());
                return Object.assign(base, {
                  lt: async () => mockSelectQuery(),
                });
              },
            }),
          }),
        }),
        delete: () => ({
          eq: () => ({
            eq: mockDeleteEq,
          }),
        }),
      };
    },
  })),
}));

vi.mock('@/lib/ratelimit', () => ({
  chatLimiter: null,
  generalLimiter: null,
  getRateLimitIdentifier: (_req: Request, userId?: string) =>
    userId ? `user:${userId}` : 'ip:1.2.3.4',
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

vi.mock('@/lib/turnstile', () => ({
  verifyTurnstileToken: (...args: unknown[]) => mockVerifyTurnstileToken(...args),
}));

import { DELETE, GET, POST } from './route';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

describe('/api/chat route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockCheckRateLimit.mockResolvedValue({
      success: true,
      limit: 5,
      remaining: 4,
      reset: Date.now() + 60_000,
    });
    mockProfileMaybeSingle.mockResolvedValue({ data: { username: 'server_nick' } });
    mockAdminInsertSingle.mockImplementation(async (data: unknown) => ({ data, error: null }));
    mockSelectQuery.mockReturnValue({ data: [{ id: '1' }, { id: '2' }], error: null });
    mockDeleteEq.mockResolvedValue({ error: null });
    mockVerifyTurnstileToken.mockResolvedValue({ success: true, skipped: true });
  });

  it('rejects cross-origin POST requests with 403', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://evil.example',
        },
        body: JSON.stringify({
          message: 'hi',
          isGuest: true,
          guestId: VALID_UUID,
          username: 'guest_1234',
        }),
      })
    );
    expect(res.status).toBe(403);
  });

  it('rejects invalid guest UUID and username on POST', async () => {
    const badUuid = await POST(
      new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: 'hi',
          isGuest: true,
          guestId: 'bad',
          username: 'guest_abc',
        }),
      })
    );
    expect(badUuid.status).toBe(400);

    const badName = await POST(
      new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: 'hi',
          isGuest: true,
          guestId: VALID_UUID,
          username: 'admin',
        }),
      })
    );
    expect(badName.status).toBe(400);
  });

  it('inserts valid guest message via admin client and enforces IP rate limit', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: 'hello world',
          isGuest: true,
          guestId: VALID_UUID,
          username: 'guest_1234',
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(mockAdminInsertSingle).toHaveBeenCalledTimes(1);
    expect(mockCheckRateLimit).toHaveBeenCalledWith(null, 'ip:1.2.3.4', 5);
    expect(mockVerifyTurnstileToken).toHaveBeenCalledWith(undefined, '1.2.3.4');
  });

  it('rejects guest POST with 400 when Turnstile verification fails', async () => {
    mockVerifyTurnstileToken.mockResolvedValue({
      success: false,
      error: 'Verification challenge is required',
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: 'hello bot',
          isGuest: true,
          guestId: VALID_UUID,
          username: 'guest_1234',
          turnstileToken: 'bad-token',
        }),
      })
    );
    expect(res.status).toBe(400);
    expect(mockVerifyTurnstileToken).toHaveBeenCalledWith('bad-token', '1.2.3.4');
    expect(mockAdminInsertSingle).not.toHaveBeenCalled();
  });

  it('derives authenticated username server-side and ignores client spoofed username', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'u-1', user_metadata: { username: 'meta_nick' } } },
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: 'hey',
          isGuest: false,
          username: 'spoofed_admin',
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(mockAdminInsertSingle).toHaveBeenCalledTimes(1);
    const json = await res.json();
    expect(json.message.username).toBe('server_nick');
    expect(json.message.user_id).toBe('u-1');
    expect(mockVerifyTurnstileToken).not.toHaveBeenCalled();
  });

  it('returns 429 with Retry-After when chat rate limit triggers', async () => {
    mockCheckRateLimit.mockResolvedValue({
      success: false,
      reset: Date.now() + 30_000,
      error: 'Rate limit exceeded',
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: 'spam',
          isGuest: true,
          guestId: VALID_UUID,
          username: 'guest_1234',
        }),
      })
    );
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBeTruthy();
  });

  it('validates before cursor on GET and reverses chronological order', async () => {
    const bad = await GET(new NextRequest('http://localhost:3000/api/chat?before=not-a-date'));
    expect(bad.status).toBe(400);

    const ok = await GET(new NextRequest('http://localhost:3000/api/chat?limit=20'));
    expect(ok.status).toBe(200);
    const json = await ok.json();
    expect(json.messages).toEqual([{ id: '2' }, { id: '1' }]);
  });

  it('enforces origin, UUID, and auth on DELETE', async () => {
    const badOrigin = await DELETE(
      new NextRequest(`http://localhost:3000/api/chat?messageId=${VALID_UUID}`, {
        method: 'DELETE',
        headers: { origin: 'https://evil.example' },
      })
    );
    expect(badOrigin.status).toBe(403);

    const unauth = await DELETE(
      new NextRequest(`http://localhost:3000/api/chat?messageId=${VALID_UUID}`, {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(unauth.status).toBe(401);

    mockGetUser.mockResolvedValue({ data: { user: { id: 'u-1' } } });
    const ok = await DELETE(
      new NextRequest(`http://localhost:3000/api/chat?messageId=${VALID_UUID}`, {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(ok.status).toBe(200);
  });
});
