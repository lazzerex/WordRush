import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { ApiError, withApiHandler } from '@/lib/apiHandler';
import { createAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logger';

function isValidCronAuth(authHeader: string | null, cronSecret: string | undefined): boolean {
  if (!authHeader || !cronSecret) {
    return false;
  }
  const expected = `Bearer ${cronSecret}`;
  const providedBytes = Buffer.from(authHeader);
  const expectedBytes = Buffer.from(expected);
  if (providedBytes.length !== expectedBytes.length) {
    return false;
  }
  return timingSafeEqual(providedBytes, expectedBytes);
}

/**
 * Cleanup expired chat messages
 * - Guest messages older than 1 hour
 * - Authenticated messages older than 24 hours
 *
 * This endpoint should be called by Vercel Cron Jobs
 * Configure in vercel.json
 */
/**
 * @swagger
 * /api/chat/cleanup:
 *   get:
 *     summary: Delete expired chat messages (cron job)
 *     description: Called by Vercel Cron. Guest messages older than 1h and authenticated messages older than 24h are purged via the cleanup_expired_chat_messages RPC.
 *     tags: [Chat]
 *     security:
 *       - cronSecret: []
 *     responses:
 *       200:
 *         description: Cleanup ran
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 deletedCount:
 *                   type: integer
 *                 timestamp:
 *                   type: string
 *                   format: date-time
 *       401:
 *         description: Missing/incorrect Authorization Bearer CRON_SECRET
 *       500:
 *         description: Internal server error
 *   post:
 *     summary: Alias of GET, for cron providers that only send POST
 *     tags: [Chat]
 *     security:
 *       - cronSecret: []
 *     responses:
 *       200:
 *         description: Cleanup ran
 *       401:
 *         description: Missing/incorrect Authorization Bearer CRON_SECRET
 *       500:
 *         description: Internal server error
 */
const handleCleanup = withApiHandler(
  async (request) => {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    if (!isValidCronAuth(authHeader, cronSecret)) {
      throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    }

    const adminClient = createAdminClient();
    const { data, error } = await adminClient.rpc('cleanup_expired_chat_messages');

    if (error) {
      logger.error('Error running cleanup function:', error);
      throw new ApiError('INTERNAL_ERROR', 'Failed to execute cleanup function');
    }

    const deletedCount = data || 0;

    logger.info(`Chat cleanup completed: ${deletedCount} messages deleted`);

    return NextResponse.json({
      success: true,
      message: 'Cleanup completed successfully',
      deletedCount,
      timestamp: new Date().toISOString(),
    });
  },
  { noStore: true }
);

export const GET = handleCleanup;
export const POST = handleCleanup;
