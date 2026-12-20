import { NextResponse } from 'next/server';
import { computeDailyStreak, mergeStreakSummaries, type StreakSummary } from '@/lib/accountStats';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { logger } from '@/lib/logger';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { getUserStreak } from '@/lib/session';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

function isMissingStreakColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) {
    return false;
  }
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    Boolean(error.message?.includes('longest_streak'))
  );
}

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
 *         description: Streak info merged from Redis, persisted profile streaks, and typing history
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

    const adminClient = createAdminClient();
    const [redisStreak, profileRes, historyRes] = await Promise.all([
      getUserStreak(user.id),
      adminClient
        .from('profiles')
        .select('current_streak, longest_streak, last_activity_date')
        .eq('id', user.id)
        .maybeSingle(),
      supabase
        .from('typing_results')
        .select('created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(365),
    ]);

    let profileStreak: StreakSummary | null = null;
    const hasProfileColumns = !isMissingStreakColumnError(profileRes.error);
    if (!profileRes.error && profileRes.data) {
      profileStreak = {
        currentStreak: Number(profileRes.data.current_streak ?? 0),
        longestStreak: Number(profileRes.data.longest_streak ?? 0),
        lastActivityDate:
          typeof profileRes.data.last_activity_date === 'string'
            ? profileRes.data.last_activity_date
            : null,
      };
    } else if (profileRes.error && hasProfileColumns) {
      logger.warn('[api/user/streak] Failed to read profile streak:', profileRes.error);
    }

    const historyTimestamps = (historyRes.data ?? [])
      .map((row: { created_at?: unknown }) =>
        typeof row.created_at === 'string' ? row.created_at : ''
      )
      .filter((ts) => ts.length > 0);
    const historyStreak = computeDailyStreak(historyTimestamps);

    const merged = mergeStreakSummaries(
      mergeStreakSummaries(redisStreak, profileStreak),
      historyStreak
    );

    if (
      hasProfileColumns &&
      profileStreak &&
      (merged.longestStreak > profileStreak.longestStreak ||
        merged.currentStreak !== profileStreak.currentStreak ||
        merged.lastActivityDate !== profileStreak.lastActivityDate)
    ) {
      const { error: updateError } = await adminClient
        .from('profiles')
        .update({
          current_streak: merged.currentStreak,
          longest_streak: merged.longestStreak,
          last_activity_date: merged.lastActivityDate,
        })
        .eq('id', user.id);

      if (updateError && !isMissingStreakColumnError(updateError)) {
        logger.warn('[api/user/streak] Failed to persist profile streak:', updateError);
      }
    }

    return NextResponse.json({
      success: true,
      data: merged,
    });
  },
  { noStore: true }
);
