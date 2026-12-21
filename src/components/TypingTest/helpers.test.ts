import { describe, expect, it } from 'vitest';
import {
  buildWpmProgression,
  calculateElapsedStats,
  calculateRawWpm,
  calculateStats,
  calculateWpmConsistency,
  extractCommittedKeystrokes,
  formatResultModeLabel,
  generateRandomWords,
  isFinalWordComplete,
  isPrefetchedSessionUsable,
  normalizeTypingInput,
  resolveTypingShortcutAction,
} from './helpers';

describe('calculateStats', () => {
  it('computes wpm and accuracy once minimum elapsed time has passed', () => {
    // duration 60, timeLeft 30 -> elapsed 30s = 0.5min; 25 correct chars = 5 words -> 10 wpm
    const result = calculateStats(25, 5, 60, 30);
    expect(result.wpm).toBe(10);
    expect(result.accuracy).toBe(83); // 25/30 -> 83.33 -> 83
  });

  it('suppresses wpm spikes before 3 seconds have elapsed', () => {
    const result = calculateStats(20, 0, 60, 58); // elapsed = 2s
    expect(result.wpm).toBe(0);
  });

  it('reports wpm once elapsed hits exactly 3 seconds', () => {
    const result = calculateStats(1, 0, 60, 57); // elapsed = 3s
    expect(result.wpm).toBeGreaterThan(0);
  });

  it('returns 100% accuracy with no chars typed', () => {
    const result = calculateStats(0, 0, 60, 60);
    expect(result.accuracy).toBe(100);
  });
});

describe('calculateElapsedStats and isFinalWordComplete', () => {
  it('computes WPM and accuracy from actual elapsed seconds including short runs', () => {
    expect(calculateElapsedStats(50, 0, 10)).toEqual({ wpm: 60, accuracy: 100 });
    expect(calculateElapsedStats(25, 5, 2)).toEqual({ wpm: 150, accuracy: 83 });
    expect(calculateElapsedStats(0, 0, 0)).toEqual({ wpm: 0, accuracy: 100 });
  });

  it('computes raw WPM >= net WPM, WPM-variance consistency, and accurate mode labels', () => {
    expect(calculateRawWpm(50, 10, 10_000, 60)).toBe(72);
    expect(calculateRawWpm(50, 0, 10_200, 62)).toBe(62);
    expect(calculateRawWpm(0, 0, 5_000, 0)).toBe(0);

    expect(
      calculateWpmConsistency(
        [
          { time: 1, wpm: 80, raw: 82, errors: 0 },
          { time: 2, wpm: 80, raw: 82, errors: 0 },
          { time: 3, wpm: 80, raw: 82, errors: 0 },
        ],
        95
      )
    ).toBe(100);
    expect(
      calculateWpmConsistency(
        [
          { time: 1, wpm: 40, raw: 40, errors: 0 },
          { time: 2, wpm: 120, raw: 120, errors: 0 },
        ],
        100
      )
    ).toBe(50);
    expect(calculateWpmConsistency([], 94)).toBe(94);

    expect(formatResultModeLabel({ mode: 'time', duration: 30 })).toBe('Time 30s');
    expect(
      formatResultModeLabel({
        mode: 'words',
        duration: 12,
        isPracticeMode: true,
        practiceModeLabel: '25 words · Punctuation',
      })
    ).toBe('25 words · Punctuation');
    expect(formatResultModeLabel({ mode: 'custom', duration: 8 })).toBe('Custom text');
  });

  it('detects exact completion of the final word with NFC normalization', () => {
    expect(isFinalWordComplete('hello', 'hello')).toBe(true);
    expect(isFinalWordComplete('hell', 'hello')).toBe(false);
    expect(isFinalWordComplete('thế'.normalize('NFD'), 'thế')).toBe(true);
    expect(isFinalWordComplete('', '')).toBe(false);
  });
});

describe('generateRandomWords', () => {
  it('returns empty array for empty pool', () => {
    expect(generateRandomWords([], 30)).toEqual([]);
  });

  it('defaults to a batch of 200 words', () => {
    const words = generateRandomWords(['a', 'b', 'c'], 30);
    expect(words).toHaveLength(200);
  });

  it('respects a custom count', () => {
    const words = generateRandomWords(['a', 'b', 'c'], 30, 10);
    expect(words).toHaveLength(10);
  });

  it('only draws words from the given pool', () => {
    const pool = ['cat', 'dog', 'fish'];
    const words = generateRandomWords(pool, 30, 20);
    for (const w of words) {
      expect(pool).toContain(w);
    }
  });
});

describe('buildWpmProgression', () => {
  it('returns empty array for non-positive duration', () => {
    expect(buildWpmProgression([], 1000, 0)).toEqual([]);
  });

  it('computes per-second cumulative wpm, raw wpm, and ignores Backspace', () => {
    const start = 10_000;
    const keystrokes = [
      { timestamp: start + 100, key: 'a', wordIndex: 0, isCorrect: true },
      { timestamp: start + 200, key: 'b', wordIndex: 0, isCorrect: true },
      { timestamp: start + 300, key: 'c', wordIndex: 0, isCorrect: true },
      { timestamp: start + 400, key: 'd', wordIndex: 0, isCorrect: true },
      { timestamp: start + 500, key: 'e', wordIndex: 0, isCorrect: true },
      { timestamp: start + 600, key: 'Backspace', wordIndex: 0, isCorrect: true },
      { timestamp: start + 1100, key: 'x', wordIndex: 1, isCorrect: false },
      { timestamp: start + 1200, key: 'f', wordIndex: 1, isCorrect: true },
      { timestamp: start + 1300, key: 'g', wordIndex: 1, isCorrect: true },
      { timestamp: start + 1400, key: 'h', wordIndex: 1, isCorrect: true },
      { timestamp: start + 1500, key: 'i', wordIndex: 1, isCorrect: true },
      { timestamp: start + 1600, key: 'j', wordIndex: 1, isCorrect: true },
    ];

    const buckets = buildWpmProgression(keystrokes, start, 3);
    expect(buckets).toEqual([
      { time: 1, wpm: 60, raw: 60, errors: 0 },
      { time: 2, wpm: 60, raw: 66, errors: 1 },
      { time: 3, wpm: 40, raw: 44, errors: 0 },
    ]);
  });
});

describe('isPrefetchedSessionUsable', () => {
  const baseSession = {
    sessionId: '550e8400-e29b-41d4-a716-446655440000',
    wordList: ['alpha', 'beta'],
    duration: 30 as const,
    language: 'en',
    serverStartTime: 100_000,
    fetchedAt: 100_000,
  };

  it('accepts matching fresh prefetched sessions', () => {
    expect(isPrefetchedSessionUsable(baseSession, 30, 'en', 150_000)).toBe(true);
  });

  it('rejects missing, mismatched, empty, or expired sessions', () => {
    expect(isPrefetchedSessionUsable(null, 30, 'en', 150_000)).toBe(false);
    expect(isPrefetchedSessionUsable(baseSession, 60, 'en', 150_000)).toBe(false);
    expect(isPrefetchedSessionUsable(baseSession, 30, 'vi', 150_000)).toBe(false);
    expect(isPrefetchedSessionUsable({ ...baseSession, wordList: [] }, 30, 'en', 150_000)).toBe(
      false
    );
    expect(isPrefetchedSessionUsable(baseSession, 30, 'en', 250_000)).toBe(false);
  });
});

describe('extractCommittedKeystrokes and Vietnamese NFC normalization', () => {
  it('records same-length Telex diacritic transforms and Backspace events', () => {
    expect(normalizeTypingInput('thế'.normalize('NFD'))).toBe('thế');
    expect(extractCommittedKeystrokes('thê', 'thế', 'thế', 0, 1000)).toEqual([
      { timestamp: 1000, key: 'ế', wordIndex: 0, isCorrect: true },
    ]);
    expect(extractCommittedKeystrokes('ab', 'a', 'abc', 0, 1100)).toEqual([
      { timestamp: 1100, key: 'Backspace', wordIndex: 0, isCorrect: true },
    ]);
    expect(extractCommittedKeystrokes('same', 'same', 'same', 0, 1200)).toEqual([]);
  });

  it('normalizes NFD composition commits and marks trailing space correctly', () => {
    const committed = extractCommittedKeystrokes('', 'được'.normalize('NFD'), 'được', 2, 2000);
    expect(committed).toEqual([
      { timestamp: 2000, key: 'đ', wordIndex: 2, isCorrect: true },
      { timestamp: 2000, key: 'ư', wordIndex: 2, isCorrect: true },
      { timestamp: 2000, key: 'ợ', wordIndex: 2, isCorrect: true },
      { timestamp: 2000, key: 'c', wordIndex: 2, isCorrect: true },
    ]);

    expect(extractCommittedKeystrokes('được', 'được ', 'được', 2, 2100)).toEqual([
      { timestamp: 2100, key: ' ', wordIndex: 2, isCorrect: true },
    ]);
  });
});

describe('resolveTypingShortcutAction', () => {
  it('arms restart on Tab, restarts on Enter within window, and cancels on Esc', () => {
    expect(
      resolveTypingShortcutAction({
        key: 'Tab',
        nowMs: 1000,
        tabArmedAtMs: null,
        testActive: true,
        isTypingFocused: true,
        isInteractiveTarget: true,
        hasOpenDialog: false,
      })
    ).toBe('arm-restart');

    expect(
      resolveTypingShortcutAction({
        key: 'Enter',
        nowMs: 1800,
        tabArmedAtMs: 1000,
        testActive: true,
        isTypingFocused: true,
        isInteractiveTarget: true,
        hasOpenDialog: false,
      })
    ).toBe('restart');

    expect(
      resolveTypingShortcutAction({
        key: 'Enter',
        nowMs: 3000,
        tabArmedAtMs: 1000,
        testActive: true,
        isTypingFocused: true,
        isInteractiveTarget: true,
        hasOpenDialog: false,
      })
    ).toBe('none');

    expect(
      resolveTypingShortcutAction({
        key: 'Escape',
        nowMs: 2000,
        tabArmedAtMs: null,
        testActive: true,
        isTypingFocused: false,
        isInteractiveTarget: false,
        hasOpenDialog: false,
      })
    ).toBe('cancel');

    expect(
      resolveTypingShortcutAction({
        key: 'Escape',
        nowMs: 2000,
        tabArmedAtMs: null,
        testActive: true,
        isTypingFocused: true,
        isInteractiveTarget: false,
        hasOpenDialog: true,
      })
    ).toBe('none');
  });
});
