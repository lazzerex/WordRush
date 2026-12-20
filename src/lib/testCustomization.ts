import type { DurationOption } from '@/components/TypingTest/types';

export type TestMode = 'time' | 'words' | 'custom';
export type WordCountOption = 10 | 25 | 50 | 100;
export type WordTopic = 'common' | 'programming';
export type WordRangeOption = 'all' | 'top200' | 'top1000';

export interface TestCustomizationConfig {
  mode: TestMode;
  wordCount: WordCountOption;
  topic: WordTopic;
  wordRange: WordRangeOption;
  punctuation: boolean;
  numbers: boolean;
  customText: string;
}

export const TEST_MODES: readonly TestMode[] = ['time', 'words', 'custom'] as const;
export const WORD_COUNT_OPTIONS: readonly WordCountOption[] = [10, 25, 50, 100] as const;
export const WORD_TOPICS: readonly WordTopic[] = ['common', 'programming'] as const;
export const WORD_RANGE_OPTIONS: readonly WordRangeOption[] = ['all', 'top200', 'top1000'] as const;

export const TEST_CUSTOMIZATION_STORAGE_KEY = 'wordrush_test_customization_v1';
export const MAX_CUSTOM_TEXT_CHARS = 4000;
export const MAX_CUSTOM_WORDS = 500;

export const DEFAULT_TEST_CUSTOMIZATION: TestCustomizationConfig = {
  mode: 'time',
  wordCount: 25,
  topic: 'common',
  wordRange: 'all',
  punctuation: false,
  numbers: false,
  customText: '',
};

export const PROGRAMMING_WORDS: readonly string[] = [
  'const',
  'let',
  'async',
  'await',
  'return',
  'function',
  'interface',
  'type',
  'export',
  'import',
  'default',
  'Promise',
  'Record',
  'Partial',
  'boolean',
  'number',
  'string',
  'unknown',
  'never',
  'typeof',
  'keyof',
  'switch',
  'case',
  'break',
  'continue',
  'finally',
  'throw',
  'catch',
  'extends',
  'implements',
  'readonly',
  'private',
  'public',
  'static',
  'Array',
  'filter',
  'reduce',
  'forEach',
  'Object',
  'entries',
  'values',
  'stringify',
  'parse',
  'fetch',
  'headers',
  'status',
  'request',
  'response',
  'session',
  'token',
  'cookie',
  'schema',
  'query',
  'select',
  'insert',
  'update',
  'delete',
  'where',
  'index',
  'commit',
  'branch',
  'merge',
  'rebase',
  'stash',
  'docker',
  'build',
  'deploy',
  'config',
  'module',
  'package',
  'script',
  'worker',
  'stream',
  'buffer',
  'socket',
  'channel',
  'client',
  'server',
  'router',
  'layout',
  'render',
  'effect',
  'state',
  'context',
  'signal',
  'abort',
  'timeout',
  'retry',
  'cache',
  'queue',
  'stack',
  'graph',
  'binary',
  'search',
  'sorted',
  'cursor',
  'offset',
  'limit',
  'assert',
  'expect',
  'describe',
  'vitest',
  'eslint',
  'biome',
  'nextjs',
  'react',
  'python',
  'lambda',
  'struct',
  'vector',
  'option',
  'result',
  'unwrap',
  'borrow',
  'thread',
  'mutex',
  'atomic',
  'defer',
  'panic',
  'recover',
];

const TRAILING_PUNCTUATION = ['.', ',', ',', ';', '?', '!'] as const;

export function sanitizeTestCustomization(input: unknown): TestCustomizationConfig {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_TEST_CUSTOMIZATION };
  }

  const raw = input as Record<string, unknown>;
  const mode = TEST_MODES.includes(raw.mode as TestMode)
    ? (raw.mode as TestMode)
    : DEFAULT_TEST_CUSTOMIZATION.mode;
  const wordCount = WORD_COUNT_OPTIONS.includes(raw.wordCount as WordCountOption)
    ? (raw.wordCount as WordCountOption)
    : DEFAULT_TEST_CUSTOMIZATION.wordCount;
  const topic = WORD_TOPICS.includes(raw.topic as WordTopic)
    ? (raw.topic as WordTopic)
    : DEFAULT_TEST_CUSTOMIZATION.topic;
  const wordRange = WORD_RANGE_OPTIONS.includes(raw.wordRange as WordRangeOption)
    ? (raw.wordRange as WordRangeOption)
    : DEFAULT_TEST_CUSTOMIZATION.wordRange;
  const punctuation = typeof raw.punctuation === 'boolean' ? raw.punctuation : false;
  const numbers = typeof raw.numbers === 'boolean' ? raw.numbers : false;
  const customText =
    typeof raw.customText === 'string' ? raw.customText.slice(0, MAX_CUSTOM_TEXT_CHARS) : '';

  return {
    mode,
    wordCount,
    topic,
    wordRange,
    punctuation,
    numbers,
    customText,
  };
}

export function parseStoredTestCustomization(raw: string | null): TestCustomizationConfig {
  if (!raw) {
    return { ...DEFAULT_TEST_CUSTOMIZATION };
  }
  try {
    return sanitizeTestCustomization(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_TEST_CUSTOMIZATION };
  }
}

export function isRankedTestConfig(config: TestCustomizationConfig): boolean {
  return (
    config.mode === 'time' &&
    config.topic === 'common' &&
    config.wordRange === 'all' &&
    !config.punctuation &&
    !config.numbers
  );
}

export function parseCustomTextWords(rawText: string): string[] {
  const normalized = rawText.normalize('NFC').trim();
  if (!normalized) {
    return [];
  }
  return normalized
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .slice(0, MAX_CUSTOM_WORDS);
}

export function sliceWordPoolByRange(pool: readonly string[], range: WordRangeOption): string[] {
  if (range === 'top200') {
    return pool.slice(0, 200);
  }
  if (range === 'top1000') {
    return pool.slice(0, 1000);
  }
  return [...pool];
}

function capitalizeWord(word: string): string {
  if (!word) {
    return word;
  }
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function applyWordModifiers(
  words: readonly string[],
  options: { punctuation: boolean; numbers: boolean; rng?: () => number }
): string[] {
  const { punctuation, numbers, rng = Math.random } = options;
  if (!punctuation && !numbers) {
    return [...words];
  }

  let capitalizeNext = punctuation;

  return words.map((rawWord, index) => {
    if (numbers && index > 0 && rng() < 0.14) {
      const value = Math.floor(rng() * 999) + 1;
      return String(value);
    }

    let word = rawWord;
    if (punctuation) {
      if (capitalizeNext) {
        word = capitalizeWord(word);
        capitalizeNext = false;
      }

      if (index === words.length - 1) {
        word = `${word}.`;
      } else {
        const roll = rng();
        if (roll < 0.16) {
          const mark = TRAILING_PUNCTUATION[Math.floor(rng() * TRAILING_PUNCTUATION.length)] ?? '.';
          word = `${word}${mark}`;
          if (mark === '.' || mark === '?' || mark === '!') {
            capitalizeNext = true;
          }
        }
      }
    }

    return word;
  });
}

export function buildCustomizedWordList(params: {
  config: TestCustomizationConfig;
  baseWords: readonly string[];
  duration: DurationOption;
  rng?: () => number;
}): string[] {
  const { config, baseWords, duration, rng = Math.random } = params;

  if (config.mode === 'custom') {
    return parseCustomTextWords(config.customText);
  }

  if (isRankedTestConfig(config)) {
    return [...baseWords];
  }

  const sourcePool =
    config.topic === 'programming'
      ? [...PROGRAMMING_WORDS]
      : sliceWordPoolByRange(baseWords, config.wordRange);

  if (sourcePool.length === 0) {
    return [];
  }

  const targetCount = config.mode === 'words' ? config.wordCount : Math.max(180, duration * 6);
  const picked: string[] = [];

  for (let i = 0; i < targetCount; i++) {
    const idx = Math.floor(rng() * sourcePool.length);
    const word = sourcePool[idx] ?? sourcePool[0];
    if (word !== undefined) {
      picked.push(word);
    }
  }

  return applyWordModifiers(picked, {
    punctuation: config.punctuation,
    numbers: config.numbers,
    rng,
  });
}

export function formatPracticeModeSummary(
  config: TestCustomizationConfig,
  duration: DurationOption
): string {
  const parts: string[] = [];

  if (config.mode === 'custom') {
    parts.push('Custom text');
  } else if (config.mode === 'words') {
    parts.push(`${config.wordCount} words`);
  } else {
    parts.push(`${duration}s`);
  }

  if (config.mode !== 'custom') {
    if (config.topic === 'programming') {
      parts.push('Programming');
    } else if (config.wordRange === 'top200') {
      parts.push('Top 200');
    } else if (config.wordRange === 'top1000') {
      parts.push('Top 1000');
    }

    if (config.punctuation) {
      parts.push('Punctuation');
    }
    if (config.numbers) {
      parts.push('Numbers');
    }
  }

  return parts.join(' · ');
}
