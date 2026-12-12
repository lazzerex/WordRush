import { redis, isRedisConfigured } from './redis';
import { LRUCache } from 'lru-cache';
import { logger } from '@/lib/logger';

/**
 * Session storage using Redis
 * Stores temporary session data with automatic expiration
 */

export interface TypingSession {
  userId: string;
  startTime: number;
  duration: number;
  wordList: string[];
  theme: string;
  expectedWords: string[];
  language?: string;
}

const SESSION_TTL = 300; // 5 minutes in seconds
const SESSION_PREFIX = 'session:typing';
const memoryTypingSessions = new LRUCache<string, TypingSession>({
  max: 5000,
  ttl: 1800 * 1000,
});

/**
 * Create a new typing test session
 */
export async function createTypingSession(
  sessionId: string,
  data: TypingSession,
  ttlSeconds: number = SESSION_TTL
): Promise<boolean> {
  if (!isRedisConfigured()) {
    memoryTypingSessions.set(sessionId, data, { ttl: ttlSeconds * 1000 });
    return true;
  }

  try {
    await redis.setex(`${SESSION_PREFIX}:${sessionId}`, ttlSeconds, JSON.stringify(data));
    logger.info(`✅ Created typing session: ${sessionId}`);
    return true;
  } catch (error) {
    logger.error('Error creating typing session:', error);
    return false;
  }
}

export function parseRedisJson<T>(data: unknown): T | null {
  if (data == null) {
    return null;
  }
  if (typeof data === 'string') {
    return JSON.parse(data) as T;
  }
  return data as T;
}

/**
 * Get typing test session
 */
export async function getTypingSession(sessionId: string): Promise<TypingSession | null> {
  if (!isRedisConfigured()) {
    return memoryTypingSessions.get(sessionId) ?? null;
  }

  try {
    const data = await redis.get<TypingSession | string>(`${SESSION_PREFIX}:${sessionId}`);
    return parseRedisJson<TypingSession>(data);
  } catch (error) {
    logger.error('Error getting typing session:', error);
    return null;
  }
}

/**
 * Delete typing test session
 */
export async function deleteTypingSession(sessionId: string): Promise<boolean> {
  if (!isRedisConfigured()) {
    memoryTypingSessions.delete(sessionId);
    return true;
  }

  try {
    await redis.del(`${SESSION_PREFIX}:${sessionId}`);
    logger.info(`🗑️ Deleted typing session: ${sessionId}`);
    return true;
  } catch (error) {
    logger.error('Error deleting typing session:', error);
    return false;
  }
}

/**
 * Extend session TTL (e.g., when user is actively typing)
 */
export async function extendTypingSession(
  sessionId: string,
  additionalSeconds: number = SESSION_TTL
): Promise<boolean> {
  if (!isRedisConfigured()) {
    return false;
  }

  try {
    await redis.expire(`${SESSION_PREFIX}:${sessionId}`, additionalSeconds);
    return true;
  } catch (error) {
    logger.error('Error extending typing session:', error);
    return false;
  }
}

/**
 * User streak tracking
 */
const STREAK_PREFIX = 'streak:user';
const STREAK_TTL = 86400 * 7; // 7 days

export interface UserStreak {
  currentStreak: number;
  longestStreak: number;
  lastActivityDate: string; // YYYY-MM-DD
}

/**
 * Update user's daily streak
 */
export async function updateUserStreak(userId: string): Promise<UserStreak | null> {
  if (!isRedisConfigured()) {
    return null;
  }

  try {
    const key = `${STREAK_PREFIX}:${userId}`;
    const rawData = await redis.get<UserStreak | string>(key);
    const data = parseRedisJson<UserStreak>(rawData);

    const today = new Date().toISOString().split('T')[0] ?? '';
    let streak: UserStreak;

    if (!data) {
      // First activity
      streak = {
        currentStreak: 1,
        longestStreak: 1,
        lastActivityDate: today,
      };
    } else {
      const existing = data; // Already an object, no need to parse
      const lastDate = new Date(existing.lastActivityDate);
      const todayDate = new Date(today);
      const diffDays = Math.floor(
        (todayDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24)
      );

      if (diffDays === 0) {
        // Same day, no change
        return existing;
      } else if (diffDays === 1) {
        // Consecutive day, increment streak
        streak = {
          currentStreak: existing.currentStreak + 1,
          longestStreak: Math.max(existing.longestStreak, existing.currentStreak + 1),
          lastActivityDate: today,
        };
      } else {
        // Streak broken, reset
        streak = {
          currentStreak: 1,
          longestStreak: existing.longestStreak,
          lastActivityDate: today,
        };
      }
    }

    await redis.setex(key, STREAK_TTL, JSON.stringify(streak));
    logger.info(`🔥 Updated streak for user ${userId}: ${streak.currentStreak} days`);
    return streak;
  } catch (error) {
    logger.error('Error updating user streak:', error);
    return null;
  }
}

/**
 * Get user's current streak
 */
export async function getUserStreak(userId: string): Promise<UserStreak | null> {
  if (!isRedisConfigured()) {
    return null;
  }

  try {
    const data = await redis.get<UserStreak | string>(`${STREAK_PREFIX}:${userId}`);
    return parseRedisJson<UserStreak>(data);
  } catch (error) {
    logger.error('Error getting user streak:', error);
    return null;
  }
}

/**
 * Active user tracking (for online counter)
 */
const ACTIVE_USERS_KEY = 'active:users';
const ACTIVE_IP_GUESTS_PREFIX = 'active:ip-guests';
const ACTIVE_WINDOW_MS = 120000;
const ACTIVE_IP_TTL_SECONDS = 120;
export const MAX_GUESTS_PER_IP = 5;

export function canTrackGuestForIp(
  activeGuestIds: string[],
  guestId: string,
  maxPerIp: number = MAX_GUESTS_PER_IP
): boolean {
  return activeGuestIds.includes(guestId) || activeGuestIds.length < maxPerIp;
}

export async function markGuestActiveForIp(
  ipIdentifier: string,
  guestId: string
): Promise<boolean> {
  if (!isRedisConfigured()) {
    return true;
  }

  try {
    const now = Date.now();
    const cutoff = now - ACTIVE_WINDOW_MS;
    const ipKey = `${ACTIVE_IP_GUESTS_PREFIX}:${ipIdentifier}`;

    await redis.zremrangebyscore(ipKey, 0, cutoff);
    const activeGuests = ((await redis.zrange(ipKey, 0, -1)) || []).map(String);

    if (!canTrackGuestForIp(activeGuests, guestId)) {
      return false;
    }

    const pipeline = redis.pipeline();
    pipeline.zadd(ipKey, { score: now, member: guestId });
    pipeline.expire(ipKey, ACTIVE_IP_TTL_SECONDS);
    pipeline.zadd(ACTIVE_USERS_KEY, { score: now, member: `guest:${guestId}` });
    pipeline.zremrangebyscore(ACTIVE_USERS_KEY, 0, cutoff);
    await pipeline.exec();
    return true;
  } catch (error) {
    logger.error('Error marking guest active:', error);
    return true;
  }
}

export async function markUserActive(userId: string): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }

  try {
    const timestamp = Date.now();
    await redis.zadd(ACTIVE_USERS_KEY, { score: timestamp, member: userId });
    const twoMinutesAgo = timestamp - ACTIVE_WINDOW_MS;
    await redis.zremrangebyscore(ACTIVE_USERS_KEY, 0, twoMinutesAgo);
  } catch (error) {
    logger.error('Error marking user active:', error);
  }
}

/**
 * Get count of active users
 */
export async function getActiveUsersCount(): Promise<number> {
  if (!isRedisConfigured()) {
    return 0;
  }

  try {
    const count = await redis.zcard(ACTIVE_USERS_KEY);
    return count || 0;
  } catch (error) {
    logger.error('Error getting active users count:', error);
    return 0;
  }
}
