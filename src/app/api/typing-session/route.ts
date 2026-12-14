import { randomInt } from 'node:crypto';
import { LRUCache } from 'lru-cache';
import { NextRequest, NextResponse } from 'next/server';
import { DURATION_OPTIONS } from '@/constants/testConfig';
import { verifyOrigin } from '@/lib/apiHandler';
import { logger } from '@/lib/logger';
import {
  checkRateLimit,
  createRateLimitResponse,
  generalLimiter,
  getRateLimitIdentifier,
} from '@/lib/ratelimit';
import { createTypingSession } from '@/lib/session';
import { MAX_SESSION_IDLE_SECONDS } from '@/lib/submitResultValidation';
import { createClient } from '@/lib/supabase/server';
import { generateRuntimeUuid } from '@/lib/uuid';

const LANGUAGE_REGEX = /^[a-z]{2,8}$/i;
const WORD_POOL_CACHE_TTL_MS = 5 * 60 * 1000;
const wordPoolCache = new LRUCache<string, string[]>({
  max: 16,
  ttl: WORD_POOL_CACHE_TTL_MS,
});

function getSessionWordCount(duration: number): number {
  return Math.max(180, duration * 6);
}

/**
 * @swagger
 * /api/typing-session:
 *   post:
 *     summary: Issue a server-generated typing test session and word list
 *     tags: [Results]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [duration]
 *             properties:
 *               duration:
 *                 type: integer
 *                 enum: [15, 30, 60, 120]
 *               language:
 *                 type: string
 *                 default: en
 *               theme:
 *                 type: string
 *     responses:
 *       200:
 *         description: Session initialized
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 sessionId:
 *                   type: string
 *                   format: uuid
 *                 wordList:
 *                   type: array
 *                   items:
 *                     type: string
 *                 duration:
 *                   type: integer
 *                 language:
 *                   type: string
 *                 serverStartTime:
 *                   type: number
 *       400:
 *         description: Invalid duration, language, or request body
 *       403:
 *         description: Origin check failed
 *       429:
 *         description: Rate limit exceeded
 *       503:
 *         description: Word pool empty or session store unavailable
 */
export async function POST(request: NextRequest) {
  if (!verifyOrigin(request)) {
    return NextResponse.json({ error: 'Origin check failed' }, { status: 403 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const identifier = getRateLimitIdentifier(request, user?.id);
    const rateLimitResult = await checkRateLimit(generalLimiter, identifier, 60);
    if (!rateLimitResult.success) {
      return createRateLimitResponse(rateLimitResult);
    }

    let body: Record<string, unknown> = {};
    try {
      const parsed = await request.json();
      if (parsed && typeof parsed === 'object') {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const duration = body.duration;
    if (
      typeof duration !== 'number' ||
      !DURATION_OPTIONS.includes(duration as (typeof DURATION_OPTIONS)[number])
    ) {
      return NextResponse.json(
        { error: 'Invalid duration. Must be 15, 30, 60, or 120' },
        { status: 400 }
      );
    }

    const rawLanguage = typeof body.language === 'string' ? body.language.trim() : 'en';
    const language = rawLanguage || 'en';
    if (!LANGUAGE_REGEX.test(language)) {
      return NextResponse.json({ error: 'Invalid language' }, { status: 400 });
    }

    const rawTheme = typeof body.theme === 'string' ? body.theme.trim() : '';
    const theme = rawTheme.length > 0 && rawTheme.length <= 64 ? rawTheme : 'monkeytype-inspired';

    let pool = wordPoolCache.get(language);
    if (!pool) {
      const { data, error } = await supabase
        .from('word_pool')
        .select('word')
        .eq('language', language)
        .order('word', { ascending: true });

      if (error) {
        logger.error('[typing-session API] Error fetching word pool:', error);
        return NextResponse.json({ error: 'Failed to load word pool' }, { status: 500 });
      }

      pool = (data ?? [])
        .map((entry) => entry.word)
        .filter((word): word is string => Boolean(word && word.trim().length > 0));

      if (pool.length === 0) {
        return NextResponse.json({ error: 'Word pool is empty' }, { status: 503 });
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

    if (user) {
      const ttlSeconds = duration + MAX_SESSION_IDLE_SECONDS;
      const saved = await createTypingSession(
        sessionId,
        {
          userId: user.id,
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
        return NextResponse.json({ error: 'Unable to initialize typing session' }, { status: 503 });
      }
    }

    return NextResponse.json(
      {
        sessionId,
        wordList,
        duration,
        language,
        serverStartTime,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    logger.error('[typing-session API] Unexpected error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
