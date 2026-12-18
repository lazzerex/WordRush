import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { createClient } from '@/lib/supabase/server';
import { getUserStreak } from '@/lib/session';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';

/**
 * @swagger
 * /api/user/streak:
 *   get:
 *     summary: Get the current user's daily streak
 *     tags: [User]
 *     security:
 *       - supabaseSession: []
 *     responses:
 *       200:
 *         description: Streak info (zeroed defaults if the user has no streak row yet)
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
 *                     currentStreak:
 *                       type: integer
 *                     longestStreak:
 *                       type: integer
 *                     lastActivityDate:
 *                       type: string
 *                       nullable: true
 *                       format: date-time
 *       401:
 *         description: Not authenticated
 *       500:
 *         description: Internal server error
 */
export const GET = withApiHandler(
  async (request) => {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    }

    const rateLimitResult = await checkRateLimit(
      generalLimiter,
      getRateLimitIdentifier(request, user.id),
      60
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const streak = await getUserStreak(user.id);

    return NextResponse.json({
      success: true,
      data: streak || {
        currentStreak: 0,
        longestStreak: 0,
        lastActivityDate: null,
      },
    });
  },
  { noStore: true }
);
