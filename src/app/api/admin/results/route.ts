import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/admin';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit, getRateLimitIdentifier, adminLimiter } from '@/lib/ratelimit';
import { parsePositiveInt } from '@/lib/queryParams';
import { isValidUuid } from '@/lib/chat';
import { removeFromLeaderboardCache } from '@/services/leaderboardCacheService';

async function requireAdminOrThrow() {
  try {
    return await requireAdmin();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('Unauthorized') || message.includes('Forbidden')) {
      throw new ApiError('FORBIDDEN', message);
    }
    throw error;
  }
}

/**
 * @swagger
 * /api/admin/results:
 *   get:
 *     summary: List typing test results with owning profile joined in
 *     tags: [Admin]
 *     security:
 *       - supabaseSession: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: pageSize
 *         schema:
 *           type: integer
 *           default: 50
 *       - in: query
 *         name: duration
 *         schema:
 *           type: integer
 *         description: Filter by test duration in seconds
 *     responses:
 *       200:
 *         description: Results page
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
 *                     results:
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
 *       403:
 *         description: Not an admin
 *       429:
 *         description: Rate limit exceeded
 *       500:
 *         description: Internal server error
 */
export const GET = withApiHandler(
  async (request) => {
    const admin = await requireAdminOrThrow();

    const rateLimitResult = await checkRateLimit(
      adminLimiter,
      getRateLimitIdentifier(request, admin.userId)
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const searchParams = request.nextUrl.searchParams;
    const page = parsePositiveInt(searchParams.get('page'), 1, 10000);
    const pageSize = parsePositiveInt(searchParams.get('pageSize'), 50, 100);
    const duration = searchParams.get('duration');

    const adminClient = createAdminClient();

    let query = adminClient
      .from('typing_results')
      .select(
        `
        id,
        user_id,
        wpm,
        accuracy,
        duration,
        created_at
      `,
        { count: 'exact' }
      )
      .order('created_at', { ascending: false });

    if (duration) {
      const parsedDuration = Number.parseInt(duration, 10);
      if (Number.isFinite(parsedDuration) && parsedDuration > 0) {
        query = query.eq('duration', parsedDuration);
      }
    }

    const offset = (page - 1) * pageSize;
    query = query.range(offset, offset + pageSize - 1);

    const { data: results, error, count } = await query;

    if (error) throw error;

    if (results && results.length > 0) {
      const userIds = Array.from(new Set(results.map((r) => r.user_id)));

      const { data: profiles } = await adminClient
        .from('profiles')
        .select('id, username, email')
        .in('id', userIds);

      const profileMap = new Map(profiles?.map((p) => [p.id, p]) || []);

      results.forEach((result: Record<string, unknown>) => {
        const profile = profileMap.get(String(result.user_id));
        result.profiles = {
          username: profile?.username || 'Unknown',
          email: profile?.email || 'Unknown',
        };
      });
    }

    await logAdminAction(admin.userId, 'view_results', 'results', undefined, { duration, page });

    return NextResponse.json({
      success: true,
      data: {
        results,
        total: count || 0,
        page,
        pageSize,
        totalPages: Math.ceil((count || 0) / pageSize),
      },
    });
  },
  { noStore: true }
);

/**
 * @swagger
 * /api/admin/results:
 *   delete:
 *     summary: Delete a typing test result
 *     tags: [Admin]
 *     security:
 *       - supabaseSession: []
 *     parameters:
 *       - in: query
 *         name: resultId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Result deleted
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 message:
 *                   type: string
 *       400:
 *         description: Missing resultId
 *       403:
 *         description: Not an admin
 *       429:
 *         description: Rate limit exceeded
 *       500:
 *         description: Internal server error
 */
export const DELETE = withApiHandler(
  async (request) => {
    const admin = await requireAdminOrThrow();

    const rateLimitResult = await checkRateLimit(
      adminLimiter,
      getRateLimitIdentifier(request, admin.userId)
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const searchParams = request.nextUrl.searchParams;
    const resultId = searchParams.get('resultId');

    if (!isValidUuid(resultId)) {
      throw new ApiError('VALIDATION_FAILED', 'Valid result ID is required');
    }

    const adminClient = createAdminClient();

    const { data: deletedResult, error } = await adminClient
      .from('typing_results')
      .delete()
      .eq('id', resultId)
      .select('id, user_id, duration')
      .maybeSingle();

    if (error) throw error;

    if (deletedResult) {
      await removeFromLeaderboardCache(deletedResult);
    }

    await logAdminAction(admin.userId, 'delete_result', 'result', resultId);

    return NextResponse.json({
      success: true,
      message: 'Result deleted successfully',
    });
  },
  { noStore: true, checkOrigin: true }
);
