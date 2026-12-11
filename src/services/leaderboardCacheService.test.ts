import { beforeEach, describe, expect, it, vi } from 'vitest';

const { pipelineMock, zrangeMock, isRedisConfiguredMock, getLeaderboardPaginatedMock } = vi.hoisted(
  () => ({
    pipelineMock: {
      zadd: vi.fn(),
      hset: vi.fn(),
      expire: vi.fn(),
      zrem: vi.fn(),
      del: vi.fn(),
      exec: vi.fn().mockResolvedValue([]),
    },
    zrangeMock: vi.fn(),
    isRedisConfiguredMock: vi.fn(() => true),
    getLeaderboardPaginatedMock: vi.fn(),
  })
);

vi.mock('@/lib/redis', async () => {
  const actual = await vi.importActual<typeof import('@/lib/redis')>('@/lib/redis');
  return {
    ...actual,
    isRedisConfigured: isRedisConfiguredMock,
    redis: {
      pipeline: vi.fn(() => pipelineMock),
      zrange: zrangeMock,
    },
  };
});

vi.mock('@/lib/leaderboard', () => ({
  getLeaderboardPaginated: getLeaderboardPaginatedMock,
}));

import {
  addToLeaderboardCache,
  clearLeaderboardCache,
  findStaleEntryIds,
  refreshLeaderboardCache,
  removeFromLeaderboardCache,
} from './leaderboardCacheService';

describe('leaderboardCacheService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isRedisConfiguredMock.mockReturnValue(true);
  });

  it('identifies stale entry IDs omitted from the next leaderboard snapshot', () => {
    expect(findStaleEntryIds(['u1:e1', 'u2:e2', 'u3:e3'], new Set(['e2']))).toEqual(['e1', 'e3']);
  });

  it('sets TTL and deletes evicted entry hashes in addToLeaderboardCache', async () => {
    zrangeMock.mockResolvedValueOnce(['u9:evicted-1', 'u8:evicted-2']);

    await addToLeaderboardCache({
      id: 'new-entry',
      user_id: 'u1',
      username: 'alice',
      wpm: 110,
      accuracy: 98,
      created_at: '2026-12-11T00:00:00Z',
      duration: 30,
    });

    expect(pipelineMock.expire).toHaveBeenCalledWith('entry:new-entry', 604800);
    expect(pipelineMock.zrem).toHaveBeenCalledWith('leaderboard:30', 'u9:evicted-1');
    expect(pipelineMock.del).toHaveBeenCalledWith('entry:evicted-1');
    expect(pipelineMock.zrem).toHaveBeenCalledWith('leaderboard:30', 'u8:evicted-2');
    expect(pipelineMock.del).toHaveBeenCalledWith('entry:evicted-2');
  });

  it('deletes stale entry hashes and refreshes TTL during refreshLeaderboardCache', async () => {
    getLeaderboardPaginatedMock.mockResolvedValueOnce({
      entries: [
        {
          id: 'keep-1',
          user_id: 'u1',
          username: 'alice',
          wpm: 95,
          accuracy: 99,
          created_at: '2026-12-11T00:00:00Z',
          rank: 1,
        },
      ],
      total: 1,
    });
    zrangeMock.mockResolvedValueOnce(['u1:keep-1', 'u2:stale-2']);

    await refreshLeaderboardCache(30);

    expect(pipelineMock.del).toHaveBeenCalledWith('leaderboard:30');
    expect(pipelineMock.del).toHaveBeenCalledWith('entry:stale-2');
    expect(pipelineMock.del).not.toHaveBeenCalledWith('entry:keep-1');
    expect(pipelineMock.expire).toHaveBeenCalledWith('entry:keep-1', 604800);
  });

  it('removes a deleted entry from both the sorted set and entry hash', async () => {
    await removeFromLeaderboardCache({ id: 'res-42', user_id: 'u7', duration: 60 });

    expect(pipelineMock.zrem).toHaveBeenCalledWith('leaderboard:60', 'u7:res-42');
    expect(pipelineMock.del).toHaveBeenCalledWith('entry:res-42');
  });

  it('deletes all sorted sets and member entry hashes in clearLeaderboardCache', async () => {
    zrangeMock
      .mockResolvedValueOnce(['u1:e15'])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(['u2:e60'])
      .mockResolvedValueOnce([]);

    await clearLeaderboardCache();

    expect(pipelineMock.del).toHaveBeenCalledWith('leaderboard:15');
    expect(pipelineMock.del).toHaveBeenCalledWith('entry:e15');
    expect(pipelineMock.del).toHaveBeenCalledWith('leaderboard:60');
    expect(pipelineMock.del).toHaveBeenCalledWith('entry:e60');
  });
});
