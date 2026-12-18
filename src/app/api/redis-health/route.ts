import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { redis, isRedisConfigured } from '@/lib/redis';
import { requireAdmin } from '@/lib/admin';
import { adminLimiter, checkRateLimit, getRateLimitIdentifier } from '@/lib/ratelimit';

/**
 * @swagger
 * /api/redis-health:
 *   get:
 *     summary: Admin diagnostic - exercise PING/SET/GET/DEL against Redis
 *     tags: [Admin]
 *     security:
 *       - supabaseSession: []
 *     responses:
 *       200:
 *         description: Redis is configured and all operations succeeded
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 message:
 *                   type: string
 *                 details:
 *                   type: object
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Not an admin
 *       500:
 *         description: Redis operation failed
 *       503:
 *         description: Redis is not configured (missing env vars)
 */
export const GET = withApiHandler(
  async (request) => {
    let admin: { userId: string; email: string };
    try {
      admin = await requireAdmin();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unauthorized';
      throw new ApiError(message.includes('Forbidden') ? 'FORBIDDEN' : 'UNAUTHORIZED', message);
    }

    const rateLimitResult = await checkRateLimit(
      adminLimiter,
      getRateLimitIdentifier(request, admin.userId),
      30
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    if (!isRedisConfigured()) {
      throw new ApiError(
        'SERVICE_UNAVAILABLE',
        'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are missing from environment variables'
      );
    }

    const pingStart = Date.now();
    const pingResult = await redis.ping();
    const pingLatency = Date.now() - pingStart;

    const testKey = `health-check:${Date.now()}`;
    await redis.set(testKey, 'test-value', { ex: 10 });

    const getValue = await redis.get(testKey);
    await redis.del(testKey);

    const timestamp = Date.now();

    return NextResponse.json({
      success: true,
      message: 'Redis is connected and working!',
      details: {
        ping: pingResult,
        latency: `${pingLatency}ms`,
        operations: {
          set: 'ok',
          get: getValue === 'test-value' ? 'ok' : 'error',
          delete: 'ok',
        },
        timestamp: new Date(timestamp).toISOString(),
        environment: {
          urlConfigured: !!process.env.UPSTASH_REDIS_REST_URL,
          tokenConfigured: !!process.env.UPSTASH_REDIS_REST_TOKEN,
        },
      },
    });
  },
  { noStore: true }
);
