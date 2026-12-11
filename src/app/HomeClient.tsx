'use client';

import dynamic from 'next/dynamic';
import { Swords } from 'lucide-react';
import AppLink from '@/components/AppLink';
import Navigation from '@/components/Navigation';

const TypingTest = dynamic(() => import('@/components/TypingTest'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div className="text-sm text-zinc-400">Loading typing test…</div>
    </div>
  ),
});

export default function HomeClient({
  initialIsAuthenticated,
}: {
  initialIsAuthenticated: boolean;
}) {
  return (
    <div className="relative min-h-screen bg-zinc-900 wr-bg-primary wr-text-primary">
      <Navigation />
      <main className="pt-20 pb-12 px-4">
        <h1 className="sr-only">WordRush Typing Test</h1>
        <TypingTest />
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4 text-xs text-zinc-400">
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
        </div>
      </main>
    </div>
  );
}
