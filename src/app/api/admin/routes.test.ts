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

vi.mock('@/lib/openapi', () => ({
  getApiDocs: vi.fn(() => ({ openapi: '3.0.0', paths: {} })),
}));

import { GET as getStats } from './stats/route';
import { GET as getOpenApi } from './openapi/route';
import { DELETE as deleteUser, PATCH as patchUser } from './users/route';
import { DELETE as deleteResult } from './results/route';

const ADMIN_UUID = '11111111-1111-4111-8111-111111111111';
const TARGET_USER_UUID = '22222222-2222-4222-8222-222222222222';
const RESULT_UUID = '33333333-3333-4333-8333-333333333333';

describe('/api/admin/* security routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockResolvedValue({ userId: ADMIN_UUID });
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

  it('blocks CSRF, malformed JSON, invalid UUIDs, self-demotion, and self-deletion on /api/admin/users', async () => {
    const badOrigin = await patchUser(
      new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'PATCH',
        headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
        body: JSON.stringify({ userId: TARGET_USER_UUID, updates: { coins: 10 } }),
      })
    );
    expect(badOrigin.status).toBe(403);

    const badJson = await patchUser(
      new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'PATCH',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: '{broken',
      })
    );
    expect(badJson.status).toBe(400);

    const badUuid = await patchUser(
      new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'PATCH',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: JSON.stringify({ userId: 'not-a-uuid', updates: { coins: 10 } }),
      })
    );
    expect(badUuid.status).toBe(400);

    const selfDemote = await patchUser(
      new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'PATCH',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: JSON.stringify({ userId: ADMIN_UUID, updates: { is_admin: false } }),
      })
    );
    expect(selfDemote.status).toBe(400);

    const badDeleteUuid = await deleteUser(
      new NextRequest('http://localhost:3000/api/admin/users?userId=not-a-uuid', {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(badDeleteUuid.status).toBe(400);

    const selfDelete = await deleteUser(
      new NextRequest(`http://localhost:3000/api/admin/users?userId=${ADMIN_UUID}`, {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(selfDelete.status).toBe(400);
  });

  it('validates resultId UUID and invalidates leaderboard cache when deleting a result', async () => {
    const badResultId = await deleteResult(
      new NextRequest('http://localhost:3000/api/admin/results?resultId=not-a-uuid', {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(badResultId.status).toBe(400);

    mockAdminFrom.mockReturnValue({
      delete: () => ({
        eq: () => ({
          select: () => ({
            maybeSingle: async () => ({
              data: { id: RESULT_UUID, user_id: TARGET_USER_UUID, duration: 30 },
              error: null,
            }),
          }),
        }),
      }),
    });

    const res = await deleteResult(
      new NextRequest(`http://localhost:3000/api/admin/results?resultId=${RESULT_UUID}`, {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockRemoveFromCache).toHaveBeenCalledWith({
      id: RESULT_UUID,
      user_id: TARGET_USER_UUID,
      duration: 30,
    });
  });

  it('sets no-store and hides internal errors on GET /api/admin/openapi', async () => {
    const ok = await getOpenApi(new NextRequest('http://localhost:3000/api/admin/openapi'));
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Cache-Control')).toBe('no-store');

    mockRequireAdmin.mockRejectedValueOnce(new Error('sensitive db stack'));
    const err = await getOpenApi(new NextRequest('http://localhost:3000/api/admin/openapi'));
    expect(err.status).toBe(500);
    expect(err.headers.get('Cache-Control')).toBe('no-store');
    expect(err.headers.get('X-Request-Id')).toBeTruthy();
    expect(await err.json()).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
        requestId: expect.any(String),
      },
    });
  });
});
