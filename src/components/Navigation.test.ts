import { describe, expect, it } from 'vitest';
import {
  INITIAL_NAV_AUTH_STATE,
  navigationAuthReducer,
  shouldIncludeAuthReturnTo,
  shouldReloadNavProfileOnAuthEvent,
  shouldResetTypingTestOnLogoClick,
  type UserInfo,
} from './Navigation';

const SAMPLE_USER: UserInfo = {
  id: 'u-1',
  email: 'alice@example.com',
  displayName: 'alice',
};

describe('navigationAuthReducer', () => {
  it('resolves initial auth without reverting to skeleton on background refreshes', () => {
    const loaded = navigationAuthReducer(INITIAL_NAV_AUTH_STATE, {
      type: 'PROFILE_LOADED',
      user: SAMPLE_USER,
      coins: 120,
      isAdmin: true,
    });
    expect(loaded).toEqual({
      user: SAMPLE_USER,
      coins: 120,
      isAdmin: true,
      hasResolvedInitialAuth: true,
    });

    const refreshed = navigationAuthReducer(loaded, {
      type: 'PROFILE_LOADED',
      user: SAMPLE_USER,
      coins: 150,
      isAdmin: true,
    });
    expect(refreshed.hasResolvedInitialAuth).toBe(true);
    expect(refreshed.coins).toBe(150);
  });

  it('preserves last known user when a background revalidation fails', () => {
    const loaded = navigationAuthReducer(INITIAL_NAV_AUTH_STATE, {
      type: 'PROFILE_LOADED',
      user: SAMPLE_USER,
      coins: 80,
      isAdmin: false,
    });

    const afterBgError = navigationAuthReducer(loaded, {
      type: 'PROFILE_ERROR',
      background: true,
    });
    expect(afterBgError).toBe(loaded);
  });

  it('resolves initial auth to guest when the initial load fails', () => {
    const afterInitialError = navigationAuthReducer(INITIAL_NAV_AUTH_STATE, {
      type: 'PROFILE_ERROR',
      background: false,
    });
    expect(afterInitialError).toEqual({
      user: null,
      coins: 0,
      isAdmin: false,
      hasResolvedInitialAuth: true,
    });

    const afterPreemptedBgError = navigationAuthReducer(INITIAL_NAV_AUTH_STATE, {
      type: 'PROFILE_ERROR',
      background: true,
    });
    expect(afterPreemptedBgError.hasResolvedInitialAuth).toBe(true);
    expect(afterPreemptedBgError.user).toBeNull();
  });

  it('clears user state immediately on SIGNED_OUT while staying resolved', () => {
    const loaded = navigationAuthReducer(INITIAL_NAV_AUTH_STATE, {
      type: 'PROFILE_LOADED',
      user: SAMPLE_USER,
      coins: 250,
      isAdmin: true,
    });

    const signedOut = navigationAuthReducer(loaded, { type: 'SIGNED_OUT' });
    expect(signedOut).toEqual({
      user: null,
      coins: 0,
      isAdmin: false,
      hasResolvedInitialAuth: true,
    });
  });

  it('updates coins without altering auth state', () => {
    const loaded = navigationAuthReducer(INITIAL_NAV_AUTH_STATE, {
      type: 'PROFILE_LOADED',
      user: SAMPLE_USER,
      coins: 10,
      isAdmin: false,
    });

    const updated = navigationAuthReducer(loaded, {
      type: 'COINS_UPDATED',
      coins: 45,
    });
    expect(updated).toEqual({
      user: SAMPLE_USER,
      coins: 45,
      isAdmin: false,
      hasResolvedInitialAuth: true,
    });
  });

  it('skips redundant profile reload on INITIAL_SESSION and SIGNED_OUT auth events', () => {
    expect(shouldReloadNavProfileOnAuthEvent('INITIAL_SESSION')).toBe(false);
    expect(shouldReloadNavProfileOnAuthEvent('SIGNED_OUT')).toBe(false);
    expect(shouldReloadNavProfileOnAuthEvent('SIGNED_IN')).toBe(true);
    expect(shouldReloadNavProfileOnAuthEvent('TOKEN_REFRESHED')).toBe(true);
    expect(shouldReloadNavProfileOnAuthEvent('USER_UPDATED')).toBe(true);
  });

  it('resets typing test on logo click only when already on home route', () => {
    expect(shouldResetTypingTestOnLogoClick('/')).toBe(true);
    expect(shouldResetTypingTestOnLogoClick('/leaderboard')).toBe(false);
    expect(shouldResetTypingTestOnLogoClick('/multiplayer')).toBe(false);
    expect(shouldResetTypingTestOnLogoClick(null)).toBe(false);
  });

  it('excludes auth and password reset pages from login returnTo query', () => {
    expect(shouldIncludeAuthReturnTo('/login')).toBe(false);
    expect(shouldIncludeAuthReturnTo('/register')).toBe(false);
    expect(shouldIncludeAuthReturnTo('/forgot-password')).toBe(false);
    expect(shouldIncludeAuthReturnTo('/reset-password')).toBe(false);
    expect(shouldIncludeAuthReturnTo(null)).toBe(false);
    expect(shouldIncludeAuthReturnTo('/multiplayer')).toBe(true);
    expect(shouldIncludeAuthReturnTo('/privacy')).toBe(true);
  });
});
