import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  checkRateLimit,
  createRateLimitResponse,
  generalLimiter,
  getRateLimitIdentifier,
} from '@/lib/ratelimit';
import { logger } from '@/lib/logger';

/**
 * @swagger
 * /api/word-pool:
 *   get:
 *     summary: Get the full word list for a language
 *     tags: [System]
 *     parameters:
 *       - in: query
 *         name: language
 *         schema:
 *           type: string
 *           default: en
 *     responses:
 *       200:
 *         description: Word list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 words:
 *                   type: array
 *                   items:
 *                     type: string
 *       500:
 *         description: Internal server error
 */
export async function GET(request: NextRequest) {
  const rateLimitResult = await checkRateLimit(generalLimiter, getRateLimitIdentifier(request), 60);
  if (!rateLimitResult.success) {
    return createRateLimitResponse(rateLimitResult);
  }

  const language = request.nextUrl.searchParams.get('language') || 'en';

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('word_pool')
      .select('word')
      .eq('language', language)
      .order('word', { ascending: true });

    if (error) {
      logger.error('[word-pool API] Error fetching word pool:', error);
      return NextResponse.json({ error: 'Failed to fetch word pool' }, { status: 500 });
    }

    const words = (data ?? [])
      .map((entry) => entry.word)
      .filter((word): word is string => Boolean(word && word.trim().length > 0));

    return NextResponse.json(
      { words },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        },
      }
    );
  } catch (err) {
    logger.error('[word-pool API] Unexpected error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
