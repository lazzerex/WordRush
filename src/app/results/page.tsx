import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { buildPageMetadata } from '@/lib/siteMetadata';
import type { TypingResult } from '@/types/database';
import ResultsClient from './ResultsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: 'Results History',
  description: 'Review and manage your saved WordRush typing test history.',
  path: '/results',
  noIndex: true,
});

export default async function ResultsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data, count } = await supabase
    .from('typing_results')
    .select(
      'id, user_id, wpm, accuracy, correct_chars, incorrect_chars, duration, theme, created_at, language',
      { count: 'exact' }
    )
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .range(0, 9);

  return (
    <ResultsClient
      user={user}
      initialResults={(data as TypingResult[] | null) ?? []}
      initialTotal={count ?? 0}
    />
  );
}
