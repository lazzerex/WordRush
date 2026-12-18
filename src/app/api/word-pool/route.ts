import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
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
export const GET = withApiHandler(async (request) => {
  const rateLimitResult = await checkRateLimit(generalLimiter, getRateLimitIdentifier(request), 60);
  if (!rateLimitResult.success) {
    throw createRateLimitApiError(rateLimitResult);
  }

  const language = request.nextUrl.searchParams.get('language') || 'en';

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('word_pool')
    .select('word')
    .eq('language', language)
    .order('word', { ascending: true });

  if (error) {
    logger.error('[word-pool API] Error fetching word pool:', error);
    throw new ApiError('INTERNAL_ERROR', 'Failed to fetch word pool');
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
});
