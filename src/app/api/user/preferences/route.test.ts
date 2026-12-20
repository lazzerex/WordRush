import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockMaybeSingle = vi.fn();
const mockUpsert = vi.fn();
const mockCheckRateLimit = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: mockMaybeSingle,
        }),
      }),
      upsert: mockUpsert,
    }),
  }),
}));

vi.mock('@/lib/ratelimit', () => ({
  generalLimiter: {},
  getRateLimitIdentifier: () => 'user-1',
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

import { DEFAULT_TEST_CUSTOMIZATION } from '@/lib/testCustomization';
import { GET, PUT } from './route';

describe('/api/user/preferences', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockCheckRateLimit.mockResolvedValue({ success: true });
    mockMaybeSingle.mockResolvedValue({ data: { preferences: {} }, error: null });
    mockUpsert.mockResolvedValue({ error: null });
  });

  it('rejects unauthenticated GET and PUT requests with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const getRes = await GET(new NextRequest('http://localhost:3000/api/user/preferences'));
    expect(getRes.status).toBe(401);

    const putRes = await PUT(
      new NextRequest('http://localhost:3000/api/user/preferences', {
        method: 'PUT',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: JSON.stringify({ test: { mode: 'words' } }),
      })
    );
    expect(putRes.status).toBe(401);
  });

  it('returns sanitized persisted preferences on GET and falls back cleanly on 42703', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        preferences: {
          test: { mode: 'words', wordCount: 50, punctuation: true, topic: 'invalid' },
        },
      },
      error: null,
    });

    const res = await GET(new NextRequest('http://localhost:3000/api/user/preferences'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      success: true,
      data: {
        test: {
          ...DEFAULT_TEST_CUSTOMIZATION,
          mode: 'words',
          wordCount: 50,
          punctuation: true,
        },
      },
      persisted: true,
    });

    mockMaybeSingle.mockResolvedValueOnce({
      data: null,
      error: { code: '42703', message: 'column user_settings.preferences does not exist' },
    });
    const fallbackRes = await GET(new NextRequest('http://localhost:3000/api/user/preferences'));
    expect(fallbackRes.status).toBe(200);
    expect(await fallbackRes.json()).toEqual({
      success: true,
      data: { test: DEFAULT_TEST_CUSTOMIZATION },
      persisted: false,
    });
  });

  it('merges sanitized test preferences with existing sibling preferences on PUT', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { preferences: { settings: { soundEnabled: true } } },
      error: null,
    });

    const res = await PUT(
      new NextRequest('http://localhost:3000/api/user/preferences', {
        method: 'PUT',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: JSON.stringify({
          test: { mode: 'words', wordCount: 100, topic: 'programming', numbers: true },
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        preferences: {
          settings: { soundEnabled: true },
          test: {
            ...DEFAULT_TEST_CUSTOMIZATION,
            mode: 'words',
            wordCount: 100,
            topic: 'programming',
            numbers: true,
          },
        },
      }),
      { onConflict: 'user_id' }
    );
  });

  it('rejects malformed PUT payloads and handles missing-column upsert gracefully', async () => {
    const badRes = await PUT(
      new NextRequest('http://localhost:3000/api/user/preferences', {
        method: 'PUT',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: JSON.stringify({ test: 'not-an-object' }),
      })
    );
    expect(badRes.status).toBe(400);

    mockUpsert.mockResolvedValueOnce({
      error: { code: 'PGRST204', message: 'Could not find preferences column' },
    });
    const fallbackRes = await PUT(
      new NextRequest('http://localhost:3000/api/user/preferences', {
        method: 'PUT',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: JSON.stringify({ test: { mode: 'words', wordCount: 25 } }),
      })
    );
    expect(fallbackRes.status).toBe(200);
    expect((await fallbackRes.json()).persisted).toBe(false);
  });
});
