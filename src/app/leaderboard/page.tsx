import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { getLeaderboardPaginated } from '@/lib/leaderboard';
import { buildPageMetadata } from '@/lib/siteMetadata';
import { getLeaderboardFromCache } from '@/services/leaderboardCacheService';
import type { LeaderboardEntry } from '@/types/leaderboard';
import LeaderboardClient from './LeaderboardClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: 'Leaderboard',
  description:
    'Live global typing speed rankings across 15s, 30s, 60s, and 120s tests on WordRush.',
  path: '/leaderboard',
});

export default async function LeaderboardPage() {
  let initialEntries: LeaderboardEntry[] | undefined;
  let initialTotal: number | undefined;

  try {
    let result = await getLeaderboardFromCache(30, 1, 10, 'best');
    if (result === null) {
      const supabase = await createClient();
      result = await getLeaderboardPaginated(30, 10, 0, supabase, 'best');
    }
    initialEntries = result.entries;
    initialTotal = result.total;
  } catch {
    initialEntries = undefined;
    initialTotal = undefined;
  }

  return <LeaderboardClient initialEntries={initialEntries} initialTotal={initialTotal} />;
}
