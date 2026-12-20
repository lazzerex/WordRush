import { scoreTypingSubmission } from '@/lib/submitResultValidation';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MIN_COUNTDOWN_ELAPSED_MS = 2500;
export const FINISH_TIME_GRACE_SECONDS = 2;
export const FINALIZE_STALE_GRACE_SECONDS = 10;
export const STALE_PLAYER_IN_PROGRESS_SECONDS = 20;
export const STALE_PLAYER_PREGAME_SECONDS = 45;
export const MULTIPLAYER_HEARTBEAT_INTERVAL_MS = 5000;
export const MAX_MULTIPLAYER_WORDS = 600;
export const MAX_MULTIPLAYER_WPM = 300;

export function isValidMatchId(matchId: string | undefined): matchId is string {
  return typeof matchId === 'string' && UUID_REGEX.test(matchId);
}

export function isCountdownElapsed(
  countdownStartedAt: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!countdownStartedAt) {
    return false;
  }
  const startedMs = Date.parse(countdownStartedAt);
  if (!Number.isFinite(startedMs)) {
    return false;
  }
  return nowMs - startedMs >= MIN_COUNTDOWN_ELAPSED_MS;
}

export function canFinalizeMatch(params: {
  state: string;
  startedAt: string | null | undefined;
  duration: number;
  players: Array<{ is_finished: boolean }>;
  nowMs?: number;
}): { allowed: true } | { allowed: false; status: number; error: string } {
  const { state, startedAt, duration, players, nowMs = Date.now() } = params;

  if (state !== 'in-progress') {
    return { allowed: false, status: 409, error: 'Match is not in progress' };
  }

  if (players.length !== 2) {
    return { allowed: false, status: 400, error: 'Invalid match roster' };
  }

  if (players.every((p) => p.is_finished)) {
    return { allowed: true };
  }

  if (startedAt) {
    const startedMs = Date.parse(startedAt);
    if (
      Number.isFinite(startedMs) &&
      nowMs - startedMs >= (duration + FINALIZE_STALE_GRACE_SECONDS) * 1000
    ) {
      return { allowed: true };
    }
  }

  return { allowed: false, status: 409, error: 'Match is not ready to finalize' };
}

export function scoreMultiplayerProgress(params: {
  wordsTyped: string[];
  wordSequence: string[];
  duration: number;
  startedAt: string | null | undefined;
  isFinished: boolean;
  nowMs?: number;
}):
  | { valid: true; wpm: number; accuracy: number; progress: number }
  | { valid: false; error: string } {
  const { wordsTyped, wordSequence, duration, startedAt, isFinished, nowMs = Date.now() } = params;

  if (!Array.isArray(wordsTyped) || !wordsTyped.every((w) => typeof w === 'string')) {
    return { valid: false, error: 'Invalid typed word data' };
  }

  if (wordsTyped.length > MAX_MULTIPLAYER_WORDS) {
    return { valid: false, error: 'Submitted words exceed maximum allowed count' };
  }

  if (!startedAt) {
    return { valid: false, error: 'Match has not started' };
  }

  const startedMs = Date.parse(startedAt);
  if (!Number.isFinite(startedMs)) {
    return { valid: false, error: 'Invalid match start time' };
  }

  const elapsedSeconds = Math.max(0, (nowMs - startedMs) / 1000);
  const completedAllWords = wordSequence.length > 0 && wordsTyped.length >= wordSequence.length;

  if (isFinished && !completedAllWords && elapsedSeconds < duration - FINISH_TIME_GRACE_SECONDS) {
    return { valid: false, error: 'Cannot finish before match duration elapses' };
  }

  const expectedWords: string[] = [];
  if (wordSequence.length > 0) {
    for (let i = 0; i < wordsTyped.length; i++) {
      expectedWords.push(wordSequence[i % wordSequence.length] ?? '');
    }
  }

  const scoringSeconds = isFinished
    ? Math.max(
        1,
        Math.min(duration, Math.max(elapsedSeconds, duration - FINISH_TIME_GRACE_SECONDS))
      )
    : Math.min(duration, elapsedSeconds);

  const scored = scoreTypingSubmission(
    wordsTyped,
    expectedWords,
    scoringSeconds >= 3 || isFinished ? scoringSeconds : 0
  );

  const wpm = scoringSeconds >= 3 || isFinished ? scored.wpm : 0;
  if (wpm > MAX_MULTIPLAYER_WPM) {
    return { valid: false, error: 'WPM exceeds human capability (max 300 WPM)' };
  }

  const progress =
    wordSequence.length > 0
      ? Math.min(1, Number((wordsTyped.length / wordSequence.length).toFixed(4)))
      : 0;

  return {
    valid: true,
    wpm,
    accuracy: scored.accuracy,
    progress,
  };
}

export type MatchCompletionReason = 'normal' | 'aborted' | 'opponent_forfeited';

export type WordStatusDiff = [number, boolean];

export function classifyMatchCompletion(params: {
  startedAt: string | null | undefined;
  completedAt: string | null | undefined;
  duration: number;
  meResult: 'win' | 'loss' | 'draw' | null | undefined;
  opponentResult: 'win' | 'loss' | 'draw' | null | undefined;
  finishedLocally: boolean;
}): MatchCompletionReason {
  const { startedAt, completedAt, duration, meResult, opponentResult, finishedLocally } = params;

  if (!startedAt || (!meResult && !opponentResult)) {
    return 'aborted';
  }

  if (meResult === 'win') {
    if (!finishedLocally) {
      return 'opponent_forfeited';
    }
    const startedMs = Date.parse(startedAt);
    const completedMs = completedAt ? Date.parse(completedAt) : NaN;
    if (
      Number.isFinite(startedMs) &&
      Number.isFinite(completedMs) &&
      (completedMs - startedMs) / 1000 < duration - FINISH_TIME_GRACE_SECONDS
    ) {
      return 'opponent_forfeited';
    }
  }

  return 'normal';
}

export function parseWordStatusDiffs(
  raw: unknown,
  maxWords: number = MAX_MULTIPLAYER_WORDS
): WordStatusDiff[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const parsed: WordStatusDiff[] = [];
  for (const item of raw) {
    if (
      Array.isArray(item) &&
      item.length === 2 &&
      typeof item[0] === 'number' &&
      Number.isInteger(item[0]) &&
      item[0] >= 0 &&
      item[0] < maxWords &&
      typeof item[1] === 'boolean'
    ) {
      parsed.push([item[0], item[1]]);
    }
  }

  return parsed;
}

export interface StalePlayerCheckInput {
  state: string;
  players: Array<{
    user_id: string;
    is_finished: boolean;
    last_seen_at?: string | null;
    updated_at?: string | null;
  }>;
  callerUserId: string;
  nowMs?: number;
  inProgressStaleSeconds?: number;
  pregameStaleSeconds?: number;
}

export function findStaleMatchPlayer(
  params: StalePlayerCheckInput
):
  | { stale: false }
  | { stale: true; staleUserId: string; thresholdSeconds: number; mode: 'forfeit' | 'abort' } {
  const {
    state,
    players,
    callerUserId,
    nowMs = Date.now(),
    inProgressStaleSeconds = STALE_PLAYER_IN_PROGRESS_SECONDS,
    pregameStaleSeconds = STALE_PLAYER_PREGAME_SECONDS,
  } = params;

  const isInProgress = state === 'in-progress';
  const isPregame = state === 'waiting' || state === 'pending' || state === 'countdown';
  if (!isInProgress && !isPregame) {
    return { stale: false };
  }

  const opponent = players.find((p) => p.user_id !== callerUserId);
  if (!opponent) {
    return { stale: false };
  }

  if (isInProgress && opponent.is_finished) {
    return { stale: false };
  }

  const timestamp = opponent.last_seen_at ?? opponent.updated_at;
  if (!timestamp) {
    return { stale: false };
  }

  const lastSeenMs = Date.parse(timestamp);
  if (!Number.isFinite(lastSeenMs)) {
    return { stale: false };
  }

  const thresholdSeconds = isInProgress ? inProgressStaleSeconds : pregameStaleSeconds;
  if (nowMs - lastSeenMs < thresholdSeconds * 1000) {
    return { stale: false };
  }

  return {
    stale: true,
    staleUserId: opponent.user_id,
    thresholdSeconds,
    mode: isInProgress ? 'forfeit' : 'abort',
  };
}
