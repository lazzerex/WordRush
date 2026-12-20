import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockGetUserStreak = vi.fn();
const mockProfileMaybeSingle = vi.fn();
const mockProfileUpdateEq = vi.fn();
const mockResultsLimit = vi.fn();
const mockCheckRateLimit = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mockGetUser },
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: mockResultsLimit,
          }),
        }),
      }),
    }),
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: mockProfileMaybeSingle,
        }),
      }),
      update: () => ({
        eq: mockProfileUpdateEq,
      }),
    }),
  }),
}));

vi.mock('@/lib/session', () => ({
  getUserStreak: (...args: unknown[]) => mockGetUserStreak(...args),
}));

vi.mock('@/lib/ratelimit', () => ({
  generalLimiter: {},
  getRateLimitIdentifier: () => 'user-1',
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

import { GET } from './route';

describe('GET /api/user/streak', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockCheckRateLimit.mockResolvedValue({ success: true });
    mockGetUserStreak.mockResolvedValue(null);
    mockProfileMaybeSingle.mockResolvedValue({
      data: { current_streak: 0, longest_streak: 0, last_activity_date: null },
      error: null,
    });
    mockProfileUpdateEq.mockResolvedValue({ error: null });
    mockResultsLimit.mockResolvedValue({ data: [], error: null });
  });

  it('rejects unauthenticated requests with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await GET(new NextRequest('http://localhost:3000/api/user/streak'));
    expect(res.status).toBe(401);
  });

  it('preserves longestStreak from Postgres and history when Redis TTL has expired', async () => {
    mockGetUserStreak.mockResolvedValue(null);
    mockProfileMaybeSingle.mockResolvedValue({
      data: { current_streak: 0, longest_streak: 8, last_activity_date: '2026-12-05' },
      error: null,
    });
    mockResultsLimit.mockResolvedValue({
      data: [
        { created_at: '2026-12-01T10:00:00.000Z' },
        { created_at: '2026-12-02T10:00:00.000Z' },
      ],
      error: null,
    });

    const res = await GET(new NextRequest('http://localhost:3000/api/user/streak'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        currentStreak: 0,
        longestStreak: 8,
        lastActivityDate: '2026-12-05',
      },
    });
  });

  it('falls back cleanly to history when profile streak columns are not yet migrated', async () => {
    mockProfileMaybeSingle.mockResolvedValue({
      data: null,
      error: { code: '42703', message: 'column profiles.longest_streak does not exist' },
    });
    mockResultsLimit.mockResolvedValue({
      data: [
        { created_at: '2026-12-10T10:00:00.000Z' },
        { created_at: '2026-12-11T10:00:00.000Z' },
        { created_at: '2026-12-12T10:00:00.000Z' },
      ],
      error: null,
    });

    const res = await GET(new NextRequest('http://localhost:3000/api/user/streak'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.longestStreak).toBe(3);
    expect(mockProfileUpdateEq).not.toHaveBeenCalled();
  });
});
