import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { requireAdmin, getAdminStats, logAdminAction } from '@/lib/admin';
import { checkRateLimit, getRateLimitIdentifier, adminLimiter } from '@/lib/ratelimit';

/**
 * @swagger
 * /api/admin/stats:
 *   get:
 *     summary: Get admin dashboard statistics
 *     tags: [Admin]
 *     security:
 *       - supabaseSession: []
 *     responses:
 *       200:
 *         description: Dashboard stats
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
 *                     totalUsers:
 *                       type: integer
 *                     totalTests:
 *                       type: integer
 *                     totalCoinsDistributed:
 *                       type: integer
 *                     activeUsersToday:
 *                       type: integer
 *                     testsToday:
 *                       type: integer
 *                     averageWpm:
 *                       type: number
 *                     topPlayers:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           id:
 *                             type: string
 *                           username:
 *                             type: string
 *                           email:
 *                             type: string
 *                           totalTests:
 *                             type: integer
 *                           bestWpm:
 *                             type: integer
 *                           coins:
 *                             type: integer
 *       403:
 *         description: Not an admin
 *       429:
 *         description: Rate limit exceeded
 *       500:
 *         description: Internal server error
 */
export const GET = withApiHandler(
  async (request) => {
    let admin: { userId: string; email: string };
    try {
      admin = await requireAdmin();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('Unauthorized') || message.includes('Forbidden')) {
        throw new ApiError('FORBIDDEN', message);
      }
      throw error;
    }

    const rateLimitResult = await checkRateLimit(
      adminLimiter,
      getRateLimitIdentifier(request, admin.userId)
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const stats = await getAdminStats();
    await logAdminAction(admin.userId, 'view_dashboard');

    return NextResponse.json({
      success: true,
      data: stats,
    });
  },
  { noStore: true }
);
