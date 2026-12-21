'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import AppLink from '@/components/AppLink';
import {
  Trophy,
  Zap,
  Loader2,
  Sword,
  TrendingUp,
  TrendingDown,
  X,
  ArrowLeft,
  LogIn,
} from 'lucide-react';
import {
  clearStoredActiveMatch,
  readStoredActiveMatch,
  useMultiplayerMatch,
} from '@/hooks/useMultiplayerMatch';
import { MatchArena } from '@/components/Multiplayer/MatchArena';
import { useRankedProfileStats } from '@/hooks/useRankedProfileStats';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';
import { useSupabase } from '@/components/SupabaseProvider';
import { createMultiplayerService } from '@/services/multiplayerService';

export default function MultiplayerPage() {
  const { supabase } = useSupabase();
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [forfeitNotice, setForfeitNotice] = useState<string | null>(null);
  const checkedForfeitRef = useRef(false);
  const {
    stats: rankedStats,
    isLoading: rankedStatsLoading,
    error: rankedStatsError,
    userId,
  } = useRankedProfileStats(refreshTrigger);
  const { value: animatedElo, trend: eloTrend } = useAnimatedNumber(
    rankedStats?.elo_rating ?? null
  );
  const [eloChangeNotification, setEloChangeNotification] = useState<{
    amount: number;
    visible: boolean;
  } | null>(null);
  const previousEloRef = useRef<number | null>(null);
  const {
    phase,
    match,
    me,
    opponent,
    wordSequence,
    opponentWordStatuses,
    completionReason,
    error,
    startQueue,
    cancelQueue,
    updatePlayer,
    broadcastWordDiffs,
    finalizeMatch,
    resetMatch,
  } = useMultiplayerMatch(rankedStats?.elo_rating ?? null);

  useEffect(() => {
    if (checkedForfeitRef.current || !userId || rankedStatsLoading || phase !== 'idle') {
      return;
    }

    const stored = readStoredActiveMatch();
    if (!stored) {
      checkedForfeitRef.current = true;
      return;
    }

    if (stored.userId !== userId) {
      return;
    }

    checkedForfeitRef.current = true;
    clearStoredActiveMatch();

    let cancelled = false;
    const service = createMultiplayerService(supabase);
    void service.fetchMatch(stored.matchId).then((bundle) => {
      if (cancelled || !bundle) {
        return;
      }
      if (bundle.match.state === 'completed' && bundle.me?.result === 'loss') {
        const currentElo = rankedStats?.elo_rating;
        const eloDrop =
          stored.eloBefore !== null &&
          typeof currentElo === 'number' &&
          currentElo < stored.eloBefore
            ? stored.eloBefore - currentElo
            : null;
        setForfeitNotice(
          eloDrop !== null
            ? `You forfeited your previous match (-${eloDrop} ELO)`
            : 'You forfeited your previous match'
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [userId, rankedStatsLoading, rankedStats?.elo_rating, phase, supabase]);

  // Track ELO changes and show notification
  useEffect(() => {
    if (!rankedStats?.elo_rating) return;

    if (previousEloRef.current === null) {
      previousEloRef.current = rankedStats.elo_rating;
      return;
    }

    const change = rankedStats.elo_rating - previousEloRef.current;
    if (change !== 0) {
      setEloChangeNotification({ amount: change, visible: true });
      previousEloRef.current = rankedStats.elo_rating;

      // Auto-hide after 5 seconds
      const timer = setTimeout(() => {
        setEloChangeNotification((prev) => (prev ? { ...prev, visible: false } : null));
      }, 5000);

      return () => clearTimeout(timer);
    }
  }, [rankedStats?.elo_rating]);

  const inMatch = useMemo(
    () => match && me && (phase === 'playing' || phase === 'completed'),
    [match, me, phase]
  );
  const fallbackStats = {
    elo_rating: rankedStats?.elo_rating ?? 1000,
    wins: rankedStats?.wins ?? 0,
    losses: rankedStats?.losses ?? 0,
    draws: rankedStats?.draws ?? 0,
    matches_played: rankedStats?.matches_played ?? 0,
  };
  const matchesPlayed = fallbackStats.matches_played ?? 0;
  const wins = fallbackStats.wins ?? 0;
  const losses = fallbackStats.losses ?? 0;
  const winRateBase = matchesPlayed > 0 ? `${Math.round((wins / matchesPlayed) * 100)}%` : '--%';
  const winRateDisplay = rankedStatsLoading && !rankedStats ? '...' : winRateBase;
  const winsDisplay = rankedStatsLoading && !rankedStats ? '...' : wins.toString();
  const lossesDisplay = rankedStatsLoading && !rankedStats ? '...' : losses.toString();
  const eloValue = Math.round(animatedElo ?? fallbackStats.elo_rating ?? 1000).toLocaleString();
  const eloValueClass = `text-2xl sm:text-3xl font-bold mb-1 tabular-nums transition-colors duration-200 ${
    eloTrend === 'up' ? 'text-green-400' : eloTrend === 'down' ? 'text-red-400' : 'text-yellow-500'
  }`;

  // Track original ELO before match starts
  const [originalElo, setOriginalElo] = useState<number | null>(null);
  useEffect(() => {
    if (
      phase === 'playing' &&
      originalElo === null &&
      typeof rankedStats?.elo_rating === 'number'
    ) {
      setOriginalElo(rankedStats.elo_rating);
    }
    if (phase !== 'playing' && phase !== 'completed') {
      setOriginalElo(null);
    }
  }, [phase, rankedStats?.elo_rating, originalElo]);

  if (inMatch && match && me) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-100">
        <MatchArena
          match={match}
          me={me}
          opponent={opponent ?? null}
          words={wordSequence}
          opponentWordStatuses={opponentWordStatuses}
          completionReason={completionReason}
          phase={phase}
          error={error}
          onUpdate={updatePlayer}
          onWordDiffs={broadcastWordDiffs}
          onFinishedLocally={finalizeMatch}
          onBackToLobby={async () => {
            await resetMatch();
            setRefreshTrigger((prev) => prev + 1);
          }}
        />
      </div>
    );
  }

  const isQueueing = phase === 'queueing';
  const isQueued = phase === 'queued';
  const isLoggedOut = !rankedStatsLoading && !userId;

  return (
    <div className="min-h-screen bg-zinc-900 wr-bg-primary wr-text-primary">
      {eloChangeNotification && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-20 right-4 z-50 transition-opacity duration-200 ${
            eloChangeNotification.visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div
            className={`flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border bg-zinc-900 ${
              eloChangeNotification.amount > 0 ? 'border-green-500/40' : 'border-red-500/40'
            }`}
          >
            <div
              className={`p-2 rounded-lg ${
                eloChangeNotification.amount > 0 ? 'bg-green-500/15' : 'bg-red-500/15'
              }`}
            >
              {eloChangeNotification.amount > 0 ? (
                <TrendingUp className="w-5 h-5 text-green-400" aria-hidden="true" />
              ) : (
                <TrendingDown className="w-5 h-5 text-red-400" aria-hidden="true" />
              )}
            </div>
            <div>
              <div
                className={`text-xs font-semibold ${
                  eloChangeNotification.amount > 0 ? 'text-green-400' : 'text-red-400'
                }`}
              >
                ELO Rating Changed
              </div>
              <div
                className={`text-xl font-bold tabular-nums ${
                  eloChangeNotification.amount > 0 ? 'text-green-300' : 'text-red-300'
                }`}
              >
                {eloChangeNotification.amount > 0 ? '+' : ''}
                {eloChangeNotification.amount}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setEloChangeNotification((prev) => (prev ? { ...prev, visible: false } : null))
              }
              aria-label="Dismiss ELO notification"
              className="ml-2 p-1 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition-colors duration-150"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <main className="pt-24 pb-20 sm:pb-12 px-4">
        <div className="max-w-4xl mx-auto">
          <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-yellow-400 wr-accent">
                Ranked 1v1
              </p>
              <h1 className="mt-1 text-3xl sm:text-4xl font-bold text-zinc-100">Multiplayer</h1>
              <p className="mt-1 text-sm text-zinc-400">
                Challenge opponents in 30-second head-to-head typing duels.
              </p>
            </div>
            <span className="self-start sm:self-auto rounded-full border border-zinc-700/70 bg-zinc-800/60 px-3 py-1 text-xs font-medium text-zinc-400">
              Private rooms coming soon
            </span>
          </div>

          <div className="min-h-[360px] bg-zinc-800/50 rounded-xl border border-zinc-700/60 p-6 sm:p-8 wr-surface flex flex-col justify-center">
            {rankedStatsLoading && !userId ? (
              <div className="py-10 max-w-md mx-auto w-full space-y-4 animate-pulse">
                <div className="h-12 w-12 mx-auto rounded-xl bg-zinc-700/60" />
                <div className="h-7 w-56 mx-auto rounded bg-zinc-700/60" />
                <div className="h-4 w-72 mx-auto rounded bg-zinc-700/40" />
                <div className="flex justify-center gap-3 pt-2">
                  <div className="h-10 w-36 rounded-lg bg-zinc-700/60" />
                  <div className="h-10 w-36 rounded-lg bg-zinc-700/40" />
                </div>
              </div>
            ) : isLoggedOut ? (
              <div className="py-6 text-center max-w-md mx-auto space-y-5">
                <div className="inline-flex items-center justify-center w-12 h-12 bg-yellow-500/15 border border-yellow-500/30 rounded-xl">
                  <Sword className="w-6 h-6 text-yellow-500" aria-hidden="true" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-2xl font-bold text-zinc-100">Sign in to play ranked 1v1</h2>
                  <p className="text-sm text-zinc-400">
                    Multiplayer tracks your ELO rating, win-loss record, and match history. Sign in
                    to enter the matchmaking queue.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                  <AppLink
                    href="/login?returnTo=/multiplayer"
                    loadingMessage="Loading login…"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-yellow-500 hover:bg-yellow-400 text-zinc-950 rounded-lg font-semibold text-sm transition-colors duration-150 wr-accent-bg"
                  >
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    <span>Sign in to play</span>
                  </AppLink>
                  <AppLink
                    href="/register?returnTo=/multiplayer"
                    loadingMessage="Preparing signup…"
                    className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-2.5 bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 rounded-lg font-medium text-sm transition-colors duration-150"
                  >
                    Create account
                  </AppLink>
                </div>
              </div>
            ) : (
              <div>
                <div className="mb-6">
                  <div className="p-5 sm:p-6 bg-yellow-500/5 rounded-xl border border-yellow-500/30">
                    <div className="flex flex-col md:flex-row md:items-center gap-5">
                      <div className="p-3 bg-yellow-500/15 rounded-xl self-start">
                        <Zap className="w-6 h-6 text-yellow-500" aria-hidden="true" />
                      </div>
                      <div className="flex-1 space-y-1.5">
                        <h2 className="text-xl sm:text-2xl font-bold text-zinc-100">
                          Ranked Match
                        </h2>
                        <p className="text-sm text-zinc-400">
                          30s head-to-head run · ELO-based matchmaking
                        </p>
                      </div>
                      <div className="flex flex-col items-stretch md:items-center gap-2">
                        <button
                          type="button"
                          onClick={startQueue}
                          disabled={isQueueing || isQueued}
                          className="px-6 py-3 bg-yellow-500 text-zinc-950 rounded-lg font-semibold text-base hover:bg-yellow-400 transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed wr-accent-bg"
                        >
                          {isQueueing ? (
                            <span className="flex items-center justify-center gap-2">
                              <Loader2 className="animate-spin w-4 h-4" aria-hidden="true" />
                              Matching…
                            </span>
                          ) : isQueued ? (
                            'Searching…'
                          ) : (
                            'Find Match'
                          )}
                        </button>
                        {isQueued && (
                          <button
                            type="button"
                            onClick={cancelQueue}
                            className="text-xs text-zinc-300 hover:text-zinc-100 py-1"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {forfeitNotice && (
                  <div
                    role="alert"
                    className="mb-6 flex items-center justify-between gap-3 p-4 bg-red-500/10 border border-red-500/30 text-sm text-red-300 rounded-xl"
                  >
                    <span>{forfeitNotice}</span>
                    <button
                      type="button"
                      onClick={() => setForfeitNotice(null)}
                      aria-label="Dismiss forfeit notice"
                      className="p-1 rounded-lg text-red-300 hover:bg-red-500/20 hover:text-red-100 transition-colors duration-150"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="mb-6 p-4 bg-red-500/10 border border-red-500/30 text-sm text-red-300 rounded-xl"
                  >
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-5 bg-zinc-900/50 rounded-xl border border-zinc-700/50 tabular-nums">
                  <StatBlock label="ELO Rating" accent="text-yellow-500">
                    <div className="flex items-center justify-center gap-1.5">
                      <span className={eloValueClass}>{eloValue}</span>
                      {eloTrend === 'up' && (
                        <TrendingUp className="w-4 h-4 text-green-400" aria-hidden="true" />
                      )}
                      {eloTrend === 'down' && (
                        <TrendingDown className="w-4 h-4 text-red-400" aria-hidden="true" />
                      )}
                    </div>
                  </StatBlock>
                  <StatBlock label="Wins" value={winsDisplay} accent="text-green-400" />
                  <StatBlock label="Losses" value={lossesDisplay} accent="text-red-400" />
                  <StatBlock label="Win Rate" value={winRateDisplay} />
                </div>

                {rankedStatsError && (
                  <p role="alert" className="mt-3 text-sm text-red-400">
                    {rankedStatsError}
                  </p>
                )}

                <div className="mt-6 p-4 bg-zinc-900/50 border border-zinc-700/50 rounded-xl">
                  <div className="flex items-start gap-3">
                    <Trophy
                      className="w-5 h-5 text-yellow-500 mt-0.5 flex-shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-100 mb-1">
                        ELO Rating System
                      </h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Your skill rating adjusts based on match performance. Win against
                        higher-rated players to gain more ELO. Starting rating is 1000.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 text-center">
            <AppLink
              href="/"
              loadingMessage="Loading typing test…"
              className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-zinc-100 transition-colors duration-150"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to typing test</span>
            </AppLink>
          </div>
        </div>
      </main>
    </div>
  );
}

interface StatBlockProps {
  label: string;
  value?: string;
  accent?: string;
  children?: React.ReactNode;
}

function StatBlock({ label, value, accent, children }: StatBlockProps) {
  return (
    <div className="text-center rounded-lg bg-zinc-800/40 border border-zinc-700/40 p-3">
      <div className={`text-2xl font-bold mb-1 tabular-nums ${accent ?? 'text-zinc-100'}`}>
        {children ?? value ?? '--'}
      </div>
      <div className="text-xs text-zinc-400 uppercase tracking-wide">{label}</div>
    </div>
  );
}
