import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { computeDailyStreak } from '@/lib/accountStats';
import { buildPageMetadata } from '@/lib/siteMetadata';
import type { TypingResult, UserStats } from '@/types/database';
import AccountClient, { type AccountProfile } from './AccountClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: 'Account',
  description:
    'View your WordRush personal bests, daily streak, performance trends, and ranked stats.',
  path: '/account',
  noIndex: true,
});

function buildUserStats(results: TypingResult[] | null): UserStats | null {
  if (!results) {
    return null;
  }
  if (results.length === 0) {
    return {
      totalTests: 0,
      averageWpm: 0,
      averageAccuracy: 0,
      highestWpm: 0,
      recentTests: [],
      allResults: [],
    };
  }
  const totalTests = results.length;
  const averageWpm = Math.round(results.reduce((sum, result) => sum + result.wpm, 0) / totalTests);
  const averageAccuracy = Math.round(
    results.reduce((sum, result) => sum + result.accuracy, 0) / totalTests
  );
  const highestWpm = Math.max(...results.map((result) => result.wpm));
  return {
    totalTests,
    averageWpm,
    averageAccuracy,
    highestWpm,
    recentTests: results.slice(0, 10),
    allResults: results,
  };
}

export default async function AccountPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: profile }, { data: results }] = await Promise.all([
    supabase
      .from('profiles')
      .select('elo_rating, wins, losses, draws, matches_played, last_ranked_at, is_admin')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('typing_results')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
  ]);

  const typedResults = (results as TypingResult[] | null) ?? null;
  const initialStats = buildUserStats(typedResults);
  const initialStreak = computeDailyStreak((typedResults ?? []).map((r) => r.created_at));

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <AccountClient
        user={user}
        initialProfile={(profile as AccountProfile | null) ?? null}
        initialStats={initialStats}
        initialStreak={initialStreak}
      />
    </div>
  );
}
