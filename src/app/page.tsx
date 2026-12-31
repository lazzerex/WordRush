import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getCachedWordPool, issueTypingSession } from '@/lib/typingSession';
import type { InitialTypingSession } from '@/components/TypingTest/types';
import HomeClient from './HomeClient';

// Uses cookies for auth (see account/page.tsx for the same pattern).
export const dynamic = 'force-dynamic';

export default async function Home() {
  const cookieStore = await cookies();
  const hasAuthCookie = cookieStore
    .getAll()
    .some((cookie) => cookie.name.startsWith('sb-') || cookie.name.includes('auth-token'));

  let user: { id: string } | null = null;
  let initialSession: InitialTypingSession | null = null;

  try {
    if (hasAuthCookie) {
      const supabase = await createClient();
      const [authResult, cachedPool] = await Promise.all([
        supabase.auth.getUser(),
        getCachedWordPool('en'),
      ]);
      user = authResult.data.user;
      const result = await issueTypingSession({
        supabase,
        userId: user?.id ?? null,
        duration: 30,
        language: 'en',
        theme: 'monkeytype-inspired',
        prefetchedPool: cachedPool ?? undefined,
      });
      if (result.ok) {
        initialSession = result.session;
      }
    } else {
      const cachedPool = await getCachedWordPool('en');
      const supabase = cachedPool ? undefined : await createClient();
      const result = await issueTypingSession({
        supabase,
        userId: null,
        duration: 30,
        language: 'en',
        theme: 'monkeytype-inspired',
        prefetchedPool: cachedPool ?? undefined,
      });
      if (result.ok) {
        initialSession = result.session;
      }
    }
  } catch {
    initialSession = null;
  }

  return <HomeClient initialIsAuthenticated={!!user} initialSession={initialSession} />;
}
