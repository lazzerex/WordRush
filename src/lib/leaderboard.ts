import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import type { LeaderboardEntry } from '@/types/leaderboard';
import { logger } from '@/lib/logger';

export type LeaderboardScope = 'best' | 'all';

const BEST_SCOPE_FETCH_LIMIT = 1000;

interface RawLeaderboardResult {
  entries: any[];
  total: number;
}

export function deduplicateBestPerPlayer<
  T extends { id: string; user_id: string; wpm: number; accuracy: number; created_at: string },
>(entries: T[]): T[] {
  const sorted = [...entries].sort((a, b) => {
    if (b.wpm !== a.wpm) {
      return b.wpm - a.wpm;
    }
    if (b.accuracy !== a.accuracy) {
      return b.accuracy - a.accuracy;
    }
    const timeA = Date.parse(a.created_at);
    const timeB = Date.parse(b.created_at);
    if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
      return timeA - timeB;
    }
    if (a.created_at !== b.created_at) {
      return a.created_at.localeCompare(b.created_at);
    }
    return a.id.localeCompare(b.id);
  });

  const seenUsers = new Set<string>();
  const unique: T[] = [];
  for (const item of sorted) {
    if (seenUsers.has(item.user_id)) {
      continue;
    }
    seenUsers.add(item.user_id);
    unique.push(item);
  }
  return unique;
}

async function fetchLeaderboardBatch(
  duration: number,
  limit: number,
  offset: number,
  supabase: SupabaseClient
): Promise<RawLeaderboardResult> {
  const rangeStart = offset;
  const rangeEnd = Math.max(offset + limit - 1, offset);

  const { data, error, count } = await supabase
    .from('typing_results')
    .select('id, user_id, wpm, accuracy, created_at', { count: 'exact' })
    .eq('duration', duration)
    .order('wpm', { ascending: false })
    .order('accuracy', { ascending: false })
    .order('created_at', { ascending: true })
    .range(rangeStart, rangeEnd);

  if (error || !data) {
    logger.error('Leaderboard query failed:', error);
    return { entries: [], total: 0 };
  }

  return {
    entries: data,
    total: count ?? data.length,
  };
}

export function mapLeaderboardEntries(
  rawEntries: any[],
  offset: number,
  profileMap: Record<string, { username?: string }>
): LeaderboardEntry[] {
  return rawEntries.map((entry: any, index: number) => {
    const usernameFromJoin = entry.profiles?.username;
    const profile = profileMap[entry.user_id] || {};

    const username = usernameFromJoin || profile.username || `User ${entry.user_id?.slice(0, 8)}`;

    return {
      id: entry.id,
      user_id: entry.user_id,
      username,
      wpm: entry.wpm,
      accuracy: entry.accuracy,
      created_at: entry.created_at,
      rank: offset + index + 1,
    };
  });
}

export async function getLeaderboardPaginated(
  duration: number,
  limit: number = 100,
  offset: number = 0,
  supabaseClient?: SupabaseClient,
  scope: LeaderboardScope = 'all'
): Promise<{ entries: LeaderboardEntry[]; total: number }> {
  const supabase = supabaseClient ?? createClient();
  let rawEntries: any[] = [];
  let total = 0;

  if (scope === 'best') {
    const batch = await fetchLeaderboardBatch(duration, BEST_SCOPE_FETCH_LIMIT, 0, supabase);
    const bestPerPlayer = deduplicateBestPerPlayer(batch.entries);
    total = bestPerPlayer.length;
    rawEntries = bestPerPlayer.slice(offset, offset + limit);
  } else {
    const batch = await fetchLeaderboardBatch(duration, limit, offset, supabase);
    rawEntries = batch.entries;
    total = batch.total;
  }

  if (rawEntries.length === 0) {
    return { entries: [], total };
  }

  const missingProfileUserIds = Array.from(
    new Set(
      rawEntries
        .filter((entry) => !entry.profiles?.username && entry.user_id)
        .map((entry) => entry.user_id)
    )
  );

  let profileMap: Record<string, { username?: string }> = {};

  if (missingProfileUserIds.length > 0) {
    const { data: profilesData, error: profilesError } = await supabase
      .from('public_profiles')
      .select('id, username')
      .in('id', missingProfileUserIds);

    if (!profilesError && profilesData) {
      profileMap = (profilesData as any[]).reduce(
        (acc, profile) => {
          acc[profile.id] = {
            username: profile.username,
          };
          return acc;
        },
        {} as Record<string, { username?: string }>
      );
    }
  }

  return {
    entries: mapLeaderboardEntries(rawEntries, offset, profileMap),
    total,
  };
}

export async function getLeaderboard(
  duration: number,
  limit: number = 100,
  offset: number = 0
): Promise<LeaderboardEntry[]> {
  const { entries } = await getLeaderboardPaginated(duration, limit, offset);
  return entries;
}

export async function getTopScoresByDuration(): Promise<{
  [key: number]: LeaderboardEntry[];
}> {
  const durations = [15, 30, 60, 120];
  const results: { [key: number]: LeaderboardEntry[] } = {};

  // Fetch top 10 for each duration
  await Promise.all(
    durations.map(async (duration) => {
      const { entries } = await getLeaderboardPaginated(duration, 10, 0);
      results[duration] = entries;
    })
  );

  return results;
}

export type LeaderboardRowDeltaType = 'insert' | 'move' | 'steady';

export interface LeaderboardRowDelta {
  type: LeaderboardRowDeltaType;
  previousRank?: number;
}

export function compareLeaderboardEntries(a: LeaderboardEntry, b: LeaderboardEntry): number {
  if (b.wpm !== a.wpm) {
    return b.wpm - a.wpm;
  }
  if (b.accuracy !== a.accuracy) {
    return b.accuracy - a.accuracy;
  }
  const timeA = Date.parse(a.created_at);
  const timeB = Date.parse(b.created_at);
  if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }
  if (a.created_at !== b.created_at) {
    return a.created_at.localeCompare(b.created_at);
  }
  return a.id.localeCompare(b.id);
}

export function sortAndRankLeaderboardEntries(
  entries: LeaderboardEntry[],
  startRank: number = 1
): LeaderboardEntry[] {
  const deduped = new Map<string, LeaderboardEntry>();
  for (const entry of entries) {
    if (!deduped.has(entry.id)) {
      deduped.set(entry.id, entry);
    }
  }
  return Array.from(deduped.values())
    .sort(compareLeaderboardEntries)
    .map((entry, index) => ({
      ...entry,
      rank: startRank + index,
    }));
}

export function getLeaderboardPageBounds(
  total: number,
  page: number,
  pageSize: number
): { currentPage: number; totalPages: number; startRank: number; endRank: number } {
  const safePageSize = Math.max(1, pageSize);
  const safeTotal = Math.max(0, total);
  const totalPages = Math.max(1, Math.ceil(safeTotal / safePageSize));
  const currentPage = Math.min(Math.max(1, Math.floor(page)), totalPages);
  if (safeTotal === 0) {
    return { currentPage: 1, totalPages: 1, startRank: 0, endRank: 0 };
  }
  const startRank = (currentPage - 1) * safePageSize + 1;
  const endRank = Math.min(safeTotal, currentPage * safePageSize);
  return { currentPage, totalPages, startRank, endRank };
}

export function classifyLeaderboardRowDeltas(
  previousRows: LeaderboardEntry[],
  nextRows: LeaderboardEntry[],
  options: {
    isInitialLoad?: boolean;
    windowChanged?: boolean;
    ignoreInsertIds?: Iterable<string>;
  } = {}
): {
  deltas: Record<string, LeaderboardRowDelta>;
  insertedCount: number;
  movedCount: number;
  removedCount: number;
  changed: boolean;
} {
  if (options.isInitialLoad || options.windowChanged || previousRows.length === 0) {
    return {
      deltas: {},
      insertedCount: 0,
      movedCount: 0,
      removedCount: 0,
      changed: false,
    };
  }

  const ignoredInserts = new Set(options.ignoreInsertIds ?? []);
  const previousById = new Map<string, number>();
  const nextIds = new Set(nextRows.map((entry) => entry.id));
  const deltas: Record<string, LeaderboardRowDelta> = {};

  let insertedCount = 0;
  let movedCount = 0;
  let removedCount = 0;

  previousRows.forEach((entry, index) => {
    previousById.set(entry.id, entry.rank ?? index + 1);
    if (!nextIds.has(entry.id)) {
      removedCount += 1;
    }
  });

  nextRows.forEach((entry, index) => {
    const previousRank = previousById.get(entry.id);
    const nextRank = entry.rank ?? index + 1;

    if (previousRank === undefined) {
      if (ignoredInserts.has(entry.id)) {
        deltas[entry.id] = { type: 'steady' };
        return;
      }
      deltas[entry.id] = { type: 'insert' };
      insertedCount += 1;
      return;
    }

    if (previousRank !== nextRank) {
      deltas[entry.id] = { type: 'move', previousRank };
      movedCount += 1;
      return;
    }

    deltas[entry.id] = { type: 'steady', previousRank };
  });

  return {
    deltas,
    insertedCount,
    movedCount,
    removedCount,
    changed: insertedCount + movedCount + removedCount > 0,
  };
}

export function buildMiniLeaderboardDisplay(
  topEntries: LeaderboardEntry[],
  options: {
    previewSize?: number;
    latestResult?: LeaderboardEntry | null;
  } = {}
): { rows: LeaderboardEntry[]; pinnedEntry: LeaderboardEntry | null } {
  const previewSize = options.previewSize ?? 10;
  const rows = sortAndRankLeaderboardEntries(topEntries, 1).slice(0, previewSize);
  const latestResult = options.latestResult ?? null;
  if (!latestResult) {
    return { rows, pinnedEntry: null };
  }
  const alreadyShown = rows.some((entry) => entry.id === latestResult.id);
  return {
    rows,
    pinnedEntry: alreadyShown ? null : latestResult,
  };
}

export function getRealtimeReconnectDelayMs(
  attempt: number,
  baseMs: number = 2000,
  maxMs: number = 30000
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(maxMs, baseMs * 2 ** safeAttempt);
}

function buildBetterScoreFilter(wpm: number, accuracy: number, createdAt: string): string {
  return `wpm.gt.${wpm},and(wpm.eq.${wpm},accuracy.gt.${accuracy}),and(wpm.eq.${wpm},accuracy.eq.${accuracy},created_at.lt."${createdAt}")`;
}

export async function getResultRank(
  resultId: string,
  duration: number,
  supabaseClient?: SupabaseClient
): Promise<{ rank: number; total: number } | null> {
  const supabase = supabaseClient ?? createClient();

  const { data: runRow, error: runError } = await supabase
    .from('typing_results')
    .select('wpm, accuracy, created_at')
    .eq('id', resultId)
    .eq('duration', duration)
    .maybeSingle();

  if (runError || !runRow) {
    return null;
  }

  const [{ count: betterCount, error: countError }, { count: totalCount }] = await Promise.all([
    supabase
      .from('typing_results')
      .select('*', { count: 'exact', head: true })
      .eq('duration', duration)
      .or(buildBetterScoreFilter(runRow.wpm, runRow.accuracy, runRow.created_at)),
    supabase
      .from('typing_results')
      .select('user_id', { count: 'exact', head: true })
      .eq('duration', duration),
  ]);

  if (countError) {
    return null;
  }

  return {
    rank: (betterCount || 0) + 1,
    total: totalCount || 0,
  };
}

export async function getUserRank(
  userId: string,
  duration: number,
  supabaseClient?: SupabaseClient
): Promise<{ rank: number; total: number } | null> {
  const supabase = supabaseClient ?? createClient();

  // Get user's best score for this duration
  const { data: userBest, error: userError } = await supabase
    .from('typing_results')
    .select('wpm, accuracy, created_at')
    .eq('user_id', userId)
    .eq('duration', duration)
    .order('wpm', { ascending: false })
    .order('accuracy', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(1)
    .single();

  if (userError || !userBest) {
    return null;
  }

  const [{ count: betterCount, error: countError }, { count: totalCount }] = await Promise.all([
    supabase
      .from('typing_results')
      .select('*', { count: 'exact', head: true })
      .eq('duration', duration)
      .or(buildBetterScoreFilter(userBest.wpm, userBest.accuracy, userBest.created_at)),
    supabase
      .from('typing_results')
      .select('user_id', { count: 'exact', head: true })
      .eq('duration', duration),
  ]);

  if (countError) {
    return null;
  }

  return {
    rank: (betterCount || 0) + 1,
    total: totalCount || 0,
  };
}

// Subscribe to real-time updates
export function subscribeToLeaderboard(
  duration: number,
  callback: (entry: LeaderboardEntry) => void
) {
  const supabase = createClient();

  const channel = supabase
    .channel(`leaderboard-${duration}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'typing_results',
        filter: `duration=eq.${duration}`,
      },
      (payload) => {
        void (async () => {
          const { data: userData } = await supabase
            .from('typing_results')
            .select('id, user_id, wpm, accuracy, created_at')
            .eq('id', payload.new.id)
            .single();

          if (userData) {
            const { data: publicProfile } = await supabase
              .from('public_profiles')
              .select('username')
              .eq('id', userData.user_id)
              .maybeSingle();

            const username = publicProfile?.username || 'Anonymous';

            callback({
              id: userData.id,
              user_id: userData.user_id,
              username: username,
              wpm: userData.wpm,
              accuracy: userData.accuracy,
              created_at: userData.created_at,
            });
          }
        })();
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
