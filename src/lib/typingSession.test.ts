import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCreateTypingSession = vi.fn();

vi.mock('@/lib/session', () => ({
  createTypingSession: (...args: unknown[]) => mockCreateTypingSession(...args),
}));

import {
  clearWordPoolCache,
  getCachedWordPool,
  getSessionWordCount,
  issueTypingSession,
} from './typingSession';

function createMockSupabase(orderResult: { data: unknown[] | null; error: unknown }) {
  const order = vi.fn(async () => orderResult);
  const supabase = {
    from: () => ({
      select: () => ({
        eq: () => ({
          order,
        }),
      }),
    }),
  } as unknown as SupabaseClient;
  return { supabase, order };
}

describe('typingSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearWordPoolCache();
    mockCreateTypingSession.mockResolvedValue(true);
  });

  it('computes word count with a 180-word floor', () => {
    expect(getSessionWordCount(15)).toBe(180);
    expect(getSessionWordCount(30)).toBe(180);
    expect(getSessionWordCount(60)).toBe(360);
    expect(getSessionWordCount(120)).toBe(720);
  });

  it('returns 500 on word pool query error and 503 on empty pool', async () => {
    const failing = createMockSupabase({ data: null, error: { message: 'db down' } });
    const errRes = await issueTypingSession({
      supabase: failing.supabase,
      userId: null,
      duration: 30,
      language: 'en',
      theme: 'default',
    });
    expect(errRes).toEqual({ ok: false, status: 500, error: 'Failed to load word pool' });

    const empty = createMockSupabase({ data: [], error: null });
    const emptyRes = await issueTypingSession({
      supabase: empty.supabase,
      userId: null,
      duration: 30,
      language: 'en',
      theme: 'default',
    });
    expect(emptyRes).toEqual({ ok: false, status: 503, error: 'Word pool is empty' });
  });

  it('returns 503 when persisting an authenticated session fails', async () => {
    mockCreateTypingSession.mockResolvedValue(false);
    const { supabase } = createMockSupabase({
      data: [{ word: 'alpha' }, { word: 'beta' }],
      error: null,
    });

    const res = await issueTypingSession({
      supabase,
      userId: 'user-1',
      duration: 30,
      language: 'en',
      theme: 'default',
    });
    expect(res).toEqual({ ok: false, status: 503, error: 'Unable to initialize typing session' });
  });

  it('caches word pool per language and skips session persistence for guests', async () => {
    const { supabase, order } = createMockSupabase({
      data: [{ word: 'xin' }, { word: 'chao' }, { word: '   ' }],
      error: null,
    });

    const first = await issueTypingSession({
      supabase,
      userId: null,
      duration: 15,
      language: 'vi',
      theme: 'default',
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.session.wordList).toHaveLength(180);
      expect(first.session.language).toBe('vi');
    }
    expect(order).toHaveBeenCalledTimes(1);
    expect(mockCreateTypingSession).not.toHaveBeenCalled();

    const second = await issueTypingSession({
      supabase,
      userId: 'user-1',
      duration: 30,
      language: 'vi',
      theme: 'default',
    });
    expect(second.ok).toBe(true);
    expect(order).toHaveBeenCalledTimes(1);
    expect(mockCreateTypingSession).toHaveBeenCalledTimes(1);
  });

  it('uses prefetchedPool without querying Supabase and serves warm cache from getCachedWordPool', async () => {
    const { supabase, order } = createMockSupabase({
      data: [{ word: 'unused' }],
      error: null,
    });

    const res = await issueTypingSession({
      supabase,
      userId: null,
      duration: 30,
      language: 'en',
      theme: 'default',
      prefetchedPool: ['alpha', 'bravo'],
    });
    expect(res.ok).toBe(true);
    expect(order).not.toHaveBeenCalled();

    const cached = await getCachedWordPool('en');
    expect(cached).toEqual(['alpha', 'bravo']);
  });

  it('returns 500 when cold cache has no Supabase client and returns null when cached fetch fails outside Next', async () => {
    const res = await issueTypingSession({
      userId: null,
      duration: 30,
      language: 'en',
      theme: 'default',
    });
    expect(res).toEqual({ ok: false, status: 500, error: 'Failed to load word pool' });

    const cached = await getCachedWordPool('en');
    expect(cached).toBeNull();
  });
});
