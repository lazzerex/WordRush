import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import {
  getLeaderboardFromCache,
  refreshLeaderboardCache,
} from '@/services/leaderboardCacheService';
import { getLeaderboardPaginated, type LeaderboardScope } from '@/lib/leaderboard';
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
 *       - in: query
 *         name: scope
 *         schema:
 *           type: string
 *           enum: [best, all]
 *           default: best
 *         description: Return best score per player or all runs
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
export const GET = withApiHandler(async (request) => {
  const identifier = getRateLimitIdentifier(request);
  const rateLimitResult = await checkRateLimit(leaderboardLimiter, identifier, 30);

  if (!rateLimitResult.success) {
    throw createRateLimitApiError(rateLimitResult, 'Too many requests. Please try again later.');
  }

  const searchParams = request.nextUrl.searchParams;
  const rawDuration = searchParams.get('duration') ?? '30';
  const rawPage = searchParams.get('page') ?? '1';
  const rawPageSize = searchParams.get('pageSize') ?? '10';
  const rawScope = searchParams.get('scope') ?? 'best';

  if (rawScope !== 'best' && rawScope !== 'all') {
    throw new ApiError('VALIDATION_FAILED', 'Invalid scope. Must be best or all');
  }
  const scope: LeaderboardScope = rawScope;

  if (!/^\d+$/.test(rawDuration)) {
    throw new ApiError('VALIDATION_FAILED', 'Invalid duration. Must be 15, 30, 60, or 120');
  }
  const duration = Number.parseInt(rawDuration, 10);

  if (![15, 30, 60, 120].includes(duration)) {
    throw new ApiError('VALIDATION_FAILED', 'Invalid duration. Must be 15, 30, 60, or 120');
  }

  if (!/^\d+$/.test(rawPage) || !/^\d+$/.test(rawPageSize)) {
    throw new ApiError('VALIDATION_FAILED', 'Invalid pagination parameters');
  }
  const page = Number.parseInt(rawPage, 10);
  const pageSize = Number.parseInt(rawPageSize, 10);

  if (page < 1 || page > 1000 || pageSize < 1 || pageSize > 100) {
    throw new ApiError('VALIDATION_FAILED', 'Invalid pagination parameters');
  }

  let result = await getLeaderboardFromCache(duration, page, pageSize, scope);
  let source = 'cache';

  if (result === null) {
    source = 'database';
    const offset = (page - 1) * pageSize;
    const supabase = await createClient();
    result = await getLeaderboardPaginated(duration, pageSize, offset, supabase, scope);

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
      scope,
      source,
    },
  });
});
