'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  Trophy,
  User as UserIcon,
  LogIn,
  UserPlus,
  LogOut,
  Keyboard,
  Coins,
  Shield,
  FileText,
  Swords,
  Palette,
  Settings,
} from 'lucide-react';
import { COINS_EVENT, CoinsEventDetail, broadcastResetTestEvent } from '@/lib/ui-events';
import { logger } from '@/lib/logger';
import AppLink from '@/components/AppLink';
import OnlinePlayersCounter from '@/components/OnlinePlayersCounter';
import { useSupabase } from '@/components/SupabaseProvider';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';

export type UserInfo = {
  id: string;
  email: string | null;
  displayName: string;
};

export type NavAuthState = {
  user: UserInfo | null;
  coins: number;
  isAdmin: boolean;
  hasResolvedInitialAuth: boolean;
};

export type NavAuthAction =
  | {
      type: 'PROFILE_LOADED';
      user: UserInfo | null;
      coins: number;
      isAdmin: boolean;
    }
  | { type: 'PROFILE_ERROR'; background: boolean }
  | { type: 'SIGNED_OUT' }
  | { type: 'COINS_UPDATED'; coins: number };

export const INITIAL_NAV_AUTH_STATE: NavAuthState = {
  user: null,
  coins: 0,
  isAdmin: false,
  hasResolvedInitialAuth: false,
};

export function shouldReloadNavProfileOnAuthEvent(event: string): boolean {
  return event !== 'INITIAL_SESSION' && event !== 'SIGNED_OUT';
}

export function shouldResetTypingTestOnLogoClick(pathname: string | null): boolean {
  return pathname === '/';
}

const AUTH_FLOW_PATHS = new Set(['/login', '/register', '/forgot-password', '/reset-password']);

export function shouldIncludeAuthReturnTo(pathname: string | null): boolean {
  return Boolean(pathname && !AUTH_FLOW_PATHS.has(pathname));
}

export function navigationAuthReducer(state: NavAuthState, action: NavAuthAction): NavAuthState {
  switch (action.type) {
    case 'PROFILE_LOADED':
      return {
        user: action.user,
        coins: action.coins,
        isAdmin: action.isAdmin,
        hasResolvedInitialAuth: true,
      };
    case 'PROFILE_ERROR':
      if (action.background && state.hasResolvedInitialAuth) {
        return state;
      }
      return {
        user: null,
        coins: 0,
        isAdmin: false,
        hasResolvedInitialAuth: true,
      };
    case 'SIGNED_OUT':
      return {
        user: null,
        coins: 0,
        isAdmin: false,
        hasResolvedInitialAuth: true,
      };
    case 'COINS_UPDATED':
      return {
        ...state,
        coins: action.coins,
      };
  }
}

export default function Navigation() {
  const [{ user, coins, isAdmin, hasResolvedInitialAuth }, dispatch] = useReducer(
    navigationAuthReducer,
    INITIAL_NAV_AUTH_STATE
  );
  const requestIdRef = useRef(0);
  const pathname = usePathname();
  const { supabase } = useSupabase();
  const { value: animatedCoins, trend: coinTrend } = useAnimatedNumber(coins, 400);

  const loadUserProfile = useCallback(async (background = false) => {
    const requestId = ++requestIdRef.current;
    try {
      const response = await fetch('/api/me');
      if (!response.ok) {
        throw new Error('Failed to load user');
      }

      const data = await response.json();
      if (requestId !== requestIdRef.current) {
        return;
      }

      dispatch({
        type: 'PROFILE_LOADED',
        user: data.user ?? null,
        coins: data.coins ?? 0,
        isAdmin: data.isAdmin ?? false,
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) {
        return;
      }
      logger.error('[Navigation] Failed to load user profile', error);
      dispatch({ type: 'PROFILE_ERROR', background });
    }
  }, []);

  useEffect(() => {
    void loadUserProfile(false);
  }, [loadUserProfile]);

  useEffect(() => {
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        requestIdRef.current += 1;
        dispatch({ type: 'SIGNED_OUT' });
        return;
      }
      if (!shouldReloadNavProfileOnAuthEvent(event)) {
        return;
      }
      void loadUserProfile(true);
    });

    return () => subscription.unsubscribe();
  }, [supabase, loadUserProfile]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleCoinsUpdate = (event: Event) => {
      const detail = (event as CustomEvent<CoinsEventDetail>).detail;
      if (detail && typeof detail.coins === 'number') {
        dispatch({ type: 'COINS_UPDATED', coins: detail.coins });
      }
    };

    window.addEventListener(COINS_EVENT, handleCoinsUpdate as EventListener);
    return () => {
      window.removeEventListener(COINS_EVENT, handleCoinsUpdate as EventListener);
    };
  }, []);

  const handleSignOut = async () => {
    if (!supabase) return;
    requestIdRef.current += 1;
    await supabase.auth.signOut();
    dispatch({ type: 'SIGNED_OUT' });
  };

  const isThemesActive = pathname === '/shop' || pathname === '/customize';

  return (
    <nav
      aria-label="Primary navigation"
      className="wr-focus-dim fixed top-0 left-0 right-0 z-50 bg-zinc-900/90 backdrop-blur-md border-b border-zinc-800 wr-elevated wr-border"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-4">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 lg:gap-3 shrink-0">
            <AppLink
              href="/"
              loadingMessage="Loading typing test…"
              onClick={(event) => {
                if (
                  shouldResetTypingTestOnLogoClick(pathname) &&
                  event.button === 0 &&
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.shiftKey &&
                  !event.altKey
                ) {
                  event.preventDefault();
                  broadcastResetTestEvent();
                }
              }}
              className="flex items-center gap-2 rounded-lg py-0.5 shrink-0 whitespace-nowrap"
            >
              <Keyboard
                className="w-5 h-5 sm:w-6 sm:h-6 text-yellow-500 wr-accent"
                aria-hidden="true"
              />
              <span className="text-lg sm:text-xl font-bold tracking-tight text-zinc-100 wr-text-primary">
                Word<span className="text-yellow-500 wr-accent">Rush</span>
              </span>
            </AppLink>
            <OnlinePlayersCounter />
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1 lg:gap-1.5 shrink-0">
            {hasResolvedInitialAuth && user && (
              <div
                className="hidden sm:flex items-center gap-1.5 px-2 py-1.5 bg-yellow-500/10 border border-yellow-500/20 rounded-lg lg:mr-0.5 wr-border whitespace-nowrap"
                aria-label={`${coins} coins`}
              >
                <Coins className="w-4 h-4 text-yellow-500 wr-accent shrink-0" aria-hidden="true" />
                <span
                  className={`text-xs sm:text-sm font-semibold tabular-nums transition-colors duration-200 ${
                    coinTrend === 'up' ? 'text-green-400' : 'text-yellow-500 wr-accent'
                  }`}
                >
                  {Math.round(animatedCoins)}
                </span>
              </div>
            )}

            <AppLink
              href="/multiplayer"
              loadingMessage="Opening multiplayer…"
              aria-current={pathname === '/multiplayer' ? 'page' : undefined}
              className={`p-1.5 sm:px-2 md:px-2.5 sm:py-2 transition-colors duration-150 font-medium text-sm flex items-center gap-1.5 rounded-lg hover:bg-zinc-800/60 whitespace-nowrap ${
                pathname === '/multiplayer'
                  ? 'text-yellow-500 wr-accent bg-zinc-800/50'
                  : 'text-zinc-400 hover:text-zinc-100 wr-text-secondary'
              }`}
            >
              <Swords className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="sr-only md:not-sr-only md:inline">Multiplayer</span>
            </AppLink>

            <AppLink
              href="/leaderboard"
              loadingMessage="Fetching leaderboard…"
              aria-current={pathname === '/leaderboard' ? 'page' : undefined}
              className={`p-1.5 sm:px-2 md:px-2.5 sm:py-2 transition-colors duration-150 font-medium text-sm flex items-center gap-1.5 rounded-lg hover:bg-zinc-800/60 whitespace-nowrap ${
                pathname === '/leaderboard'
                  ? 'text-yellow-500 wr-accent bg-zinc-800/50'
                  : 'text-zinc-400 hover:text-zinc-100 wr-text-secondary'
              }`}
            >
              <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="sr-only md:not-sr-only md:inline">Leaderboard</span>
            </AppLink>

            <AppLink
              href="/shop"
              loadingMessage="Opening themes…"
              aria-current={isThemesActive ? 'page' : undefined}
              className={`p-1.5 sm:px-2 lg:px-2.5 sm:py-2 transition-colors duration-150 font-medium text-sm flex items-center gap-1.5 rounded-lg hover:bg-zinc-800/60 whitespace-nowrap ${
                isThemesActive
                  ? 'text-yellow-500 wr-accent bg-zinc-800/50'
                  : 'text-zinc-400 hover:text-zinc-100 wr-text-secondary'
              }`}
            >
              <Palette className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="sr-only lg:not-sr-only lg:inline">Themes</span>
            </AppLink>

            <AppLink
              href="/settings"
              loadingMessage="Opening settings…"
              aria-current={pathname === '/settings' ? 'page' : undefined}
              className={`p-1.5 sm:px-2 lg:px-2.5 sm:py-2 transition-colors duration-150 font-medium text-sm flex items-center gap-1.5 rounded-lg hover:bg-zinc-800/60 whitespace-nowrap ${
                pathname === '/settings'
                  ? 'text-yellow-500 wr-accent bg-zinc-800/50'
                  : 'text-zinc-400 hover:text-zinc-100 wr-text-secondary'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="sr-only lg:not-sr-only lg:inline">Settings</span>
            </AppLink>

            {!hasResolvedInitialAuth ? (
              <div
                aria-hidden="true"
                className="h-9 w-20 sm:w-28 rounded-lg bg-zinc-800/70 animate-pulse"
              />
            ) : user ? (
              <>
                {isAdmin && (
                  <AppLink
                    href="/admin"
                    loadingMessage="Loading admin dashboard…"
                    aria-current={pathname === '/admin' ? 'page' : undefined}
                    className="p-1.5 sm:px-2 lg:px-2.5 sm:py-2 text-yellow-400 hover:text-yellow-300 transition-colors duration-150 font-medium text-sm flex items-center gap-1.5 rounded-lg hover:bg-yellow-500/10 border border-yellow-500/20 whitespace-nowrap"
                  >
                    <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="sr-only lg:not-sr-only lg:inline">Admin</span>
                  </AppLink>
                )}
                {isAdmin && (
                  <AppLink
                    href="/api-docs"
                    loadingMessage="Loading API docs…"
                    aria-current={pathname === '/api-docs' ? 'page' : undefined}
                    className="hidden xl:flex px-2.5 py-2 text-yellow-400 hover:text-yellow-300 transition-colors duration-150 font-medium text-sm items-center gap-1.5 rounded-lg hover:bg-yellow-500/10 border border-yellow-500/20 whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>API Docs</span>
                  </AppLink>
                )}
                <AppLink
                  href="/account"
                  loadingMessage="Opening account…"
                  aria-current={pathname === '/account' ? 'page' : undefined}
                  title={`Account: ${user.displayName}`}
                  className="p-1.5 sm:px-2 lg:px-2.5 sm:py-2 bg-zinc-800 text-zinc-200 rounded-lg hover:bg-zinc-700 transition-colors duration-150 font-medium text-sm flex items-center gap-1.5 wr-surface border wr-border whitespace-nowrap"
                >
                  <UserIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only">Account: </span>
                  <span className="sr-only lg:not-sr-only lg:inline max-w-[112px] truncate">
                    {user.displayName}
                  </span>
                </AppLink>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="p-1.5 sm:p-2 text-zinc-400 hover:text-red-400 transition-colors duration-150 rounded-lg hover:bg-zinc-800/60 wr-text-secondary shrink-0"
                  title="Sign Out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <AppLink
                  href={`/login${shouldIncludeAuthReturnTo(pathname) ? `?returnTo=${encodeURIComponent(pathname!)}` : ''}`}
                  loadingMessage="Loading login…"
                  className="p-1.5 sm:px-3 sm:py-2 text-zinc-400 hover:text-zinc-100 transition-colors duration-150 font-medium text-sm flex items-center gap-1.5 rounded-lg hover:bg-zinc-800/60 wr-text-secondary whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only sm:inline">Login</span>
                </AppLink>
                <AppLink
                  href={`/register${shouldIncludeAuthReturnTo(pathname) ? `?returnTo=${encodeURIComponent(pathname!)}` : ''}`}
                  loadingMessage="Preparing signup…"
                  className="p-1.5 sm:px-3 sm:py-2 bg-yellow-500 text-zinc-950 rounded-lg hover:bg-yellow-400 transition-colors duration-150 font-semibold text-sm flex items-center gap-1.5 wr-accent-bg whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only sm:inline">Sign Up</span>
                </AppLink>
              </>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
