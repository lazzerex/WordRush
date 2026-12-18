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

export interface ManagedRateLimiter {
  prefix: string;
  client: Ratelimit | null;
}

export type RateLimiterInput = Ratelimit | ManagedRateLimiter | null;

function createLimiter(prefix: string, requestsPerMinute: number): ManagedRateLimiter {
  return {
    prefix,
    client: isRedisConfigured()
      ? new Ratelimit({
          redis,
          limiter: Ratelimit.slidingWindow(requestsPerMinute, '60 s'),
          analytics: false,
          prefix,
        })
      : null,
  };
}

export const testSubmissionLimiter = createLimiter('ratelimit:test-submission', 20);

export const leaderboardLimiter = createLimiter('ratelimit:leaderboard', 30);

export const purchaseLimiter = createLimiter('ratelimit:purchase', 10);

export const generalLimiter = createLimiter('ratelimit:general', 60);

export const chatLimiter = createLimiter('ratelimit:chat', 5);

export const adminLimiter = createLimiter('ratelimit:admin', 30);

export const multiplayerProgressLimiter = createLimiter('ratelimit:multiplayer-progress', 120);

function isManagedRateLimiter(limiter: RateLimiterInput): limiter is ManagedRateLimiter {
  return limiter !== null && 'client' in limiter && 'prefix' in limiter;
}

export async function checkRateLimit(
  limiter: RateLimiterInput,
  identifier: string,
  fallbackLimit: number = 20
): Promise<{
  success: boolean;
  limit?: number;
  remaining?: number;
  reset?: number;
  error?: string;
}> {
  const managed = isManagedRateLimiter(limiter);
  const client = managed ? limiter.client : limiter;
  const fallbackKey = managed ? `${limiter.prefix}:${identifier}` : identifier;

  if (!client) {
    const fallback = fallbackRateLimit(fallbackKey, fallbackLimit);
    return {
      ...fallback,
      error: fallback.success ? undefined : 'Rate limit exceeded. Please try again later.',
    };
  }

  try {
    const { success, limit, remaining, reset } = await client.limit(identifier);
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
    const fallback = fallbackRateLimit(fallbackKey, fallbackLimit);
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
