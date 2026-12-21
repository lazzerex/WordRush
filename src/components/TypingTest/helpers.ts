import type { DurationOption, InitialTypingSession, KeystrokeData, WpmBucket } from './types';
import { logger } from '@/lib/logger';

/**
 * Helper functions for TypingTest component
 */

/**
 * Generate random words from a word pool.
 * Defaults to Monkeytype-style batches of 200 words but allows
 * custom sizes so the queue can be topped up mid-test.
 */
export const generateRandomWords = (
  wordPool: string[],
  duration: number,
  count = 200
): string[] => {
  if (!wordPool || wordPool.length === 0) {
    logger.warn('Word pool is empty. Please ensure the database is seeded.');
    return [];
  }

  const randomWords: string[] = [];

  for (let i = 0; i < count; i++) {
    const randomIndex = Math.floor(Math.random() * wordPool.length);
    const word = wordPool[randomIndex];
    if (word !== undefined) {
      randomWords.push(word);
    }
  }

  return randomWords;
};

/**
 * Calculate WPM and accuracy
 */
export const calculateStats = (
  correctChars: number,
  incorrectChars: number,
  selectedDuration: number,
  timeLeft: number
): { wpm: number; accuracy: number } => {
  const timeElapsed = selectedDuration - timeLeft;
  const minutes = timeElapsed / 60;

  // Prevent unrealistic WPM spikes at the start by requiring minimum elapsed time
  // This avoids showing 400+ WPM when only 1-2 seconds have passed
  const calculatedWpm =
    timeElapsed >= 3 && minutes > 0 ? Math.round(correctChars / 5 / minutes) : 0;

  const totalChars = correctChars + incorrectChars;
  const calculatedAccuracy = totalChars > 0 ? Math.round((correctChars / totalChars) * 100) : 100;

  return { wpm: calculatedWpm, accuracy: calculatedAccuracy };
};

export const calculateElapsedStats = (
  correctChars: number,
  incorrectChars: number,
  elapsedSeconds: number
): { wpm: number; accuracy: number } => {
  const safeSeconds = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? elapsedSeconds : 1;
  const minutes = Math.max(1, safeSeconds) / 60;
  const wpm = correctChars > 0 ? Math.round(correctChars / 5 / minutes) : 0;
  const totalChars = correctChars + incorrectChars;
  const accuracy = totalChars > 0 ? Math.round((correctChars / totalChars) * 100) : 100;
  return { wpm, accuracy };
};

export const calculateRawWpm = (
  correctChars: number,
  incorrectChars: number,
  elapsedMs: number,
  netWpm: number
): number => {
  const totalChars = Math.max(0, correctChars + incorrectChars);
  if (totalChars === 0) {
    return Math.max(0, netWpm);
  }
  const safeSeconds =
    Number.isFinite(elapsedMs) && elapsedMs > 0 ? Math.max(1, elapsedMs / 1000) : 1;
  const computed = Math.round(totalChars / 5 / (safeSeconds / 60));
  return Math.max(netWpm, computed);
};

export const calculateWpmConsistency = (
  wpmHistory: WpmBucket[] | undefined,
  fallbackAccuracy: number
): number => {
  if (!wpmHistory || wpmHistory.length < 2) {
    return Math.round(Math.max(0, Math.min(100, fallbackAccuracy)));
  }
  const values = wpmHistory.map((bucket) => bucket.wpm).filter((value) => Number.isFinite(value));
  if (values.length < 2) {
    return Math.round(Math.max(0, Math.min(100, fallbackAccuracy)));
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (mean <= 0) {
    return Math.round(Math.max(0, Math.min(100, fallbackAccuracy)));
  }
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  const stdDev = Math.sqrt(variance);
  const cv = stdDev / mean;
  return Math.round(Math.max(0, Math.min(100, (1 - cv) * 100)));
};

export const formatResultModeLabel = (params: {
  mode: 'time' | 'words' | 'custom';
  duration: number;
  practiceModeLabel?: string;
  isPracticeMode?: boolean;
}): string => {
  if (params.isPracticeMode && params.practiceModeLabel) {
    return params.practiceModeLabel;
  }
  if (params.mode === 'words') {
    return 'Words mode';
  }
  if (params.mode === 'custom') {
    return 'Custom text';
  }
  return `Time ${params.duration}s`;
};

export const isFinalWordComplete = (typedValue: string, expectedWord: string): boolean => {
  const expected = normalizeTypingInput(expectedWord);
  if (!expected) {
    return false;
  }
  return normalizeTypingInput(typedValue) === expected;
};

export const buildWpmProgression = (
  keystrokes: KeystrokeData[],
  startTime: number,
  duration: number
): WpmBucket[] => {
  if (!Number.isFinite(duration) || duration <= 0) {
    return [];
  }

  const totalSeconds = Math.floor(duration);
  const correctBySec = new Array<number>(totalSeconds).fill(0);
  const typedBySec = new Array<number>(totalSeconds).fill(0);
  const errorsBySec = new Array<number>(totalSeconds).fill(0);

  for (const keystroke of keystrokes) {
    if (keystroke.key === 'Backspace') {
      continue;
    }
    const offsetMs = keystroke.timestamp - startTime;
    const secIndex = Math.max(0, Math.min(totalSeconds - 1, Math.floor(offsetMs / 1000)));
    typedBySec[secIndex] = (typedBySec[secIndex] ?? 0) + 1;
    if (keystroke.isCorrect) {
      correctBySec[secIndex] = (correctBySec[secIndex] ?? 0) + 1;
    } else {
      errorsBySec[secIndex] = (errorsBySec[secIndex] ?? 0) + 1;
    }
  }

  const buckets: WpmBucket[] = [];
  let cumulativeCorrect = 0;
  let cumulativeTyped = 0;

  for (let i = 0; i < totalSeconds; i++) {
    const secCorrect = correctBySec[i] ?? 0;
    const secTyped = typedBySec[i] ?? 0;
    const secErrors = errorsBySec[i] ?? 0;
    cumulativeCorrect += secCorrect;
    cumulativeTyped += secTyped;
    const second = i + 1;
    const minutes = second / 60;
    buckets.push({
      time: second,
      wpm: Math.round(cumulativeCorrect / 5 / minutes),
      raw: Math.round(cumulativeTyped / 5 / minutes),
      errors: secErrors,
    });
  }

  return buckets;
};

export const PREFETCHED_SESSION_MAX_AGE_MS = 120_000;

export const normalizeTypingInput = (value: string): string => value.normalize('NFC');

export const extractCommittedKeystrokes = (
  previousValue: string,
  nextValue: string,
  expectedWord: string,
  wordIndex: number,
  timestamp: number
): KeystrokeData[] => {
  const prev = normalizeTypingInput(previousValue);
  const next = normalizeTypingInput(nextValue);
  const expected = normalizeTypingInput(expectedWord);

  if (next === prev) {
    return [];
  }

  if (next.length < prev.length) {
    return [
      {
        timestamp,
        key: 'Backspace',
        wordIndex,
        isCorrect: true,
      },
    ];
  }

  let prefixLen = 0;
  const minLen = Math.min(prev.length, next.length);
  while (prefixLen < minLen && prev[prefixLen] === next[prefixLen]) {
    prefixLen++;
  }

  const keystrokes: KeystrokeData[] = [];
  for (let i = prefixLen; i < next.length; i++) {
    const ch = next[i] ?? '';
    if (ch.length === 0) {
      continue;
    }
    const expectedChar = i === expected.length && ch === ' ' ? ' ' : expected[i];
    keystrokes.push({
      timestamp,
      key: ch,
      wordIndex,
      isCorrect: ch === expectedChar,
    });
  }

  return keystrokes;
};

export const TAB_RESTART_WINDOW_MS = 1500;

export type TypingShortcutAction = 'arm-restart' | 'restart' | 'cancel' | 'none';

export const resolveTypingShortcutAction = (params: {
  key: string;
  nowMs: number;
  tabArmedAtMs: number | null;
  testActive: boolean;
  isTypingFocused: boolean;
  isInteractiveTarget: boolean;
  hasOpenDialog: boolean;
}): TypingShortcutAction => {
  const {
    key,
    nowMs,
    tabArmedAtMs,
    testActive,
    isTypingFocused,
    isInteractiveTarget,
    hasOpenDialog,
  } = params;

  if (hasOpenDialog) {
    return 'none';
  }

  if (key === 'Escape' && testActive) {
    return 'cancel';
  }

  if (key === 'Tab' && (isTypingFocused || !isInteractiveTarget)) {
    return 'arm-restart';
  }

  if (
    key === 'Enter' &&
    tabArmedAtMs !== null &&
    nowMs - tabArmedAtMs >= 0 &&
    nowMs - tabArmedAtMs <= TAB_RESTART_WINDOW_MS &&
    (isTypingFocused || !isInteractiveTarget)
  ) {
    return 'restart';
  }

  return 'none';
};

export const isPrefetchedSessionUsable = (
  session: (InitialTypingSession & { fetchedAt: number }) | null | undefined,
  duration: DurationOption,
  language: string,
  nowMs: number,
  maxAgeMs = PREFETCHED_SESSION_MAX_AGE_MS
): session is InitialTypingSession & { fetchedAt: number } => {
  if (!session) {
    return false;
  }
  if (session.duration !== duration || session.language !== language) {
    return false;
  }
  if (!Array.isArray(session.wordList) || session.wordList.length === 0) {
    return false;
  }
  const age = nowMs - session.fetchedAt;
  return age >= 0 && age <= maxAgeMs;
};
