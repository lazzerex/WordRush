'use client';

import { useEffect, useReducer } from 'react';
import { useSupabase } from '@/components/SupabaseProvider';
import { logger } from '@/lib/logger';

export interface RankedProfileStats {
  elo_rating: number | null;
  wins: number | null;
  losses: number | null;
  draws: number | null;
  matches_played: number | null;
}

export interface RankedStatsState {
  stats: RankedProfileStats | null;
  isLoading: boolean;
  error: string | null;
  userId: string | null;
}

export type RankedStatsAction =
  | { type: 'USER_RESOLVED'; userId: string }
  | { type: 'GUEST' }
  | { type: 'SIGNED_OUT' }
  | { type: 'SESSION_ERROR' }
  | { type: 'STATS_LOADING' }
  | { type: 'STATS_LOADED'; stats: RankedProfileStats }
  | { type: 'STATS_ERROR'; error: string }
  | { type: 'REALTIME_UPDATE'; stats: RankedProfileStats };

export const INITIAL_RANKED_STATS_STATE: RankedStatsState = {
  stats: null,
  isLoading: true,
  error: null,
  userId: null,
};

export function isMissingAuthSessionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const name = 'name' in error && typeof error.name === 'string' ? error.name : '';
  const message = 'message' in error && typeof error.message === 'string' ? error.message : '';
  return name === 'AuthSessionMissingError' || /auth session missing/i.test(message);
}

export function rankedStatsReducer(
  state: RankedStatsState,
  action: RankedStatsAction
): RankedStatsState {
  switch (action.type) {
    case 'USER_RESOLVED':
      if (state.userId === action.userId) {
        return state;
      }
      return {
        userId: action.userId,
        stats: null,
        isLoading: true,
        error: null,
      };
    case 'GUEST':
    case 'SIGNED_OUT':
      return {
        userId: null,
        stats: null,
        isLoading: false,
        error: null,
      };
    case 'SESSION_ERROR':
      return {
        userId: null,
        stats: null,
        isLoading: false,
        error: 'Could not resolve your session.',
      };
    case 'STATS_LOADING':
      return {
        ...state,
        isLoading: true,
      };
    case 'STATS_LOADED':
      return {
        ...state,
        stats: action.stats,
        isLoading: false,
        error: null,
      };
    case 'STATS_ERROR':
      return {
        ...state,
        isLoading: false,
        error: action.error,
      };
    case 'REALTIME_UPDATE':
      return {
        ...state,
        stats: action.stats,
      };
  }
}

export function useRankedProfileStats(refreshTrigger?: number): RankedStatsState {
  const { supabase, isInitialized } = useSupabase();
  const [state, dispatch] = useReducer(rankedStatsReducer, INITIAL_RANKED_STATS_STATE);

  useEffect(() => {
    if (!supabase || !isInitialized) return;
    let active = true;

    void supabase.auth.getSession().then(({ data: { session }, error: authError }) => {
      if (!active) {
        return;
      }
      if (authError) {
        if (isMissingAuthSessionError(authError)) {
          dispatch({ type: 'GUEST' });
          return;
        }
        logger.error('Failed to resolve current user for ranked stats', authError);
        dispatch({ type: 'SESSION_ERROR' });
        return;
      }
      if (!session?.user) {
        dispatch({ type: 'GUEST' });
        return;
      }
      dispatch({ type: 'USER_RESOLVED', userId: session.user.id });
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) {
        return;
      }
      if (event === 'SIGNED_OUT' || !session?.user) {
        dispatch({ type: 'SIGNED_OUT' });
        return;
      }
      dispatch({ type: 'USER_RESOLVED', userId: session.user.id });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase, isInitialized]);

  useEffect(() => {
    if (!state.userId || !supabase || !isInitialized) {
      return undefined;
    }

    const userId = state.userId;
    let active = true;
    let channelRef: ReturnType<typeof supabase.channel> | null = null;

    const loadStats = async () => {
      dispatch({ type: 'STATS_LOADING' });
      const { data, error: profileError } = await supabase
        .from('profiles')
        .select('elo_rating, wins, losses, draws, matches_played')
        .eq('id', userId)
        .single();

      if (!active) {
        return;
      }

      if (profileError) {
        logger.error('Failed to load ranked stats', profileError);
        dispatch({ type: 'STATS_ERROR', error: 'Unable to load ranked stats right now.' });
      } else {
        logger.debug('Loaded ranked stats', data);
        dispatch({ type: 'STATS_LOADED', stats: data as RankedProfileStats });
      }
    };

    void loadStats();

    channelRef = supabase
      .channel(`profile-stats-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${userId}`,
        },
        (payload) => {
          logger.debug('Profile updated via realtime', payload.new);
          const newData = payload.new as Partial<RankedProfileStats>;
          dispatch({
            type: 'REALTIME_UPDATE',
            stats: {
              elo_rating: newData.elo_rating ?? null,
              wins: newData.wins ?? null,
              losses: newData.losses ?? null,
              draws: newData.draws ?? null,
              matches_played: newData.matches_played ?? null,
            },
          });
        }
      )
      .subscribe((status) => {
        logger.debug('Realtime subscription status', status);
        if (status === 'CHANNEL_ERROR') {
          dispatch({ type: 'STATS_ERROR', error: 'Realtime updates unavailable.' });
        }
      });

    return () => {
      active = false;
      if (channelRef) {
        void supabase.removeChannel(channelRef);
      }
    };
  }, [state.userId, supabase, refreshTrigger, isInitialized]);

  return state;
}
