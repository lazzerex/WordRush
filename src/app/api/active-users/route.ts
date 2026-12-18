import { NextRequest, NextResponse } from 'next/server';
import { getActiveUsersCount, markGuestActiveForIp, markUserActive } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import {
  checkRateLimit,
  createRateLimitResponse,
  generalLimiter,
  getRateLimitIdentifier,
} from '@/lib/ratelimit';
import { isValidUuid } from '@/lib/chat';
import { verifyOrigin } from '@/lib/apiHandler';
import { logger } from '@/lib/logger';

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
export async function GET(request: NextRequest) {
  try {
    const rateLimitResult = await checkRateLimit(
      generalLimiter,
      getRateLimitIdentifier(request),
      60
    );
    if (!rateLimitResult.success) {
      return createRateLimitResponse(rateLimitResult);
    }

    const count = await getActiveUsersCount();

    return NextResponse.json({
      success: true,
      data: {
        activeUsers: count,
      },
    });
  } catch (error) {
    logger.error('Error fetching active users:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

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
export async function POST(request: NextRequest) {
  try {
    if (!verifyOrigin(request)) {
      return NextResponse.json({ error: 'Origin check failed' }, { status: 403 });
    }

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
        return createRateLimitResponse(rateLimitResult);
      }

      await markUserActive(user.id);
    } else {
      const body = await request.json().catch(() => ({}));
      const guestId = body?.guestId;

      if (!isValidUuid(guestId)) {
        return NextResponse.json({ error: 'Valid guest ID required' }, { status: 400 });
      }

      const identifier = getRateLimitIdentifier(request);
      const rateLimitResult = await checkRateLimit(generalLimiter, identifier, 60);
      if (!rateLimitResult.success) {
        return createRateLimitResponse(rateLimitResult);
      }

      const tracked = await markGuestActiveForIp(identifier, guestId);
      if (!tracked) {
        return NextResponse.json({ error: 'Too many active guest sessions' }, { status: 429 });
      }
    }

    const activeUsers = await getActiveUsersCount();

    return NextResponse.json({
      success: true,
      data: {
        activeUsers,
      },
    });
  } catch (error) {
    logger.error('Error marking user active:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
