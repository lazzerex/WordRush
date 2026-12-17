import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { TypingSession } from '@/lib/session';

const mockGetUser = vi.fn();
const mockRpcSingle = vi.fn();
const mockRpc = vi.fn();
const mockProfileSingle = vi.fn();
const mockGetTypingSession = vi.fn();
const mockDeleteTypingSession = vi.fn();
const mockUpdateUserStreak = vi.fn();
const mockAddToLeaderboardCache = vi.fn();

const { redisStore, mockRedis } = vi.hoisted(() => {
  const store = new Map<string, string>();
  return {
    redisStore: store,
    mockRedis: {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      set: vi.fn(async (key: string, value: string, opts?: { nx?: boolean }) => {
        if (opts?.nx && store.has(key)) {
          return null;
        }
        store.set(key, value);
        return 'OK';
      }),
      del: vi.fn(async (key: string) => {
        store.delete(key);
        return 1;
      }),
    },
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: () => ({
      select: () => ({
        eq: () => ({
          single: mockProfileSingle,
        }),
      }),
    }),
  })),
}));

vi.mock('@/lib/redis', () => ({
  isRedisConfigured: () => true,
  redis: mockRedis,
}));

vi.mock('@/lib/session', async () => {
  const actual = await vi.importActual<typeof import('@/lib/session')>('@/lib/session');
  return {
    ...actual,
    getTypingSession: (...args: unknown[]) => mockGetTypingSession(...args),
    deleteTypingSession: (...args: unknown[]) => mockDeleteTypingSession(...args),
    updateUserStreak: (...args: unknown[]) => mockUpdateUserStreak(...args),
  };
});

vi.mock('@/services/leaderboardCacheService', () => ({
  addToLeaderboardCache: (...args: unknown[]) => mockAddToLeaderboardCache(...args),
}));

vi.mock('@/lib/ratelimit', () => ({
  testSubmissionLimiter: null,
  getRateLimitIdentifier: () => 'user:user-1',
  checkRateLimit: vi.fn(async () => ({ success: true, limit: 20, remaining: 19, reset: 0 })),
}));

import { POST } from './route';

const SESSION_ID = '550e8400-e29b-41d4-a716-446655440000';

function buildKeystrokes(startTime: number, words: string[]) {
  const events: Array<{ timestamp: number; key: string; wordIndex: number; isCorrect: boolean }> =
    [];
  let t = startTime + 100;
  words.forEach((word, wordIndex) => {
    for (const ch of word) {
      events.push({ timestamp: t, key: ch, wordIndex, isCorrect: true });
      t += 120 + ((wordIndex * 17) % 45);
    }
    events.push({ timestamp: t, key: ' ', wordIndex, isCorrect: true });
    t += 150;
  });
  return events;
}

function makeRequest(body: unknown) {
  return new NextRequest('http://localhost:3000/api/submit-result', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost:3000',
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/submit-result', () => {
  const expectedWords = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'];
  let activeSession: TypingSession;

  beforeEach(() => {
    vi.clearAllMocks();
    redisStore.clear();
    const serverStart = Date.now() - 16_000;
    activeSession = {
      userId: 'user-1',
      startTime: serverStart,
      duration: 15,
      wordList: expectedWords,
      expectedWords,
      theme: 'monkeytype-inspired',
      language: 'en',
    };

    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockGetTypingSession.mockImplementation(async (id: string) =>
      id === SESSION_ID ? activeSession : null
    );
    mockDeleteTypingSession.mockResolvedValue(true);
    mockUpdateUserStreak.mockResolvedValue({
      currentStreak: 2,
      longestStreak: 5,
      lastActivityDate: '2026-12-12',
    });
    mockAddToLeaderboardCache.mockResolvedValue(undefined);
    mockProfileSingle.mockResolvedValue({
      data: { coins: 120, username: 'tester' },
      error: null,
    });
    mockRpcSingle.mockResolvedValue({
      data: {
        id: 'result-1',
        user_id: 'user-1',
        wpm: 20,
        accuracy: 100,
        correct_chars: 25,
        incorrect_chars: 0,
        duration: 15,
        theme: 'monkeytype-inspired',
        created_at: '2026-12-12T10:00:00.000Z',
        language: 'en',
      },
      error: null,
    });
    mockRpc.mockImplementation((fnName: string) => {
      if (fnName === 'insert_validated_typing_result') {
        return { single: mockRpcSingle };
      }
      return Promise.resolve({ error: null });
    });
  });

  it('rejects empty keystrokes when words are typed', async () => {
    const res = await POST(
      makeRequest({
        sessionId: SESSION_ID,
        keystrokes: [],
        wordsTyped: ['alpha'],
        expectedWords,
        duration: 15,
        startTime: activeSession.startTime,
      })
    );
    expect(res.status).toBe(400);
  });

  it('rejects invalid duration', async () => {
    const res = await POST(
      makeRequest({
        sessionId: SESSION_ID,
        keystrokes: buildKeystrokes(activeSession.startTime, ['alpha']),
        wordsTyped: ['alpha'],
        expectedWords,
        duration: 45,
        startTime: activeSession.startTime,
      })
    );
    expect(res.status).toBe(400);
  });

  it('rejects forged expectedWords that do not match the server session', async () => {
    const wordsTyped = ['forged', 'words'];
    const res = await POST(
      makeRequest({
        sessionId: SESSION_ID,
        keystrokes: buildKeystrokes(activeSession.startTime, wordsTyped),
        wordsTyped,
        expectedWords: ['forged', 'words'],
        duration: 15,
        startTime: activeSession.startTime,
      })
    );
    expect(res.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('rejects expired or missing sessions', async () => {
    mockGetTypingSession.mockResolvedValue(null);
    const wordsTyped = ['alpha', 'beta'];
    const res = await POST(
      makeRequest({
        sessionId: SESSION_ID,
        keystrokes: buildKeystrokes(activeSession.startTime, wordsTyped),
        wordsTyped,
        expectedWords,
        duration: 15,
        startTime: activeSession.startTime,
      })
    );
    expect(res.status).toBe(400);
  });

  it('rejects submissions arriving before server elapsed duration', async () => {
    activeSession.startTime = Date.now() - 2_000;
    const wordsTyped = ['alpha', 'beta'];
    const res = await POST(
      makeRequest({
        sessionId: SESSION_ID,
        keystrokes: buildKeystrokes(activeSession.startTime, wordsTyped),
        wordsTyped,
        expectedWords,
        duration: 15,
        startTime: activeSession.startTime,
      })
    );
    expect(res.status).toBe(400);
  });

  it('scores valid runs, replays matching retries, and rejects mismatched payload reuse with 409', async () => {
    const wordsTyped = ['alpha', 'beta', 'gamma'];
    const payload = {
      sessionId: SESSION_ID,
      keystrokes: buildKeystrokes(activeSession.startTime, wordsTyped),
      wordsTyped,
      expectedWords,
      duration: 15,
      startTime: activeSession.startTime,
      theme: 'monkeytype-inspired',
      language: 'en',
    };

    const firstRes = await POST(makeRequest(payload));
    expect(firstRes.status).toBe(200);
    const firstJson = await firstRes.json();
    expect(firstJson.success).toBe(true);
    expect(firstJson.data.sessionId).toBe(SESSION_ID);
    expect(firstJson.data.accuracy).toBe(100);
    expect(mockDeleteTypingSession).toHaveBeenCalledWith(SESSION_ID);
    expect(mockProfileSingle).toHaveBeenCalledTimes(1);

    mockGetTypingSession.mockResolvedValue(null);

    const replayRes = await POST(makeRequest(payload));
    expect(replayRes.status).toBe(200);
    const replayJson = await replayRes.json();
    expect(replayJson).toEqual(firstJson);

    const conflictRes = await POST(
      makeRequest({
        ...payload,
        wordsTyped: ['alpha', 'beta'],
      })
    );
    expect(conflictRes.status).toBe(409);
  });

  it('releases idempotency lock on DB failure so a retry can succeed', async () => {
    const wordsTyped = ['alpha', 'beta'];
    const payload = {
      sessionId: SESSION_ID,
      keystrokes: buildKeystrokes(activeSession.startTime, wordsTyped),
      wordsTyped,
      expectedWords,
      duration: 15,
      startTime: activeSession.startTime,
    };

    mockRpcSingle.mockResolvedValueOnce({ data: null, error: { message: 'db down' } });
    const failedRes = await POST(makeRequest(payload));
    expect(failedRes.status).toBe(500);
    expect(redisStore.has(`test:user-1:${SESSION_ID}`)).toBe(false);

    const retryRes = await POST(makeRequest(payload));
    expect(retryRes.status).toBe(200);
  });

  it('rejects submissions whose keystroke span exceeds duration even with a forged startTime', async () => {
    activeSession.startTime = Date.now() - 45_000;
    const wordsTyped = ['alpha', 'beta'];
    const keystrokes = [
      { timestamp: activeSession.startTime + 100, key: 'a', wordIndex: 0, isCorrect: true },
      { timestamp: activeSession.startTime + 40_000, key: ' ', wordIndex: 0, isCorrect: true },
    ];
    const res = await POST(
      makeRequest({
        sessionId: SESSION_ID,
        keystrokes,
        wordsTyped,
        expectedWords,
        duration: 15,
        startTime: activeSession.startTime + 35_000,
      })
    );
    expect(res.status).toBe(400);
  });
});
