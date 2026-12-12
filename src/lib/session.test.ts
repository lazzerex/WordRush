import { describe, expect, it } from 'vitest';
import {
  canTrackGuestForIp,
  createTypingSession,
  deleteTypingSession,
  getTypingSession,
  parseRedisJson,
  type UserStreak,
} from './session';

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

describe('canTrackGuestForIp', () => {
  it('allows new guests below the per-IP cap and existing guests at the cap', () => {
    expect(canTrackGuestForIp(['g1', 'g2'], 'g3', 5)).toBe(true);
    expect(canTrackGuestForIp(['g1', 'g2', 'g3', 'g4', 'g5'], 'g3', 5)).toBe(true);
  });

  it('blocks additional distinct guests once the per-IP cap is reached', () => {
    expect(canTrackGuestForIp(['g1', 'g2', 'g3', 'g4', 'g5'], 'g6', 5)).toBe(false);
  });
});

describe('in-memory typing session fallback', () => {
  it('stores, retrieves, and deletes typing sessions when Redis is unconfigured', async () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    const session = {
      userId: 'u1',
      startTime: 10_000,
      duration: 30,
      wordList: ['alpha', 'beta'],
      expectedWords: ['alpha', 'beta'],
      theme: 'amber',
      language: 'en',
    };

    expect(await createTypingSession(id, session, 60)).toBe(true);
    expect(await getTypingSession(id)).toEqual(session);
    expect(await deleteTypingSession(id)).toBe(true);
    expect(await getTypingSession(id)).toBeNull();
  });
});
