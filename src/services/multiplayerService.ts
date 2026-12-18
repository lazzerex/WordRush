import type { SupabaseClient } from '@supabase/supabase-js';
import type { MultiplayerMatch, MultiplayerMatchPlayer } from '@/types/database';
import { parseWordStatusDiffs, type WordStatusDiff } from '@/lib/multiplayerValidation';
import { logger } from '@/lib/logger';

export type QueueStatus =
  | { status: 'queued' }
  | {
      status: 'matched';
      matchId: string;
      duration: number;
      wordSequence: string[];
    };

export interface MatchBundle {
  match: MultiplayerMatch;
  players: MultiplayerMatchPlayer[];
  me?: MultiplayerMatchPlayer;
  opponent?: MultiplayerMatchPlayer;
}

export interface PlayerUpdatePayload {
  heartbeat?: boolean;
  wordsTyped?: string[];
  is_ready?: boolean;
  is_finished?: boolean;
}

export interface PlayerUpdateResponse {
  status: string;
  results: FinalizeMatchPlayerResult[];
}

export interface FinalizeMatchPlayerResult {
  userId: string;
  result: 'win' | 'loss' | 'draw' | null;
  oldElo?: number;
  newElo?: number;
  eloChange?: number;
}

export interface AbandonMatchResponse {
  status: string;
  results: FinalizeMatchPlayerResult[];
}

export interface WordDiffChannelHandle {
  send: (senderUserId: string, diffs: WordStatusDiff[]) => void;
  cleanup: () => void;
}

function isMatchResultValue(value: unknown): value is 'win' | 'loss' | 'draw' {
  return value === 'win' || value === 'loss' || value === 'draw';
}

export function normalizeFinalizeResults(payload: unknown): FinalizeMatchPlayerResult[] {
  const rows = Array.isArray(payload)
    ? payload
    : payload &&
        typeof payload === 'object' &&
        Array.isArray((payload as { results?: unknown }).results)
      ? (payload as { results: unknown[] }).results
      : [];

  const normalized: FinalizeMatchPlayerResult[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') {
      continue;
    }
    const record = row as Record<string, unknown>;
    const userId =
      typeof record.player_id === 'string'
        ? record.player_id
        : typeof record.user_id === 'string'
          ? record.user_id
          : null;
    if (!userId) {
      continue;
    }
    const result = isMatchResultValue(record.result) ? record.result : null;
    const entry: FinalizeMatchPlayerResult = { userId, result };
    if (typeof record.old_elo === 'number') entry.oldElo = record.old_elo;
    if (typeof record.new_elo === 'number') entry.newElo = record.new_elo;
    if (typeof record.elo_change === 'number') entry.eloChange = record.elo_change;
    normalized.push(entry);
  }
  return normalized;
}

type MatchInsertCallback = (payload: MultiplayerMatchPlayer) => void;
type MatchUpdateCallback = (payload: MultiplayerMatchPlayer) => void;

type Cleanup = () => void;

function readApiErrorMessage(body: unknown, fallback: string): string {
  const err = (body as { error?: unknown } | null)?.error;
  if (typeof err === 'string' && err.length > 0) {
    return err;
  }
  if (
    err &&
    typeof err === 'object' &&
    typeof (err as { message?: unknown }).message === 'string'
  ) {
    return (err as { message: string }).message;
  }
  return fallback;
}

export class SupabaseMultiplayerService {
  private supabase: SupabaseClient;

  constructor(supabase: SupabaseClient) {
    this.supabase = supabase;
  }

  async queueForRankedMatch(): Promise<QueueStatus> {
    const response = await fetch('/api/multiplayer/queue', {
      method: 'POST',
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(readApiErrorMessage(body, 'Failed to queue'));
    }

    const payload = await response.json();

    if (payload?.status === 'matched' && payload.matchId) {
      return {
        status: 'matched',
        matchId: payload.matchId,
        duration: payload.duration ?? 30,
        wordSequence: payload.wordSequence ?? [],
      };
    }

    return { status: 'queued' };
  }

  async cancelQueue(): Promise<void> {
    const response = await fetch('/api/multiplayer/queue', { method: 'DELETE' });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(readApiErrorMessage(body, 'Failed to cancel queue'));
    }
  }

  async fetchMatch(matchId: string): Promise<MatchBundle | null> {
    const [{ data: match, error: matchError }, { data: players, error: playerError }] =
      await Promise.all([
        this.supabase.from('multiplayer_matches').select('*').eq('id', matchId).single(),
        this.supabase
          .from('multiplayer_match_players')
          .select('*')
          .eq('match_id', matchId)
          .order('created_at', { ascending: true }),
      ]);

    logger.debug('fetchMatch debug:', { matchId, match, matchError, players, playerError });

    if (matchError) {
      logger.error('Failed to load match', matchError);
      return null;
    }

    if (playerError) {
      logger.error('Failed to load match roster', playerError);
      return null;
    }

    if (!players || players.length === 0) {
      logger.error('No players found for match', matchId);
      return null;
    }

    const playerIds = Array.from(
      new Set((players as MultiplayerMatchPlayer[]).map((p) => p.user_id))
    );
    const { data: publicProfiles } = await this.supabase
      .from('public_profiles')
      .select('id, username')
      .in('id', playerIds);

    const usernameMap = new Map<string, string>(
      ((publicProfiles ?? []) as Array<{ id: string; username: string | null }>)
        .filter((p): p is { id: string; username: string } => Boolean(p.username))
        .map((p) => [p.id, p.username])
    );

    const normalizedPlayers: MultiplayerMatchPlayer[] = (players as MultiplayerMatchPlayer[]).map(
      (player) => {
        const fallback = `Player ${player.user_id.slice(0, 8)}`;
        const displayName = player.display_name ?? usernameMap.get(player.user_id) ?? fallback;
        return {
          ...player,
          display_name: displayName,
        };
      }
    );

    const {
      data: { user },
    } = await this.supabase.auth.getUser();

    const me = normalizedPlayers.find((p) => p.user_id === user?.id);
    const opponent = normalizedPlayers.find((p) => p.user_id !== user?.id);

    return {
      match: match!,
      players: normalizedPlayers,
      me: me ?? undefined,
      opponent: opponent ?? undefined,
    };
  }

  async updatePlayerState(
    matchId: string,
    updates: PlayerUpdatePayload
  ): Promise<PlayerUpdateResponse> {
    const response = await fetch(`/api/multiplayer/matches/${matchId}/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updates),
    });

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(readApiErrorMessage(body, 'Unable to update player state'));
    }

    return {
      status: typeof body?.status === 'string' ? body.status : 'updated',
      results: normalizeFinalizeResults(body),
    };
  }

  async finalizeMatch(matchId: string): Promise<FinalizeMatchPlayerResult[]> {
    const response = await fetch(`/api/multiplayer/matches/${matchId}/finalize`, {
      method: 'POST',
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(readApiErrorMessage(body, 'Unable to finalize match'));
    }

    const body = await response.json().catch(() => null);
    return normalizeFinalizeResults(body);
  }

  async abandonMatch(matchId: string): Promise<AbandonMatchResponse> {
    const response = await fetch(`/api/multiplayer/matches/${matchId}/abandon`, {
      method: 'POST',
    });

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(readApiErrorMessage(body, 'Unable to abandon match'));
    }

    return {
      status: typeof body?.status === 'string' ? body.status : 'abandoned',
      results: normalizeFinalizeResults(body),
    };
  }

  async subscribeToAssignments(callback: MatchInsertCallback): Promise<Cleanup> {
    const {
      data: { user },
    } = await this.supabase.auth.getUser();

    if (!user) {
      throw new Error('Authentication required for matchmaking');
    }

    const channel = this.supabase
      .channel(`match-assignments-${user.id}`)
      .on(
        'postgres_changes',
        {
          schema: 'public',
          table: 'multiplayer_match_players',
          event: 'INSERT',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          callback(payload.new as MultiplayerMatchPlayer);
        }
      )
      .subscribe();

    return () => {
      void this.supabase.removeChannel(channel);
    };
  }

  async findActiveAssignment(): Promise<string | null> {
    const {
      data: { user },
    } = await this.supabase.auth.getUser();

    if (!user) {
      return null;
    }

    const freshnessCutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    const { data, error } = await this.supabase
      .from('multiplayer_match_players')
      .select('match_id, match:multiplayer_matches!inner(id, state, created_at)')
      .eq('user_id', user.id)
      .is('result', null)
      .in('match.state', ['waiting', 'pending', 'ready', 'countdown', 'in-progress'])
      .gt('match.created_at', freshnessCutoff)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      logger.warn('Failed to check existing assignment', error);
      return null;
    }

    if (!data?.match_id) {
      return null;
    }

    const matchInfo = (data as any)?.match;
    const matchRecord = Array.isArray(matchInfo) ? matchInfo[0] : matchInfo;

    if (!matchRecord?.state) {
      return null;
    }

    return data.match_id;
  }

  subscribeToMatch(matchId: string, onUpdate: MatchUpdateCallback): Cleanup {
    const channel = this.supabase
      .channel(`match-${matchId}`)
      .on(
        'postgres_changes',
        {
          schema: 'public',
          table: 'multiplayer_match_players',
          event: 'UPDATE',
          filter: `match_id=eq.${matchId}`,
        },
        (payload) => {
          onUpdate(payload.new as MultiplayerMatchPlayer);
        }
      )
      .subscribe();

    return () => {
      void this.supabase.removeChannel(channel);
    };
  }

  subscribeToMatchState(
    matchId: string,
    onMatchUpdate: (match: MultiplayerMatch) => void
  ): Cleanup {
    const channel = this.supabase
      .channel(`match-state-${matchId}`)
      .on(
        'postgres_changes',
        {
          schema: 'public',
          table: 'multiplayer_matches',
          event: 'UPDATE',
          filter: `id=eq.${matchId}`,
        },
        (payload) => {
          onMatchUpdate(payload.new as MultiplayerMatch);
        }
      )
      .subscribe();

    return () => {
      void this.supabase.removeChannel(channel);
    };
  }

  subscribeToWordDiffs(
    matchId: string,
    onDiffs: (senderUserId: string, diffs: WordStatusDiff[]) => void
  ): WordDiffChannelHandle {
    let subscribed = false;
    const channel = this.supabase
      .channel(`match-words-${matchId}`, {
        config: {
          broadcast: { self: false },
        },
      })
      .on('broadcast', { event: 'word_diffs' }, (message) => {
        const payload = message.payload as { userId?: unknown; diffs?: unknown } | undefined;
        if (!payload || typeof payload.userId !== 'string') {
          return;
        }
        const diffs = parseWordStatusDiffs(payload.diffs);
        if (diffs.length > 0) {
          onDiffs(payload.userId, diffs);
        }
      })
      .subscribe((status) => {
        subscribed = status === 'SUBSCRIBED';
      });

    return {
      send: (senderUserId: string, diffs: WordStatusDiff[]) => {
        if (!subscribed || diffs.length === 0) {
          return;
        }
        void channel.send({
          type: 'broadcast',
          event: 'word_diffs',
          payload: { userId: senderUserId, diffs },
        });
      },
      cleanup: () => {
        subscribed = false;
        void this.supabase.removeChannel(channel);
      },
    };
  }
}

let cachedClient: SupabaseClient | null = null;
let serviceInstance: SupabaseMultiplayerService | null = null;

export function createMultiplayerService(supabase: SupabaseClient): SupabaseMultiplayerService {
  if (!serviceInstance || cachedClient !== supabase) {
    cachedClient = supabase;
    serviceInstance = new SupabaseMultiplayerService(supabase);
  }
  return serviceInstance;
}
