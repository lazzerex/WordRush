'use client';

import { Swords } from 'lucide-react';
import AppLink from '@/components/AppLink';
import TypingTest from '@/components/TypingTest';
import type { InitialTypingSession } from '@/components/TypingTest/types';

export default function HomeClient({
  initialIsAuthenticated,
  initialSession = null,
}: {
  initialIsAuthenticated: boolean;
  initialSession?: InitialTypingSession | null;
}) {
  return (
    <div className="relative min-h-screen bg-zinc-900 wr-bg-primary wr-text-primary">
      <main className="pt-20 pb-24 sm:pb-12 px-4">
        <h1 className="sr-only">WordRush Typing Test</h1>
        <TypingTest initialSession={initialSession} />
        <div className="wr-focus-dim mt-8 flex flex-wrap items-center justify-center gap-4 text-xs text-zinc-400">
          <AppLink
            href="/multiplayer"
            loadingMessage="Opening multiplayer…"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/60 bg-zinc-800/40 px-3 py-1.5 text-zinc-300 hover:border-yellow-500/40 hover:text-yellow-400 transition-colors duration-150"
          >
            <Swords className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Play 1v1</span>
          </AppLink>
          {!initialIsAuthenticated && (
            <AppLink
              href="/register?returnTo=/"
              loadingMessage="Preparing signup…"
              className="text-zinc-400 hover:text-yellow-400 transition-colors duration-150"
            >
              Sign up to save scores
            </AppLink>
          )}
          <AppLink
            href="/privacy"
            loadingMessage="Loading privacy policy…"
            className="text-zinc-400 hover:text-zinc-100 transition-colors duration-150"
          >
            Privacy
          </AppLink>
        </div>
      </main>
    </div>
  );
}
