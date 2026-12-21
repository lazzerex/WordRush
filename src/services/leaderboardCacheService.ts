import {
  redis,
  LEADERBOARD_KEYS,
  calculateLeaderboardScore,
  createLeaderboardMember,
  parseLeaderboardMember,
  isRedisConfigured,
} from '@/lib/redis';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { LeaderboardEntry } from '@/types/leaderboard';
import { getLeaderboardPaginated, type LeaderboardScope } from '@/lib/leaderboard';
import { logger } from '@/lib/logger';

const MAX_LEADERBOARD_SIZE = 1000;
const ENTRY_TTL_SECONDS = 60 * 60 * 24 * 7;

export function findStaleEntryIds(previousMembers: string[], nextEntryIds: Set<string>): string[] {
  const stale: string[] = [];
  for (const member of previousMembers) {
    const { entryId } = parseLeaderboardMember(member);
    if (entryId && !nextEntryIds.has(entryId)) {
      stale.push(entryId);
    }
  }
  return stale;
}

/**
 * Add a new typing result to the Redis leaderboard cache
 */
export async function addToLeaderboardCache(entry: {
  id: string;
  user_id: string;
  username: string;
  wpm: number;
  accuracy: number;
  created_at: string;
  duration: number;
  language?: string;
}): Promise<void> {
  if (!isRedisConfigured()) {
    logger.info('Redis not configured, skipping cache update');
    return;
  }

  try {
    const score = calculateLeaderboardScore(entry.wpm, entry.accuracy, entry.created_at);
    const member = createLeaderboardMember(entry.user_id, entry.id);
    const leaderboardKey = LEADERBOARD_KEYS.leaderboard(entry.duration);
    const entryKey = LEADERBOARD_KEYS.entry(entry.id);

    const pipeline = redis.pipeline();

    pipeline.zadd(leaderboardKey, { score, member });

    pipeline.hset(entryKey, {
      id: entry.id,
      user_id: entry.user_id,
      username: entry.username,
      wpm: entry.wpm,
      accuracy: entry.accuracy,
      created_at: entry.created_at,
      duration: entry.duration,
      language: entry.language || 'en',
    });
    pipeline.expire(entryKey, ENTRY_TTL_SECONDS);

    await pipeline.exec();

    const evictedMembers = await redis.zrange<string[]>(
      leaderboardKey,
      0,
      -(MAX_LEADERBOARD_SIZE + 1)
    );

    if (evictedMembers && evictedMembers.length > 0) {
      const cleanupPipeline = redis.pipeline();
      for (const evictedMember of evictedMembers) {
        cleanupPipeline.zrem(leaderboardKey, evictedMember);
        const { entryId } = parseLeaderboardMember(evictedMember);
        if (entryId) {
          cleanupPipeline.del(LEADERBOARD_KEYS.entry(entryId));
        }
      }
      await cleanupPipeline.exec();
    }

    logger.info(`✅ Added entry ${entry.id} to leaderboard cache for duration ${entry.duration}`);
  } catch (error) {
    logger.error('Error adding to leaderboard cache:', error);
    // Don't throw - cache failures shouldn't break the app
  }
}

/**
 * Get leaderboard from Redis cache with pagination
 */
export async function getLeaderboardFromCache(
  duration: number,
  page: number = 1,
  pageSize: number = 10,
  scope: LeaderboardScope = 'all'
): Promise<{ entries: LeaderboardEntry[]; total: number } | null> {
  if (!isRedisConfigured()) {
    return null;
  }

  try {
    const leaderboardKey = LEADERBOARD_KEYS.leaderboard(duration);
    const startIndex = (page - 1) * pageSize;
    const stopIndex = startIndex + pageSize - 1;

    let total = 0;
    const members: string[] = [];

    if (scope === 'best') {
      const allMembers = await redis.zrange<string[]>(leaderboardKey, 0, -1, { rev: true });
      if (!allMembers || allMembers.length === 0) {
        logger.warn(`[leaderboard_cache][cache_miss] empty_zset duration=${duration} page=${page}`);
        return null;
      }

      const seenUsers = new Set<string>();
      const uniqueMembers: string[] = [];
      for (const rawMember of allMembers) {
        const member = String(rawMember);
        const { userId } = parseLeaderboardMember(member);
        const dedupeKey = userId || member;
        if (seenUsers.has(dedupeKey)) {
          continue;
        }
        seenUsers.add(dedupeKey);
        uniqueMembers.push(member);
      }

      total = uniqueMembers.length;
      const pageSlice = uniqueMembers.slice(startIndex, stopIndex + 1);
      if (pageSlice.length === 0) {
        return { entries: [], total };
      }
      members.push(...pageSlice);
    } else {
      total = await redis.zcard(leaderboardKey);

      if (!total || total === 0) {
        logger.warn(`[leaderboard_cache][cache_miss] empty_zset duration=${duration} page=${page}`);
        return null;
      }

      const membersWithScores = await redis.zrange(leaderboardKey, startIndex, stopIndex, {
        rev: true,
        withScores: true,
      });

      if (!membersWithScores || membersWithScores.length === 0) {
        return { entries: [], total };
      }

      for (let i = 0; i < membersWithScores.length; i += 2) {
        const member = membersWithScores[i] as string;
        if (member) {
          members.push(member);
        }
      }
    }

    const entries: LeaderboardEntry[] = [];
    const pipeline = redis.pipeline();

    for (const member of members) {
      const { entryId } = parseLeaderboardMember(member);
      pipeline.hgetall(LEADERBOARD_KEYS.entry(entryId));
    }

    // Execute all fetches in one Redis call
    const results = await pipeline.exec();

    const orphanMembers: string[] = [];
    let rankCursor = startIndex + 1;

    // Process results
    if (results && Array.isArray(results)) {
      results.forEach((result: any, index: number) => {
        const entryData = result;
        if (entryData && typeof entryData === 'object' && Object.keys(entryData).length > 0) {
          entries.push({
            id: String(entryData.id || ''),
            user_id: String(entryData.user_id || ''),
            username: String(entryData.username || 'Unknown'),
            wpm: Number(entryData.wpm || 0),
            accuracy: Number(entryData.accuracy || 0),
            created_at: String(entryData.created_at || new Date().toISOString()),
            rank: rankCursor,
          });
          rankCursor += 1;
        } else {
          const missingMember = members[index];
          if (missingMember) {
            orphanMembers.push(missingMember);
          }
        }
      });
    }

    // Bounded orphan cleanup: only remove missing members observed in this page window.
    if (orphanMembers.length > 0) {
      logger.warn(
        `[leaderboard_cache][hash_missing] duration=${duration} page=${page} orphan_count=${orphanMembers.length}`
      );

      try {
        const cleanupPipeline = redis.pipeline();
        for (const orphanMember of orphanMembers) {
          cleanupPipeline.zrem(leaderboardKey, orphanMember);
        }
        await cleanupPipeline.exec();
      } catch (cleanupError) {
        logger.error('[leaderboard_cache][hash_missing] orphan_cleanup_failed', cleanupError);
      }
    }

    // Stricter page-level integrity check: any short page result triggers fallback.
    const expectedEntries = Math.min(pageSize, total - startIndex);
    if (expectedEntries > 0 && entries.length < expectedEntries) {
      logger.warn(
        `[leaderboard_cache][integrity_fail] duration=${duration} page=${page} expected=${expectedEntries} got=${entries.length} missing=${Math.max(expectedEntries - entries.length, 0)}`
      );
      return null;
    }

    logger.info(
      `✅ Retrieved ${entries.length} entries from cache (page ${page}, total: ${total})`
    );

    return { entries, total };
  } catch (error) {
    logger.error('Error fetching from leaderboard cache:', error);
    return null;
  }
}

/**
 * Get user's rank from cache
 */
export async function getUserRankFromCache(
  userId: string,
  duration: number
): Promise<{ rank: number; total: number } | null> {
  if (!isRedisConfigured()) {
    return null;
  }

  try {
    const leaderboardKey = LEADERBOARD_KEYS.leaderboard(duration);

    // Find user's best entry in the leaderboard
    const members = await redis.zrange(leaderboardKey, 0, -1, { rev: true });

    if (!members) {
      return null;
    }

    let userRank = -1;
    for (let i = 0; i < members.length; i++) {
      const member = members[i] as string;
      const { userId: memberId } = parseLeaderboardMember(member);

      if (memberId === userId) {
        userRank = i + 1;
        break;
      }
    }

    if (userRank === -1) {
      return null;
    }

    const total = await redis.zcard(leaderboardKey);

    return {
      rank: userRank,
      total: total || 0,
    };
  } catch (error) {
    logger.error('Error fetching user rank from cache:', error);
    return null;
  }
}

/**
 * Refresh the entire leaderboard cache from database
 * This should be called periodically or when cache is empty
 */
export async function refreshLeaderboardCache(
  duration: number,
  supabaseClient?: SupabaseClient
): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }

  try {
    logger.info(`Refreshing leaderboard cache for duration ${duration}...`);

    const { entries } = await getLeaderboardPaginated(
      duration,
      MAX_LEADERBOARD_SIZE,
      0,
      supabaseClient
    );

    const leaderboardKey = LEADERBOARD_KEYS.leaderboard(duration);
    const previousMembers = ((await redis.zrange<string[]>(leaderboardKey, 0, -1)) || []).map(
      String
    );
    const nextEntryIds = new Set(entries.map((entry) => entry.id));
    const staleEntryIds = findStaleEntryIds(previousMembers, nextEntryIds);

    const clearPipeline = redis.pipeline();
    clearPipeline.del(leaderboardKey);
    for (const staleId of staleEntryIds) {
      clearPipeline.del(LEADERBOARD_KEYS.entry(staleId));
    }
    await clearPipeline.exec();

    if (entries.length === 0) {
      logger.info(`No entries found for duration ${duration}`);
      return;
    }

    const pipeline = redis.pipeline();

    for (const entry of entries) {
      const score = calculateLeaderboardScore(entry.wpm, entry.accuracy, entry.created_at);
      const member = createLeaderboardMember(entry.user_id, entry.id);
      const entryKey = LEADERBOARD_KEYS.entry(entry.id);

      pipeline.zadd(leaderboardKey, { score, member });
      pipeline.hset(entryKey, {
        id: entry.id,
        user_id: entry.user_id,
        username: entry.username,
        wpm: entry.wpm,
        accuracy: entry.accuracy,
        created_at: entry.created_at,
        duration: duration,
      });
      pipeline.expire(entryKey, ENTRY_TTL_SECONDS);
    }

    await pipeline.exec();

    logger.info(
      `Successfully refreshed cache for duration ${duration} with ${entries.length} entries`
    );
  } catch (error) {
    logger.error('Error refreshing leaderboard cache:', error);
  }
}

export async function removeFromLeaderboardCache(entry: {
  id: string;
  user_id: string;
  duration: number;
}): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }

  try {
    const leaderboardKey = LEADERBOARD_KEYS.leaderboard(entry.duration);
    const member = createLeaderboardMember(entry.user_id, entry.id);
    const entryKey = LEADERBOARD_KEYS.entry(entry.id);

    const pipeline = redis.pipeline();
    pipeline.zrem(leaderboardKey, member);
    pipeline.del(entryKey);
    await pipeline.exec();
  } catch (error) {
    logger.error('Error removing entry from leaderboard cache:', error);
  }
}

export async function clearLeaderboardCache(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }

  try {
    const durations = [15, 30, 60, 120];

    for (const duration of durations) {
      const leaderboardKey = LEADERBOARD_KEYS.leaderboard(duration);
      const members = ((await redis.zrange<string[]>(leaderboardKey, 0, -1)) || []).map(String);
      const pipeline = redis.pipeline();
      pipeline.del(leaderboardKey);
      for (const member of members) {
        const { entryId } = parseLeaderboardMember(member);
        if (entryId) {
          pipeline.del(LEADERBOARD_KEYS.entry(entryId));
        }
      }
      await pipeline.exec();
    }

    logger.info('Cleared all leaderboard caches');
  } catch (error) {
    logger.error('Error clearing leaderboard cache:', error);
  }
}
