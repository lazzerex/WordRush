import { ArrowLeft, Compass, Trophy } from 'lucide-react';
import AppLink from '@/components/AppLink';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="pt-28 pb-16 px-4 flex items-center justify-center">
        <div className="w-full max-w-md rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 text-center wr-surface space-y-6">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-yellow-500/30 bg-yellow-500/15 text-yellow-500">
            <Compass className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-yellow-400 tabular-nums">
              404
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100">Page not found</h1>
            <p className="text-sm text-zinc-400">
              The route you requested does not exist or may have moved.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <AppLink
              href="/"
              loadingMessage="Loading typing test…"
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-yellow-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to typing test</span>
            </AppLink>
            <AppLink
              href="/leaderboard"
              loadingMessage="Fetching leaderboard…"
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900/70 px-5 py-2.5 text-sm font-medium text-zinc-100 transition-colors duration-150 hover:bg-zinc-800"
            >
              <Trophy className="w-4 h-4" aria-hidden="true" />
              <span>Leaderboard</span>
            </AppLink>
          </div>
        </div>
      </main>
    </div>
  );
}
