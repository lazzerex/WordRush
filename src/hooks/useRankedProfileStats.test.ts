import { describe, expect, it } from 'vitest';
import {
  INITIAL_RANKED_STATS_STATE,
  isMissingAuthSessionError,
  rankedStatsReducer,
  type RankedProfileStats,
} from './useRankedProfileStats';

const SAMPLE_STATS: RankedProfileStats = {
  elo_rating: 1120,
  wins: 7,
  losses: 3,
  draws: 1,
  matches_played: 11,
};

describe('isMissingAuthSessionError', () => {
  it('identifies Supabase missing-session errors by name or message', () => {
    expect(isMissingAuthSessionError({ name: 'AuthSessionMissingError', message: '' })).toBe(true);
    expect(isMissingAuthSessionError({ name: 'Error', message: 'Auth session missing!' })).toBe(
      true
    );
    expect(isMissingAuthSessionError({ name: 'AuthApiError', message: 'Invalid JWT' })).toBe(false);
    expect(isMissingAuthSessionError(null)).toBe(false);
  });
});

describe('rankedStatsReducer', () => {
  it('treats guest session as resolved with no error', () => {
    const guest = rankedStatsReducer(INITIAL_RANKED_STATS_STATE, { type: 'GUEST' });
    expect(guest).toEqual({
      userId: null,
      stats: null,
      isLoading: false,
      error: null,
    });
  });

  it('clears userId, stats, and error immediately on SIGNED_OUT', () => {
    const resolved = rankedStatsReducer(INITIAL_RANKED_STATS_STATE, {
      type: 'USER_RESOLVED',
      userId: 'u-1',
    });
    const loaded = rankedStatsReducer(resolved, {
      type: 'STATS_LOADED',
      stats: SAMPLE_STATS,
    });
    const errored = rankedStatsReducer(loaded, {
      type: 'STATS_ERROR',
      error: 'Realtime updates unavailable.',
    });

    const signedOut = rankedStatsReducer(errored, { type: 'SIGNED_OUT' });
    expect(signedOut).toEqual({
      userId: null,
      stats: null,
      isLoading: false,
      error: null,
    });
  });

  it('keeps loaded stats intact when TOKEN_REFRESHED re-emits the same userId', () => {
    const resolved = rankedStatsReducer(INITIAL_RANKED_STATS_STATE, {
      type: 'USER_RESOLVED',
      userId: 'u-1',
    });
    const loaded = rankedStatsReducer(resolved, {
      type: 'STATS_LOADED',
      stats: SAMPLE_STATS,
    });

    const sameUser = rankedStatsReducer(loaded, {
      type: 'USER_RESOLVED',
      userId: 'u-1',
    });
    expect(sameUser).toBe(loaded);
  });

  it('applies realtime stat updates without resetting userId or error', () => {
    const resolved = rankedStatsReducer(INITIAL_RANKED_STATS_STATE, {
      type: 'USER_RESOLVED',
      userId: 'u-1',
    });
    const loaded = rankedStatsReducer(resolved, {
      type: 'STATS_LOADED',
      stats: SAMPLE_STATS,
    });
    const updated = rankedStatsReducer(loaded, {
      type: 'REALTIME_UPDATE',
      stats: { ...SAMPLE_STATS, elo_rating: 1145, wins: 8, matches_played: 12 },
    });

    expect(updated.userId).toBe('u-1');
    expect(updated.stats?.elo_rating).toBe(1145);
    expect(updated.stats?.wins).toBe(8);
  });

  it('clears transient realtime errors without clearing stats on CLEAR_ERROR', () => {
    const resolved = rankedStatsReducer(INITIAL_RANKED_STATS_STATE, {
      type: 'USER_RESOLVED',
      userId: 'u-1',
    });
    const loaded = rankedStatsReducer(resolved, {
      type: 'STATS_LOADED',
      stats: SAMPLE_STATS,
    });
    const errored = rankedStatsReducer(loaded, {
      type: 'STATS_ERROR',
      error: 'Realtime updates unavailable.',
    });

    const cleared = rankedStatsReducer(errored, { type: 'CLEAR_ERROR' });
    expect(cleared.error).toBeNull();
    expect(cleared.stats).toEqual(SAMPLE_STATS);
    expect(cleared.userId).toBe('u-1');
  });
});
