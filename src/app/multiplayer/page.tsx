'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Navigation from '@/components/Navigation';
import AppLink from '@/components/AppLink';
import {
  Users,
  Plus,
  Search,
  Clock,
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

type TabType = 'find-match' | 'create-room';

export default function MultiplayerPage() {
  const { supabase } = useSupabase();
  const [activeTab, setActiveTab] = useState<TabType>('find-match');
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
      <div className="min-h-screen bg-zinc-900 text-white">
        <Navigation />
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
      <Navigation />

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

      <main className="pt-24 pb-12 px-4">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 bg-yellow-500/15 rounded-xl mb-4 border border-yellow-500/30">
              <Users className="w-7 h-7 text-yellow-500" aria-hidden="true" />
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-zinc-100 mb-2">Multiplayer</h1>
            <p className="text-sm sm:text-base text-zinc-400">
              Challenge worthy opponents in ranked 1v1 typing duels
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Multiplayer modes"
            className="flex gap-2 mb-6 p-1.5 bg-zinc-800/60 rounded-xl border border-zinc-700/60"
          >
            <button
              type="button"
              role="tab"
              id="tab-find-match"
              aria-selected={activeTab === 'find-match'}
              aria-controls="panel-find-match"
              onClick={() => setActiveTab('find-match')}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors duration-150 ${
                activeTab === 'find-match'
                  ? 'bg-yellow-500 text-zinc-950 wr-accent-bg'
                  : 'text-zinc-300 hover:text-zinc-100 hover:bg-zinc-700/50'
              }`}
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Find Match</span>
            </button>
            <button
              type="button"
              role="tab"
              id="tab-create-room"
              aria-selected={activeTab === 'create-room'}
              aria-controls="panel-create-room"
              onClick={() => setActiveTab('create-room')}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors duration-150 ${
                activeTab === 'create-room'
                  ? 'bg-yellow-500 text-zinc-950 wr-accent-bg'
                  : 'text-zinc-300 hover:text-zinc-100 hover:bg-zinc-700/50'
              }`}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create Room</span>
            </button>
          </div>

          <div className="bg-zinc-800/50 rounded-xl border border-zinc-700/60 p-6 sm:p-8 wr-surface">
            {activeTab === 'find-match' && (
              <div role="tabpanel" id="panel-find-match" aria-labelledby="tab-find-match">
                {isLoggedOut ? (
                  <div className="py-10 text-center max-w-md mx-auto space-y-5">
                    <div className="inline-flex items-center justify-center w-14 h-14 bg-yellow-500/15 border border-yellow-500/30 rounded-xl">
                      <Sword className="w-7 h-7 text-yellow-500" aria-hidden="true" />
                    </div>
                    <div className="space-y-2">
                      <h2 className="text-2xl font-bold text-zinc-100">
                        Sign in to play ranked 1v1
                      </h2>
                      <p className="text-sm text-zinc-400">
                        Multiplayer tracks your ELO rating, win-loss record, and match history. Sign
                        in to enter the matchmaking queue.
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
                    <div className="text-center mb-8">
                      <div className="inline-flex items-center justify-center w-12 h-12 bg-yellow-500/15 border border-yellow-500/30 rounded-xl mb-3">
                        <Sword className="w-6 h-6 text-yellow-500" aria-hidden="true" />
                      </div>
                      <h2 className="text-2xl font-bold text-zinc-100 mb-1">Find a Match</h2>
                      <p className="text-sm text-zinc-400">
                        Get matched with players of similar ELO rating
                      </p>
                    </div>

                    <div className="mb-6">
                      <div className="p-5 sm:p-6 bg-yellow-500/5 rounded-xl border border-yellow-500/30">
                        <div className="flex flex-col md:flex-row md:items-center gap-5">
                          <div className="p-3.5 bg-yellow-500/15 rounded-xl self-start">
                            <Zap className="w-7 h-7 text-yellow-500" aria-hidden="true" />
                          </div>
                          <div className="flex-1 space-y-2">
                            <h3 className="text-xl sm:text-2xl font-bold text-zinc-100">
                              Ranked Match
                            </h3>
                            <p className="text-sm text-zinc-400">
                              30s head-to-head run • ELO-based matchmaking
                            </p>
                            <div className="flex flex-wrap gap-2 text-xs">
                              <span className="px-2.5 py-1 bg-yellow-500/15 rounded-full text-yellow-300 font-medium">
                                Competitive
                              </span>
                              <span className="px-2.5 py-1 bg-zinc-800 border border-zinc-700 rounded-full text-zinc-300">
                                1v1 duel
                              </span>
                            </div>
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
                          <h4 className="text-sm font-semibold text-zinc-100 mb-1">
                            ELO Rating System
                          </h4>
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
            )}

            {activeTab === 'create-room' && (
              <div
                role="tabpanel"
                id="panel-create-room"
                aria-labelledby="tab-create-room"
                className="py-12 text-center max-w-md mx-auto space-y-4"
              >
                <div className="inline-flex items-center justify-center w-14 h-14 bg-zinc-900 border border-zinc-700 rounded-xl">
                  <Clock className="w-7 h-7 text-yellow-500" aria-hidden="true" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-2xl font-bold text-zinc-100">Private Rooms — Coming Soon</h2>
                  <p className="text-sm text-zinc-400">
                    Custom private rooms with configurable duration and invite links are currently
                    in development. Use Ranked Match to play 1v1 right now.
                  </p>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('find-match')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 rounded-lg text-sm font-medium transition-colors duration-150"
                  >
                    <Search className="w-4 h-4" aria-hidden="true" />
                    Go to Find Match
                  </button>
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
