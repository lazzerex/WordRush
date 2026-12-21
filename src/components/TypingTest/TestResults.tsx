/**
 * TestResults Component
 * Displays test completion screen with stats and actions
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Coins, Eye, Trophy, ChevronRight, Globe } from 'lucide-react';
import StatsChart from '../StatsChart';
import AppLink from '../AppLink';
import {
  buildMiniLeaderboardDisplay,
  classifyLeaderboardRowDeltas,
  getResultRank,
  type LeaderboardRowDelta,
} from '@/lib/leaderboard';
import { logger } from '@/lib/logger';
import type { LeaderboardEntry } from '@/types/leaderboard';
import type { WpmBucket } from './types';
import { isReducedMotionPreferred, useAnimatedNumber } from '@/hooks/useAnimatedNumber';

interface TestResultsProps {
  wpm: number;
  accuracy: number;
  correctChars: number;
  incorrectChars: number;
  duration: number;
  elapsedMs?: number;
  mode?: 'time' | 'words' | 'custom';
  isNewPersonalBest?: boolean;
  wpmHistory?: WpmBucket[];
  coinsEarned?: number | null;
  isGuest?: boolean;
  isPracticeMode?: boolean;
  practiceModeLabel?: string;
  isSaving?: boolean;
  saveFailed?: boolean;
  onRetrySave?: () => void;
  latestResultId?: string | null;
  latestResultUserId?: string | null;
  latestResultCreatedAt?: string | null;
  onReset: () => void;
}

export const TestResults: React.FC<TestResultsProps> = ({
  wpm,
  accuracy,
  correctChars,
  incorrectChars,
  duration,
  elapsedMs,
  mode = 'time',
  isNewPersonalBest = false,
  wpmHistory,
  coinsEarned,
  isGuest,
  isPracticeMode = false,
  practiceModeLabel,
  isSaving,
  saveFailed,
  onRetrySave,
  latestResultId,
  latestResultUserId,
  latestResultCreatedAt,
  onReset,
}) => {
  const PREVIEW_SIZE = 10;
  const MIN_REFRESH_INTERVAL_MS = 3500;
  const LIVE_REFRESH_INTERVAL_MS = 5000;
  const UPDATE_HINT_TTL_MS = 2200;
  const ROW_TRANSITION_MS = 180;

  const [showLeaderboard, setShowLeaderboard] = useState(!isPracticeMode);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);
  const [refreshingLeaderboard, setRefreshingLeaderboard] = useState(false);
  const [previewEntries, setPreviewEntries] = useState<LeaderboardEntry[]>([]);
  const [pinnedEntry, setPinnedEntry] = useState<LeaderboardEntry | null>(null);
  const [updateHint, setUpdateHint] = useState<'updating' | 'new' | null>(null);
  const [rowDeltas, setRowDeltas] = useState<Record<string, LeaderboardRowDelta>>({});
  const [removedRowsCount, setRemovedRowsCount] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const { value: animatedCoinsEarned } = useAnimatedNumber(coinsEarned ?? 0, 420, 0);

  const inFlightRef = useRef(false);
  const pendingRefreshRef = useRef(false);
  const scheduledRefreshRef = useRef<number | null>(null);
  const updateHintTimerRef = useRef<number | null>(null);
  const lastRefreshAtRef = useRef(0);
  const previewEntriesRef = useRef<LeaderboardEntry[]>([]);
  const hasSettledInitialRef = useRef(false);
  const settledDurationRef = useRef<number | null>(null);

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
    previewEntriesRef.current = previewEntries;
  }, [previewEntries]);

  const clearUpdateHintTimer = useCallback(() => {
    if (updateHintTimerRef.current !== null) {
      window.clearTimeout(updateHintTimerRef.current);
      updateHintTimerRef.current = null;
    }
  }, []);

  const queueUpdateHintClear = useCallback(() => {
    clearUpdateHintTimer();
    updateHintTimerRef.current = window.setTimeout(() => {
      setUpdateHint(null);
      updateHintTimerRef.current = null;
    }, UPDATE_HINT_TTL_MS);
  }, [UPDATE_HINT_TTL_MS, clearUpdateHintTimer]);

  const loadMiniLeaderboard = useCallback(async () => {
    if (isPracticeMode) {
      setLoadingLeaderboard(false);
      return;
    }

    if (inFlightRef.current) {
      pendingRefreshRef.current = true;
      return;
    }

    inFlightRef.current = true;

    const isWindowSwitch = !hasSettledInitialRef.current || settledDurationRef.current !== duration;
    const hasExistingRows = !isWindowSwitch && previewEntriesRef.current.length > 0;
    if (hasExistingRows) {
      setRefreshingLeaderboard(true);
      setUpdateHint('updating');
    } else {
      setLoadingLeaderboard(true);
    }

    try {
      const topResponse = await fetch(
        `/api/leaderboard?duration=${duration}&page=1&pageSize=${PREVIEW_SIZE}`
      );
      const topPayload = await topResponse.json();

      if (!topResponse.ok || !topPayload?.success) {
        if (!hasExistingRows) {
          setPreviewEntries([]);
          setPinnedEntry(null);
        }
        return;
      }

      const topEntries: LeaderboardEntry[] = topPayload.data.entries || [];
      const latestInTop =
        !!latestResultId && topEntries.slice(0, PREVIEW_SIZE).some((e) => e.id === latestResultId);

      let latestRunRank: number | undefined;
      if (latestResultId && !latestInTop) {
        const resultRank = await getResultRank(latestResultId, duration);
        latestRunRank = resultRank?.rank;
      }

      const latestCandidate: LeaderboardEntry | null = latestResultId
        ? {
            id: latestResultId,
            user_id: latestResultUserId || 'current-user',
            username: 'You',
            wpm,
            accuracy,
            created_at: latestResultCreatedAt || new Date().toISOString(),
            rank: latestRunRank,
          }
        : null;

      const { rows: nextEntries, pinnedEntry: nextPinnedEntry } = buildMiniLeaderboardDisplay(
        topEntries,
        {
          previewSize: PREVIEW_SIZE,
          latestResult: latestCandidate,
        }
      );

      const previousRows = isWindowSwitch ? [] : previewEntriesRef.current;
      const { deltas, removedCount, changed } = classifyLeaderboardRowDeltas(
        previousRows,
        nextEntries,
        {
          isInitialLoad: isWindowSwitch,
          ignoreInsertIds: latestResultId ? [latestResultId] : [],
        }
      );

      hasSettledInitialRef.current = true;
      settledDurationRef.current = duration;
      setPreviewEntries(nextEntries);
      setPinnedEntry(nextPinnedEntry);
      setRowDeltas(deltas);
      setRemovedRowsCount(removedCount);

      if (hasExistingRows && changed) {
        setUpdateHint('new');
        queueUpdateHintClear();
      } else {
        clearUpdateHintTimer();
        setUpdateHint(null);
      }
    } catch (error) {
      logger.error('Failed to load mini leaderboard:', error);
      if (!hasExistingRows) {
        setPreviewEntries([]);
        setPinnedEntry(null);
      }
      clearUpdateHintTimer();
      setUpdateHint(null);
    } finally {
      inFlightRef.current = false;
      lastRefreshAtRef.current = Date.now();
      setLoadingLeaderboard(false);
      setRefreshingLeaderboard(false);

      if (pendingRefreshRef.current) {
        pendingRefreshRef.current = false;
        const elapsed = Date.now() - lastRefreshAtRef.current;
        const wait = Math.max(0, MIN_REFRESH_INTERVAL_MS - elapsed);

        if (scheduledRefreshRef.current === null) {
          scheduledRefreshRef.current = window.setTimeout(() => {
            scheduledRefreshRef.current = null;
            void loadMiniLeaderboard();
          }, wait);
        }
      }
    }
  }, [
    isPracticeMode,
    PREVIEW_SIZE,
    MIN_REFRESH_INTERVAL_MS,
    duration,
    latestResultCreatedAt,
    latestResultId,
    latestResultUserId,
    wpm,
    accuracy,
    queueUpdateHintClear,
    clearUpdateHintTimer,
  ]);

  const requestMiniLeaderboardRefresh = useCallback(
    (force = false) => {
      if (!showLeaderboard) {
        return;
      }

      if (inFlightRef.current) {
        pendingRefreshRef.current = true;
        return;
      }

      const elapsed = Date.now() - lastRefreshAtRef.current;
      if (!force && elapsed < MIN_REFRESH_INTERVAL_MS) {
        const wait = MIN_REFRESH_INTERVAL_MS - elapsed;
        if (scheduledRefreshRef.current === null) {
          scheduledRefreshRef.current = window.setTimeout(() => {
            scheduledRefreshRef.current = null;
            void loadMiniLeaderboard();
          }, wait);
        }
        return;
      }

      void loadMiniLeaderboard();
    },
    [MIN_REFRESH_INTERVAL_MS, showLeaderboard, loadMiniLeaderboard]
  );

  useEffect(() => {
    if (isPracticeMode) {
      return;
    }
    requestMiniLeaderboardRefresh(true);
  }, [isPracticeMode, requestMiniLeaderboardRefresh]);

  useEffect(() => {
    if (isPracticeMode || !showLeaderboard) {
      return;
    }

    const warmupTimer = setTimeout(() => {
      requestMiniLeaderboardRefresh(false);
    }, 1200);

    const interval = setInterval(() => {
      requestMiniLeaderboardRefresh(false);
    }, LIVE_REFRESH_INTERVAL_MS);

    return () => {
      clearTimeout(warmupTimer);
      clearInterval(interval);
    };
  }, [isPracticeMode, showLeaderboard, LIVE_REFRESH_INTERVAL_MS, requestMiniLeaderboardRefresh]);

  useEffect(() => {
    return () => {
      if (scheduledRefreshRef.current !== null) {
        window.clearTimeout(scheduledRefreshRef.current);
      }
      clearUpdateHintTimer();
    };
  }, [clearUpdateHintTimer]);

  const rowsToRender = useMemo(() => previewEntries, [previewEntries]);

  const isLatestEntry = (entry: LeaderboardEntry) => {
    return !!latestResultId && entry.id === latestResultId;
  };

  return (
    <div className="animate-fadeIn">
      <div className="bg-zinc-800/40 border border-zinc-700/60 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="text-left space-y-0.5">
            <h2 className="text-xl sm:text-2xl font-bold text-zinc-100">
              {isPracticeMode ? 'Practice Complete' : 'Test Complete'}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400">
              {isPracticeMode
                ? practiceModeLabel || 'Custom practice run complete.'
                : 'Your score is in. Check where you landed.'}
            </p>
          </div>

          {!isPracticeMode && (
            <button
              type="button"
              onClick={() => setShowLeaderboard((current) => !current)}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900/60 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-300 transition-colors duration-150 hover:border-zinc-500 hover:text-zinc-100"
              aria-label={showLeaderboard ? 'Hide leaderboard' : 'Show leaderboard'}
              title={showLeaderboard ? 'Hide leaderboard' : 'Show leaderboard'}
            >
              {showLeaderboard ? (
                <>
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="sr-only">Hide leaderboard</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Show leaderboard</span>
                </>
              )}
            </button>
          )}
        </div>

        <div
          className={`grid gap-5 ${!isPracticeMode && showLeaderboard ? 'grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]' : 'grid-cols-1'}`}
        >
          <div className="space-y-4">
            {isSaving && (
              <div className="flex items-center justify-center gap-2 text-xs text-zinc-400">
                <RotateCcw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Saving result…</span>
              </div>
            )}
            {!isSaving && saveFailed && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-zinc-700 bg-zinc-900/60 px-3 py-2 text-xs text-zinc-300"
              >
                <span>Result not saved to your account. Your stats above are still yours.</span>
                {onRetrySave && (
                  <button
                    type="button"
                    onClick={onRetrySave}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-600 px-2.5 py-1 font-semibold text-zinc-200 transition-colors duration-150 hover:border-zinc-500 hover:bg-zinc-800"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    Retry
                  </button>
                )}
              </div>
            )}
            {isPracticeMode && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-3 py-2 text-xs text-yellow-200"
              >
                <span>Practice mode: custom settings are not ranked on the leaderboard.</span>
              </div>
            )}
            {!isPracticeMode && !isSaving && !saveFailed && isGuest && (
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900/60 px-3 py-2 text-xs text-zinc-300">
                <span>Sign in to save this score and appear on the leaderboard.</span>
                <AppLink
                  href="/login?returnTo=/"
                  loadingMessage="Loading login…"
                  className="font-semibold text-yellow-400 hover:text-yellow-300 transition-colors duration-150"
                >
                  Sign in
                </AppLink>
              </div>
            )}

            {typeof coinsEarned === 'number' && coinsEarned > 0 && (
              <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl px-4 py-2.5">
                <div className="flex items-center justify-center gap-2.5">
                  <Coins className="w-5 h-5 text-yellow-500" aria-hidden="true" />
                  <span className="text-lg font-bold text-yellow-500 tabular-nums">
                    +{Math.round(animatedCoinsEarned)} WRCoins
                  </span>
                  <span className="text-xs text-zinc-400">added to your balance</span>
                </div>
              </div>
            )}

            <div>
              <StatsChart
                wpm={wpm}
                accuracy={accuracy}
                correctChars={correctChars}
                incorrectChars={incorrectChars}
                duration={duration}
                elapsedMs={elapsedMs}
                mode={mode}
                isPracticeMode={isPracticeMode}
                practiceModeLabel={practiceModeLabel}
                isNewPersonalBest={isNewPersonalBest}
                wpmHistory={wpmHistory}
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onReset}
                className="px-6 py-2.5 bg-yellow-500 text-zinc-950 rounded-lg hover:bg-yellow-400 transition-colors duration-150 font-semibold flex items-center gap-2 wr-accent-bg"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Try Again
              </button>
              <span className="hidden sm:inline-flex items-center gap-1 text-xs text-zinc-400">
                <kbd className="rounded border border-zinc-700 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                  Tab
                </kbd>
                <span>+</span>
                <kbd className="rounded border border-zinc-700 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                  Enter
                </kbd>
              </span>
            </div>
          </div>

          {!isPracticeMode && showLeaderboard && (
            <div className="rounded-xl border border-zinc-700/70 bg-zinc-900/50 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-zinc-400">Live leaderboard</p>
                  <h3 className="text-base font-semibold text-zinc-100 flex items-center gap-2 tabular-nums">
                    <Trophy className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                    Top {PREVIEW_SIZE} for {duration}s
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <div className="min-h-[24px]">
                    {refreshingLeaderboard || updateHint === 'new' || removedRowsCount > 0 ? (
                      <span className="inline-flex items-center rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 text-xs text-zinc-300">
                        {refreshingLeaderboard || updateHint === 'updating'
                          ? 'Updating'
                          : updateHint === 'new'
                            ? 'New scores'
                            : `${removedRowsCount} out`}
                      </span>
                    ) : null}
                  </div>

                  <AppLink
                    href={`/leaderboard?duration=${duration}`}
                    loadingMessage="Loading leaderboard..."
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-zinc-100 hover:border-zinc-500 transition-colors duration-150"
                  >
                    See full
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </AppLink>
                </div>
              </div>

              <div className="space-y-1.5">
                {loadingLeaderboard && rowsToRender.length === 0 ? (
                  <div className="space-y-1.5">
                    {Array.from({ length: PREVIEW_SIZE }).map((_, index) => (
                      <div
                        key={`skeleton-${index}`}
                        className="h-9 rounded-lg bg-zinc-800/70 animate-pulse-soft"
                      />
                    ))}
                  </div>
                ) : rowsToRender.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 text-sm text-zinc-400">
                    No scores yet. Set the first record.
                  </div>
                ) : (
                  rowsToRender.map((entry, index) => {
                    const highlighted = isLatestEntry(entry);
                    const delta = rowDeltas[entry.id];

                    return (
                      <div
                        key={entry.id}
                        className={`flex items-center justify-between rounded-lg border px-3 py-1.5 transition-colors ${
                          highlighted
                            ? 'border-yellow-500/60 bg-yellow-500/10'
                            : delta?.type === 'insert'
                              ? 'border-green-500/40 bg-green-500/10'
                              : delta?.type === 'move'
                                ? 'border-yellow-500/40 bg-yellow-500/5'
                                : 'border-zinc-800 bg-zinc-900/40'
                        }`}
                        style={{
                          transitionDelay: prefersReducedMotion ? '0ms' : `${index * 30}ms`,
                          transitionDuration: prefersReducedMotion
                            ? '0ms'
                            : `${ROW_TRANSITION_MS}ms`,
                        }}
                      >
                        <div className="min-w-0 flex items-center gap-2 text-sm">
                          <span
                            className={`w-7 shrink-0 font-semibold tabular-nums ${highlighted ? 'text-yellow-300' : 'text-zinc-300'}`}
                          >
                            #{entry.rank || '-'}
                          </span>
                          <span
                            className={`truncate ${highlighted ? 'text-yellow-200 font-medium' : 'text-zinc-200'}`}
                          >
                            {highlighted ? 'You' : entry.username}
                          </span>
                          {delta?.type === 'insert' && !highlighted && (
                            <span className="text-[11px] font-medium text-green-400">new</span>
                          )}
                          {delta?.type === 'move' && (
                            <span className="text-[11px] text-yellow-400">
                              #{delta.previousRank || '-'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-right tabular-nums shrink-0">
                          <span
                            className={`text-sm font-semibold ${highlighted ? 'text-yellow-300' : 'text-zinc-100'}`}
                          >
                            {entry.wpm} WPM
                          </span>
                          <span className="text-xs text-zinc-400 w-10">{entry.accuracy}%</span>
                        </div>
                      </div>
                    );
                  })
                )}

                {pinnedEntry && (
                  <div className="border-t border-zinc-800 pt-1.5 mt-1.5">
                    <div
                      key={pinnedEntry.id}
                      className="flex items-center justify-between rounded-lg border border-yellow-500/60 bg-yellow-500/10 px-3 py-1.5"
                    >
                      <div className="min-w-0 flex items-center gap-2 text-sm">
                        <span className="w-7 shrink-0 font-semibold tabular-nums text-yellow-300">
                          #{pinnedEntry.rank ?? '-'}
                        </span>
                        <span className="truncate text-yellow-200 font-medium">You</span>
                        <span className="text-[11px] text-zinc-400">Your latest run</span>
                      </div>

                      <div className="flex items-center gap-3 text-right tabular-nums shrink-0">
                        <span className="text-sm font-semibold text-yellow-300">
                          {pinnedEntry.wpm} WPM
                        </span>
                        <span className="text-xs text-zinc-400 w-10">{pinnedEntry.accuracy}%</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
