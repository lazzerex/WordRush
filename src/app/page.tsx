import { createClient } from '@/lib/supabase/server';
import { issueTypingSession } from '@/lib/typingSession';
import type { InitialTypingSession } from '@/components/TypingTest/types';
import HomeClient from './HomeClient';

// Uses cookies for auth (see account/page.tsx for the same pattern).
export const dynamic = 'force-dynamic';

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let initialSession: InitialTypingSession | null = null;
  try {
    const result = await issueTypingSession({
      supabase,
      userId: user?.id ?? null,
      duration: 30,
      language: 'en',
      theme: 'monkeytype-inspired',
    });
    if (result.ok) {
      initialSession = result.session;
    }
  } catch {
    initialSession = null;
  }

  return <HomeClient initialIsAuthenticated={!!user} initialSession={initialSession} />;
}
