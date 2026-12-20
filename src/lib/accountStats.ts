import type { DurationOption } from '@/components/TypingTest/types';
import { DURATION_OPTIONS } from '@/constants/testConfig';

export interface TypingResultMetric {
  wpm: number;
  accuracy: number;
  duration: number;
  created_at: string;
}

export interface PersonalBest {
  duration: DurationOption;
  wpm: number;
  accuracy: number;
  createdAt: string;
}

export interface PerformanceTrendPoint {
  index: number;
  label: string;
  wpm: number;
  accuracy: number;
  duration: number;
}

export interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
  lastActivityDate: string | null;
}

export function computePersonalBests(
  results: readonly TypingResultMetric[]
): Record<DurationOption, PersonalBest | null> {
  const bests: Record<DurationOption, PersonalBest | null> = {
    15: null,
    30: null,
    60: null,
    120: null,
  };

  for (const result of results) {
    if (!DURATION_OPTIONS.includes(result.duration as DurationOption)) {
      continue;
    }
    const duration = result.duration as DurationOption;
    const current = bests[duration];
    const isBetter =
      !current ||
      result.wpm > current.wpm ||
      (result.wpm === current.wpm && result.accuracy > current.accuracy) ||
      (result.wpm === current.wpm &&
        result.accuracy === current.accuracy &&
        result.created_at > current.createdAt);

    if (isBetter) {
      bests[duration] = {
        duration,
        wpm: Math.round(result.wpm),
        accuracy: Math.round(result.accuracy),
        createdAt: result.created_at,
      };
    }
  }

  return bests;
}

export function buildPerformanceTrend(
  results: readonly TypingResultMetric[],
  limit = 30
): PerformanceTrendPoint[] {
  if (results.length === 0 || limit <= 0) {
    return [];
  }

  const ordered = [...results]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .slice(-limit);

  return ordered.map((item, idx) => {
    const parsed = new Date(item.created_at);
    const label = Number.isNaN(parsed.getTime())
      ? `#${idx + 1}`
      : parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

    return {
      index: idx + 1,
      label,
      wpm: Math.round(item.wpm),
      accuracy: Math.round(item.accuracy),
      duration: item.duration,
    };
  });
}

function toUtcDateKey(raw: string): string | null {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString().slice(0, 10);
}

function diffCalendarDays(earlierKey: string, laterKey: string): number {
  const a = Date.parse(`${earlierKey}T00:00:00.000Z`);
  const b = Date.parse(`${laterKey}T00:00:00.000Z`);
  return Math.round((b - a) / 86_400_000);
}

export function computeDailyStreak(
  timestamps: readonly string[],
  referenceDateIso: string = new Date().toISOString()
): StreakSummary {
  const uniqueDays = Array.from(
    new Set(timestamps.map((ts) => toUtcDateKey(ts)).filter((day): day is string => day !== null))
  ).sort();

  if (uniqueDays.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      lastActivityDate: null,
    };
  }

  let longest = 1;
  let run = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const prev = uniqueDays[i - 1]!;
    const curr = uniqueDays[i]!;
    if (diffCalendarDays(prev, curr) === 1) {
      run += 1;
      if (run > longest) {
        longest = run;
      }
    } else {
      run = 1;
    }
  }

  const lastActivityDate = uniqueDays[uniqueDays.length - 1]!;
  const todayKey = toUtcDateKey(referenceDateIso) ?? lastActivityDate;
  const gapFromToday = diffCalendarDays(lastActivityDate, todayKey);
  const currentStreak = gapFromToday <= 1 && gapFromToday >= 0 ? run : 0;

  return {
    currentStreak,
    longestStreak: longest,
    lastActivityDate,
  };
}

export function mergeStreakSummaries(
  primary: StreakSummary | null | undefined,
  secondary: StreakSummary | null | undefined
): StreakSummary {
  const a = primary ?? { currentStreak: 0, longestStreak: 0, lastActivityDate: null };
  const b = secondary ?? { currentStreak: 0, longestStreak: 0, lastActivityDate: null };

  const longestStreak = Math.max(a.longestStreak, b.longestStreak);

  let latestDate = a.lastActivityDate;
  let currentStreak = a.currentStreak;

  if (b.lastActivityDate && (!latestDate || b.lastActivityDate > latestDate)) {
    latestDate = b.lastActivityDate;
    currentStreak = b.currentStreak;
  } else if (b.lastActivityDate && latestDate === b.lastActivityDate) {
    currentStreak = Math.max(a.currentStreak, b.currentStreak);
  }

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    lastActivityDate: latestDate,
  };
}
