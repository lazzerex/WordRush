import { NextRequest, NextResponse } from 'next/server';
import {
  getLeaderboardFromCache,
  refreshLeaderboardCache,
} from '@/services/leaderboardCacheService';
import { getLeaderboardPaginated } from '@/lib/leaderboard';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit, getRateLimitIdentifier, leaderboardLimiter } from '@/lib/ratelimit';
import { logger } from '@/lib/logger';

/**
 * @swagger
 * /api/leaderboard:
 *   get:
 *     summary: Get paginated leaderboard for a test duration
 *     tags: [Leaderboard]
 *     parameters:
 *       - in: query
 *         name: duration
 *         schema:
 *           type: integer
 *           enum: [15, 30, 60, 120]
 *           default: 30
 *         description: Test duration in seconds
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: pageSize
 *         schema:
 *           type: integer
 *           default: 10
 *           maximum: 100
 *     responses:
 *       200:
 *         description: Leaderboard page
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     entries:
 *                       type: array
 *                       items:
 *                         type: object
 *                     total:
 *                       type: integer
 *                     page:
 *                       type: integer
 *                     pageSize:
 *                       type: integer
 *                     totalPages:
 *                       type: integer
 *                     source:
 *                       type: string
 *                       enum: [cache, database]
 *       400:
 *         description: Invalid duration or pagination parameters
 *       429:
 *         description: Rate limit exceeded (30 req/min per IP)
 *       500:
 *         description: Internal server error
 */
export async function GET(request: NextRequest) {
  try {
    // Check rate limit (30 requests per minute per IP)
    const identifier = getRateLimitIdentifier(request);
    // Pass fallback limit (30 per minute) to match Redis config
    const rateLimitResult = await checkRateLimit(leaderboardLimiter, identifier, 30);

    if (!rateLimitResult.success) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        {
          status: 429,
          headers: {
            'X-RateLimit-Limit': String(rateLimitResult.limit || 0),
            'X-RateLimit-Remaining': String(rateLimitResult.remaining || 0),
            'X-RateLimit-Reset': String(rateLimitResult.reset || 0),
          },
        }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const rawDuration = searchParams.get('duration') ?? '30';
    const rawPage = searchParams.get('page') ?? '1';
    const rawPageSize = searchParams.get('pageSize') ?? '10';

    if (!/^\d+$/.test(rawDuration)) {
      return NextResponse.json(
        { error: 'Invalid duration. Must be 15, 30, 60, or 120' },
        { status: 400 }
      );
    }
    const duration = Number.parseInt(rawDuration, 10);

    if (![15, 30, 60, 120].includes(duration)) {
      return NextResponse.json(
        { error: 'Invalid duration. Must be 15, 30, 60, or 120' },
        { status: 400 }
      );
    }

    if (!/^\d+$/.test(rawPage) || !/^\d+$/.test(rawPageSize)) {
      return NextResponse.json({ error: 'Invalid pagination parameters' }, { status: 400 });
    }
    const page = Number.parseInt(rawPage, 10);
    const pageSize = Number.parseInt(rawPageSize, 10);

    if (page < 1 || page > 1000 || pageSize < 1 || pageSize > 100) {
      return NextResponse.json({ error: 'Invalid pagination parameters' }, { status: 400 });
    }

    // Try to get from cache first.
    // `null` means cache miss/integrity fallback. Empty entries can still be a valid page response.
    let result = await getLeaderboardFromCache(duration, page, pageSize);
    let source = 'cache';

    if (result === null) {
      source = 'database';
      const offset = (page - 1) * pageSize;
      const supabase = await createClient();
      result = await getLeaderboardPaginated(duration, pageSize, offset, supabase);

      // Refresh cache in background (non-blocking), only on database fallback path.
      refreshLeaderboardCache(duration, supabase).catch((error) => {
        logger.error('Error refreshing cache:', error);
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        entries: result.entries,
        total: result.total,
        page,
        pageSize,
        totalPages: Math.ceil(result.total / pageSize),
        source, // For debugging
      },
    });
  } catch (error) {
    logger.error('Error fetching leaderboard:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
