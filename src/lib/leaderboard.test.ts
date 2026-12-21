import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { LeaderboardEntry } from '@/types/leaderboard';
import {
  buildMiniLeaderboardDisplay,
  classifyLeaderboardRowDeltas,
  compareLeaderboardEntries,
  deduplicateBestPerPlayer,
  getLeaderboardPageBounds,
  getRealtimeReconnectDelayMs,
  getResultRank,
  getLeaderboardPaginated,
  mapLeaderboardEntries,
  sortAndRankLeaderboardEntries,
} from './leaderboard';

const rawEntry = (overrides: Record<string, unknown> = {}) => ({
  id: 'entry-1',
  user_id: 'user-12345678',
  wpm: 80,
  accuracy: 95,
  created_at: '2026-01-01T00:00:00Z',
  ...overrides,
});

describe('mapLeaderboardEntries', () => {
  it('assigns rank based on offset and index', () => {
    const entries = [rawEntry({ id: 'a' }), rawEntry({ id: 'b' }), rawEntry({ id: 'c' })];
    const result = mapLeaderboardEntries(entries, 20, {});
    expect(result.map((e) => e.rank)).toEqual([21, 22, 23]);
  });

  it('prefers username from the joined profile', () => {
    const entries = [rawEntry({ profiles: { username: 'joined_name' } })];
    const result = mapLeaderboardEntries(entries, 0, {
      'user-12345678': { username: 'fallback_name' },
    });
    expect(result[0]?.username).toBe('joined_name');
    expect(result[0] && 'email' in result[0]).toBe(false);
  });

  it('falls back to the profile map when join data is missing', () => {
    const entries = [rawEntry()];
    const result = mapLeaderboardEntries(entries, 0, {
      'user-12345678': { username: 'fallback_name' },
    });
    expect(result[0]?.username).toBe('fallback_name');
  });

  it('falls back to a generated username when nothing is known', () => {
    const entries = [rawEntry()];
    const result = mapLeaderboardEntries(entries, 0, {});
    expect(result[0]?.username).toBe('User user-123');
  });
});

describe('getLeaderboardPaginated', () => {
  it('reads usernames from public_profiles without querying profiles or exposing email', async () => {
    const queriedTables: string[] = [];
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        queriedTables.push(table);
        if (table === 'typing_results') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  order: () => ({
                    order: () => ({
                      range: async () => ({
                        data: [rawEntry()],
                        error: null,
                        count: 1,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'public_profiles') {
          return {
            select: () => ({
              in: async () => ({
                data: [{ id: 'user-12345678', username: 'public_nick' }],
                error: null,
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as SupabaseClient;

    const result = await getLeaderboardPaginated(30, 10, 0, fakeSupabase);
    expect(queriedTables).toEqual(['typing_results', 'public_profiles']);
    expect(result.entries[0]?.username).toBe('public_nick');
    expect(result.entries[0] && 'email' in result.entries[0]).toBe(false);
  });

  it('deduplicates to best score per player when scope is best', async () => {
    const duplicateRows = [
      rawEntry({
        id: 'a-1',
        user_id: 'u-1',
        wpm: 120,
        accuracy: 99,
        created_at: '2026-01-02T00:00:00Z',
      }),
      rawEntry({
        id: 'a-2',
        user_id: 'u-1',
        wpm: 115,
        accuracy: 98,
        created_at: '2026-01-01T00:00:00Z',
      }),
      rawEntry({
        id: 'b-1',
        user_id: 'u-2',
        wpm: 110,
        accuracy: 97,
        created_at: '2026-01-03T00:00:00Z',
      }),
      rawEntry({
        id: 'b-2',
        user_id: 'u-2',
        wpm: 110,
        accuracy: 99,
        created_at: '2026-01-04T00:00:00Z',
      }),
    ];

    const deduped = deduplicateBestPerPlayer(duplicateRows);
    expect(deduped.map((row) => row.id)).toEqual(['a-1', 'b-2']);

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'typing_results') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  order: () => ({
                    order: () => ({
                      range: async () => ({
                        data: duplicateRows,
                        error: null,
                        count: duplicateRows.length,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            in: async () => ({
              data: [
                { id: 'u-1', username: 'alice' },
                { id: 'u-2', username: 'bob' },
              ],
              error: null,
            }),
          }),
        };
      }),
    } as unknown as SupabaseClient;

    const result = await getLeaderboardPaginated(30, 10, 0, fakeSupabase, 'best');
    expect(result.total).toBe(2);
    expect(result.entries.map((e) => [e.id, e.username, e.rank])).toEqual([
      ['a-1', 'alice', 1],
      ['b-2', 'bob', 2],
    ]);
  });
});

const entry = (overrides: Partial<LeaderboardEntry> = {}): LeaderboardEntry => ({
  id: 'entry-1',
  user_id: 'user-1',
  username: 'alice',
  wpm: 90,
  accuracy: 98,
  created_at: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('compareLeaderboardEntries and sortAndRankLeaderboardEntries', () => {
  it('sorts by wpm desc, accuracy desc, created_at asc, and id asc on ties', () => {
    const entries = [
      entry({ id: 'slow', wpm: 80, accuracy: 100, created_at: '2026-01-01T00:00:00.000Z' }),
      entry({ id: 'tie-later', wpm: 95, accuracy: 99, created_at: '2026-01-01T00:05:00.000Z' }),
      entry({ id: 'tie-low-acc', wpm: 95, accuracy: 97, created_at: '2026-01-01T00:00:00.000Z' }),
      entry({ id: 'tie-earlier-b', wpm: 95, accuracy: 99, created_at: '2026-01-01T00:01:00.000Z' }),
      entry({ id: 'tie-earlier-a', wpm: 95, accuracy: 99, created_at: '2026-01-01T00:01:00.000Z' }),
    ];

    const ranked = sortAndRankLeaderboardEntries(entries, 11);
    expect(ranked.map((item) => [item.id, item.rank])).toEqual([
      ['tie-earlier-a', 11],
      ['tie-earlier-b', 12],
      ['tie-later', 13],
      ['tie-low-acc', 14],
      ['slow', 15],
    ]);
    expect(compareLeaderboardEntries(ranked[0]!, ranked[1]!)).toBeLessThan(0);
  });

  it('deduplicates entries by id before ranking', () => {
    const entries = [
      entry({ id: 'dup', wpm: 90, accuracy: 98 }),
      entry({ id: 'dup', wpm: 90, accuracy: 98 }),
      entry({ id: 'other', wpm: 85, accuracy: 99 }),
    ];

    const ranked = sortAndRankLeaderboardEntries(entries, 1);
    expect(ranked).toHaveLength(2);
    expect(ranked.map((item) => [item.id, item.rank])).toEqual([
      ['dup', 1],
      ['other', 2],
    ]);
  });
});

describe('getLeaderboardPageBounds', () => {
  it('handles empty, middle, and partial final boundary pages', () => {
    expect(getLeaderboardPageBounds(0, 1, 10)).toEqual({
      currentPage: 1,
      totalPages: 1,
      startRank: 0,
      endRank: 0,
    });
    expect(getLeaderboardPageBounds(21, 1, 10)).toEqual({
      currentPage: 1,
      totalPages: 3,
      startRank: 1,
      endRank: 10,
    });
    expect(getLeaderboardPageBounds(21, 3, 10)).toEqual({
      currentPage: 3,
      totalPages: 3,
      startRank: 21,
      endRank: 21,
    });
    expect(getLeaderboardPageBounds(21, 99, 10)).toEqual({
      currentPage: 3,
      totalPages: 3,
      startRank: 21,
      endRank: 21,
    });
    expect(getLeaderboardPageBounds(20, 0, 10)).toEqual({
      currentPage: 1,
      totalPages: 2,
      startRank: 1,
      endRank: 10,
    });
  });
});

describe('classifyLeaderboardRowDeltas', () => {
  it('returns no highlights on initial load or window switches', () => {
    const prev = [entry({ id: 'a', rank: 1 }), entry({ id: 'b', rank: 2 })];
    const next = [entry({ id: 'c', rank: 11 }), entry({ id: 'd', rank: 12 })];

    expect(classifyLeaderboardRowDeltas([], prev, { isInitialLoad: true })).toEqual({
      deltas: {},
      insertedCount: 0,
      movedCount: 0,
      removedCount: 0,
      changed: false,
    });

    expect(classifyLeaderboardRowDeltas(prev, next, { windowChanged: true })).toEqual({
      deltas: {},
      insertedCount: 0,
      movedCount: 0,
      removedCount: 0,
      changed: false,
    });
  });

  it('highlights only genuinely newly inserted and moved rows after baseline settles', () => {
    const prev = [
      entry({ id: 'a', rank: 1 }),
      entry({ id: 'b', rank: 2 }),
      entry({ id: 'c', rank: 3 }),
    ];
    const next = [
      entry({ id: 'a', rank: 1 }),
      entry({ id: 'new-1', rank: 2 }),
      entry({ id: 'b', rank: 3 }),
    ];

    const result = classifyLeaderboardRowDeltas(prev, next);
    expect(result.deltas).toEqual({
      a: { type: 'steady', previousRank: 1 },
      'new-1': { type: 'insert' },
      b: { type: 'move', previousRank: 2 },
    });
    expect(result.insertedCount).toBe(1);
    expect(result.movedCount).toBe(1);
    expect(result.removedCount).toBe(1);
    expect(result.changed).toBe(true);
  });

  it('ignores own latest result id when classifying insert highlights', () => {
    const prev = [entry({ id: 'a', rank: 1 }), entry({ id: 'b', rank: 2 })];
    const next = [entry({ id: 'mine', rank: 1 }), entry({ id: 'a', rank: 2 })];

    const result = classifyLeaderboardRowDeltas(prev, next, { ignoreInsertIds: ['mine'] });
    expect(result.deltas.mine).toEqual({ type: 'steady' });
    expect(result.deltas.a).toEqual({ type: 'move', previousRank: 1 });
    expect(result.insertedCount).toBe(0);
    expect(result.movedCount).toBe(1);
  });
});

describe('buildMiniLeaderboardDisplay', () => {
  it('keeps all top 10 slots intact and pins an outside run separately', () => {
    const top10 = Array.from({ length: 10 }, (_, i) =>
      entry({ id: `top-${i + 1}`, wpm: 120 - i * 5, rank: i + 1 })
    );
    const outsideRun = entry({ id: 'run-11', username: 'You', wpm: 62, rank: 11 });

    const { rows, pinnedEntry } = buildMiniLeaderboardDisplay(top10, {
      latestResult: outsideRun,
    });

    expect(rows).toHaveLength(10);
    expect(rows[9]?.id).toBe('top-10');
    expect(rows[9]?.rank).toBe(10);
    expect(pinnedEntry?.id).toBe('run-11');
    expect(pinnedEntry?.rank).toBe(11);
  });

  it('does not pin when the latest run is already inside top 10', () => {
    const top10 = Array.from({ length: 10 }, (_, i) =>
      entry({ id: `top-${i + 1}`, wpm: 120 - i * 5, rank: i + 1 })
    );
    const insideRun = entry({ id: 'top-4', username: 'You', wpm: 105, rank: 4 });

    const { rows, pinnedEntry } = buildMiniLeaderboardDisplay(top10, {
      previewSize: 10,
      latestResult: insideRun,
    });

    expect(rows).toHaveLength(10);
    expect(rows[3]?.id).toBe('top-4');
    expect(pinnedEntry).toBeNull();
  });
});

describe('getRealtimeReconnectDelayMs', () => {
  it('backs off exponentially and caps at maxMs', () => {
    expect(getRealtimeReconnectDelayMs(0)).toBe(2000);
    expect(getRealtimeReconnectDelayMs(1)).toBe(4000);
    expect(getRealtimeReconnectDelayMs(2)).toBe(8000);
    expect(getRealtimeReconnectDelayMs(3)).toBe(16000);
    expect(getRealtimeReconnectDelayMs(4)).toBe(30000);
    expect(getRealtimeReconnectDelayMs(10)).toBe(30000);
  });
});

describe('getResultRank', () => {
  it('computes exact rank of a specific result id using wpm, accuracy, and created_at tie-breakers', async () => {
    let capturedOrFilter = '';
    const fakeSupabase = {
      from: vi.fn(() => ({
        select: (_cols: string, opts?: { head?: boolean }) => {
          if (!opts?.head) {
            return {
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { wpm: 72, accuracy: 96, created_at: '2026-01-01T00:05:00.000Z' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {
            eq: () => {
              const chain = {
                or: async (filter: string) => {
                  capturedOrFilter = filter;
                  return { count: 10, error: null };
                },
                then: (resolve: (value: { count: number; error: null }) => void) =>
                  resolve({ count: 25, error: null }),
              };
              return chain;
            },
          };
        },
      })),
    } as unknown as SupabaseClient;

    const result = await getResultRank('run-11', 30, fakeSupabase);
    expect(result).toEqual({ rank: 11, total: 25 });
    expect(capturedOrFilter).toContain('wpm.gt.72');
    expect(capturedOrFilter).toContain('and(wpm.eq.72,accuracy.gt.96)');
    expect(capturedOrFilter).toContain(
      'and(wpm.eq.72,accuracy.eq.96,created_at.lt."2026-01-01T00:05:00.000Z")'
    );
  });
});
