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
    const nowIso = new Date().toISOString();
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
            eq: async () => ({
              data: isParticipant
                ? [
                    {
                      match_id: MATCH_ID,
                      user_id: 'player-1',
                      is_ready: false,
                      is_finished: false,
                      wpm: 0,
                      accuracy: 100,
                      progress: 0,
                      result: null,
                      updated_at: nowIso,
                      last_seen_at: nowIso,
                    },
                    {
                      match_id: MATCH_ID,
                      user_id: 'player-2',
                      is_ready: false,
                      is_finished: false,
                      wpm: 0,
                      accuracy: 100,
                      progress: 0,
                      result: null,
                      updated_at: nowIso,
                      last_seen_at: nowIso,
                    },
                  ]
                : [
                    {
                      match_id: MATCH_ID,
                      user_id: 'other-1',
                      is_ready: false,
                      is_finished: false,
                      wpm: 0,
                      accuracy: 100,
                      progress: 0,
                      result: null,
                      updated_at: nowIso,
                      last_seen_at: nowIso,
                    },
                  ],
              error: null,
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
    expect(typeof updateCalls[0]?.last_seen_at).toBe('string');
  });

  it('progress heartbeat updates last_seen_at, sweeps stale opponents, and tolerates pre-migration schemas', async () => {
    const updateCalls: Record<string, unknown>[] = [];
    const nowMs = Date.now();
    const freshIso = new Date(nowMs - 2_000).toISOString();
    const staleInProgressIso = new Date(nowMs - 30_000).toISOString();
    const staleWaitingIso = new Date(nowMs - 60_000).toISOString();

    const setupHeartbeatMocks = (options: {
      state: string;
      opponentLastSeen: string;
      latestStateAfterSweep?: string;
      missingLastSeenColumn?: boolean;
    }) => {
      let matchSelectCount = 0;
      let playerSelectCount = 0;
      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'multiplayer_matches') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => {
                  matchSelectCount += 1;
                  const state =
                    matchSelectCount > 1 && options.latestStateAfterSweep
                      ? options.latestStateAfterSweep
                      : options.state;
                  return {
                    data: {
                      id: MATCH_ID,
                      state,
                      duration: 30,
                      word_sequence: ['alpha', 'beta'],
                      started_at:
                        options.state === 'in-progress'
                          ? new Date(nowMs - 15_000).toISOString()
                          : null,
                    },
                    error: null,
                  };
                },
              }),
            }),
          };
        }

        return {
          select: () => ({
            eq: async () => {
              playerSelectCount += 1;
              if (options.missingLastSeenColumn && playerSelectCount === 1) {
                return { data: null, error: { code: '42703', message: 'column does not exist' } };
              }
              return {
                data: [
                  {
                    match_id: MATCH_ID,
                    user_id: 'player-1',
                    is_ready: true,
                    is_finished: false,
                    wpm: 50,
                    accuracy: 98,
                    progress: 0.25,
                    result: null,
                    updated_at: freshIso,
                    ...(options.missingLastSeenColumn ? {} : { last_seen_at: freshIso }),
                  },
                  {
                    match_id: MATCH_ID,
                    user_id: 'player-2',
                    is_ready: true,
                    is_finished: false,
                    wpm: 40,
                    accuracy: 95,
                    progress: 0.1,
                    result: null,
                    updated_at: options.opponentLastSeen,
                    ...(options.missingLastSeenColumn
                      ? {}
                      : { last_seen_at: options.opponentLastSeen }),
                  },
                ],
                error: null,
              };
            },
          }),
          update: (payload: Record<string, unknown>) => {
            updateCalls.push(payload);
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          },
        };
      });
    };

    setupHeartbeatMocks({ state: 'in-progress', opponentLastSeen: freshIso });
    const alive = await updateProgress(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/progress`, { heartbeat: true }),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(alive.status).toBe(200);
    expect(await alive.json()).toEqual({ status: 'alive' });
    expect(mockAdminRpc).not.toHaveBeenCalled();

    mockAdminRpc.mockResolvedValueOnce({
      data: [
        { player_id: 'player-1', old_elo: 1000, new_elo: 1016, elo_change: 16, result: 'win' },
        { player_id: 'player-2', old_elo: 1000, new_elo: 984, elo_change: -16, result: 'loss' },
      ],
      error: null,
    });
    setupHeartbeatMocks({ state: 'in-progress', opponentLastSeen: staleInProgressIso });
    const sweptForfeit = await updateProgress(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/progress`, { heartbeat: true }),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(sweptForfeit.status).toBe(200);
    const sweptForfeitJson = await sweptForfeit.json();
    expect(sweptForfeitJson.status).toBe('opponent_forfeited');
    expect(sweptForfeitJson.results).toHaveLength(2);
    expect(mockAdminRpc).toHaveBeenCalledWith('sweep_stale_multiplayer_match', {
      p_match_id: MATCH_ID,
      p_stale_seconds: 20,
    });

    mockAdminRpc.mockResolvedValueOnce({ data: [], error: null });
    setupHeartbeatMocks({
      state: 'waiting',
      opponentLastSeen: staleWaitingIso,
      latestStateAfterSweep: 'completed',
    });
    const sweptAbort = await updateProgress(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/progress`, { heartbeat: true }),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(sweptAbort.status).toBe(200);
    expect(await sweptAbort.json()).toEqual({ status: 'aborted', results: [] });

    mockAdminRpc.mockResolvedValueOnce({
      data: null,
      error: { code: '42883', message: 'function does not exist' },
    });
    setupHeartbeatMocks({
      state: 'in-progress',
      opponentLastSeen: staleInProgressIso,
      missingLastSeenColumn: true,
    });
    const preMigration = await updateProgress(
      makeRequest(`/api/multiplayer/matches/${MATCH_ID}/progress`, { heartbeat: true }),
      { params: Promise.resolve({ matchId: MATCH_ID }) }
    );
    expect(preMigration.status).toBe(200);
    expect(await preMigration.json()).toEqual({ status: 'alive' });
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
