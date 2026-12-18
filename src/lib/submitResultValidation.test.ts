import { describe, expect, it } from 'vitest';
import {
  computeSubmissionFingerprint,
  evaluateIdempotencyState,
  normalizeTypingText,
  scoreTypingSubmission,
  validateServerSessionSubmission,
  validateSubmitResultPayload,
} from './submitResultValidation';
import type { TypingSession } from './session';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';
const OTHER_UUID = '660e8400-e29b-41d4-a716-446655440000';

const basePayload = () => ({
  sessionId: VALID_UUID,
  testId: VALID_UUID,
  keystrokes: [{ timestamp: 1000, key: 'a', wordIndex: 0, isCorrect: true }],
  wordsTyped: ['a'],
  expectedWords: ['a'],
  duration: 30,
  startTime: 1000,
});

const baseSession = (): TypingSession => ({
  userId: 'user-1',
  startTime: 10_000,
  duration: 30,
  wordList: ['alpha', 'beta', 'gamma'],
  expectedWords: ['alpha', 'beta', 'gamma'],
  theme: 'monkeytype-inspired',
  language: 'en',
});

describe('validateSubmitResultPayload', () => {
  it('accepts valid payload with sessionId or legacy testId', () => {
    expect(validateSubmitResultPayload(basePayload())).toEqual({
      valid: true,
      sessionId: VALID_UUID,
    });

    const withoutSessionId = { ...basePayload() } as Record<string, unknown>;
    delete withoutSessionId.sessionId;
    expect(validateSubmitResultPayload(withoutSessionId)).toEqual({
      valid: true,
      sessionId: VALID_UUID,
    });

    const withoutExpectedWords = { ...basePayload() } as Record<string, unknown>;
    delete withoutExpectedWords.expectedWords;
    expect(validateSubmitResultPayload(withoutExpectedWords)).toEqual({
      valid: true,
      sessionId: VALID_UUID,
    });
  });

  it('rejects missing, malformed, or mismatched sessionId/testId', () => {
    expect(validateSubmitResultPayload({ ...basePayload(), sessionId: '', testId: '' }).valid).toBe(
      false
    );
    expect(
      validateSubmitResultPayload({
        ...basePayload(),
        sessionId: 'not-a-uuid',
        testId: 'not-a-uuid',
      }).valid
    ).toBe(false);
    expect(
      validateSubmitResultPayload({
        ...basePayload(),
        sessionId: VALID_UUID,
        testId: OTHER_UUID,
      }).valid
    ).toBe(false);
  });

  it('rejects unsupported durations', () => {
    expect(validateSubmitResultPayload({ ...basePayload(), duration: 999 }).valid).toBe(false);
    expect(validateSubmitResultPayload({ ...basePayload(), duration: 0 }).valid).toBe(false);
    expect(validateSubmitResultPayload({ ...basePayload(), duration: -30 }).valid).toBe(false);
  });

  it('rejects empty keystrokes when words were typed', () => {
    const result = validateSubmitResultPayload({
      ...basePayload(),
      keystrokes: [],
      wordsTyped: ['hello'],
    });
    expect(result.valid).toBe(false);
  });

  it('allows empty keystrokes when zero words were typed', () => {
    const result = validateSubmitResultPayload({
      ...basePayload(),
      keystrokes: [],
      wordsTyped: [],
    });
    expect(result.valid).toBe(true);
  });

  it('rejects invalid startTime, malformed keystrokes, and oversized arrays', () => {
    expect(validateSubmitResultPayload({ ...basePayload(), startTime: Number.NaN }).valid).toBe(
      false
    );
    expect(validateSubmitResultPayload({ ...basePayload(), keystrokes: 'bad' }).valid).toBe(false);
    expect(validateSubmitResultPayload({ ...basePayload(), wordsTyped: 'bad' }).valid).toBe(false);
    expect(validateSubmitResultPayload({ ...basePayload(), expectedWords: 'bad' }).valid).toBe(
      false
    );
    expect(validateSubmitResultPayload({ ...basePayload(), wordsTyped: [123] }).valid).toBe(false);
    expect(validateSubmitResultPayload({ ...basePayload(), expectedWords: [123] }).valid).toBe(
      false
    );
    expect(validateSubmitResultPayload({ ...basePayload(), keystrokes: [null] }).valid).toBe(false);
    expect(
      validateSubmitResultPayload({
        ...basePayload(),
        keystrokes: [{ timestamp: 'bad', key: 'a', wordIndex: 0, isCorrect: true }],
      }).valid
    ).toBe(false);
    expect(
      validateSubmitResultPayload({
        ...basePayload(),
        wordsTyped: Array(2001).fill('a'),
      }).valid
    ).toBe(false);
  });
});

describe('computeSubmissionFingerprint and evaluateIdempotencyState', () => {
  it('produces identical hashes for identical payloads and differs on mutations', () => {
    const first = computeSubmissionFingerprint('user-1', {
      sessionId: VALID_UUID,
      duration: 30,
      language: 'en',
      wordsTyped: ['alpha'],
      keystrokes: [{ timestamp: 1000, key: 'a', wordIndex: 0, isCorrect: true }],
    });
    const same = computeSubmissionFingerprint('user-1', {
      sessionId: VALID_UUID,
      duration: 30,
      language: 'en',
      wordsTyped: ['alpha'],
      keystrokes: [{ timestamp: 1000, key: 'a', wordIndex: 0, isCorrect: true }],
    });
    const mutated = computeSubmissionFingerprint('user-1', {
      sessionId: VALID_UUID,
      duration: 30,
      language: 'en',
      wordsTyped: ['beta'],
      keystrokes: [{ timestamp: 1000, key: 'a', wordIndex: 0, isCorrect: true }],
    });

    expect(first).toBe(same);
    expect(first).not.toBe(mutated);
  });

  it('proceeds when absent, replays on matching completed record, and conflicts on mismatch', () => {
    expect(evaluateIdempotencyState(null, 'hash-a')).toEqual({ action: 'proceed' });

    const saved = { success: true, data: { wpm: 80 } };
    expect(
      evaluateIdempotencyState(
        { status: 'completed', fingerprint: 'hash-a', response: saved },
        'hash-a'
      )
    ).toEqual({ action: 'replay', response: saved });

    expect(
      evaluateIdempotencyState(
        { status: 'completed', fingerprint: 'hash-a', response: saved },
        'hash-b'
      ).action
    ).toBe('conflict');

    expect(
      evaluateIdempotencyState({ status: 'pending', fingerprint: 'hash-a' }, 'hash-a').action
    ).toBe('conflict');
  });
});

describe('validateServerSessionSubmission', () => {
  it('rejects missing, wrong-owner, duration-mismatched, and forged-word sessions', () => {
    const now = 40_500;
    expect(
      validateServerSessionSubmission({
        session: null,
        userId: 'user-1',
        duration: 30,
        language: 'en',
        wordsTyped: ['alpha'],
        now,
      })
    ).toMatchObject({ valid: false, status: 400 });

    expect(
      validateServerSessionSubmission({
        session: baseSession(),
        userId: 'user-2',
        duration: 30,
        language: 'en',
        wordsTyped: ['alpha'],
        now,
      })
    ).toMatchObject({ valid: false, status: 403 });

    expect(
      validateServerSessionSubmission({
        session: baseSession(),
        userId: 'user-1',
        duration: 60,
        language: 'en',
        wordsTyped: ['alpha'],
        now: 70_500,
      })
    ).toMatchObject({ valid: false, status: 400 });

    expect(
      validateServerSessionSubmission({
        session: baseSession(),
        userId: 'user-1',
        duration: 30,
        language: 'vi',
        wordsTyped: ['alpha'],
        now,
      })
    ).toMatchObject({ valid: false, status: 400 });

    expect(
      validateServerSessionSubmission({
        session: { ...baseSession(), wordList: [], expectedWords: [] },
        userId: 'user-1',
        duration: 30,
        language: 'en',
        wordsTyped: ['alpha'],
        now,
      })
    ).toMatchObject({ valid: false, status: 400 });

    expect(
      validateServerSessionSubmission({
        session: baseSession(),
        userId: 'user-1',
        duration: 30,
        language: 'en',
        wordsTyped: ['alpha', 'beta', 'gamma', 'extra'],
        now,
      })
    ).toMatchObject({ valid: false, status: 400 });

    expect(
      validateServerSessionSubmission({
        session: baseSession(),
        userId: 'user-1',
        duration: 30,
        language: 'en',
        wordsTyped: ['alpha'],
        expectedWords: ['alpha', 'beta', 'gamma', 'extra'],
        now,
      })
    ).toMatchObject({ valid: false, status: 400 });

    expect(
      validateServerSessionSubmission({
        session: baseSession(),
        userId: 'user-1',
        duration: 30,
        language: 'en',
        wordsTyped: ['forged'],
        expectedWords: ['forged', 'beta'],
        now,
      })
    ).toMatchObject({ valid: false, status: 400 });
  });

  it('enforces server elapsed time lower and upper bounds', () => {
    expect(
      validateServerSessionSubmission({
        session: baseSession(),
        userId: 'user-1',
        duration: 30,
        language: 'en',
        wordsTyped: ['alpha'],
        now: 20_000,
      })
    ).toMatchObject({ valid: false, status: 400 });

    expect(
      validateServerSessionSubmission({
        session: baseSession(),
        userId: 'user-1',
        duration: 30,
        language: 'en',
        wordsTyped: ['alpha'],
        now: 10_000 + 700_000,
      })
    ).toMatchObject({ valid: false, status: 400 });

    const valid = validateServerSessionSubmission({
      session: baseSession(),
      userId: 'user-1',
      duration: 30,
      language: 'en',
      wordsTyped: ['alpha'],
      expectedWords: ['alpha', 'beta', 'gamma'],
      now: 40_000,
    });
    expect(valid).toEqual({ valid: true, expectedWords: ['alpha', 'beta', 'gamma'] });
  });
});

describe('scoreTypingSubmission', () => {
  it('computes net WPM and accuracy from server expectedWords', () => {
    const score = scoreTypingSubmission(['hello', 'worlx'], ['hello', 'world'], 30);
    expect(score.correctChars).toBe(10);
    expect(score.incorrectChars).toBe(2);
    expect(score.wpm).toBe(4);
    expect(score.accuracy).toBe(83);
  });

  it('normalizes NFD and NFC Vietnamese words identically in scoring, validation, and fingerprints', () => {
    const nfcWords = ['tiếng', 'được', 'thế'];
    const nfdWords = nfcWords.map((word) => word.normalize('NFD'));

    expect(nfdWords[0]).not.toBe(nfcWords[0]);
    expect(normalizeTypingText(nfdWords[0] ?? '')).toBe(nfcWords[0]);

    const score = scoreTypingSubmission(nfdWords, nfcWords, 30);
    expect(score.correctChars).toBe('tiếng'.length + 1 + 'được'.length + 1 + 'thế'.length + 1);
    expect(score.incorrectChars).toBe(0);
    expect(score.accuracy).toBe(100);

    const session = {
      ...baseSession(),
      language: 'vi',
      wordList: nfcWords,
      expectedWords: nfcWords,
    };
    const validated = validateServerSessionSubmission({
      session,
      userId: 'user-1',
      duration: 30,
      language: 'vi',
      wordsTyped: nfdWords,
      expectedWords: nfdWords,
      now: 40_000,
    });
    expect(validated).toEqual({ valid: true, expectedWords: nfcWords });

    const fpNfc = computeSubmissionFingerprint('user-1', {
      sessionId: VALID_UUID,
      duration: 30,
      language: 'vi',
      wordsTyped: nfcWords,
      keystrokes: [{ timestamp: 1000, key: 'ế', wordIndex: 0, isCorrect: true }],
    });
    const fpNfd = computeSubmissionFingerprint('user-1', {
      sessionId: VALID_UUID,
      duration: 30,
      language: 'vi',
      wordsTyped: nfdWords,
      keystrokes: [{ timestamp: 1000, key: 'ế', wordIndex: 0, isCorrect: true }],
    });
    expect(fpNfd).toBe(fpNfc);
  });
});
