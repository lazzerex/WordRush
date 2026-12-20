import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockDeleteUser = vi.fn();
const mockClearLeaderboardCache = vi.fn();
const mockCheckRateLimit = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mockGetUser },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        deleteUser: mockDeleteUser,
      },
    },
  }),
}));

vi.mock('@/services/leaderboardCacheService', () => ({
  clearLeaderboardCache: () => mockClearLeaderboardCache(),
}));

vi.mock('@/lib/ratelimit', () => ({
  purchaseLimiter: {},
  getRateLimitIdentifier: () => 'user-1',
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

import { DELETE } from './route';

function makeDeleteRequest(body: unknown) {
  return new NextRequest('http://localhost:3000/api/account', {
    method: 'DELETE',
    headers: {
      origin: 'http://localhost:3000',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('DELETE /api/account', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockCheckRateLimit.mockResolvedValue({ success: true });
    mockDeleteUser.mockResolvedValue({ error: null });
    mockClearLeaderboardCache.mockResolvedValue(undefined);
  });

  it('rejects unauthenticated requests with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await DELETE(makeDeleteRequest({ confirmation: 'DELETE' }));
    expect(res.status).toBe(401);
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });

  it('rejects requests without exact DELETE confirmation', async () => {
    const res = await DELETE(makeDeleteRequest({ confirmation: 'delete' }));
    expect(res.status).toBe(400);
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });

  it('deletes the authenticated user and clears leaderboard cache on confirmation', async () => {
    const res = await DELETE(makeDeleteRequest({ confirmation: 'DELETE' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { deleted: true } });
    expect(mockDeleteUser).toHaveBeenCalledWith('user-1');
    expect(mockClearLeaderboardCache).toHaveBeenCalledTimes(1);
  });

  it('returns 500 without leaking internals when admin deleteUser fails', async () => {
    mockDeleteUser.mockResolvedValue({ error: { message: 'internal auth db failure' } });
    const res = await DELETE(makeDeleteRequest({ confirmation: 'DELETE' }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error.message).toBe('Failed to delete account');
  });
});
