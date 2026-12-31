import { randomInt } from 'node:crypto';
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';
import { LRUCache } from 'lru-cache';
import { unstable_cache } from 'next/cache';
import type { DurationOption, InitialTypingSession } from '@/components/TypingTest/types';
import { logger } from '@/lib/logger';
import { createTypingSession } from '@/lib/session';
import { MAX_SESSION_IDLE_SECONDS } from '@/lib/submitResultValidation';
import { generateRuntimeUuid } from '@/lib/uuid';

const WORD_POOL_CACHE_TTL_MS = 5 * 60 * 1000;
const wordPoolCache = new LRUCache<string, string[]>({
  max: 16,
  ttl: WORD_POOL_CACHE_TTL_MS,
});

export function clearWordPoolCache(): void {
  wordPoolCache.clear();
}

const fetchCachedWordPool = unstable_cache(
  async (language: string): Promise<string[]> => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      throw new Error('Supabase credentials unavailable');
    }

    const supabase = createSupabaseClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase
      .from('word_pool')
      .select('word')
      .eq('language', language)
      .order('word', { ascending: true });

    if (error) {
      logger.error('[typing-session] Error fetching cached word pool:', error);
      throw error;
    }

    const words = (data ?? [])
      .map((entry: { word?: unknown }) => (typeof entry.word === 'string' ? entry.word : ''))
      .filter((word): word is string => word.trim().length > 0);

    if (words.length === 0) {
      throw new Error('Word pool is empty');
    }

    return words;
  },
  ['word-pool'],
  { revalidate: 3600, tags: ['word-pool'] }
);

export async function getCachedWordPool(language: string): Promise<string[] | null> {
  const cached = wordPoolCache.get(language);
  if (cached) {
    return cached;
  }

  try {
    const pool = await fetchCachedWordPool(language);
    if (pool.length > 0) {
      wordPoolCache.set(language, pool);
      return pool;
    }
    return null;
  } catch {
    return null;
  }
}

export function getSessionWordCount(duration: number): number {
  return Math.max(180, duration * 6);
}

export type IssueTypingSessionResult =
  | { ok: true; session: InitialTypingSession }
  | { ok: false; status: 500 | 503; error: string };

export async function issueTypingSession(params: {
  supabase?: SupabaseClient;
  userId: string | null;
  duration: DurationOption;
  language: string;
  theme: string;
  prefetchedPool?: string[];
}): Promise<IssueTypingSessionResult> {
  const { supabase, userId, duration, language, theme, prefetchedPool } = params;

  let pool =
    prefetchedPool && prefetchedPool.length > 0 ? prefetchedPool : wordPoolCache.get(language);
  if (prefetchedPool && prefetchedPool.length > 0) {
    wordPoolCache.set(language, prefetchedPool);
  }
  if (!pool) {
    if (!supabase) {
      return { ok: false, status: 500, error: 'Failed to load word pool' };
    }
    const { data, error } = await supabase
      .from('word_pool')
      .select('word')
      .eq('language', language)
      .order('word', { ascending: true });

    if (error) {
      logger.error('[typing-session] Error fetching word pool:', error);
      return { ok: false, status: 500, error: 'Failed to load word pool' };
    }

    pool = (data ?? [])
      .map((entry: { word?: unknown }) => (typeof entry.word === 'string' ? entry.word : ''))
      .filter((word): word is string => word.trim().length > 0);

    if (pool.length === 0) {
      return { ok: false, status: 503, error: 'Word pool is empty' };
    }

    wordPoolCache.set(language, pool);
  }

  const wordCount = getSessionWordCount(duration);
  const wordList: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    const picked = pool[randomInt(0, pool.length)];
    if (picked !== undefined) {
      wordList.push(picked);
    }
  }

  const sessionId = generateRuntimeUuid();
  const serverStartTime = Date.now();

  if (userId) {
    const ttlSeconds = duration + MAX_SESSION_IDLE_SECONDS;
    const saved = await createTypingSession(
      sessionId,
      {
        userId,
        startTime: serverStartTime,
        duration,
        wordList,
        expectedWords: wordList,
        theme,
        language,
      },
      ttlSeconds
    );

    if (!saved) {
      return { ok: false, status: 503, error: 'Unable to initialize typing session' };
    }
  }

  return {
    ok: true,
    session: {
      sessionId,
      wordList,
      duration,
      language,
      serverStartTime,
    },
  };
}
