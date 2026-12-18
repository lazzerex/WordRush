import { describe, expect, it } from 'vitest';
import {
  canFinalizeMatch,
  classifyMatchCompletion,
  findStaleMatchPlayer,
  isCountdownElapsed,
  isValidMatchId,
  parseWordStatusDiffs,
  scoreMultiplayerProgress,
} from './multiplayerValidation';

const VALID_ID = '550e8400-e29b-41d4-a716-446655440000';

describe('isValidMatchId', () => {
  it('accepts valid UUIDs and rejects malformed ids', () => {
    expect(isValidMatchId(VALID_ID)).toBe(true);
    expect(isValidMatchId('not-a-uuid')).toBe(false);
    expect(isValidMatchId('')).toBe(false);
    expect(isValidMatchId(undefined)).toBe(false);
  });
});

describe('isCountdownElapsed', () => {
  it('enforces minimum countdown duration', () => {
    const now = 100_000;
    expect(isCountdownElapsed(null, now)).toBe(false);
    expect(isCountdownElapsed('invalid-date', now)).toBe(false);
    expect(isCountdownElapsed(new Date(now - 1000).toISOString(), now)).toBe(false);
    expect(isCountdownElapsed(new Date(now - 2499).toISOString(), now)).toBe(false);
    expect(isCountdownElapsed(new Date(now - 2500).toISOString(), now)).toBe(true);
    expect(isCountdownElapsed(new Date(now - 4000).toISOString(), now)).toBe(true);
  });
});

describe('canFinalizeMatch', () => {
  const now = 200_000;

  it('requires in-progress state and two players', () => {
    expect(
      canFinalizeMatch({
        state: 'waiting',
        startedAt: new Date(now - 40_000).toISOString(),
        duration: 30,
        players: [{ is_finished: true }, { is_finished: true }],
        nowMs: now,
      })
    ).toMatchObject({ allowed: false, status: 409 });

    expect(
      canFinalizeMatch({
        state: 'in-progress',
        startedAt: new Date(now - 40_000).toISOString(),
        duration: 30,
        players: [{ is_finished: true }],
        nowMs: now,
      })
    ).toMatchObject({ allowed: false, status: 400 });
  });

  it('allows finalize when both players finished or match timed out past grace', () => {
    expect(
      canFinalizeMatch({
        state: 'in-progress',
        startedAt: new Date(now - 15_000).toISOString(),
        duration: 30,
        players: [{ is_finished: true }, { is_finished: false }],
        nowMs: now,
      })
    ).toMatchObject({ allowed: false, status: 409 });

    expect(
      canFinalizeMatch({
        state: 'in-progress',
        startedAt: new Date(now - 31_000).toISOString(),
        duration: 30,
        players: [{ is_finished: true }, { is_finished: true }],
        nowMs: now,
      })
    ).toEqual({ allowed: true });

    expect(
      canFinalizeMatch({
        state: 'in-progress',
        startedAt: new Date(now - 41_000).toISOString(),
        duration: 30,
        players: [{ is_finished: true }, { is_finished: false }],
        nowMs: now,
      })
    ).toEqual({ allowed: true });
  });
});

describe('scoreMultiplayerProgress', () => {
  const words = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'];
  const now = 500_000;

  it('rejects malformed payloads, oversized word counts, and missing/invalid start times', () => {
    expect(
      scoreMultiplayerProgress({
        wordsTyped: [123 as unknown as string],
        wordSequence: words,
        duration: 30,
        startedAt: new Date(now - 10_000).toISOString(),
        isFinished: false,
        nowMs: now,
      }).valid
    ).toBe(false);

    expect(
      scoreMultiplayerProgress({
        wordsTyped: Array(601).fill('a'),
        wordSequence: words,
        duration: 30,
        startedAt: new Date(now - 10_000).toISOString(),
        isFinished: false,
        nowMs: now,
      }).valid
    ).toBe(false);

    expect(
      scoreMultiplayerProgress({
        wordsTyped: ['alpha'],
        wordSequence: words,
        duration: 30,
        startedAt: null,
        isFinished: false,
        nowMs: now,
      }).valid
    ).toBe(false);

    expect(
      scoreMultiplayerProgress({
        wordsTyped: ['alpha'],
        wordSequence: words,
        duration: 30,
        startedAt: 'bad-date',
        isFinished: false,
        nowMs: now,
      }).valid
    ).toBe(false);

    const early = scoreMultiplayerProgress({
      wordsTyped: ['alpha'],
      wordSequence: [],
      duration: 30,
      startedAt: new Date(now - 1_000).toISOString(),
      isFinished: false,
      nowMs: now,
    });
    expect(early).toEqual({ valid: true, wpm: 0, accuracy: 100, progress: 0 });
  });

  it('rejects premature finish before duration elapses', () => {
    const res = scoreMultiplayerProgress({
      wordsTyped: ['alpha', 'beta'],
      wordSequence: words,
      duration: 30,
      startedAt: new Date(now - 10_000).toISOString(),
      isFinished: true,
      nowMs: now,
    });
    expect(res.valid).toBe(false);
  });

  it('rejects implausible speeds above 300 WPM', () => {
    const giantWord = 'abcdefghij';
    const sequence = Array(200).fill(giantWord);
    const res = scoreMultiplayerProgress({
      wordsTyped: Array(150).fill(giantWord),
      wordSequence: sequence,
      duration: 30,
      startedAt: new Date(now - 5_000).toISOString(),
      isFinished: false,
      nowMs: now,
    });
    expect(res.valid).toBe(false);
  });

  it('computes server-authoritative wpm, accuracy, and progress', () => {
    const res = scoreMultiplayerProgress({
      wordsTyped: ['alpha', 'betx', 'gamma'],
      wordSequence: words,
      duration: 30,
      startedAt: new Date(now - 15_000).toISOString(),
      isFinished: false,
      nowMs: now,
    });
    expect(res).toEqual({
      valid: true,
      wpm: 12,
      accuracy: 88,
      progress: 0.5,
    });

    const finished = scoreMultiplayerProgress({
      wordsTyped: ['alpha', 'beta', 'gamma'],
      wordSequence: words,
      duration: 30,
      startedAt: new Date(now - 30_000).toISOString(),
      isFinished: true,
      nowMs: now,
    });
    expect(finished).toEqual({
      valid: true,
      wpm: 7,
      accuracy: 100,
      progress: 0.5,
    });
  });
});

describe('classifyMatchCompletion', () => {
  it('classifies pre-start leaves without results as aborted', () => {
    expect(
      classifyMatchCompletion({
        startedAt: null,
        completedAt: '2026-01-01T00:00:05.000Z',
        duration: 30,
        meResult: null,
        opponentResult: null,
        finishedLocally: false,
      })
    ).toBe('aborted');

    expect(
      classifyMatchCompletion({
        startedAt: '2026-01-01T00:00:00.000Z',
        completedAt: '2026-01-01T00:00:05.000Z',
        duration: 30,
        meResult: null,
        opponentResult: null,
        finishedLocally: false,
      })
    ).toBe('aborted');
  });

  it('classifies early win while local player has not finished as opponent_forfeited', () => {
    expect(
      classifyMatchCompletion({
        startedAt: '2026-01-01T00:00:00.000Z',
        completedAt: '2026-01-01T00:00:12.000Z',
        duration: 30,
        meResult: 'win',
        opponentResult: 'loss',
        finishedLocally: false,
      })
    ).toBe('opponent_forfeited');

    expect(
      classifyMatchCompletion({
        startedAt: '2026-01-01T00:00:00.000Z',
        completedAt: '2026-01-01T00:00:12.000Z',
        duration: 30,
        meResult: 'win',
        opponentResult: 'loss',
        finishedLocally: true,
      })
    ).toBe('opponent_forfeited');
  });

  it('classifies completed match after local finish or full duration as normal', () => {
    expect(
      classifyMatchCompletion({
        startedAt: '2026-01-01T00:00:00.000Z',
        completedAt: '2026-01-01T00:00:31.000Z',
        duration: 30,
        meResult: 'win',
        opponentResult: 'loss',
        finishedLocally: true,
      })
    ).toBe('normal');

    expect(
      classifyMatchCompletion({
        startedAt: '2026-01-01T00:00:00.000Z',
        completedAt: '2026-01-01T00:00:30.000Z',
        duration: 30,
        meResult: 'loss',
        opponentResult: 'win',
        finishedLocally: true,
      })
    ).toBe('normal');
  });
});

describe('parseWordStatusDiffs', () => {
  it('filters valid [index, isCorrect] tuples and drops malformed or out-of-range items', () => {
    expect(
      parseWordStatusDiffs(
        [
          [0, true],
          [1, false],
          [-1, true],
          [1.5, true],
          [600, true],
          ['2', true],
          [2, 'yes'],
          null,
        ],
        600
      )
    ).toEqual([
      [0, true],
      [1, false],
    ]);

    expect(parseWordStatusDiffs('not-an-array')).toEqual([]);
  });
});

describe('findStaleMatchPlayer', () => {
  const now = 1_000_000;

  it('returns stale=false for completed matches, missing opponents, finished opponents, and invalid timestamps', () => {
    expect(
      findStaleMatchPlayer({
        state: 'completed',
        callerUserId: 'p1',
        nowMs: now,
        players: [
          { user_id: 'p1', is_finished: false, last_seen_at: new Date(now).toISOString() },
          {
            user_id: 'p2',
            is_finished: false,
            last_seen_at: new Date(now - 60_000).toISOString(),
          },
        ],
      })
    ).toEqual({ stale: false });

    expect(
      findStaleMatchPlayer({
        state: 'in-progress',
        callerUserId: 'p1',
        nowMs: now,
        players: [{ user_id: 'p1', is_finished: false, last_seen_at: new Date(now).toISOString() }],
      })
    ).toEqual({ stale: false });

    expect(
      findStaleMatchPlayer({
        state: 'in-progress',
        callerUserId: 'p1',
        nowMs: now,
        players: [
          { user_id: 'p1', is_finished: false, last_seen_at: new Date(now).toISOString() },
          {
            user_id: 'p2',
            is_finished: true,
            last_seen_at: new Date(now - 60_000).toISOString(),
          },
        ],
      })
    ).toEqual({ stale: false });

    expect(
      findStaleMatchPlayer({
        state: 'in-progress',
        callerUserId: 'p1',
        nowMs: now,
        players: [
          { user_id: 'p1', is_finished: false },
          { user_id: 'p2', is_finished: false, last_seen_at: null, updated_at: null },
        ],
      })
    ).toEqual({ stale: false });

    expect(
      findStaleMatchPlayer({
        state: 'in-progress',
        callerUserId: 'p1',
        nowMs: now,
        players: [
          { user_id: 'p1', is_finished: false },
          { user_id: 'p2', is_finished: false, last_seen_at: 'invalid-date' },
        ],
      })
    ).toEqual({ stale: false });
  });

  it('detects stale opponents in-progress as forfeit and pregame as abort, respecting updated_at fallback', () => {
    expect(
      findStaleMatchPlayer({
        state: 'in-progress',
        callerUserId: 'p1',
        nowMs: now,
        players: [
          { user_id: 'p1', is_finished: false, last_seen_at: new Date(now).toISOString() },
          {
            user_id: 'p2',
            is_finished: false,
            last_seen_at: new Date(now - 19_999).toISOString(),
          },
        ],
      })
    ).toEqual({ stale: false });

    expect(
      findStaleMatchPlayer({
        state: 'in-progress',
        callerUserId: 'p1',
        nowMs: now,
        players: [
          { user_id: 'p1', is_finished: false, last_seen_at: new Date(now).toISOString() },
          {
            user_id: 'p2',
            is_finished: false,
            last_seen_at: new Date(now - 20_000).toISOString(),
          },
        ],
      })
    ).toEqual({ stale: true, staleUserId: 'p2', thresholdSeconds: 20, mode: 'forfeit' });

    expect(
      findStaleMatchPlayer({
        state: 'waiting',
        callerUserId: 'p1',
        nowMs: now,
        players: [
          { user_id: 'p1', is_finished: false, updated_at: new Date(now).toISOString() },
          {
            user_id: 'p2',
            is_finished: false,
            updated_at: new Date(now - 45_000).toISOString(),
          },
        ],
      })
    ).toEqual({ stale: true, staleUserId: 'p2', thresholdSeconds: 45, mode: 'abort' });

    expect(
      findStaleMatchPlayer({
        state: 'countdown',
        callerUserId: 'p1',
        nowMs: now,
        players: [
          { user_id: 'p1', is_finished: false },
          {
            user_id: 'p2',
            is_finished: false,
            last_seen_at: new Date(now - 10_000).toISOString(),
          },
        ],
      })
    ).toEqual({ stale: false });
  });
});
