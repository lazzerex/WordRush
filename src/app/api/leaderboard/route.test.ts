import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockCheckRateLimit = vi.fn();
const mockGetFromCache = vi.fn();
const mockRefreshCache = vi.fn();
const mockGetPaginated = vi.fn();

vi.mock('@/lib/ratelimit', () => ({
  leaderboardLimiter: null,
  getRateLimitIdentifier: () => 'ip:1.2.3.4',
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

vi.mock('@/services/leaderboardCacheService', () => ({
  getLeaderboardFromCache: (...args: unknown[]) => mockGetFromCache(...args),
  refreshLeaderboardCache: (...args: unknown[]) => mockRefreshCache(...args),
}));

vi.mock('@/lib/leaderboard', () => ({
  getLeaderboardPaginated: (...args: unknown[]) => mockGetPaginated(...args),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({})),
}));

import { GET } from './route';

describe('GET /api/leaderboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue({ success: true, limit: 30, remaining: 29, reset: 0 });
    mockRefreshCache.mockResolvedValue(undefined);
  });

  it('returns 429 when rate limited', async () => {
    mockCheckRateLimit.mockResolvedValue({ success: false, limit: 30, remaining: 0, reset: 100 });
    const res = await GET(new NextRequest('http://localhost:3000/api/leaderboard?duration=30'));
    expect(res.status).toBe(429);
  });

  it('rejects invalid duration or pagination params', async () => {
    const badDur = await GET(new NextRequest('http://localhost:3000/api/leaderboard?duration=45'));
    expect(badDur.status).toBe(400);

    const badPage = await GET(
      new NextRequest('http://localhost:3000/api/leaderboard?duration=30&page=0')
    );
    expect(badPage.status).toBe(400);

    const badSize = await GET(
      new NextRequest('http://localhost:3000/api/leaderboard?duration=30&pageSize=101')
    );
    expect(badSize.status).toBe(400);

    const nanPage = await GET(
      new NextRequest('http://localhost:3000/api/leaderboard?duration=30&page=abc')
    );
    expect(nanPage.status).toBe(400);

    const hugePage = await GET(
      new NextRequest('http://localhost:3000/api/leaderboard?duration=30&page=1001')
    );
    expect(hugePage.status).toBe(400);
  });

  it('serves cached entries without hitting DB when cache hits', async () => {
    mockGetFromCache.mockResolvedValue({
      entries: [
        {
          id: '1',
          user_id: 'u1',
          username: 'alice',
          wpm: 95,
          accuracy: 99,
          created_at: '2026-12-12',
        },
      ],
      total: 1,
    });

    const res = await GET(
      new NextRequest('http://localhost:3000/api/leaderboard?duration=30&page=1&pageSize=10')
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.source).toBe('cache');
    expect(json.data.entries[0].email).toBeUndefined();
    expect(mockGetPaginated).not.toHaveBeenCalled();
  });

  it('falls back to database and triggers background cache refresh on miss', async () => {
    mockGetFromCache.mockResolvedValue(null);
    mockGetPaginated.mockResolvedValue({
      entries: [
        {
          id: '2',
          user_id: 'u2',
          username: 'bob',
          wpm: 80,
          accuracy: 96,
          created_at: '2026-12-12',
        },
      ],
      total: 15,
    });

    const res = await GET(
      new NextRequest('http://localhost:3000/api/leaderboard?duration=60&page=2&pageSize=10')
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.source).toBe('database');
    expect(json.data.totalPages).toBe(2);
    expect(mockRefreshCache).toHaveBeenCalledTimes(1);
  });
});
