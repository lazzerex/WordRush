import { describe, expect, it } from 'vitest';
import { validateSubmitResultPayload } from './submitResultValidation';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

const basePayload = () => ({
  testId: VALID_UUID,
  keystrokes: [{ timestamp: 1000, key: 'a', wordIndex: 0, isCorrect: true }],
  wordsTyped: ['a'],
  expectedWords: ['a'],
  duration: 30,
  startTime: 1000,
});

describe('validateSubmitResultPayload', () => {
  it('accepts valid payload', () => {
    expect(validateSubmitResultPayload(basePayload())).toEqual({ valid: true });
  });

  it('rejects missing or malformed testId', () => {
    expect(validateSubmitResultPayload({ ...basePayload(), testId: '' }).valid).toBe(false);
    expect(validateSubmitResultPayload({ ...basePayload(), testId: 'not-a-uuid' }).valid).toBe(
      false
    );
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

  it('rejects invalid startTime and oversized arrays', () => {
    expect(validateSubmitResultPayload({ ...basePayload(), startTime: Number.NaN }).valid).toBe(
      false
    );
    expect(
      validateSubmitResultPayload({
        ...basePayload(),
        wordsTyped: Array(2001).fill('a'),
      }).valid
    ).toBe(false);
  });
});
