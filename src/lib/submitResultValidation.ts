import { createHash } from 'node:crypto';
import { DURATION_OPTIONS } from '@/constants/testConfig';
import type { TypingSession } from '@/lib/session';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_KEYSTROKES = 20000;
const MAX_WORDS_TYPED = 2000;
const MAX_EXPECTED_WORDS = 5000;
export const MIN_SERVER_ELAPSED_GRACE_MS = 3000;
export const MAX_SESSION_IDLE_SECONDS = 600;

export function normalizeTypingText(value: string): string {
  return value.normalize('NFC');
}

export interface SubmitResultKeystroke {
  timestamp: number;
  key: string;
  wordIndex: number;
  isCorrect: boolean;
}

export interface IdempotencyRecord {
  status: 'pending' | 'completed';
  fingerprint: string;
  response?: Record<string, unknown>;
}

function isValidKeystroke(entry: unknown): entry is SubmitResultKeystroke {
  if (!entry || typeof entry !== 'object') {
    return false;
  }
  const k = entry as Record<string, unknown>;
  return (
    typeof k.timestamp === 'number' &&
    Number.isFinite(k.timestamp) &&
    typeof k.key === 'string' &&
    k.key.length > 0 &&
    k.key.length <= 32 &&
    typeof k.wordIndex === 'number' &&
    Number.isInteger(k.wordIndex) &&
    k.wordIndex >= 0 &&
    typeof k.isCorrect === 'boolean'
  );
}

export function validateSubmitResultPayload(
  body: Record<string, unknown>
): { valid: true; sessionId: string } | { valid: false; error: string } {
  const { sessionId, testId, keystrokes, wordsTyped, expectedWords, duration, startTime } = body;

  const resolvedId = sessionId ?? testId;
  if (!resolvedId || typeof resolvedId !== 'string') {
    return { valid: false, error: 'Missing test ID' };
  }

  if (typeof sessionId === 'string' && typeof testId === 'string' && sessionId !== testId) {
    return { valid: false, error: 'Mismatched session and test ID' };
  }

  if (!UUID_V4_REGEX.test(resolvedId)) {
    return { valid: false, error: 'Invalid test ID format' };
  }

  if (!Array.isArray(keystrokes)) {
    return { valid: false, error: 'Invalid keystroke data' };
  }

  if (!Array.isArray(wordsTyped)) {
    return { valid: false, error: 'Invalid word data' };
  }

  if (expectedWords !== undefined && !Array.isArray(expectedWords)) {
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
    (Array.isArray(expectedWords) && expectedWords.length > MAX_EXPECTED_WORDS)
  ) {
    return { valid: false, error: 'Payload exceeds maximum allowed size' };
  }

  if (wordsTyped.length > 0 && keystrokes.length === 0) {
    return { valid: false, error: 'Missing keystroke data' };
  }

  if (!wordsTyped.every((word) => typeof word === 'string')) {
    return { valid: false, error: 'Invalid word data' };
  }

  if (Array.isArray(expectedWords) && !expectedWords.every((word) => typeof word === 'string')) {
    return { valid: false, error: 'Invalid word data' };
  }

  if (!keystrokes.every(isValidKeystroke)) {
    return { valid: false, error: 'Invalid keystroke data' };
  }

  return { valid: true, sessionId: resolvedId };
}

export function computeSubmissionFingerprint(
  userId: string,
  payload: {
    sessionId: string;
    duration: number;
    language: string;
    wordsTyped: string[];
    keystrokes: SubmitResultKeystroke[];
  }
): string {
  const canonical = JSON.stringify({
    userId,
    sessionId: payload.sessionId,
    duration: payload.duration,
    language: payload.language,
    wordsTyped: payload.wordsTyped.map(normalizeTypingText),
    keystrokes: payload.keystrokes.map((k) => [k.timestamp, k.key, k.wordIndex, k.isCorrect]),
  });

  return createHash('sha256').update(canonical).digest('hex');
}

export function evaluateIdempotencyState(
  existing: IdempotencyRecord | null,
  fingerprint: string
):
  | { action: 'proceed' }
  | { action: 'replay'; response: Record<string, unknown> }
  | { action: 'conflict'; error: string } {
  if (!existing) {
    return { action: 'proceed' };
  }

  if (
    existing.status === 'completed' &&
    existing.fingerprint === fingerprint &&
    existing.response
  ) {
    return { action: 'replay', response: existing.response };
  }

  if (existing.fingerprint !== fingerprint) {
    return {
      action: 'conflict',
      error: 'Idempotency conflict: session ID reused with different payload',
    };
  }

  return {
    action: 'conflict',
    error: 'Submission is already being processed for this session',
  };
}

export function validateServerSessionSubmission(params: {
  session: TypingSession | null;
  userId: string;
  duration: number;
  language: string;
  wordsTyped: string[];
  expectedWords?: string[];
  now: number;
}): { valid: true; expectedWords: string[] } | { valid: false; status: number; error: string } {
  const { session, userId, duration, language, wordsTyped, expectedWords, now } = params;

  if (!session) {
    return { valid: false, status: 400, error: 'Typing session expired or not found' };
  }

  if (session.userId !== userId) {
    return { valid: false, status: 403, error: 'Session does not belong to current user' };
  }

  if (session.duration !== duration) {
    return { valid: false, status: 400, error: 'Session duration mismatch' };
  }

  if (session.language && session.language !== language) {
    return { valid: false, status: 400, error: 'Session language mismatch' };
  }

  const authoritativeWords = (
    session.expectedWords.length > 0 ? session.expectedWords : session.wordList
  ).map(normalizeTypingText);
  if (authoritativeWords.length === 0) {
    return { valid: false, status: 400, error: 'Typing session has no expected words' };
  }

  if (wordsTyped.length > authoritativeWords.length) {
    return { valid: false, status: 400, error: 'Submitted words exceed session word list' };
  }

  if (Array.isArray(expectedWords) && expectedWords.length > 0) {
    if (expectedWords.length > authoritativeWords.length) {
      return { valid: false, status: 400, error: 'Submitted words do not match server session' };
    }
    for (let i = 0; i < expectedWords.length; i++) {
      if (normalizeTypingText(expectedWords[i] ?? '') !== authoritativeWords[i]) {
        return { valid: false, status: 400, error: 'Submitted words do not match server session' };
      }
    }
  }

  const serverElapsedMs = now - session.startTime;
  const expectedDurationMs = duration * 1000;
  if (serverElapsedMs < expectedDurationMs - MIN_SERVER_ELAPSED_GRACE_MS) {
    return { valid: false, status: 400, error: 'Test completed too quickly' };
  }

  const maxAllowedAgeMs = (duration + MAX_SESSION_IDLE_SECONDS) * 1000;
  if (serverElapsedMs > maxAllowedAgeMs) {
    return { valid: false, status: 400, error: 'Typing session expired' };
  }

  return { valid: true, expectedWords: authoritativeWords };
}

export function scoreTypingSubmission(
  wordsTyped: string[],
  expectedWords: string[],
  duration: number
): {
  wpm: number;
  accuracy: number;
  correctChars: number;
  incorrectChars: number;
  totalWords: number;
} {
  let correctChars = 0;
  let incorrectChars = 0;
  let totalWords = 0;

  for (let i = 0; i < Math.min(wordsTyped.length, expectedWords.length); i++) {
    const typed = normalizeTypingText(wordsTyped[i] || '');
    const expected = normalizeTypingText(expectedWords[i] || '');
    totalWords++;

    if (typed === expected) {
      correctChars += expected.length + 1;
    } else {
      const minLength = Math.min(typed.length, expected.length);
      let matchingChars = 0;

      for (let j = 0; j < minLength; j++) {
        if (typed[j] === expected[j]) {
          matchingChars++;
        }
      }

      correctChars += matchingChars;
      incorrectChars += Math.abs(typed.length - expected.length) + (minLength - matchingChars) + 1;
    }
  }

  const timeInMinutes = duration / 60;
  const wpm = timeInMinutes > 0 ? Math.round(correctChars / 5 / timeInMinutes) : 0;
  const totalChars = correctChars + incorrectChars;
  const accuracy = totalChars > 0 ? Math.round((correctChars / totalChars) * 100) : 100;

  return { wpm, accuracy, correctChars, incorrectChars, totalWords };
}
