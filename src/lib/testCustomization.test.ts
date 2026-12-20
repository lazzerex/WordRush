import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEST_CUSTOMIZATION,
  MAX_CUSTOM_TEXT_CHARS,
  MAX_CUSTOM_WORDS,
  PROGRAMMING_WORDS,
  applyWordModifiers,
  buildCustomizedWordList,
  formatPracticeModeSummary,
  isRankedTestConfig,
  parseCustomTextWords,
  parseStoredTestCustomization,
  sanitizeTestCustomization,
  sliceWordPoolByRange,
} from './testCustomization';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('testCustomization', () => {
  it('sanitizes invalid, malformed, and out-of-range configuration inputs', () => {
    expect(sanitizeTestCustomization(null)).toEqual(DEFAULT_TEST_CUSTOMIZATION);
    expect(sanitizeTestCustomization('bad')).toEqual(DEFAULT_TEST_CUSTOMIZATION);
    expect(
      sanitizeTestCustomization({
        mode: 'invalid',
        wordCount: 999,
        topic: 'unknown',
        wordRange: 'top5000',
        punctuation: 'yes',
        numbers: 1,
        customText: 'a'.repeat(MAX_CUSTOM_TEXT_CHARS + 50),
      })
    ).toEqual({
      ...DEFAULT_TEST_CUSTOMIZATION,
      customText: 'a'.repeat(MAX_CUSTOM_TEXT_CHARS),
    });

    expect(
      sanitizeTestCustomization({
        mode: 'words',
        wordCount: 50,
        topic: 'programming',
        wordRange: 'top200',
        punctuation: true,
        numbers: true,
        customText: 'hello world',
      })
    ).toEqual({
      mode: 'words',
      wordCount: 50,
      topic: 'programming',
      wordRange: 'top200',
      punctuation: true,
      numbers: true,
      customText: 'hello world',
    });
  });

  it('parses stored localStorage JSON safely', () => {
    expect(parseStoredTestCustomization(null)).toEqual(DEFAULT_TEST_CUSTOMIZATION);
    expect(parseStoredTestCustomization('{broken json')).toEqual(DEFAULT_TEST_CUSTOMIZATION);
    expect(parseStoredTestCustomization(JSON.stringify({ mode: 'words', wordCount: 100 }))).toEqual(
      {
        ...DEFAULT_TEST_CUSTOMIZATION,
        mode: 'words',
        wordCount: 100,
      }
    );
  });

  it('marks only canonical time + common + all + no-modifier configs as ranked', () => {
    expect(isRankedTestConfig(DEFAULT_TEST_CUSTOMIZATION)).toBe(true);
    expect(isRankedTestConfig({ ...DEFAULT_TEST_CUSTOMIZATION, mode: 'words' })).toBe(false);
    expect(isRankedTestConfig({ ...DEFAULT_TEST_CUSTOMIZATION, mode: 'custom' })).toBe(false);
    expect(isRankedTestConfig({ ...DEFAULT_TEST_CUSTOMIZATION, topic: 'programming' })).toBe(false);
    expect(isRankedTestConfig({ ...DEFAULT_TEST_CUSTOMIZATION, wordRange: 'top200' })).toBe(false);
    expect(isRankedTestConfig({ ...DEFAULT_TEST_CUSTOMIZATION, punctuation: true })).toBe(false);
    expect(isRankedTestConfig({ ...DEFAULT_TEST_CUSTOMIZATION, numbers: true })).toBe(false);
  });

  it('parses custom text with Unicode NFC normalization and max word cap', () => {
    expect(parseCustomTextWords('   \n\t  ')).toEqual([]);
    const decomposed = 'tie\u0302\u0301ng   vie\u0323\u0302t';
    expect(parseCustomTextWords(decomposed)).toEqual(['tiếng', 'việt']);
    const many = Array.from({ length: MAX_CUSTOM_WORDS + 20 }, (_, i) => `w${i}`).join(' ');
    expect(parseCustomTextWords(many)).toHaveLength(MAX_CUSTOM_WORDS);
  });

  it('slices word pools according to wordRange', () => {
    const bigPool = Array.from({ length: 1200 }, (_, i) => `word${i}`);
    expect(sliceWordPoolByRange(bigPool, 'top200')).toHaveLength(200);
    expect(sliceWordPoolByRange(bigPool, 'top1000')).toHaveLength(1000);
    expect(sliceWordPoolByRange(bigPool, 'all')).toHaveLength(1200);
  });

  it('applies punctuation and numeric modifiers deterministically', () => {
    const base = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel'];
    expect(applyWordModifiers(base, { punctuation: false, numbers: false })).toEqual(base);

    const modified = applyWordModifiers(base, {
      punctuation: true,
      numbers: true,
      rng: createSeededRng(42),
    });
    expect(modified).toHaveLength(base.length);
    expect(modified[0]?.[0]).toBe('A');
    expect(modified[modified.length - 1]?.endsWith('.')).toBe(true);
    expect(modified.some((w) => /^\d+$/.test(w))).toBe(true);
  });

  it('builds word lists for ranked, words, programming, custom, and empty pools', () => {
    const base = ['alpha', 'bravo', 'charlie'];
    expect(
      buildCustomizedWordList({
        config: DEFAULT_TEST_CUSTOMIZATION,
        baseWords: base,
        duration: 30,
      })
    ).toEqual(base);

    expect(
      buildCustomizedWordList({
        config: { ...DEFAULT_TEST_CUSTOMIZATION, mode: 'custom', customText: 'one two three' },
        baseWords: base,
        duration: 30,
      })
    ).toEqual(['one', 'two', 'three']);

    const wordsMode = buildCustomizedWordList({
      config: { ...DEFAULT_TEST_CUSTOMIZATION, mode: 'words', wordCount: 10 },
      baseWords: base,
      duration: 30,
      rng: createSeededRng(7),
    });
    expect(wordsMode).toHaveLength(10);

    const progMode = buildCustomizedWordList({
      config: { ...DEFAULT_TEST_CUSTOMIZATION, mode: 'time', topic: 'programming' },
      baseWords: [],
      duration: 15,
      rng: createSeededRng(11),
    });
    expect(progMode).toHaveLength(180);
    expect(progMode.every((w) => PROGRAMMING_WORDS.includes(w))).toBe(true);

    expect(
      buildCustomizedWordList({
        config: { ...DEFAULT_TEST_CUSTOMIZATION, mode: 'words', wordCount: 10 },
        baseWords: [],
        duration: 30,
      })
    ).toEqual([]);
  });

  it('formats concise practice mode summaries', () => {
    expect(
      formatPracticeModeSummary(
        { ...DEFAULT_TEST_CUSTOMIZATION, mode: 'custom', customText: 'hi' },
        30
      )
    ).toBe('Custom text');
    expect(
      formatPracticeModeSummary(
        { ...DEFAULT_TEST_CUSTOMIZATION, mode: 'words', wordCount: 25, punctuation: true },
        30
      )
    ).toBe('25 words · Punctuation');
    expect(
      formatPracticeModeSummary(
        {
          ...DEFAULT_TEST_CUSTOMIZATION,
          mode: 'time',
          topic: 'programming',
          numbers: true,
        },
        60
      )
    ).toBe('60s · Programming · Numbers');
    expect(
      formatPracticeModeSummary(
        { ...DEFAULT_TEST_CUSTOMIZATION, mode: 'time', wordRange: 'top200' },
        30
      )
    ).toBe('30s · Top 200');
    expect(
      formatPracticeModeSummary(
        { ...DEFAULT_TEST_CUSTOMIZATION, mode: 'time', wordRange: 'top1000' },
        30
      )
    ).toBe('30s · Top 1000');
  });
});
