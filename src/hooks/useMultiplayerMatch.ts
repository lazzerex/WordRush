import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSupabase } from '@/components/SupabaseProvider';
import {
  createMultiplayerService,
  type FinalizeMatchPlayerResult,
  type MatchBundle,
  type QueueStatus,
  type PlayerUpdatePayload,
  type PlayerUpdateResponse,
  type SupabaseMultiplayerService,
  type WordDiffChannelHandle,
} from '@/services/multiplayerService';
import {
  classifyMatchCompletion,
  MULTIPLAYER_HEARTBEAT_INTERVAL_MS,
  type MatchCompletionReason,
  type WordStatusDiff,
} from '@/lib/multiplayerValidation';
import type { MultiplayerMatch, MultiplayerMatchPlayer } from '@/types/database';
import { logger } from '@/lib/logger';

export type QueuePhase = 'idle' | 'queueing' | 'queued' | 'matched' | 'playing' | 'completed';

export const ACTIVE_MATCH_STORAGE_KEY = 'wordrush:active_multiplayer_match';
const ACTIVE_MATCH_TTL_MS = 15 * 60 * 1000;

export interface StoredActiveMatch {
  matchId: string;
  userId: string;
  eloBefore: number | null;
  savedAt: number;
}

export function readStoredActiveMatch(): StoredActiveMatch | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(ACTIVE_MATCH_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredActiveMatch>;
    if (
      typeof parsed.matchId !== 'string' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.savedAt !== 'number'
    ) {
      window.localStorage.removeItem(ACTIVE_MATCH_STORAGE_KEY);
      return null;
    }
    if (Date.now() - parsed.savedAt > ACTIVE_MATCH_TTL_MS) {
      window.localStorage.removeItem(ACTIVE_MATCH_STORAGE_KEY);
      return null;
    }
    return {
      matchId: parsed.matchId,
      userId: parsed.userId,
      eloBefore: typeof parsed.eloBefore === 'number' ? parsed.eloBefore : null,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function clearStoredActiveMatch(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(ACTIVE_MATCH_STORAGE_KEY);
  } catch {
    return;
  }
}

function writeStoredActiveMatch(record: StoredActiveMatch): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(ACTIVE_MATCH_STORAGE_KEY, JSON.stringify(record));
  } catch {
    return;
  }
}

interface UseMultiplayerMatchResult {
  phase: QueuePhase;
  match: MultiplayerMatch | null;
  me: MultiplayerMatchPlayer | null;
  opponent: MultiplayerMatchPlayer | null;
  wordSequence: string[];
  opponentWordStatuses: Record<number, boolean>;
  completionReason: MatchCompletionReason | null;
  error: string | null;
  startQueue: () => Promise<void>;
  cancelQueue: () => Promise<void>;
  updatePlayer: (updates: PlayerUpdatePayload) => Promise<void>;
  broadcastWordDiffs: (diffs: WordStatusDiff[]) => void;
  finalizeMatch: () => Promise<void>;
  resetMatch: () => Promise<void>;
}

function sendBeaconAbandon(matchId: string): void {
  const url = `/api/multiplayer/matches/${matchId}/abandon`;
  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const sent = navigator.sendBeacon(url);
    if (sent) {
      return;
    }
  }
  fetch(url, { method: 'POST', keepalive: true }).catch(() => {});
}

export function useMultiplayerMatch(currentElo: number | null = null): UseMultiplayerMatchResult {
  const { supabase } = useSupabase();
  const service = useMemo<SupabaseMultiplayerService>(
    () => createMultiplayerService(supabase),
    [supabase]
  );
  const [phase, setPhase] = useState<QueuePhase>('idle');
  const [match, setMatch] = useState<MultiplayerMatch | null>(null);
  const [me, setMe] = useState<MultiplayerMatchPlayer | null>(null);
  const [opponent, setOpponent] = useState<MultiplayerMatchPlayer | null>(null);
  const [wordSequence, setWordSequence] = useState<string[]>([]);
  const [opponentWordStatuses, setOpponentWordStatuses] = useState<Record<number, boolean>>({});
  const [completionReason, setCompletionReason] = useState<MatchCompletionReason | null>(null);
  const [error, setError] = useState<string | null>(null);
  const assignmentCleanup = useRef<(() => void) | null>(null);
  const matchCleanup = useRef<(() => void) | null>(null);
  const matchStateCleanup = useRef<(() => void) | null>(null);
  const wordDiffChannelRef = useRef<WordDiffChannelHandle | null>(null);
  const finalizeRequested = useRef(false);
  const localFinishedRef = useRef(false);
  const playerNameMap = useRef<Map<string, string>>(new Map());
  const currentEloRef = useRef<number | null>(currentElo);
  const phaseRef = useRef<QueuePhase>('idle');
  const completionReasonRef = useRef<MatchCompletionReason | null>(null);
  const meRef = useRef<MultiplayerMatchPlayer | null>(null);
  const opponentRef = useRef<MultiplayerMatchPlayer | null>(null);
  const lastActivitySentAtRef = useRef<number>(0);

  useEffect(() => {
    currentEloRef.current = currentElo;
  }, [currentElo]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    completionReasonRef.current = completionReason;
  }, [completionReason]);

  useEffect(() => {
    meRef.current = me;
  }, [me]);

  useEffect(() => {
    opponentRef.current = opponent;
  }, [opponent]);

  // Tracks the current match for refs that need it without closure staleness.
  const matchRef = useRef<MultiplayerMatch | null>(null);
  useEffect(() => {
    matchRef.current = match;
  }, [match]);

  // Tracks the most recently abandoned match ID so we skip it immediately in
  // findActiveAssignment results before the abandon API call completes.
  const abandonedMatchRef = useRef<string | null>(null);

  const cleanupChannels = useCallback(() => {
    if (assignmentCleanup.current) {
      assignmentCleanup.current();
      assignmentCleanup.current = null;
    }
    if (matchCleanup.current) {
      matchCleanup.current();
      matchCleanup.current = null;
    }
    if (matchStateCleanup.current) {
      matchStateCleanup.current();
      matchStateCleanup.current = null;
    }
    if (wordDiffChannelRef.current) {
      wordDiffChannelRef.current.cleanup();
      wordDiffChannelRef.current = null;
    }
  }, []);

  const resetMatch = useCallback(async () => {
    const activeMatchId = matchRef.current?.id ?? null;
    const activeMatchState = matchRef.current?.state ?? null;

    cleanupChannels();
    clearStoredActiveMatch();

    if (activeMatchId && activeMatchState && activeMatchState !== 'completed') {
      abandonedMatchRef.current = activeMatchId;
      try {
        await service.abandonMatch(activeMatchId);
      } catch (err) {
        logger.error('Failed to abandon match cleanly', err);
      }
    }

    setMatch(null);
    setMe(null);
    setOpponent(null);
    setWordSequence([]);
    setOpponentWordStatuses({});
    setCompletionReason(null);
    setPhase('idle');
    setError(null);
    finalizeRequested.current = false;
    localFinishedRef.current = false;
    playerNameMap.current.clear();
  }, [cleanupChannels, service]);

  const applyAuthoritativeResults = useCallback((results: FinalizeMatchPlayerResult[]) => {
    if (results.length === 0) {
      return;
    }
    const byUserId = new Map(results.map((entry) => [entry.userId, entry]));
    setMe((prev) => {
      if (!prev) return prev;
      const entry = byUserId.get(prev.user_id);
      if (!entry || !entry.result) return prev;
      return { ...prev, result: entry.result, is_finished: true };
    });
    setOpponent((prev) => {
      if (!prev) return prev;
      const entry = byUserId.get(prev.user_id);
      if (!entry || !entry.result) return prev;
      return { ...prev, result: entry.result, is_finished: true };
    });
  }, []);

  const settleFromProgressResponse = useCallback(
    (response: PlayerUpdateResponse) => {
      if (
        response.status !== 'opponent_forfeited' &&
        response.status !== 'aborted' &&
        response.status !== 'already_completed'
      ) {
        return;
      }

      if (response.results.length > 0) {
        applyAuthoritativeResults(response.results);
      }

      clearStoredActiveMatch();
      finalizeRequested.current = true;
      setMatch((prev) =>
        prev && prev.state !== 'completed'
          ? {
              ...prev,
              state: 'completed',
              completed_at: prev.completed_at ?? new Date().toISOString(),
            }
          : prev
      );

      if (response.status === 'aborted') {
        setCompletionReason('aborted');
      } else if (response.status === 'opponent_forfeited') {
        setCompletionReason('opponent_forfeited');
      } else {
        const myId = meRef.current?.user_id;
        const oppId = opponentRef.current?.user_id;
        const meResult =
          (myId ? response.results.find((r) => r.userId === myId)?.result : null) ??
          meRef.current?.result;
        const oppResult =
          (oppId ? response.results.find((r) => r.userId === oppId)?.result : null) ??
          opponentRef.current?.result;
        const activeMatch = matchRef.current;
        setCompletionReason(
          (prev) =>
            prev ??
            classifyMatchCompletion({
              startedAt: activeMatch?.started_at,
              completedAt: activeMatch?.completed_at ?? new Date().toISOString(),
              duration: activeMatch?.duration ?? 30,
              meResult,
              opponentResult: oppResult,
              finishedLocally: localFinishedRef.current,
            })
        );
      }

      setPhase('completed');
    },
    [applyAuthoritativeResults]
  );

  const applyBundle = useCallback(
    (bundle: MatchBundle, fallbackWords?: string[]) => {
      const playerMap = new Map(bundle.players.map((player) => [player.user_id, player]));
      const nextNameMap = new Map(playerNameMap.current);

      bundle.players.forEach((player) => {
        const fallback = `Player ${player.user_id.slice(0, 8)}`;
        const existingName = player.display_name ?? nextNameMap.get(player.user_id) ?? fallback;
        nextNameMap.set(player.user_id, existingName);
      });

      const ensureDisplayName = (
        player: MultiplayerMatchPlayer | null | undefined
      ): MultiplayerMatchPlayer | null => {
        if (!player) {
          return null;
        }
        const fallback = `Player ${player.user_id.slice(0, 8)}`;
        const existingName = nextNameMap.get(player.user_id) ?? fallback;
        return {
          ...player,
          display_name: existingName,
        };
      };

      const inferredMe = bundle.me ?? null;
      const meId = inferredMe?.user_id ?? bundle.players[0]?.user_id;
      const inferredOpponent =
        bundle.opponent ?? (meId ? (bundle.players.find((p) => p.user_id !== meId) ?? null) : null);
      const opponentId = inferredOpponent?.user_id;

      const resolvedMe = ensureDisplayName(
        inferredMe ?? (meId ? (playerMap.get(meId) ?? null) : null)
      );
      const resolvedOpponent = ensureDisplayName(
        inferredOpponent ?? (opponentId ? (playerMap.get(opponentId) ?? null) : null)
      );

      setMatch(bundle.match);
      setMe(resolvedMe);
      setOpponent(resolvedOpponent);
      setWordSequence(
        bundle.match.word_sequence?.length ? bundle.match.word_sequence : (fallbackWords ?? [])
      );
      setOpponentWordStatuses({});
      setCompletionReason(null);
      localFinishedRef.current = Boolean(resolvedMe?.is_finished);
      lastActivitySentAtRef.current = Date.now();
      setPhase(bundle.match.state === 'completed' ? 'completed' : 'playing');
      playerNameMap.current = nextNameMap;

      if (meId && bundle.match.state !== 'completed') {
        writeStoredActiveMatch({
          matchId: bundle.match.id,
          userId: meId,
          eloBefore: currentEloRef.current,
          savedAt: Date.now(),
        });
      }

      matchCleanup.current?.();
      matchCleanup.current = null;
      matchStateCleanup.current?.();
      matchStateCleanup.current = null;
      wordDiffChannelRef.current?.cleanup();
      wordDiffChannelRef.current = null;

      wordDiffChannelRef.current = service.subscribeToWordDiffs(
        bundle.match.id,
        (senderUserId, diffs) => {
          if (senderUserId === meId) {
            return;
          }
          setOpponentWordStatuses((prev) => {
            const next = { ...prev };
            for (const [index, isCorrect] of diffs) {
              next[index] = isCorrect;
            }
            return next;
          });
        }
      );

      matchCleanup.current = service.subscribeToMatch(bundle.match.id, (payload) => {
        playerNameMap.current.set(
          payload.user_id,
          playerNameMap.current.get(payload.user_id) ?? `Player ${payload.user_id.slice(0, 8)}`
        );
        if (payload.user_id === meId) {
          setMe((prev) => {
            const displayName =
              playerNameMap.current.get(payload.user_id) ??
              prev?.display_name ??
              `Player ${payload.user_id.slice(0, 8)}`;
            playerNameMap.current.set(payload.user_id, displayName);
            return {
              ...(prev ?? payload),
              ...payload,
              display_name: displayName,
            };
          });
          return;
        }
        if (payload.user_id === opponentId || !opponentId) {
          setOpponent((prev) => {
            const displayName =
              playerNameMap.current.get(payload.user_id) ??
              prev?.display_name ??
              `Player ${payload.user_id.slice(0, 8)}`;
            playerNameMap.current.set(payload.user_id, displayName);
            return {
              ...(prev ?? payload),
              ...payload,
              display_name: displayName,
            };
          });
        }
      });

      matchStateCleanup.current = service.subscribeToMatchState(bundle.match.id, (updatedMatch) => {
        setMatch(updatedMatch);
        if (updatedMatch.state !== 'completed') {
          return;
        }

        clearStoredActiveMatch();
        if (phaseRef.current === 'completed' && completionReasonRef.current !== null) {
          return;
        }

        void (async () => {
          const freshBundle = await service.fetchMatch(updatedMatch.id);
          if (matchRef.current?.id !== updatedMatch.id) {
            return;
          }

          const freshMe = freshBundle?.me ?? meRef.current;
          const freshOpponent = freshBundle?.opponent ?? opponentRef.current;
          if (freshMe) {
            setMe((prev) => ({
              ...(prev ?? freshMe),
              ...freshMe,
              display_name:
                freshMe.display_name ??
                playerNameMap.current.get(freshMe.user_id) ??
                prev?.display_name ??
                `Player ${freshMe.user_id.slice(0, 8)}`,
            }));
          }
          if (freshOpponent) {
            setOpponent((prev) => ({
              ...(prev ?? freshOpponent),
              ...freshOpponent,
              display_name:
                freshOpponent.display_name ??
                playerNameMap.current.get(freshOpponent.user_id) ??
                prev?.display_name ??
                `Player ${freshOpponent.user_id.slice(0, 8)}`,
            }));
          }

          const reason = classifyMatchCompletion({
            startedAt: updatedMatch.started_at,
            completedAt: updatedMatch.completed_at,
            duration: updatedMatch.duration ?? 30,
            meResult: freshMe?.result,
            opponentResult: freshOpponent?.result,
            finishedLocally: localFinishedRef.current,
          });
          finalizeRequested.current = true;
          setCompletionReason(reason);
          setPhase('completed');
        })();
      });
    },
    [service]
  );

  const hydrateMatch = useCallback(
    async (matchId: string, optimisticWords: string[] | undefined = undefined) => {
      try {
        const bundle = await service.fetchMatch(matchId);
        if (!bundle) {
          throw new Error('Match not found');
        }

        applyBundle(bundle, optimisticWords);
      } catch (err) {
        logger.error('Failed to hydrate match', err);
        setError((err as Error).message ?? 'Unable to load match');
        setPhase('idle');
      }
    },
    [service, applyBundle]
  );

  const startQueue = useCallback(async () => {
    setError(null);

    if (assignmentCleanup.current) {
      assignmentCleanup.current();
      assignmentCleanup.current = null;
    }

    try {
      const existingMatchId = await service.findActiveAssignment();
      // Skip any match we've already locally abandoned (even if DB hasn't updated yet).
      if (existingMatchId && existingMatchId !== abandonedMatchRef.current) {
        setPhase('matched');
        await hydrateMatch(existingMatchId);
        return;
      }
    } catch (err) {
      logger.error('Failed to inspect active assignments', err);
    }

    setPhase('queueing');

    try {
      assignmentCleanup.current = await service.subscribeToAssignments((payload) => {
        setPhase('matched');
        void hydrateMatch(payload.match_id);
      });

      const response: QueueStatus = await service.queueForRankedMatch();

      if (response.status === 'matched') {
        setPhase('matched');
        await hydrateMatch(response.matchId, response.wordSequence);
        return;
      }

      setPhase('queued');
    } catch (err) {
      logger.error('Matchmaking failed', err);
      setError((err as Error).message ?? 'Unable to queue');
      setPhase('idle');
      if (assignmentCleanup.current) {
        assignmentCleanup.current();
        assignmentCleanup.current = null;
      }
    }
  }, [service, hydrateMatch]);

  // Polling fallback: catches missed Realtime INSERT events when the Supabase
  // channel is not yet SUBSCRIBED at the moment the match is created.
  useEffect(() => {
    if (phase !== 'queued') return;

    let cancelled = false;

    const poll = setInterval(() => {
      void (async () => {
        try {
          const matchId = await service.findActiveAssignment();
          if (cancelled) return;
          if (matchId && matchId !== abandonedMatchRef.current) {
            clearInterval(poll);
            setPhase('matched');
            await hydrateMatch(matchId);
          }
        } catch (err) {
          if (!cancelled) logger.error('Assignment poll failed', err);
        }
      })();
    }, 2500);

    return () => {
      cancelled = true;
      clearInterval(poll);
    };
  }, [phase, service, hydrateMatch]);

  const cancelQueue = useCallback(async () => {
    try {
      await service.cancelQueue();
    } catch (err) {
      logger.error('Failed to cancel queue', err);
    } finally {
      assignmentCleanup.current?.();
      assignmentCleanup.current = null;
      await resetMatch();
    }
  }, [service, resetMatch]);

  const updatePlayer = useCallback(
    async (updates: PlayerUpdatePayload) => {
      if (!match) {
        return;
      }
      if (updates.is_finished) {
        localFinishedRef.current = true;
      }
      lastActivitySentAtRef.current = Date.now();
      try {
        const response = await service.updatePlayerState(match.id, updates);
        settleFromProgressResponse(response);
      } catch (err) {
        logger.error('Failed to update player state', err);
        setError((err as Error).message ?? 'Unable to sync progress');
      }
    },
    [match, service, settleFromProgressResponse]
  );

  useEffect(() => {
    if (phase !== 'playing' || !match || match.state === 'completed') {
      return;
    }

    let cancelled = false;
    const matchId = match.id;

    const timer = setInterval(() => {
      if (cancelled || phaseRef.current !== 'playing') {
        return;
      }
      if (Date.now() - lastActivitySentAtRef.current < MULTIPLAYER_HEARTBEAT_INTERVAL_MS - 250) {
        return;
      }
      lastActivitySentAtRef.current = Date.now();
      void service
        .updatePlayerState(matchId, { heartbeat: true })
        .then((response) => {
          if (!cancelled && matchRef.current?.id === matchId) {
            settleFromProgressResponse(response);
          }
        })
        .catch((err) => {
          logger.debug('Multiplayer heartbeat failed', err);
        });
    }, MULTIPLAYER_HEARTBEAT_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [phase, match, service, settleFromProgressResponse]);

  const broadcastWordDiffs = useCallback((diffs: WordStatusDiff[]) => {
    const userId = meRef.current?.user_id;
    if (!userId || diffs.length === 0) {
      return;
    }
    wordDiffChannelRef.current?.send(userId, diffs);
  }, []);

  const finalizeMatch = useCallback(async () => {
    if (!match) {
      return;
    }
    try {
      const results = await service.finalizeMatch(match.id);
      if (results.length > 0) {
        applyAuthoritativeResults(results);
      }

      const myId = meRef.current?.user_id;
      const oppId = opponentRef.current?.user_id;
      const hasMyResult = myId
        ? results.some((r) => r.userId === myId && r.result !== null)
        : false;
      const hasOppResult = oppId
        ? results.some((r) => r.userId === oppId && r.result !== null)
        : true;

      if (!hasMyResult || !hasOppResult) {
        const freshBundle = await service.fetchMatch(match.id);
        if (freshBundle?.me) {
          setMe((prev) => ({
            ...(prev ?? freshBundle.me!),
            ...freshBundle.me!,
            display_name:
              freshBundle.me!.display_name ??
              prev?.display_name ??
              `Player ${freshBundle.me!.user_id.slice(0, 8)}`,
          }));
        }
        if (freshBundle?.opponent) {
          setOpponent((prev) => ({
            ...(prev ?? freshBundle.opponent!),
            ...freshBundle.opponent!,
            display_name:
              freshBundle.opponent!.display_name ??
              prev?.display_name ??
              `Player ${freshBundle.opponent!.user_id.slice(0, 8)}`,
          }));
        }
      }

      clearStoredActiveMatch();
      setCompletionReason((prev) => prev ?? 'normal');
      setPhase('completed');
      finalizeRequested.current = true;
    } catch (err) {
      logger.error('Failed to finalize match', err);
      setError((err as Error).message ?? 'Unable to finalize match');
    }
  }, [match, service, applyAuthoritativeResults]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handlePageExit = () => {
      const activeMatch = matchRef.current;
      if (activeMatch && activeMatch.state !== 'completed') {
        sendBeaconAbandon(activeMatch.id);
      }
    };

    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);
    return () => {
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
    };
  }, []);

  // Abandon any active match when the component unmounts (e.g. user navigates away).
  useEffect(() => {
    return () => {
      cleanupChannels();

      const activeMatch = matchRef.current;
      if (activeMatch && activeMatch.state !== 'completed') {
        sendBeaconAbandon(activeMatch.id);
      }
    };
  }, [cleanupChannels]);

  useEffect(() => {
    if (!match) {
      finalizeRequested.current = false;
      return;
    }

    if (phase !== 'playing') {
      return;
    }

    if (me?.is_finished && opponent?.is_finished && !finalizeRequested.current) {
      finalizeRequested.current = true;
      finalizeMatch().catch((err) => logger.error('Failed to finalize match', err));
    }
  }, [phase, me?.is_finished, opponent?.is_finished, finalizeMatch, match]);

  return {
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
  };
}
