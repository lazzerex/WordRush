import { createClient } from '@/lib/supabase/server';
import { getLeaderboardPaginated } from '@/lib/leaderboard';
import { getLeaderboardFromCache } from '@/services/leaderboardCacheService';
import type { LeaderboardEntry } from '@/types/leaderboard';
import LeaderboardClient from './LeaderboardClient';

export const dynamic = 'force-dynamic';

export default async function LeaderboardPage() {
  let initialEntries: LeaderboardEntry[] | undefined;
  let initialTotal: number | undefined;

  try {
    let result = await getLeaderboardFromCache(30, 1, 10);
    if (result === null) {
      const supabase = await createClient();
      result = await getLeaderboardPaginated(30, 10, 0, supabase);
    }
    initialEntries = result.entries;
    initialTotal = result.total;
  } catch {
    initialEntries = undefined;
    initialTotal = undefined;
  }

  return <LeaderboardClient initialEntries={initialEntries} initialTotal={initialTotal} />;
}
