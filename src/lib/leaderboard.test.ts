import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { getLeaderboardPaginated, mapLeaderboardEntries } from './leaderboard';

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
});
