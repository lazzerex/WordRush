import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockRequireAdmin = vi.fn();
const mockGetAdminStats = vi.fn();
const mockLogAdminAction = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockRemoveFromCache = vi.fn();
const mockAdminFrom = vi.fn();
const mockDeleteUser = vi.fn();

vi.mock('@/lib/admin', () => ({
  requireAdmin: () => mockRequireAdmin(),
  getAdminStats: () => mockGetAdminStats(),
  logAdminAction: (...args: unknown[]) => mockLogAdminAction(...args),
}));

vi.mock('@/lib/ratelimit', () => ({
  adminLimiter: null,
  getRateLimitIdentifier: () => 'user:admin-1',
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

vi.mock('@/services/leaderboardCacheService', () => ({
  removeFromLeaderboardCache: (...args: unknown[]) => mockRemoveFromCache(...args),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    from: (...args: unknown[]) => mockAdminFrom(...args),
    auth: {
      admin: {
        deleteUser: (...args: unknown[]) => mockDeleteUser(...args),
      },
    },
  })),
}));

import { GET as getStats } from './stats/route';
import { DELETE as deleteUser, PATCH as patchUser } from './users/route';
import { DELETE as deleteResult } from './results/route';

describe('/api/admin/* security routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockResolvedValue({ userId: 'admin-1' });
    mockCheckRateLimit.mockResolvedValue({ success: true });
    mockLogAdminAction.mockResolvedValue(undefined);
    mockGetAdminStats.mockResolvedValue({ totalUsers: 10 });
    mockRemoveFromCache.mockResolvedValue(undefined);
    mockDeleteUser.mockResolvedValue({ error: null });
  });

  it('blocks non-admin callers on GET /api/admin/stats with 403', async () => {
    mockRequireAdmin.mockRejectedValue(new Error('Forbidden: Admin access required'));
    const res = await getStats(new NextRequest('http://localhost:3000/api/admin/stats'));
    expect(res.status).toBe(403);
  });

  it('returns admin stats with Cache-Control: no-store', async () => {
    const res = await getStats(new NextRequest('http://localhost:3000/api/admin/stats'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('blocks CSRF, self-demotion, and self-deletion on /api/admin/users', async () => {
    const badOrigin = await patchUser(
      new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'PATCH',
        headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
        body: JSON.stringify({ userId: 'u2', updates: { coins: 10 } }),
      })
    );
    expect(badOrigin.status).toBe(403);

    const selfDemote = await patchUser(
      new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'PATCH',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: JSON.stringify({ userId: 'admin-1', updates: { is_admin: false } }),
      })
    );
    expect(selfDemote.status).toBe(400);

    const selfDelete = await deleteUser(
      new NextRequest('http://localhost:3000/api/admin/users?userId=admin-1', {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(selfDelete.status).toBe(400);
  });

  it('invalidates leaderboard cache when deleting a result', async () => {
    mockAdminFrom.mockReturnValue({
      delete: () => ({
        eq: () => ({
          select: () => ({
            maybeSingle: async () => ({
              data: { id: 'r1', user_id: 'u1', duration: 30 },
              error: null,
            }),
          }),
        }),
      }),
    });

    const res = await deleteResult(
      new NextRequest('http://localhost:3000/api/admin/results?resultId=r1', {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockRemoveFromCache).toHaveBeenCalledWith({ id: 'r1', user_id: 'u1', duration: 30 });
  });
});
