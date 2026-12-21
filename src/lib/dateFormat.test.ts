import { describe, expect, it } from 'vitest';
import {
  buildUtcHeatmapDateKeys,
  formatDateTimeHydrationSafe,
  formatRelativeOrUtcDate,
  formatUtcDate,
  formatUtcDateTime,
  formatUtcMonthShort,
  getLatestResultUtcDateKey,
  getUtcDayOfWeek,
  getUtcMonthIndex,
  parseUtcDateKey,
  toUtcDateKey,
} from './dateFormat';

describe('dateFormat deterministic UTC helpers', () => {
  it('formats short and long UTC dates deterministically', () => {
    expect(formatUtcDate('2026-12-21T02:30:00.000Z', 'short')).toBe('Dec 21, 2026');
    expect(formatUtcDate('2026-12-21T02:30:00.000Z', 'long')).toBe('December 21, 2026');
    expect(formatUtcDate('2026-12-21', 'short')).toBe('Dec 21, 2026');
    expect(formatUtcDate('not-a-date')).toBe('');
  });

  it('formats UTC date-times when unmounted and switches to locale format on mount', () => {
    const iso = '2026-12-21T14:05:00.000Z';
    expect(formatUtcDateTime(iso)).toBe('Dec 21, 2026, 14:05 UTC');
    expect(formatDateTimeHydrationSafe(iso, false)).toBe('Dec 21, 2026, 14:05 UTC');
    expect(formatDateTimeHydrationSafe(iso, true)).toContain('2026');
    expect(formatDateTimeHydrationSafe('invalid', false)).toBe('');
    expect(formatUtcDateTime('invalid')).toBe('');
  });

  it('returns deterministic UTC date during SSR and relative times when nowMs is provided', () => {
    const baseIso = '2026-12-21T10:00:00.000Z';
    const baseMs = Date.parse(baseIso);

    expect(formatRelativeOrUtcDate(baseIso, null)).toBe('Dec 21, 2026');
    expect(formatRelativeOrUtcDate(baseIso, undefined)).toBe('Dec 21, 2026');
    expect(formatRelativeOrUtcDate(baseIso, baseMs + 20_000)).toBe('Just now');
    expect(formatRelativeOrUtcDate(baseIso, baseMs + 15 * 60_000)).toBe('15m ago');
    expect(formatRelativeOrUtcDate(baseIso, baseMs + 4 * 3_600_000)).toBe('4h ago');
    expect(formatRelativeOrUtcDate(baseIso, baseMs + 3 * 86_400_000)).toBe('3d ago');
    expect(formatRelativeOrUtcDate(baseIso, baseMs + 10 * 86_400_000)).toBe('Dec 21, 2026');
    expect(formatRelativeOrUtcDate('invalid', baseMs)).toBe('');
  });

  it('builds deterministic UTC heatmap keys, day-of-week, and month helpers', () => {
    expect(parseUtcDateKey('2026-02-30')).toBeNull();
    expect(parseUtcDateKey('invalid')).toBeNull();
    expect(toUtcDateKey('2026-12-21T23:59:59.000Z')).toBe('2026-12-21');
    expect(toUtcDateKey('invalid')).toBe('');
    expect(getUtcDayOfWeek('2026-12-21')).toBe(1);
    expect(getUtcDayOfWeek('invalid')).toBe(0);
    expect(getUtcMonthIndex('2026-12-21')).toBe(11);
    expect(getUtcMonthIndex('invalid')).toBe(-1);
    expect(formatUtcMonthShort('2026-12-21')).toBe('dec');
    expect(formatUtcMonthShort('invalid')).toBe('');

    const keys = buildUtcHeatmapDateKeys('2026-12-21');
    expect(keys[0]).toBe('2025-12-21');
    expect(keys[keys.length - 1]).toBe('2026-12-21');
    expect(keys.length).toBe(366);
    expect(buildUtcHeatmapDateKeys('bad')).toEqual([]);
  });

  it('selects latest UTC result date key or deterministic fallback', () => {
    expect(
      getLatestResultUtcDateKey([
        { created_at: '2026-11-01T12:00:00.000Z' },
        { created_at: '2026-12-20T23:00:00.000Z' },
      ])
    ).toBe('2026-12-20');
    expect(getLatestResultUtcDateKey([], '2026-01-01')).toBe('2026-01-01');
  });
});
