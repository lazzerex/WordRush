import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { logger } from '@/lib/logger';
import { checkRateLimit, getRateLimitIdentifier, purchaseLimiter } from '@/lib/ratelimit';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { clearLeaderboardCache } from '@/services/leaderboardCacheService';

/**
 * @swagger
 * /api/account:
 *   delete:
 *     summary: Permanently delete the authenticated user's account and associated data
 *     tags: [User]
 *     security:
 *       - supabaseSession: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [confirmation]
 *             properties:
 *               confirmation:
 *                 type: string
 *                 enum: [DELETE]
 *     responses:
 *       200:
 *         description: Account permanently deleted
 *       400:
 *         description: Missing or invalid confirmation string
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Origin check failed
 *       429:
 *         description: Rate limit exceeded
 */
export const DELETE = withApiHandler(
  async (request) => {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new ApiError('UNAUTHORIZED', 'Authentication required');
    }

    const rateLimitResult = await checkRateLimit(
      purchaseLimiter,
      getRateLimitIdentifier(request, user.id),
      10
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError('BAD_REQUEST', 'Invalid JSON body');
    }

    const confirmation =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).confirmation
        : null;

    if (confirmation !== 'DELETE') {
      throw new ApiError('VALIDATION_FAILED', 'Type DELETE to confirm permanent account deletion');
    }

    const adminClient = createAdminClient();
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);

    if (deleteError) {
      logger.error('Failed to delete user account:', { userId: user.id, error: deleteError });
      throw new ApiError('INTERNAL_ERROR', 'Failed to delete account');
    }

    try {
      await clearLeaderboardCache();
    } catch (cacheError) {
      logger.warn('Failed to clear leaderboard cache after account deletion:', cacheError);
    }

    return NextResponse.json({
      success: true,
      data: { deleted: true },
    });
  },
  { noStore: true, checkOrigin: true }
);
