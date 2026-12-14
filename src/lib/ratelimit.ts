import { Ratelimit } from '@upstash/ratelimit';
import { NextResponse } from 'next/server';
import { redis, isRedisConfigured } from './redis';
import { LRUCache } from 'lru-cache';
import { logger } from '@/lib/logger';

const FALLBACK_WINDOW_MS = 60000;

const memoryLimiter = new LRUCache<string, number[]>({
  max: 10000,
  ttl: FALLBACK_WINDOW_MS,
});

function fallbackRateLimit(
  identifier: string,
  limit: number
): {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
} {
  const now = Date.now();
  const requests = memoryLimiter.get(identifier) || [];
  const recent = requests.filter((time: number) => now - time < FALLBACK_WINDOW_MS);
  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    return {
      success: false,
      limit,
      remaining: 0,
      reset: oldest + FALLBACK_WINDOW_MS,
    };
  }
  recent.push(now);
  memoryLimiter.set(identifier, recent);
  return {
    success: true,
    limit,
    remaining: Math.max(0, limit - recent.length),
    reset: (recent[0] ?? now) + FALLBACK_WINDOW_MS,
  };
}

// Rate limiters for different endpoints
// Using sliding window algorithm for smoother rate limiting

/**
 * Test submission rate limiter
 * Prevents spam and ensures fair usage
 * Limit: 20 submissions per 60 seconds per user
 */
export const testSubmissionLimiter = isRedisConfigured()
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(20, '60 s'),
      analytics: true,
      prefix: 'ratelimit:test-submission',
    })
  : null;

/**
 * Leaderboard API rate limiter
 * Prevents excessive API calls
 * Limit: 30 requests per 60 seconds per IP
 */
export const leaderboardLimiter = isRedisConfigured()
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(30, '60 s'),
      analytics: true,
      prefix: 'ratelimit:leaderboard',
    })
  : null;

/**
 * Shop/Purchase rate limiter
 * Prevents rapid purchasing attempts
 * Limit: 10 purchases per 60 seconds per user
 */
export const purchaseLimiter = isRedisConfigured()
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(10, '60 s'),
      analytics: true,
      prefix: 'ratelimit:purchase',
    })
  : null;

/**
 * General API rate limiter (fallback)
 * Applied to unspecified endpoints
 * Limit: 60 requests per 60 seconds per IP
 */
export const generalLimiter = isRedisConfigured()
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(60, '60 s'),
      analytics: true,
      prefix: 'ratelimit:general',
    })
  : null;

/**
 * Chat message rate limiter
 * Prevents chat spam
 * Limit: 5 messages per 60 seconds per user/guest
 */
export const chatLimiter = isRedisConfigured()
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, '60 s'),
      analytics: true,
      prefix: 'ratelimit:chat',
    })
  : null;

export const adminLimiter = isRedisConfigured()
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(30, '60 s'),
      analytics: true,
      prefix: 'ratelimit:admin',
    })
  : null;

export const multiplayerProgressLimiter = isRedisConfigured()
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(120, '60 s'),
      analytics: true,
      prefix: 'ratelimit:multiplayer-progress',
    })
  : null;

/**
 * Helper to check rate limit and return standardized response
 */
export async function checkRateLimit(
  limiter: Ratelimit | null,
  identifier: string,
  fallbackLimit: number = 20
): Promise<{
  success: boolean;
  limit?: number;
  remaining?: number;
  reset?: number;
  error?: string;
}> {
  if (!limiter) {
    const fallback = fallbackRateLimit(identifier, fallbackLimit);
    return {
      ...fallback,
      error: fallback.success ? undefined : 'Rate limit exceeded. Please try again later.',
    };
  }

  try {
    const { success, limit, remaining, reset } = await limiter.limit(identifier);
    return {
      success,
      limit,
      remaining,
      reset,
      error: success ? undefined : 'Rate limit exceeded. Please try again later.',
    };
  } catch (error) {
    logger.error(
      'Rate limit check error - falling back to in-memory limiter (per-instance only, not distributed):',
      error
    );
    const fallback = fallbackRateLimit(identifier, fallbackLimit);
    return {
      ...fallback,
      error: fallback.success ? undefined : 'Rate limit exceeded. Please try again later.',
    };
  }
}

export function createRateLimitResponse(result: {
  limit?: number;
  remaining?: number;
  reset?: number;
  error?: string;
}) {
  const retryAfter = result.reset ? Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)) : 60;

  return NextResponse.json(
    { error: result.error || 'Too many requests. Please try again later.' },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfter),
        'X-RateLimit-Limit': String(result.limit ?? 0),
        'X-RateLimit-Remaining': String(result.remaining ?? 0),
        'X-RateLimit-Reset': String(result.reset ?? 0),
      },
    }
  );
}

export function getRateLimitIdentifier(request: Request, userId?: string): string {
  if (userId) {
    return `user:${userId}`;
  }

  const ipHeader =
    request.headers.get('x-vercel-forwarded-for') ||
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-real-ip') ||
    request.headers.get('x-forwarded-for');
  const ip = ipHeader?.split(',')[0]?.trim() || 'unknown';

  return `ip:${ip}`;
}
