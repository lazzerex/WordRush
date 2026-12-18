import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockAdminFrom = vi.fn();
const mockAdminRpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    from: (...args: unknown[]) => mockAdminFrom(...args),
    rpc: (...args: unknown[]) => mockAdminRpc(...args),
  })),
}));

vi.mock('@/lib/ratelimit', () => ({
  generalLimiter: null,
  multiplayerProgressLimiter: null,
  getRateLimitIdentifier: () => 'user:p1',
  checkRateLimit: vi.fn(async () => ({ success: true })),
  createRateLimitResponse: vi.fn(),
}));

import { POST as startCountdown } from './[matchId]/start-countdown/route';
import { POST as startGame } from './[matchId]/start-game/route';
import { POST as updateProgress } from './[matchId]/progress/route';
import { POST as finalizeMatch } from './[matchId]/finalize/route';
import { POST as abandonMatch } from './[matchId]/abandon/route';

const MATCH_ID = '550e8400-e29b-41d4-a716-446655440000';

function makeRequest(path: string, body?: unknown) {
  return new NextRequest(`http://localhost:3000${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost:3000',
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('multiplayer match route guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'player-1' } } });
  });

  it('start-countdown blocks non-participants with 403 and succeeds for ready participants', async () => {
    const mockUpdateIn = vi.fn(async () => ({ error: null }));
    mockAdminFrom.mockImplementation((table: string) => {
      if (table === 'multiplayer_match_players') {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                { user_id: 'other-1', is_ready: true },
                { user_id: 'other-2', is_ready: true },
              ],
              error: null,
            }),
          }),
        };
      }
      return {
        update: () => ({
          eq: () => ({
            in: mockUpdateIn,
          }),
        }),
      };
    });

    const forbidden = await startCountdown(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/start-countdown`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(forbidden.status).toBe(403);

    mockAdminFrom.mockImplementation((table: string) => {
      if (table === 'multiplayer_match_players') {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                { user_id: 'player-1', is_ready: true },
                { user_id: 'player-2', is_ready: true },
              ],
              error: null,
            }),
          }),
        };
      }
      return {
        update: () => ({
          eq: () => ({
            in: mockUpdateIn,
          }),
        }),
      };
    });

    const ok = await startCountdown(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/start-countdown`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(ok.status).toBe(200);
    expect(mockUpdateIn).toHaveBeenCalledTimes(1);
  });

  it('start-game enforces participant membership and countdown duration', async () => {
    const setupStartGameMocks = (
      matchRow: { id: string; state: string; countdown_started_at: string | null },
      isParticipant: boolean
    ) => {
      const updateEq = vi.fn(async () => ({ error: null }));
      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'multiplayer_matches') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: matchRow, error: null }),
              }),
            }),
            update: () => ({
              eq: () => ({
                eq: updateEq,
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: isParticipant ? { match_id: MATCH_ID } : null,
                  error: null,
                }),
              }),
            }),
          }),
        };
      });
      return updateEq;
    };

    setupStartGameMocks(
      {
        id: MATCH_ID,
        state: 'countdown',
        countdown_started_at: new Date(Date.now() - 4000).toISOString(),
      },
      false
    );
    const forbidden = await startGame(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/start-game`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(forbidden.status).toBe(403);

    setupStartGameMocks(
      {
        id: MATCH_ID,
        state: 'countdown',
        countdown_started_at: new Date(Date.now() - 500).toISOString(),
      },
      true
    );
    const tooEarly = await startGame(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/start-game`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(tooEarly.status).toBe(400);

    const updateEq = setupStartGameMocks(
      {
        id: MATCH_ID,
        state: 'countdown',
        countdown_started_at: new Date(Date.now() - 3500).toISOString(),
      },
      true
    );
    const started = await startGame(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/start-game`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(started.status).toBe(200);
    expect(updateEq).toHaveBeenCalledTimes(1);
  });

  it('progress validates membership, computes server scores, and updates player row', async () => {
    const updateCalls: Record<string, unknown>[] = [];
    const setupProgressMocks = (state: string, startedAt: string | null, isParticipant = true) => {
      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'multiplayer_matches') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: MATCH_ID,
                    state,
                    duration: 30,
                    word_sequence: ['alpha', 'beta', 'gamma', 'delta'],
                    started_at: startedAt,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: isParticipant
                    ? {
                        match_id: MATCH_ID,
                        user_id: 'player-1',
                        is_ready: false,
                        is_finished: false,
                        wpm: 0,
                        accuracy: 100,
                        progress: 0,
                      }
                    : null,
                  error: null,
                }),
              }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            updateCalls.push(payload);
            return {
              eq: () => ({
                eq: () => ({
                  eq: async () => ({ error: null }),
                  then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
                }),
              }),
            };
          },
        };
      });
    };

    setupProgressMocks('in-progress', new Date(Date.now() - 15_000).toISOString(), false);
    const forbidden = await updateProgress(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/progress`, { wordsTyped: ['alpha'] }),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(forbidden.status).toBe(403);

    setupProgressMocks('in-progress', new Date(Date.now() - 15_000).toISOString(), true);
    const ok = await updateProgress(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/progress`, {
        wordsTyped: ['alpha', 'beta'],
      }),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.accuracy).toBe(100);
    expect(body.progress).toBe(0.5);
    expect(updateCalls.length).toBe(1);
    expect(updateCalls[0]).toMatchObject({ accuracy: 100, progress: 0.5 });
  });

  it('finalize enforces participant membership and readiness before calling RPC', async () => {
    mockAdminRpc.mockResolvedValue({
      data: [{ player_id: 'player-1', result: 'win' }],
      error: null,
    });

    const setupFinalizeMocks = (
      players: Array<{ user_id: string; is_finished: boolean; result: string | null }>
    ) => {
      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'multiplayer_matches') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: MATCH_ID,
                    state: 'in-progress',
                    duration: 30,
                    started_at: new Date(Date.now() - 15_000).toISOString(),
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: async () => ({ data: players, error: null }),
          }),
        };
      });
    };

    setupFinalizeMocks([
      { user_id: 'other-1', is_finished: true, result: null },
      { user_id: 'other-2', is_finished: true, result: null },
    ]);
    const forbidden = await finalizeMatch(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/finalize`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(forbidden.status).toBe(403);
    expect(mockAdminRpc).not.toHaveBeenCalled();

    setupFinalizeMocks([
      { user_id: 'player-1', is_finished: true, result: null },
      { user_id: 'player-2', is_finished: false, result: null },
    ]);
    const notReady = await finalizeMatch(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/finalize`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(notReady.status).toBe(409);

    setupFinalizeMocks([
      { user_id: 'player-1', is_finished: true, result: null },
      { user_id: 'player-2', is_finished: true, result: null },
    ]);
    const finalized = await finalizeMatch(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/finalize`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(finalized.status).toBe(200);
    expect(mockAdminRpc).toHaveBeenCalledWith('finalize_ranked_match', { p_match_id: MATCH_ID });
  });

  it('abandon settles ELO forfeit for in-progress matches, cancels waiting matches, and catches TOCTOU flips', async () => {
    const updateIn = vi.fn(() => ({
      select: async () => ({ data: [{ id: MATCH_ID }], error: null }),
    }));
    mockAdminRpc.mockResolvedValue({
      data: [
        { player_id: 'player-1', result: 'loss', elo_change: -16 },
        { player_id: 'player-2', result: 'win', elo_change: 16 },
      ],
      error: null,
    });

    const setupAbandonMocks = (
      initialState: string,
      options?: { updatedRows?: Array<{ id: string }>; latestState?: string }
    ) => {
      let selectCalls = 0;
      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'multiplayer_matches') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => {
                  selectCalls += 1;
                  const state =
                    selectCalls > 1 && options?.latestState ? options.latestState : initialState;
                  return { data: { id: MATCH_ID, state }, error: null };
                },
              }),
            }),
            update: () => ({
              eq: () => ({
                in: () => ({
                  select: async () => ({
                    data: options?.updatedRows ?? [{ id: MATCH_ID }],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { match_id: MATCH_ID }, error: null }),
              }),
            }),
          }),
        };
      });
    };

    setupAbandonMocks('in-progress');
    const forfeited = await abandonMatch(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/abandon`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(forfeited.status).toBe(200);
    const forfeitJson = await forfeited.json();
    expect(forfeitJson.status).toBe('forfeited');
    expect(mockAdminRpc).toHaveBeenCalledWith('forfeit_ranked_match', {
      p_match_id: MATCH_ID,
      p_forfeiting_user_id: 'player-1',
    });

    setupAbandonMocks('waiting');
    mockAdminFrom.mockImplementationOnce((table: string) => {
      if (table === 'multiplayer_matches') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: MATCH_ID, state: 'waiting' }, error: null }),
            }),
          }),
        };
      }
      return {};
    });
    mockAdminFrom.mockImplementationOnce(() => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { match_id: MATCH_ID }, error: null }),
          }),
        }),
      }),
    }));
    mockAdminFrom.mockImplementationOnce(() => ({
      update: () => ({
        eq: () => ({
          in: updateIn,
        }),
      }),
    }));
    const cancelled = await abandonMatch(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/abandon`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(cancelled.status).toBe(200);
    const cancelledJson = await cancelled.json();
    expect(cancelledJson.status).toBe('abandoned');
    expect(updateIn).toHaveBeenCalledWith('state', ['waiting', 'pending', 'countdown']);

    mockAdminRpc.mockClear();
    setupAbandonMocks('countdown', { updatedRows: [], latestState: 'in-progress' });
    const toctouForfeit = await abandonMatch(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/abandon`),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(toctouForfeit.status).toBe(200);
    expect((await toctouForfeit.json()).status).toBe('forfeited');
    expect(mockAdminRpc).toHaveBeenCalledWith('forfeit_ranked_match', {
      p_match_id: MATCH_ID,
      p_forfeiting_user_id: 'player-1',
    });
  });
});
