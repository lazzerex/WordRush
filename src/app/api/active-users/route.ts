import { NextResponse } from 'next/server';
import { getActiveUsersCount, markGuestActiveForIp, markUserActive } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { isValidUuid } from '@/lib/chat';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';

/**
 * @swagger
 * /api/active-users:
 *   get:
 *     summary: Get current online player count
 *     tags: [System]
 *     responses:
 *       200:
 *         description: Active user count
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
 *                     activeUsers:
 *                       type: integer
 *       500:
 *         description: Internal server error
 */
export const GET = withApiHandler(async (request) => {
  const rateLimitResult = await checkRateLimit(generalLimiter, getRateLimitIdentifier(request), 60);
  if (!rateLimitResult.success) {
    throw createRateLimitApiError(rateLimitResult);
  }

  const count = await getActiveUsersCount();

  return NextResponse.json({
    success: true,
    data: {
      activeUsers: count,
    },
  });
});

/**
 * @swagger
 * /api/active-users:
 *   post:
 *     summary: Ping presence to be counted as an active/online player
 *     description: Authenticated users are identified by session. Guests must supply a guestId (rate-limited by IP).
 *     tags: [System]
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               guestId:
 *                 type: string
 *                 maxLength: 100
 *                 description: Required only when the caller is not logged in.
 *     responses:
 *       200:
 *         description: Presence recorded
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
 *                     activeUsers:
 *                       type: integer
 *       400:
 *         description: Missing/invalid guestId for a guest caller
 *       429:
 *         description: Too many requests (guest IP rate limit)
 *       500:
 *         description: Internal server error
 */
export const POST = withApiHandler(
  async (request) => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const rateLimitResult = await checkRateLimit(
        generalLimiter,
        getRateLimitIdentifier(request, user.id),
        60
      );
      if (!rateLimitResult.success) {
        throw createRateLimitApiError(rateLimitResult);
      }

      await markUserActive(user.id);
    } else {
      const body = await request.json().catch(() => ({}));
      const guestId = body?.guestId;

      if (!isValidUuid(guestId)) {
        throw new ApiError('VALIDATION_FAILED', 'Valid guest ID required');
      }

      const identifier = getRateLimitIdentifier(request);
      const rateLimitResult = await checkRateLimit(generalLimiter, identifier, 60);
      if (!rateLimitResult.success) {
        throw createRateLimitApiError(rateLimitResult);
      }

      const tracked = await markGuestActiveForIp(identifier, guestId);
      if (!tracked) {
        throw new ApiError('RATE_LIMITED', 'Too many active guest sessions');
      }
    }

    const activeUsers = await getActiveUsersCount();

    return NextResponse.json({
      success: true,
      data: {
        activeUsers,
      },
    });
  },
  { noStore: true, checkOrigin: true }
);
