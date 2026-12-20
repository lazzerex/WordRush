import { describe, expect, it } from 'vitest';
import {
  buildPerformanceTrend,
  computeDailyStreak,
  computePersonalBests,
  mergeStreakSummaries,
} from './accountStats';

describe('accountStats', () => {
  it('computes per-duration personal bests with accuracy and recency tie-breaks', () => {
    const bests = computePersonalBests([
      { wpm: 80, accuracy: 95, duration: 30, created_at: '2026-12-10T10:00:00.000Z' },
      { wpm: 80, accuracy: 99, duration: 30, created_at: '2026-12-11T10:00:00.000Z' },
      { wpm: 95, accuracy: 96, duration: 15, created_at: '2026-12-12T10:00:00.000Z' },
      { wpm: 72, accuracy: 97, duration: 45, created_at: '2026-12-12T10:00:00.000Z' },
    ]);

    expect(bests[15]).toEqual({
      duration: 15,
      wpm: 95,
      accuracy: 96,
      createdAt: '2026-12-12T10:00:00.000Z',
    });
    expect(bests[30]).toEqual({
      duration: 30,
      wpm: 80,
      accuracy: 99,
      createdAt: '2026-12-11T10:00:00.000Z',
    });
    expect(bests[60]).toBeNull();
    expect(bests[120]).toBeNull();
  });

  it('builds chronological performance trends capped to the latest limit', () => {
    expect(buildPerformanceTrend([])).toEqual([]);
    const trend = buildPerformanceTrend(
      [
        { wpm: 90, accuracy: 98, duration: 30, created_at: '2026-12-15T10:00:00.000Z' },
        { wpm: 70, accuracy: 95, duration: 15, created_at: '2026-12-13T10:00:00.000Z' },
        { wpm: 82, accuracy: 97, duration: 60, created_at: '2026-12-14T10:00:00.000Z' },
      ],
      2
    );
    expect(trend).toHaveLength(2);
    expect(trend[0]?.wpm).toBe(82);
    expect(trend[1]?.wpm).toBe(90);
    expect(trend[0]?.label).toBe('Dec 14');
  });

  it('computes active and broken daily streaks without losing longestStreak', () => {
    expect(computeDailyStreak([], '2026-12-20T12:00:00.000Z')).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      lastActivityDate: null,
    });

    const active = computeDailyStreak(
      [
        '2026-12-10T08:00:00.000Z',
        '2026-12-11T08:00:00.000Z',
        '2026-12-12T08:00:00.000Z',
        '2026-12-13T08:00:00.000Z',
        '2026-12-19T09:00:00.000Z',
        '2026-12-19T18:00:00.000Z',
        '2026-12-20T09:00:00.000Z',
      ],
      '2026-12-20T15:00:00.000Z'
    );
    expect(active).toEqual({
      currentStreak: 2,
      longestStreak: 4,
      lastActivityDate: '2026-12-20',
    });

    const stale = computeDailyStreak(
      ['2026-12-01T08:00:00.000Z', '2026-12-02T08:00:00.000Z', '2026-12-03T08:00:00.000Z'],
      '2026-12-20T15:00:00.000Z'
    );
    expect(stale).toEqual({
      currentStreak: 0,
      longestStreak: 3,
      lastActivityDate: '2026-12-03',
    });
  });

  it('merges Redis and database streak summaries keeping highest longestStreak', () => {
    expect(
      mergeStreakSummaries(
        { currentStreak: 1, longestStreak: 1, lastActivityDate: '2026-12-20' },
        { currentStreak: 0, longestStreak: 9, lastActivityDate: '2026-12-05' }
      )
    ).toEqual({
      currentStreak: 1,
      longestStreak: 9,
      lastActivityDate: '2026-12-20',
    });
  });
});
