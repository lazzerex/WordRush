import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Trophy, TrendingDown, Handshake, AlertTriangle } from 'lucide-react';

import type { MultiplayerMatch, MultiplayerMatchPlayer } from '@/types/database';
import type { QueuePhase } from '@/hooks/useMultiplayerMatch';
import type { MatchCompletionReason, WordStatusDiff } from '@/lib/multiplayerValidation';
import { calculateStats } from '@/components/TypingTest/helpers';
import { createSynchronousActionLock } from '@/lib/actionLock';
import Modal from '@/components/ui/Modal';
import type { PlayerUpdatePayload } from '@/services/multiplayerService';
import { logger } from '@/lib/logger';

const UPDATE_THROTTLE_MS = 1200;
const WORD_DIFF_FLUSH_MS = 250;
const BADGE_BASE = 'px-3 py-1 rounded-full text-xs font-semibold border';
const BADGE_STYLES = {
  positive: `${BADGE_BASE} bg-green-500/15 border-green-500/30 text-green-300`,
  warning: `${BADGE_BASE} bg-yellow-500/15 border-yellow-500/30 text-yellow-300`,
  info: `${BADGE_BASE} bg-zinc-700/60 border-zinc-600 text-zinc-200`,
  idle: `${BADGE_BASE} bg-zinc-800 border-zinc-700 text-zinc-400`,
} as const;
interface MatchArenaProps {
  match: MultiplayerMatch;
  me: MultiplayerMatchPlayer;
  opponent: MultiplayerMatchPlayer | null;
  words: string[];
  opponentWordStatuses?: Record<number, boolean>;
  completionReason?: MatchCompletionReason | null;
  phase: QueuePhase;
  onUpdate: (updates: PlayerUpdatePayload) => Promise<void>;
  onWordDiffs?: (diffs: WordStatusDiff[]) => void;
  onFinishedLocally: () => Promise<void>;
  onBackToLobby: () => void | Promise<void>;
  error?: string | null;
}

export function MatchArena({
  match,
  me,
  opponent,
  words,
  opponentWordStatuses,
  completionReason,
  phase,
  onUpdate,
  onWordDiffs,
  onFinishedLocally,
  onBackToLobby,
  error,
}: MatchArenaProps) {
  const duration = match.duration ?? 30;
  const [currentInput, setCurrentInput] = useState('');
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [correctChars, setCorrectChars] = useState(0);
  const [incorrectChars, setIncorrectChars] = useState(0);
  const [timeLeft, setTimeLeft] = useState(duration);
  const [isReady, setIsReady] = useState(me.is_ready);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [hasFinished, setHasFinished] = useState(me.is_finished);
  const [extendedWords, setExtendedWords] = useState<string[]>(words);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const countdownTimerRef = useRef<NodeJS.Timeout | null>(null);
  const wordDiffTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pendingWordDiffsRef = useRef<WordStatusDiff[]>([]);
  const latestStatsRef = useRef({ wpm: 0, accuracy: 100, progress: 0 });
  const wordsTypedRef = useRef<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const readyLockRef = useRef(createSynchronousActionLock());

  const flushWordDiffs = useCallback(() => {
    if (wordDiffTimerRef.current) {
      clearTimeout(wordDiffTimerRef.current);
      wordDiffTimerRef.current = null;
    }
    if (pendingWordDiffsRef.current.length === 0) {
      return;
    }
    const batch = pendingWordDiffsRef.current;
    pendingWordDiffsRef.current = [];
    onWordDiffs?.(batch);
  }, [onWordDiffs]);

  const opponentReady = opponent?.is_ready ?? false;
  const bothReady = isReady && opponentReady;
  const canType = isActive && !hasFinished && phase !== 'completed';

  const totalWords = words.length;

  useEffect(() => {
    setCurrentInput('');
    setCurrentWordIndex(0);
    setCorrectChars(0);
    setIncorrectChars(0);
    setTimeLeft(duration);
    setIsReady(me.is_ready);
    setCountdown(null);
    setIsActive(false);
    setHasFinished(me.is_finished);
    setExtendedWords(words);
    wordsTypedRef.current = [];
    pendingWordDiffsRef.current = [];
    if (wordDiffTimerRef.current) {
      clearTimeout(wordDiffTimerRef.current);
      wordDiffTimerRef.current = null;
    }
    latestStatsRef.current = {
      wpm: me.wpm ?? 0,
      accuracy: me.accuracy ?? 100,
      progress: me.progress ?? 0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.id, duration, words]);

  useEffect(() => {
    return () => {
      if (wordDiffTimerRef.current) {
        clearTimeout(wordDiffTimerRef.current);
        wordDiffTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (phase === 'completed') {
      setIsActive(false);
      setCountdown(null);
    }
  }, [phase]);

  useEffect(() => {
    setIsReady(me.is_ready);
  }, [me.is_ready]);

  useEffect(() => {
    setHasFinished(me.is_finished);
    if (me.is_finished) {
      setIsActive(false);
      setCountdown(null);
      setTimeLeft(0);
    }
  }, [me.is_finished]);

  // Trigger countdown in match state when both players are ready
  useEffect(() => {
    if (bothReady && match.state === 'waiting' && !isActive && !hasFinished) {
      // Use a small delay to ensure both ready states are synced
      const timeout = setTimeout(() => {
        void (async () => {
          try {
            const response = await fetch(`/api/multiplayer/matches/${match.id}/start-countdown`, {
              method: 'POST',
            });
            if (!response.ok) {
              logger.error('Failed to start countdown');
            }
          } catch (err) {
            logger.error('Failed to trigger countdown', err);
          }
        })();
      }, 500);
      return () => clearTimeout(timeout);
    }
  }, [bothReady, match.state, match.id, isActive, hasFinished]);

  // Start countdown when both players are ready and match state changes to countdown
  useEffect(() => {
    if (match.state === 'countdown' && countdown === null && !isActive && !hasFinished) {
      setCountdown(3);
    }
  }, [match.state, countdown, isActive, hasFinished]);

  // Handle countdown timer
  useEffect(() => {
    if (countdown === null || countdown < 0) {
      return;
    }

    if (countdown === 0) {
      setCountdown(null);
      setIsActive(true);
      if (inputRef.current) {
        inputRef.current.focus();
      }
      // Update match state to in-progress
      if (match.state === 'countdown') {
        fetch(`/api/multiplayer/matches/${match.id}/start-game`, {
          method: 'POST',
        }).catch((err) => logger.error('Failed to start game', err));
      }
      return;
    }

    countdownTimerRef.current = setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);

    return () => {
      if (countdownTimerRef.current) {
        clearTimeout(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, [countdown, match.id, match.state]);

  // Extend word pool dynamically to prevent running out
  useEffect(() => {
    if (currentWordIndex + 50 >= extendedWords.length && words.length > 0) {
      setExtendedWords((prev) => {
        const newWords = [...prev];
        for (let i = 0; i < words.length; i++) {
          const nextWord = words[(prev.length + i) % words.length];
          if (nextWord !== undefined) {
            newWords.push(nextWord);
          }
        }
        return newWords;
      });
    }
  }, [currentWordIndex, extendedWords.length, words]);

  // Display a fixed window of upcoming words (no scrolling to prevent jumpiness)
  const wordsForDisplay = useMemo(() => {
    if (extendedWords.length === 0) {
      return [];
    }
    // Show current word + next 100 words for a stable display
    return extendedWords.slice(currentWordIndex, currentWordIndex + 100);
  }, [extendedWords, currentWordIndex]);

  const previewWords = wordsForDisplay;

  const progress = totalWords > 0 ? Math.min(currentWordIndex / totalWords, 1) : 0;
  const stats = calculateStats(correctChars, incorrectChars, duration, timeLeft);

  useEffect(() => {
    latestStatsRef.current = { wpm: stats.wpm, accuracy: stats.accuracy, progress };

    if (hasFinished || !isActive) {
      return;
    }

    const timeout = setTimeout(() => {
      void (async () => {
        try {
          await onUpdate({
            wordsTyped: [...wordsTypedRef.current],
          });
        } catch (err) {
          logger.error('Failed to push multiplayer progress', err);
        }
      })();
    }, UPDATE_THROTTLE_MS);

    return () => clearTimeout(timeout);
  }, [stats.wpm, stats.accuracy, progress, onUpdate, hasFinished, isActive]);

  const handleReady = async () => {
    if (isReady || hasFinished) {
      return;
    }
    await readyLockRef.current.run(async () => {
      setIsReady(true);
      try {
        await onUpdate({ is_ready: true });
      } catch (err) {
        logger.error('Failed to mark ready', err);
      }
    });
  };

  const handleInputChange = (value: string) => {
    if (phase === 'completed' || !isActive || countdown !== null) {
      return;
    }

    if (hasFinished) {
      return;
    }

    if (value.endsWith(' ')) {
      const typedWord = value.trim();
      const expectedWord = extendedWords[currentWordIndex] ?? '';
      const isCorrect = typedWord === expectedWord;
      wordsTypedRef.current.push(typedWord);
      pendingWordDiffsRef.current.push([currentWordIndex, isCorrect]);
      if (!wordDiffTimerRef.current) {
        wordDiffTimerRef.current = setTimeout(() => {
          flushWordDiffs();
        }, WORD_DIFF_FLUSH_MS);
      }

      if (isCorrect) {
        setCorrectChars((prev) => prev + expectedWord.length + 1);
      } else {
        const overlap = Math.min(typedWord.length, expectedWord.length);
        setCorrectChars((prev) => prev + overlap);
        setIncorrectChars((prev) => prev + Math.abs(typedWord.length - expectedWord.length) + 1);
      }

      setCurrentWordIndex((prev) => prev + 1);
      setCurrentInput('');
    } else {
      setCurrentInput(value);
    }
  };

  const handleFinish = useCallback(async () => {
    if (hasFinished) {
      return;
    }
    setHasFinished(true);
    setIsActive(false);
    setTimeLeft(0);
    setCountdown(null);
    setIsReady(false);
    setCurrentInput('');
    flushWordDiffs();

    const finalPayload = {
      wordsTyped: [...wordsTypedRef.current],
      is_finished: true,
    };

    let submitted = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await onUpdate(finalPayload);
        submitted = true;
        break;
      } catch (err) {
        logger.error('Failed to submit final stats', err);
      }
    }

    if (submitted && (!opponent || opponent?.is_finished)) {
      await onFinishedLocally();
    }
  }, [hasFinished, flushWordDiffs, onUpdate, onFinishedLocally, opponent]);

  // Main game timer
  useEffect(() => {
    if (hasFinished || phase === 'completed') {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    if (!isActive) {
      return;
    }

    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current as NodeJS.Timeout);
          timerRef.current = null;
          void handleFinish();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isActive, hasFinished, phase, handleFinish]);

  const meStats = {
    wpm: me.wpm ?? latestStatsRef.current.wpm,
    accuracy: me.accuracy ?? latestStatsRef.current.accuracy,
    progress: me.progress ?? latestStatsRef.current.progress,
    result: me.result,
  };

  const opponentStats = {
    wpm: opponent?.wpm ?? 0,
    accuracy: opponent?.accuracy ?? 0,
    progress: opponent?.progress ?? 0,
    result: opponent?.result,
  };

  // Current word is always at index 0 since we're showing from currentWordIndex
  const myPreviewCurrentIndex = 0;
  const myCompletedWords = 0; // No completed words shown (they're already typed)
  const opponentProgress = Math.floor((opponentStats.progress ?? 0) * totalWords + 1e-6);
  const myDisplayName = me.display_name ?? 'You';
  const opponentDisplayName =
    opponent?.display_name ??
    (opponent ? `Player ${opponent.user_id.slice(0, 8)}` : 'Waiting for opponent');
  const opponentCopyName = opponent?.display_name ?? 'your opponent';

  let myStatus: { label: string; variant: keyof typeof BADGE_STYLES };
  if (phase === 'completed' || hasFinished) {
    myStatus = { label: 'Completed', variant: 'positive' };
  } else if (isActive) {
    myStatus = { label: 'Typing', variant: 'warning' };
  } else if (isReady) {
    myStatus = { label: 'Ready', variant: 'info' };
  } else {
    myStatus = { label: 'Not Ready', variant: 'idle' };
  }

  let opponentStatus: { label: string; variant: keyof typeof BADGE_STYLES };
  if (!opponent) {
    opponentStatus = { label: 'Matching...', variant: 'idle' };
  } else if (phase === 'completed' || opponent.is_finished) {
    opponentStatus = { label: 'Completed', variant: 'positive' };
  } else if (isActive && (opponent.progress ?? 0) > 0) {
    opponentStatus = { label: 'Typing', variant: 'warning' };
  } else if (opponentReady) {
    opponentStatus = { label: 'Ready', variant: 'info' };
  } else {
    opponentStatus = { label: 'Not Ready', variant: 'idle' };
  }

  const showCountdown = countdown !== null && countdown >= 0;
  const inputDisabled = !canType;
  const inputPlaceholder =
    hasFinished || phase === 'completed'
      ? 'Run complete'
      : !isReady
        ? 'Click Ready to begin'
        : !bothReady
          ? 'Waiting for opponent...'
          : !isActive
            ? 'Countdown in progress...'
            : 'Type here...';
  const turnHint = (() => {
    if (phase === 'completed') {
      return null;
    }
    if (hasFinished) {
      return opponent?.is_finished
        ? 'Match complete. Awaiting results.'
        : `Waiting for ${opponentCopyName} to finish.`;
    }
    if (!isReady) {
      return 'Click Ready when you are prepared to start.';
    }
    if (!bothReady) {
      return `Waiting for ${opponentCopyName} to ready...`;
    }
    if (!isActive) {
      return 'Get ready! The match starts as soon as the countdown hits zero.';
    }
    return null;
  })();

  const headerHint =
    phase === 'completed'
      ? 'Match complete. Review the results below.'
      : bothReady && isActive
        ? 'Type as fast and accurately as you can!'
        : bothReady
          ? 'Both players ready. Countdown starting...'
          : 'Waiting for both players to click ready.';

  const showResultModal =
    phase === 'completed' &&
    (completionReason === 'aborted' || Boolean(me.result || opponent?.result));

  return (
    <main className="pt-24 pb-12 px-4">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-100">Ranked Match</h1>
            <p className="text-sm text-zinc-400 tabular-nums">
              Duration: {duration}s • Match ID: {match.id.slice(0, 8)}
            </p>
            <p className="text-sm text-zinc-300 mt-1">You vs. {opponentDisplayName}</p>
            <p className="text-xs text-zinc-400 mt-1">{headerHint}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void onBackToLobby();
            }}
            className="self-start sm:self-auto px-4 py-2 rounded-lg bg-zinc-800 border border-zinc-700 hover:bg-zinc-700 text-sm font-medium text-zinc-100 transition-colors duration-150"
          >
            Leave Match
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 bg-red-500/10 border border-red-500/40 rounded-xl text-sm text-red-300"
          >
            {error}
          </div>
        )}

        {showCountdown && (
          <div
            role="status"
            aria-live="assertive"
            className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/85"
          >
            <div className="text-center">
              <div className="text-8xl sm:text-9xl font-bold text-yellow-500 tabular-nums">
                {countdown}
              </div>
              <p className="text-lg text-zinc-300 mt-4">Get ready to type</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-zinc-100 truncate">
                    {opponentDisplayName}
                  </h2>
                  {opponent && <p className="text-xs text-zinc-400">Opponent</p>}
                </div>
                <span className={BADGE_STYLES[opponentStatus.variant]}>{opponentStatus.label}</span>
              </div>
              <StatGrid
                wpm={opponentStats.wpm}
                accuracy={opponentStats.accuracy}
                progress={opponentStats.progress}
                result={opponentStats.result}
              />
            </div>

            <div className="bg-zinc-800/40 border border-zinc-700/50 rounded-xl p-4 h-56 sm:h-64 overflow-auto scrollbar-thin">
              <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-3">
                Opponent Progress
              </h3>
              <WordPreview
                words={words.slice(0, 100)}
                completedWordCount={opponentProgress}
                wordStatuses={opponentWordStatuses}
                showAllWords={true}
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-zinc-100">You</h2>
                  <p className="text-xs text-zinc-400 truncate">{myDisplayName}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={BADGE_STYLES[myStatus.variant]}>{myStatus.label}</span>
                  {!hasFinished && !isReady && (
                    <button
                      type="button"
                      onClick={handleReady}
                      disabled={countdown !== null || isActive}
                      className="px-4 py-2 bg-yellow-500 text-zinc-950 rounded-lg font-semibold text-sm hover:bg-yellow-400 transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed wr-accent-bg"
                    >
                      Ready
                    </button>
                  )}
                </div>
              </div>
              <StatGrid
                wpm={meStats.wpm}
                accuracy={meStats.accuracy}
                progress={meStats.progress}
                result={meStats.result}
              />
            </div>

            <div className="bg-zinc-800/40 border border-zinc-700/50 rounded-xl p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Your Test
                </h3>
                <span className="text-sm font-semibold text-zinc-100 tabular-nums">
                  {timeLeft}s
                </span>
              </div>
              <div
                className="mb-3 h-2 bg-zinc-700 rounded-full overflow-hidden"
                title={`Progress ${(meStats.progress * 100).toFixed(0)}%`}
              >
                <div
                  className="h-full bg-yellow-500 transition-all duration-300"
                  style={{ width: `${Math.min(meStats.progress * 100, 100)}%` }}
                />
              </div>
              {turnHint && (
                <div className="mb-3 px-3 py-2 bg-zinc-800/70 border border-zinc-700/60 rounded-lg text-xs text-zinc-300">
                  {turnHint}
                </div>
              )}
              <div
                className="h-40 overflow-y-auto border border-zinc-700/50 rounded-lg p-3 bg-zinc-900 mb-3 scrollbar-thin"
                onClick={() => inputRef.current?.focus()}
              >
                <WordPreview
                  words={previewWords}
                  completedWordCount={myCompletedWords}
                  currentIndex={myPreviewCurrentIndex}
                  currentInput={myPreviewCurrentIndex !== undefined ? currentInput : undefined}
                  showAllWords={false}
                />
              </div>
              <input
                ref={inputRef}
                type="text"
                aria-label="Multiplayer typing input"
                value={currentInput}
                onChange={(event) => handleInputChange(event.target.value)}
                className="w-full px-4 py-2.5 rounded-lg bg-zinc-900 border border-zinc-700 focus:border-yellow-500 text-zinc-100 placeholder:text-zinc-400 disabled:opacity-50 font-mono roboto-mono"
                placeholder={inputPlaceholder}
                disabled={inputDisabled}
                autoFocus
              />
            </div>
          </div>
        </div>

        <Modal
          open={showResultModal}
          onClose={() => {
            void onBackToLobby();
          }}
          title={completionReason === 'aborted' ? 'Match Aborted' : 'Match Complete'}
          maxWidthClassName="max-w-3xl"
          closeLabel="Return to lobby"
        >
          {completionReason === 'aborted' ? (
            <div className="space-y-6">
              <div className="text-center py-4">
                <ResultBanner
                  tone="warning"
                  title="Opponent left — match aborted (no ELO change)"
                  icon={<AlertTriangle className="w-12 h-12" aria-hidden="true" />}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  void onBackToLobby();
                }}
                className="w-full px-6 py-3 bg-yellow-500 hover:bg-yellow-400 text-zinc-950 rounded-lg font-semibold text-sm transition-colors duration-150 wr-accent-bg"
              >
                Return to Lobby
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="text-center">
                {me.result === 'win' && (
                  <ResultBanner
                    tone="positive"
                    title={
                      completionReason === 'opponent_forfeited'
                        ? 'Victory — Opponent forfeited'
                        : 'Victory!'
                    }
                    icon={<Trophy className="w-12 h-12" aria-hidden="true" />}
                  />
                )}
                {me.result === 'loss' && (
                  <ResultBanner
                    tone="negative"
                    title="Better luck next time"
                    icon={<TrendingDown className="w-12 h-12" aria-hidden="true" />}
                  />
                )}
                {me.result === 'draw' && (
                  <ResultBanner
                    tone="warning"
                    title="It's a draw"
                    icon={<Handshake className="w-12 h-12" aria-hidden="true" />}
                  />
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
                <div
                  className={`p-5 sm:p-6 rounded-xl border ${
                    me.result === 'win'
                      ? 'bg-green-500/10 border-green-500/40'
                      : me.result === 'loss'
                        ? 'bg-red-500/5 border-red-500/30'
                        : 'bg-yellow-500/10 border-yellow-500/30'
                  }`}
                >
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-2">
                    You ({myDisplayName})
                  </p>
                  <p className="text-5xl font-bold text-zinc-100 mb-1">{Math.round(meStats.wpm)}</p>
                  <p className="text-sm text-zinc-400 mb-5">WPM</p>
                  <div className="space-y-2.5 border-t border-zinc-700/50 pt-4">
                    <div className="flex justify-between text-sm">
                      <span className="text-zinc-400">Accuracy</span>
                      <span className="text-zinc-100 font-semibold">
                        {Math.round(meStats.accuracy)}%
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-zinc-400">Progress</span>
                      <span className="text-zinc-100 font-semibold">
                        {Math.round(meStats.progress * 100)}%
                      </span>
                    </div>
                  </div>
                  <div
                    className={`mt-5 px-4 py-2 rounded-lg border text-center text-xs font-semibold uppercase tracking-wider ${
                      me.result === 'win'
                        ? 'bg-green-500/20 border-green-500/40 text-green-300'
                        : me.result === 'loss'
                          ? 'bg-red-500/20 border-red-500/40 text-red-300'
                          : 'bg-yellow-500/20 border-yellow-500/40 text-yellow-300'
                    }`}
                  >
                    {me.result || 'pending'}
                  </div>
                </div>

                <div
                  className={`p-5 sm:p-6 rounded-xl border ${
                    opponent?.result === 'win'
                      ? 'bg-green-500/10 border-green-500/40'
                      : opponent?.result === 'loss'
                        ? 'bg-red-500/5 border-red-500/30'
                        : 'bg-yellow-500/10 border-yellow-500/30'
                  }`}
                >
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-2 truncate">
                    {opponentDisplayName}
                  </p>
                  <p className="text-5xl font-bold text-zinc-100 mb-1">
                    {Math.round(opponentStats.wpm)}
                  </p>
                  <p className="text-sm text-zinc-400 mb-5">WPM</p>
                  <div className="space-y-2.5 border-t border-zinc-700/50 pt-4">
                    <div className="flex justify-between text-sm">
                      <span className="text-zinc-400">Accuracy</span>
                      <span className="text-zinc-100 font-semibold">
                        {Math.round(opponentStats.accuracy)}%
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-zinc-400">Progress</span>
                      <span className="text-zinc-100 font-semibold">
                        {Math.round(opponentStats.progress * 100)}%
                      </span>
                    </div>
                  </div>
                  <div
                    className={`mt-5 px-4 py-2 rounded-lg border text-center text-xs font-semibold uppercase tracking-wider ${
                      opponent?.result === 'win'
                        ? 'bg-green-500/20 border-green-500/40 text-green-300'
                        : opponent?.result === 'loss'
                          ? 'bg-red-500/20 border-red-500/40 text-red-300'
                          : 'bg-yellow-500/20 border-yellow-500/40 text-yellow-300'
                    }`}
                  >
                    {opponent?.result || 'pending'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  void onBackToLobby();
                }}
                className="w-full px-6 py-3 bg-yellow-500 hover:bg-yellow-400 text-zinc-950 rounded-lg font-semibold text-sm transition-colors duration-150 wr-accent-bg"
              >
                Return to Lobby
              </button>
            </div>
          )}
        </Modal>
      </div>
    </main>
  );
}

interface StatGridProps {
  wpm: number;
  accuracy: number;
  progress: number;
  result?: string | null;
}

interface ResultBannerProps {
  tone: 'positive' | 'negative' | 'warning';
  title: string;
  icon: React.ReactNode;
}

function ResultBanner({ tone, title, icon }: ResultBannerProps) {
  const toneColors: Record<ResultBannerProps['tone'], string> = {
    positive: 'text-green-400',
    negative: 'text-red-400',
    warning: 'text-yellow-400',
  };

  return (
    <div className={`flex flex-col items-center gap-4 ${toneColors[tone]}`}>
      <div className="drop-shadow-lg">{icon}</div>
      <p className="text-2xl font-semibold">{title}</p>
    </div>
  );
}

function StatGrid({ wpm, accuracy, progress, result }: StatGridProps) {
  return (
    <div className="space-y-2.5 tabular-nums">
      <div className="flex justify-between text-sm">
        <span className="text-zinc-400">WPM</span>
        <span className="text-zinc-100 font-semibold">{Math.round(wpm || 0)}</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-zinc-400">Accuracy</span>
        <span className="text-zinc-100 font-semibold">{Math.round(accuracy || 0)}%</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-zinc-400">Progress</span>
        <span className="text-zinc-100 font-semibold">{Math.round(progress * 100)}%</span>
      </div>
      {result && <div className="text-xs uppercase tracking-wide text-yellow-400">{result}</div>}
    </div>
  );
}

interface WordPreviewProps {
  words: string[];
  completedWordCount: number;
  wordStatuses?: Record<number, boolean>;
  currentIndex?: number;
  currentInput?: string;
  showAllWords?: boolean;
}

function WordPreview({
  words,
  completedWordCount,
  wordStatuses,
  currentIndex,
  currentInput,
  showAllWords = true,
}: WordPreviewProps) {
  if (!words.length) {
    return <div className="text-sm text-zinc-500">Waiting for word sequence…</div>;
  }

  const clampedCompleted = Math.max(0, Math.min(words.length, Math.floor(completedWordCount)));

  return (
    <div className="flex flex-wrap gap-2 text-base leading-relaxed">
      {words.map((word, index) => {
        const wordStatus = wordStatuses?.[index];
        const completed = wordStatus !== undefined || index < clampedCompleted;
        const isCurrent = currentIndex === index;

        // If showAllWords is false (your board), hide completed words
        // If showAllWords is true (opponent board), show all words
        if (!showAllWords && completed && !isCurrent) {
          return null;
        }

        const wordClassName =
          wordStatus === false
            ? 'bg-red-500/20 text-red-400'
            : wordStatus === true || completed
              ? 'bg-green-500/20 text-green-400'
              : isCurrent
                ? 'bg-yellow-500/20 text-yellow-400'
                : 'text-zinc-300';

        return (
          <span
            key={`${word}-${index}`}
            className={`px-1 rounded transition-colors ${wordClassName}`}
          >
            {isCurrent && currentInput !== undefined ? (
              <>
                <span className="text-zinc-100">{currentInput}</span>
                <span className="opacity-40">{word.slice(currentInput.length)}</span>
              </>
            ) : (
              word
            )}
          </span>
        );
      })}
    </div>
  );
}
