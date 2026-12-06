import { DURATION_OPTIONS } from '@/constants/testConfig';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_KEYSTROKES = 20000;
const MAX_WORDS_TYPED = 2000;
const MAX_EXPECTED_WORDS = 5000;

export function validateSubmitResultPayload(body: Record<string, unknown>): {
  valid: boolean;
  error?: string;
} {
  const { testId, keystrokes, wordsTyped, expectedWords, duration, startTime } = body;

  if (!testId || typeof testId !== 'string') {
    return { valid: false, error: 'Missing test ID' };
  }

  if (!UUID_V4_REGEX.test(testId)) {
    return { valid: false, error: 'Invalid test ID format' };
  }

  if (!Array.isArray(keystrokes)) {
    return { valid: false, error: 'Invalid keystroke data' };
  }

  if (!Array.isArray(wordsTyped) || !Array.isArray(expectedWords)) {
    return { valid: false, error: 'Invalid word data' };
  }

  if (
    typeof duration !== 'number' ||
    !DURATION_OPTIONS.includes(duration as (typeof DURATION_OPTIONS)[number])
  ) {
    return { valid: false, error: 'Invalid duration. Must be 15, 30, 60, or 120' };
  }

  if (typeof startTime !== 'number' || !Number.isFinite(startTime) || startTime <= 0) {
    return { valid: false, error: 'Missing required fields' };
  }

  if (
    keystrokes.length > MAX_KEYSTROKES ||
    wordsTyped.length > MAX_WORDS_TYPED ||
    expectedWords.length > MAX_EXPECTED_WORDS
  ) {
    return { valid: false, error: 'Payload exceeds maximum allowed size' };
  }

  if (wordsTyped.length > 0 && keystrokes.length === 0) {
    return { valid: false, error: 'Missing keystroke data' };
  }

  return { valid: true };
}
