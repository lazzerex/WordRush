'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useSupabase } from '@/components/SupabaseProvider';
import {
  classifyLeaderboardRowDeltas,
  getLeaderboardPageBounds,
  getRealtimeReconnectDelayMs,
  getUserRank,
  sortAndRankLeaderboardEntries,
  type LeaderboardRowDelta,
  type LeaderboardScope,
} from '@/lib/leaderboard';
import type { LeaderboardEntry } from '@/types/leaderboard';
import type { User } from '@supabase/supabase-js';
import {
  Medal,
  Award,
  RefreshCcw,
  ArrowRight,
  Crown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import AppLink from '@/components/AppLink';
import { isReducedMotionPreferred } from '@/hooks/useAnimatedNumber';
import { formatRelativeOrUtcDate } from '@/lib/dateFormat';
import { logger } from '@/lib/logger';

type DurationOption = 15 | 30 | 60 | 120;
type RealtimeStatus = 'connecting' | 'live' | 'reconnecting';

interface LeaderboardChunk {
  entries: LeaderboardEntry[];
  total: number;
}

interface CachedLeaderboardChunk extends LeaderboardChunk {
  cachedAt: number;
}

interface LeaderboardClientProps {
  initialEntries?: LeaderboardEntry[];
  initialTotal?: number;
}

async function fetchLeaderboardChunk(
  duration: DurationOption,
  page: number,
  pageSize: number,
  scope: LeaderboardScope
): Promise<LeaderboardChunk | null> {
  try {
    const response = await fetch(
      `/api/leaderboard?duration=${duration}&page=${page}&pageSize=${pageSize}&scope=${scope}`
    );

    if (!response.ok) {
      logger.error('Leaderboard API error:', response.status, response.statusText);
      return null;
    }

    const result = await response.json();

    if (!result.success) {
      logger.error('Leaderboard API returned error:', result.error);
      return null;
    }

    return { entries: result.data.entries, total: result.data.total };
  } catch (error) {
    logger.error('Error loading leaderboard:', error);
    return null;
  }
}

export default function LeaderboardClient({
  initialEntries,
  initialTotal,
}: LeaderboardClientProps) {
  const PAGE_SIZE = 10;
  const PAGE_CACHE_TTL_MS = 15000;
  const ROW_TRANSITION_MS = 180;
  const DISCONNECTED_POLL_INTERVAL_MS = 15000;

  const hasInitialData = initialEntries !== undefined;
  const initialRankedEntries = hasInitialData
    ? sortAndRankLeaderboardEntries(initialEntries, 1)
    : [];

  const [selectedDuration, setSelectedDuration] = useState<DurationOption>(30);
  const [selectedScope, setSelectedScope] = useState<LeaderboardScope>('best');
  const [currentPage, setCurrentPage] = useState(1);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(initialRankedEntries);
  const [loading, setLoading] = useState(!hasInitialData);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userRank, setUserRank] = useState<{ rank: number; total: number } | null>(null);
  const [totalCount, setTotalCount] = useState(initialTotal ?? 0);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting');
  const [hasNewScores, setHasNewScores] = useState(false);
  const [offPageNewScore, setOffPageNewScore] = useState(false);
  const [rowDeltas, setRowDeltas] = useState<Record<string, LeaderboardRowDelta>>({});
  const [removedRowsCount, setRemovedRowsCount] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [clientNowMs, setClientNowMs] = useState<number | null>(null);

  const leaderboardRef = useRef<LeaderboardEntry[]>(initialRankedEntries);
  const currentPageRef = useRef(1);
  const hasSettledPageRef = useRef(hasInitialData);
  const initialHydrationPendingRef = useRef(hasInitialData);
  const pageCacheRef = useRef<Map<string, CachedLeaderboardChunk>>(new Map());
  const realtimeRefreshInFlightRef = useRef(false);
  const realtimePendingRef = useRef(false);
  const realtimePendingInsertIdRef = useRef<string | null>(null);
  const channelSeqRef = useRef(0);
  const reconnectAttemptRef = useRef(0);
  const hasConnectedOnceRef = useRef(false);
  const realtimeStatusRef = useRef<RealtimeStatus>('connecting');

  const { supabase, isInitialized } = useSupabase();

  useEffect(() => {
    leaderboardRef.current = leaderboard;
  }, [leaderboard]);

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  useEffect(() => {
    realtimeStatusRef.current = realtimeStatus;
  }, [realtimeStatus]);

  useEffect(() => {
    setClientNowMs(Date.now());
    const interval = window.setInterval(() => {
      setClientNowMs(Date.now());
    }, 60000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return;
    }

    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPrefersReducedMotion(isReducedMotionPreferred());
    update();

    const observer = typeof MutationObserver !== 'undefined' ? new MutationObserver(update) : null;
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-reduced-motion'],
    });
    media.addEventListener('change', update);
    return () => {
      media.removeEventListener('change', update);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !isInitialized) return;
    void supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
    });
  }, [supabase, isInitialized]);

  const loadPage = useCallback(
    async (
      page: number,
      source: 'initial' | 'page' | 'manual' | 'realtime',
      insertedId?: string | null
    ) => {
      if (source === 'manual') {
        setRefreshing(true);
      } else if (source === 'initial' || source === 'page') {
        setLoading(true);
      }

      const result = await fetchLeaderboardChunk(selectedDuration, page, PAGE_SIZE, selectedScope);

      if (result) {
        const startRank = (page - 1) * PAGE_SIZE + 1;
        const rankedEntries = sortAndRankLeaderboardEntries(result.entries, startRank);

        if (source === 'realtime' && hasSettledPageRef.current) {
          const deltaResult = classifyLeaderboardRowDeltas(leaderboardRef.current, rankedEntries, {
            isInitialLoad: false,
            windowChanged: false,
          });
          setRowDeltas(deltaResult.deltas);
          setRemovedRowsCount(deltaResult.removedCount);
          if (insertedId) {
            const landedOnPage = rankedEntries.some((entry) => entry.id === insertedId);
            setOffPageNewScore(!landedOnPage);
          }
        } else {
          setRowDeltas({});
          setRemovedRowsCount(0);
          setOffPageNewScore(false);
          setHasNewScores(false);
        }

        hasSettledPageRef.current = true;
        if (source === 'manual' || source === 'realtime') {
          for (const key of Array.from(pageCacheRef.current.keys())) {
            if (key.startsWith(`${selectedDuration}:`)) {
              pageCacheRef.current.delete(key);
            }
          }
        }
        pageCacheRef.current.set(`${selectedDuration}:${selectedScope}:${page}`, {
          entries: rankedEntries,
          total: result.total,
          cachedAt: Date.now(),
        });
        setLeaderboard(rankedEntries);
        setTotalCount(result.total);
        setFetchError(null);
      } else if (source === 'initial' || source === 'page') {
        setFetchError('Could not load leaderboard scores. Please try again.');
      } else if (source === 'manual') {
        setFetchError('Could not refresh leaderboard scores. Please try again.');
      }

      if (source === 'manual') {
        setRefreshing(false);
      } else if (source === 'initial' || source === 'page') {
        setLoading(false);
      }
    },
    [selectedDuration, selectedScope]
  );

  useEffect(() => {
    if (
      initialHydrationPendingRef.current &&
      selectedDuration === 30 &&
      selectedScope === 'best' &&
      currentPage === 1
    ) {
      initialHydrationPendingRef.current = false;
      pageCacheRef.current.set('30:best:1', {
        entries: leaderboardRef.current,
        total: initialTotal ?? 0,
        cachedAt: Date.now(),
      });
      return;
    }

    const cacheKey = `${selectedDuration}:${selectedScope}:${currentPage}`;
    const cached = pageCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt <= PAGE_CACHE_TTL_MS) {
      hasSettledPageRef.current = true;
      setRowDeltas({});
      setRemovedRowsCount(0);
      setHasNewScores(false);
      setOffPageNewScore(false);
      setFetchError(null);
      setLeaderboard(cached.entries);
      setTotalCount(cached.total);
      setLoading(false);
      return;
    }

    let cancelled = false;
    hasSettledPageRef.current = false;
    setRowDeltas({});
    setRemovedRowsCount(0);
    setHasNewScores(false);
    setOffPageNewScore(false);
    setFetchError(null);
    setLoading(true);

    void fetchLeaderboardChunk(selectedDuration, currentPage, PAGE_SIZE, selectedScope).then(
      (result) => {
        if (cancelled) return;
        if (result) {
          const startRank = (currentPage - 1) * PAGE_SIZE + 1;
          const rankedEntries = sortAndRankLeaderboardEntries(result.entries, startRank);
          hasSettledPageRef.current = true;
          pageCacheRef.current.set(cacheKey, {
            entries: rankedEntries,
            total: result.total,
            cachedAt: Date.now(),
          });
          setLeaderboard(rankedEntries);
          setTotalCount(result.total);
          setFetchError(null);
        } else {
          setFetchError('Could not load leaderboard scores. Please try again.');
        }
        setLoading(false);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [selectedDuration, selectedScope, currentPage, initialTotal]);

  const runRealtimeRefresh = useCallback(
    async (insertedId: string | null = null) => {
      if (realtimeRefreshInFlightRef.current) {
        realtimePendingRef.current = true;
        if (insertedId) {
          realtimePendingInsertIdRef.current = insertedId;
        }
        return;
      }

      realtimeRefreshInFlightRef.current = true;

      try {
        await loadPage(currentPageRef.current, 'realtime', insertedId);
      } finally {
        realtimeRefreshInFlightRef.current = false;

        if (realtimePendingRef.current) {
          const nextInsertedId = realtimePendingInsertIdRef.current;
          realtimePendingRef.current = false;
          realtimePendingInsertIdRef.current = null;

          if (currentPageRef.current === 1) {
            void runRealtimeRefresh(nextInsertedId);
          } else {
            setHasNewScores(true);
          }
        }
      }
    },
    [loadPage]
  );

  const loadUserRank = useCallback(async () => {
    if (!user || !supabase) {
      setUserRank(null);
      return;
    }

    const rank = await getUserRank(user.id, selectedDuration, supabase);
    setUserRank(rank);
  }, [user, selectedDuration, supabase]);

  const runRealtimeRefreshRef = useRef(runRealtimeRefresh);
  const loadUserRankRef = useRef(loadUserRank);

  useEffect(() => {
    runRealtimeRefreshRef.current = runRealtimeRefresh;
  }, [runRealtimeRefresh]);

  useEffect(() => {
    loadUserRankRef.current = loadUserRank;
  }, [loadUserRank]);

  const resolveNewScores = useCallback(() => {
    setHasNewScores(false);
    setOffPageNewScore(false);
    if (currentPageRef.current !== 1) {
      setCurrentPage(1);
    } else {
      void runRealtimeRefresh(null);
    }
  }, [runRealtimeRefresh]);

  useEffect(() => {
    if (!supabase || !isInitialized) return () => {};

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let reconnectTimer: number | null = null;
    hasConnectedOnceRef.current = false;
    reconnectAttemptRef.current = 0;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const detachChannel = () => {
      if (channel) {
        const toRemove = channel;
        channel = null;
        void supabase.removeChannel(toRemove);
      }
    };

    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer !== null) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const delay = getRealtimeReconnectDelayMs(reconnectAttemptRef.current);
      reconnectAttemptRef.current += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        if (!cancelled) {
          connectChannel();
        }
      }, delay);
    };

    const connectChannel = () => {
      if (cancelled) return;
      clearReconnectTimer();
      detachChannel();

      const channelName = `leaderboard:${selectedDuration}:${++channelSeqRef.current}`;
      const nextChannel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'typing_results',
            filter: `duration=eq.${selectedDuration}`,
          },
          (payload) => {
            void loadUserRankRef.current();
            const rawId = (payload.new as { id?: unknown } | null)?.id;
            const insertedId = typeof rawId === 'string' ? rawId : null;
            if (currentPageRef.current === 1) {
              void runRealtimeRefreshRef.current(insertedId);
            } else {
              setHasNewScores(true);
            }
          }
        )
        .subscribe((status) => {
          if (cancelled || channel !== nextChannel) return;
          if (status === 'SUBSCRIBED') {
            clearReconnectTimer();
            reconnectAttemptRef.current = 0;
            setRealtimeStatus('live');
            if (hasConnectedOnceRef.current) {
              void runRealtimeRefreshRef.current(null);
            }
            hasConnectedOnceRef.current = true;
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setRealtimeStatus('reconnecting');
            detachChannel();
            scheduleReconnect();
          }
        });

      channel = nextChannel;
    };

    const handleResume = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (realtimeStatusRef.current !== 'live') {
        reconnectAttemptRef.current = 0;
        connectChannel();
        void runRealtimeRefreshRef.current(null);
      }
    };

    const mountTimer = window.setTimeout(() => {
      if (!cancelled) {
        setRealtimeStatus('connecting');
        connectChannel();
      }
    }, 0);

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleResume);

    return () => {
      cancelled = true;
      window.clearTimeout(mountTimer);
      clearReconnectTimer();
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleResume);
      realtimePendingRef.current = false;
      realtimePendingInsertIdRef.current = null;
      detachChannel();
      setRealtimeStatus('connecting');
    };
  }, [selectedDuration, supabase, isInitialized]);

  useEffect(() => {
    if (realtimeStatus !== 'reconnecting') {
      return;
    }

    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void runRealtimeRefreshRef.current(null);
    }, DISCONNECTED_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(interval);
    };
  }, [realtimeStatus]);

  useEffect(() => {
    void loadUserRank();
  }, [loadUserRank]);

  const getMedalIcon = (rank: number) => {
    if (rank === 1) {
      return <Crown className="w-5 h-5 text-yellow-400" aria-hidden="true" />;
    }
    if (rank === 2) {
      return <Medal className="w-5 h-5 text-zinc-300" aria-hidden="true" />;
    }
    if (rank === 3) {
      return <Award className="w-5 h-5 text-orange-400" aria-hidden="true" />;
    }
    return <span className="text-sm text-zinc-400 font-semibold">#{rank}</span>;
  };

  const getRankColor = (rank: number) => {
    if (rank === 1) return 'text-yellow-400';
    if (rank === 2) return 'text-zinc-300';
    if (rank === 3) return 'text-orange-400';
    return 'text-zinc-400';
  };

  const getWpmColor = (wpm: number) => {
    if (wpm >= 100) return 'text-yellow-400';
    if (wpm >= 80) return 'text-green-400';
    if (wpm >= 60) return 'text-zinc-100';
    return 'text-zinc-300';
  };

  const isCurrentUser = (userId: string) => {
    return user?.id === userId;
  };

  const formatDate = (dateString: string) => {
    return formatRelativeOrUtcDate(dateString, clientNowMs);
  };

  const GRID_COLUMNS =
    'grid-cols-[3.25rem_minmax(0,1fr)_5.25rem_4.25rem] md:grid-cols-[5rem_minmax(0,1fr)_9rem_9rem_8rem]';
  const pageBounds = getLeaderboardPageBounds(totalCount, currentPage, PAGE_SIZE);
  const liveUpdatesEnabled = realtimeStatus === 'live';

  const handleDurationSelect = (duration: DurationOption) => {
    if (duration === selectedDuration) return;
    setCurrentPage(1);
    setSelectedDuration(duration);
  };

  const handleScopeSelect = (scope: LeaderboardScope) => {
    if (scope === selectedScope) return;
    setCurrentPage(1);
    setSelectedScope(scope);
  };

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="max-w-6xl mx-auto px-4 pt-24 pb-12 space-y-8">
        <div className="text-center space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-yellow-400 wr-accent">
            Global Leaderboard
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-zinc-100">Chase the crown</h1>
          <p className="text-sm text-zinc-400">
            Compete with WordRush typists across every duration.
          </p>
        </div>

        {user && userRank && (
          <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-6 wr-surface">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Your standing
                </p>
                <div className="mt-2 flex items-baseline gap-3 tabular-nums">
                  <span className="text-3xl sm:text-4xl font-bold text-zinc-100">
                    #{userRank.rank}
                  </span>
                  <span className="text-sm text-zinc-400">out of {userRank.total} players</span>
                </div>
                <p className="mt-1 text-sm text-zinc-400 tabular-nums">{selectedDuration}s test</p>
              </div>
              <AppLink
                href="/"
                loadingMessage="Loading typing test…"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-yellow-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
              >
                Improve rank
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </AppLink>
            </div>
          </div>
        )}

        <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-5 sm:p-6 wr-surface">
          <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-4">
            Select duration
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[15, 30, 60, 120].map((duration) => (
              <button
                key={duration}
                type="button"
                aria-pressed={selectedDuration === duration}
                onClick={() => handleDurationSelect(duration as DurationOption)}
                className={`rounded-lg border px-4 py-2.5 text-sm font-semibold tabular-nums transition-colors duration-150 ${
                  selectedDuration === duration
                    ? 'border-yellow-500/70 bg-yellow-500/15 text-yellow-400'
                    : 'border-zinc-700 bg-zinc-900/50 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100'
                }`}
              >
                {duration}s
              </button>
            ))}
          </div>
        </div>

        <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl overflow-hidden wr-surface">
          <div className="flex flex-col gap-4 border-b border-zinc-700/60 bg-zinc-900/40 p-5 sm:p-6 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-400 tabular-nums">
                  Top scores • Page {pageBounds.currentPage} of {pageBounds.totalPages} (
                  {totalCount} total)
                </p>
                {realtimeStatus === 'live' && (
                  <div
                    className="flex items-center gap-1.5 rounded-full bg-green-500/10 border border-green-500/30 px-2.5 py-0.5"
                    title="Real-time updates enabled"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-green-400" aria-hidden="true" />
                    <span className="text-xs text-green-300 font-medium">Live</span>
                  </div>
                )}
                {realtimeStatus === 'reconnecting' && (
                  <div
                    className="flex items-center gap-1.5 rounded-full bg-yellow-500/10 border border-yellow-500/30 px-2.5 py-0.5"
                    title="Reconnecting to real-time updates"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-yellow-400" aria-hidden="true" />
                    <span className="text-xs text-yellow-300 font-medium">Reconnecting</span>
                  </div>
                )}
                {hasNewScores && (
                  <button
                    type="button"
                    onClick={resolveNewScores}
                    className="inline-flex items-center gap-1.5 rounded-full border border-yellow-500/40 bg-yellow-500/10 px-2.5 py-0.5 text-xs font-semibold text-yellow-300 transition-colors duration-150 hover:bg-yellow-500/20"
                  >
                    New scores
                  </button>
                )}
                {!hasNewScores && offPageNewScore && (
                  <span className="inline-flex items-center rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 text-xs text-zinc-300">
                    New score off page
                  </span>
                )}
                {removedRowsCount > 0 && (
                  <div className="rounded-full border border-zinc-700 px-2.5 py-0.5 text-xs text-zinc-400 tabular-nums">
                    {removedRowsCount} out
                  </div>
                )}
              </div>
              <h2 className="mt-1.5 text-xl sm:text-2xl font-semibold text-zinc-100 tabular-nums">
                {selectedDuration} second test
              </h2>
              <p className="text-sm text-zinc-400">
                {liveUpdatesEnabled
                  ? 'New scores appear automatically on page 1.'
                  : realtimeStatus === 'reconnecting'
                    ? 'Reconnecting live updates; refreshing periodically.'
                    : 'Best verified runs from the community.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
              <div
                role="group"
                aria-label="Leaderboard view"
                className="inline-flex rounded-lg border border-zinc-700 bg-zinc-900/60 p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={selectedScope === 'best'}
                  onClick={() => handleScopeSelect('best')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                    selectedScope === 'best'
                      ? 'bg-yellow-500/15 text-yellow-400'
                      : 'text-zinc-300 hover:text-zinc-100'
                  }`}
                >
                  Best per player
                </button>
                <button
                  type="button"
                  aria-pressed={selectedScope === 'all'}
                  onClick={() => handleScopeSelect('all')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                    selectedScope === 'all'
                      ? 'bg-yellow-500/15 text-yellow-400'
                      : 'text-zinc-300 hover:text-zinc-100'
                  }`}
                >
                  All runs
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  void loadPage(currentPage, 'manual');
                }}
                disabled={loading || refreshing}
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900/60 px-4 py-2 text-sm font-medium text-zinc-200 transition-colors duration-150 hover:border-zinc-500 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCcw
                  className={`w-4 h-4 ${loading || refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {loading || refreshing ? 'Refreshing' : 'Refresh'}
              </button>
            </div>
          </div>

          {fetchError && leaderboard.length > 0 && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 border-b border-red-500/30 bg-red-500/10 px-6 py-3 text-sm text-red-300"
            >
              <span>{fetchError}</span>
              <button
                type="button"
                onClick={() => void loadPage(currentPage, 'manual')}
                className="rounded-lg border border-red-400/40 px-3 py-1 text-xs font-semibold text-red-200 hover:bg-red-500/20 transition-colors duration-150"
              >
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center min-h-[600px] py-16 text-zinc-400">
              <div className="h-10 w-10 rounded-full border-2 border-zinc-700 border-t-yellow-500 animate-spin" />
              <p className="mt-4 text-sm">Loading leaderboard…</p>
            </div>
          ) : fetchError && leaderboard.length === 0 ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center py-16 px-4 text-center"
            >
              <p className="text-sm text-red-300">{fetchError}</p>
              <button
                type="button"
                onClick={() => void loadPage(currentPage, 'manual')}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-yellow-400 transition-colors duration-150 wr-accent-bg"
              >
                <RefreshCcw className="w-4 h-4" aria-hidden="true" />
                Try again
              </button>
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center text-zinc-400">
              <p className="text-sm">No scores yet for this duration.</p>
              <p className="mt-1 text-xs text-zinc-400">Be the first to set the pace.</p>
              <AppLink
                href="/"
                loadingMessage="Loading typing test…"
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-yellow-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
              >
                Set a record
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </AppLink>
            </div>
          ) : (
            <div>
              <div
                role="region"
                aria-label="Leaderboard scores"
                tabIndex={0}
                className="overflow-x-auto"
              >
                <div role="table" aria-label="Leaderboard" className="w-full">
                  <div role="rowgroup">
                    <div
                      role="row"
                      className={`grid ${GRID_COLUMNS} bg-zinc-900/40 text-left text-xs font-medium uppercase tracking-wider text-zinc-400`}
                    >
                      <div role="columnheader" className="px-3 py-3 md:px-6 md:py-3.5">
                        Rank
                      </div>
                      <div role="columnheader" className="px-3 py-3 md:px-6 md:py-3.5">
                        Player
                      </div>
                      <div role="columnheader" className="px-3 py-3 md:px-6 md:py-3.5">
                        WPM
                      </div>
                      <div role="columnheader" className="px-3 py-3 md:px-6 md:py-3.5">
                        Acc
                      </div>
                      <div role="columnheader" className="hidden md:block px-6 py-3.5">
                        When
                      </div>
                    </div>
                  </div>

                  <div role="rowgroup" aria-label="Leaderboard rows">
                    {leaderboard.map((entry) => (
                      <div
                        key={entry.id}
                        role="row"
                        className={`grid ${GRID_COLUMNS} items-center border-b border-zinc-800/80 transition-colors ${
                          rowDeltas[entry.id]?.type === 'insert'
                            ? 'bg-green-500/10'
                            : rowDeltas[entry.id]?.type === 'move'
                              ? 'bg-yellow-500/5'
                              : isCurrentUser(entry.user_id)
                                ? 'bg-yellow-500/10'
                                : 'hover:bg-zinc-900/40'
                        }`}
                        style={{
                          transitionDuration: prefersReducedMotion
                            ? '0ms'
                            : `${ROW_TRANSITION_MS}ms`,
                        }}
                      >
                        <div
                          role="cell"
                          className="px-3 py-3.5 md:px-6 md:py-5 text-base md:text-lg font-semibold tabular-nums"
                        >
                          <div
                            className={`flex items-center gap-2 md:gap-3 ${getRankColor(entry.rank || 0)}`}
                          >
                            {getMedalIcon(entry.rank || 0)}
                          </div>
                        </div>
                        <div role="cell" className="px-3 py-3.5 md:px-6 md:py-5 min-w-0">
                          <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
                            <div className="hidden sm:flex h-9 w-9 items-center justify-center rounded-full bg-zinc-700 text-sm font-semibold text-zinc-100 shrink-0">
                              {entry.username.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-sm md:text-base text-zinc-100 truncate">
                                {entry.username}
                              </p>
                              {isCurrentUser(entry.user_id) && (
                                <p className="text-xs text-yellow-400">This is you</p>
                              )}
                            </div>
                          </div>
                        </div>
                        <div role="cell" className="px-3 py-3.5 md:px-6 md:py-5 tabular-nums">
                          <div className="flex items-baseline gap-1.5 md:gap-2">
                            <span
                              className={`text-lg md:text-2xl font-semibold ${getWpmColor(entry.wpm)}`}
                            >
                              {entry.wpm}
                            </span>
                            <span className="hidden md:inline text-xs uppercase tracking-wider text-zinc-400">
                              WPM
                            </span>
                          </div>
                        </div>
                        <div role="cell" className="px-3 py-3.5 md:px-6 md:py-5 tabular-nums">
                          <div className="flex items-baseline gap-2">
                            <span className="text-sm md:text-lg font-semibold text-zinc-100">
                              {entry.accuracy}%
                            </span>
                            {entry.accuracy >= 95 && (
                              <span className="hidden md:inline text-green-400 text-xs font-medium">
                                precise
                              </span>
                            )}
                          </div>
                        </div>
                        <div
                          role="cell"
                          className="hidden md:block px-6 py-5 text-sm text-zinc-400"
                        >
                          {formatDate(entry.created_at)}
                          {rowDeltas[entry.id]?.type === 'insert' && (
                            <span className="ml-2 text-green-400 font-semibold">new</span>
                          )}
                          {rowDeltas[entry.id]?.type === 'move' && (
                            <span className="ml-2 text-yellow-400 font-semibold">moved</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-700/60 bg-zinc-900/40 px-6 py-4 text-xs text-zinc-400 tabular-nums">
                <span>
                  Showing {pageBounds.startRank}–{pageBounds.endRank} of {totalCount}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={currentPage <= 1 || loading || refreshing}
                    className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-semibold text-zinc-200 transition-colors duration-150 hover:border-zinc-500 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Previous
                  </button>
                  <span className="px-2 text-xs text-zinc-300">
                    Page {pageBounds.currentPage} of {pageBounds.totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentPage((page) => Math.min(pageBounds.totalPages, page + 1))
                    }
                    disabled={currentPage >= pageBounds.totalPages || loading || refreshing}
                    className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-semibold text-zinc-200 transition-colors duration-150 hover:border-zinc-500 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="pt-2 text-center">
          <AppLink
            href="/"
            loadingMessage="Loading typing test…"
            className="inline-flex items-center gap-2 rounded-lg bg-yellow-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
          >
            Join the leaderboard
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </AppLink>
        </div>
      </main>
    </div>
  );
}
