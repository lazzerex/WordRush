import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { createMultiplayerService, normalizeFinalizeResults } from './multiplayerService';

function createMockSupabase() {
  return {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(async () => ({ data: null, error: { message: 'not found' } })),
          order: vi.fn(async () => ({ data: [], error: null })),
        })),
      })),
    })),
    auth: {
      getUser: vi.fn(async () => ({ data: { user: null } })),
    },
  } as unknown as SupabaseClient;
}

describe('createMultiplayerService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reuses the service instance for the same shared Supabase client', () => {
    const clientA = createMockSupabase();
    const clientB = createMockSupabase();

    const first = createMultiplayerService(clientA);
    const second = createMultiplayerService(clientA);
    const third = createMultiplayerService(clientB);

    expect(first).toBe(second);
    expect(third).not.toBe(first);
  });

  it('logs fetchMatch diagnostics at debug level rather than info', async () => {
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => {});
    const debugSpy = vi.spyOn(logger, 'debug').mockImplementation(() => {});
    vi.spyOn(logger, 'error').mockImplementation(() => {});

    const service = createMultiplayerService(createMockSupabase());
    const result = await service.fetchMatch('match-1');

    expect(result).toBeNull();
    expect(infoSpy).not.toHaveBeenCalled();
    expect(debugSpy).toHaveBeenCalledWith(
      'fetchMatch debug:',
      expect.objectContaining({ matchId: 'match-1' })
    );
  });
});

describe('normalizeFinalizeResults', () => {
  it('normalizes raw RPC rows and already_completed result payloads', () => {
    expect(
      normalizeFinalizeResults([
        { player_id: 'p1', old_elo: 1000, new_elo: 1016, elo_change: 16, result: 'win' },
        { player_id: 'p2', old_elo: 1000, new_elo: 984, elo_change: -16, result: 'loss' },
      ])
    ).toEqual([
      { userId: 'p1', result: 'win', oldElo: 1000, newElo: 1016, eloChange: 16 },
      { userId: 'p2', result: 'loss', oldElo: 1000, newElo: 984, eloChange: -16 },
    ]);

    expect(
      normalizeFinalizeResults({
        status: 'already_completed',
        results: [
          { user_id: 'p1', is_finished: true, result: 'draw' },
          { user_id: 'p2', is_finished: true, result: 'draw' },
        ],
      })
    ).toEqual([
      { userId: 'p1', result: 'draw' },
      { userId: 'p2', result: 'draw' },
    ]);

    expect(normalizeFinalizeResults(null)).toEqual([]);
  });

  it('returns status and normalized results from updatePlayerState', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          status: 'opponent_forfeited',
          results: [
            { player_id: 'p1', old_elo: 1000, new_elo: 1016, elo_change: 16, result: 'win' },
            { player_id: 'p2', old_elo: 1000, new_elo: 984, elo_change: -16, result: 'loss' },
          ],
        }),
      }))
    );

    const service = createMultiplayerService(createMockSupabase());
    const response = await service.updatePlayerState('match-1', { heartbeat: true });
    expect(response).toEqual({
      status: 'opponent_forfeited',
      results: [
        { userId: 'p1', result: 'win', oldElo: 1000, newElo: 1016, eloChange: 16 },
        { userId: 'p2', result: 'loss', oldElo: 1000, newElo: 984, eloChange: -16 },
      ],
    });
    vi.unstubAllGlobals();
  });
});
