import { randomInt } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LRUCache } from 'lru-cache';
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

export function getSessionWordCount(duration: number): number {
  return Math.max(180, duration * 6);
}

export type IssueTypingSessionResult =
  | { ok: true; session: InitialTypingSession }
  | { ok: false; status: 500 | 503; error: string };

export async function issueTypingSession(params: {
  supabase: SupabaseClient;
  userId: string | null;
  duration: DurationOption;
  language: string;
  theme: string;
}): Promise<IssueTypingSessionResult> {
  const { supabase, userId, duration, language, theme } = params;

  let pool = wordPoolCache.get(language);
  if (!pool) {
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
