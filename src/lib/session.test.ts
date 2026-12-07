import { describe, expect, it } from 'vitest';
import { parseRedisJson, type UserStreak } from './session';

describe('parseRedisJson', () => {
  const sample: UserStreak = {
    currentStreak: 4,
    longestStreak: 9,
    lastActivityDate: '2026-12-06',
  };

  it('returns null for null and undefined', () => {
    expect(parseRedisJson<UserStreak>(null)).toBeNull();
    expect(parseRedisJson<UserStreak>(undefined)).toBeNull();
  });

  it('returns already-deserialized objects without throwing', () => {
    expect(parseRedisJson<UserStreak>(sample)).toEqual(sample);
  });

  it('parses serialized JSON strings', () => {
    expect(parseRedisJson<UserStreak>(JSON.stringify(sample))).toEqual(sample);
  });
});
