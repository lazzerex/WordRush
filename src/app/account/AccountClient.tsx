'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import AppLink from '@/components/AppLink';
import type { User } from '@supabase/supabase-js';
import {
  buildPerformanceTrend,
  computePersonalBests,
  mergeStreakSummaries,
  type StreakSummary,
} from '@/lib/accountStats';
import { DURATION_OPTIONS } from '@/constants/testConfig';
import { formatDateTimeHydrationSafe, formatUtcDate } from '@/lib/dateFormat';
import { createTypingResultsService } from '@/services/typingResultsService';
import type { UserStats } from '@/types/database';
import ActivityHeatmap from '@/components/ActivityHeatmap';
import Modal from '@/components/ui/Modal';
import WidgetErrorBoundary from '@/components/WidgetErrorBoundary';
import { useSupabase } from '@/components/SupabaseProvider';
import { logger } from '@/lib/logger';
import {
  User as UserIcon,
  Mail,
  CalendarDays,
  ShieldCheck,
  ShieldAlert,
  LogOut,
  Activity,
  Zap,
  Target,
  History,
  ArrowRight,
  Trophy,
  Swords,
  Flame,
  Settings,
  Trash2,
} from 'lucide-react';

const AccountTrendChart = dynamic(() => import('@/components/AccountTrendChart'), {
  ssr: false,
  loading: () => (
    <div className="h-64 flex items-center justify-center text-sm text-zinc-400">
      Loading trend chart…
    </div>
  ),
});

export interface AccountProfile {
  elo_rating: number | null;
  wins: number | null;
  losses: number | null;
  draws: number | null;
  matches_played: number | null;
  last_ranked_at: string | null;
  is_admin: boolean | null;
}

interface AccountClientProps {
  user: User;
  initialProfile?: AccountProfile | null;
  initialStats?: UserStats | null;
  initialStreak?: StreakSummary | null;
}

export default function AccountClient({
  user,
  initialProfile,
  initialStats,
  initialStreak,
}: AccountClientProps) {
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<UserStats | null>(initialStats ?? null);
  const [loadingStats, setLoadingStats] = useState(initialStats === undefined);
  const [profile, setProfile] = useState<AccountProfile | null>(initialProfile ?? null);
  const [streak, setStreak] = useState<StreakSummary>(
    initialStreak ?? { currentStreak: 0, longestStreak: 0, lastActivityDate: null }
  );
  const [isClientMounted, setIsClientMounted] = useState(false);
  const router = useRouter();
  const { supabase } = useSupabase();

  useEffect(() => {
    setIsClientMounted(true);
  }, []);

  const personalBests = useMemo(
    () => computePersonalBests(stats?.allResults ?? []),
    [stats?.allResults]
  );
  const trendPoints = useMemo(
    () => buildPerformanceTrend(stats?.allResults ?? [], 30),
    [stats?.allResults]
  );

  const loadProfile = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('elo_rating, wins, losses, draws, matches_played, last_ranked_at, is_admin')
      .eq('id', user.id)
      .single();

    if (!error && data) {
      setProfile(data as AccountProfile);
    }
  }, [supabase, user.id]);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    const userStats = await createTypingResultsService().getUserStats();
    setStats(userStats);
    setLoadingStats(false);
  }, []);

  const loadStreak = useCallback(async () => {
    try {
      const response = await fetch('/api/user/streak');
      if (!response.ok) {
        return;
      }
      const payload = await response.json();
      if (payload?.success && payload?.data) {
        setStreak((prev) => mergeStreakSummaries(prev, payload.data as StreakSummary));
      }
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;
    if (initialStats === undefined) {
      void loadStats();
    }
    if (initialProfile === undefined) {
      void loadProfile();
    }
    void loadStreak();
  }, [supabase, initialStats, initialProfile, loadStats, loadProfile, loadStreak]);

  const handleSignOut = async () => {
    if (!supabase) return;
    // This function will be called after the user confirms sign-out in the toast
    setLoading(true);
    try {
      await supabase.auth.signOut();

      setShowConfirm(false);
      setLoading(false);
      router.push('/');
      router.refresh();
    } catch (err) {
      logger.error('Error signing out:', err);
      setShowToast({ message: 'Sign out failed', type: 'error' });
      setTimeout(() => setShowToast(null), 3000);
      setLoading(false);
    }
  };

  // Local state for confirmation toast
  const [showConfirm, setShowConfirm] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [showToast, setShowToast] = useState<{ message: string; type: 'success' | 'error' } | null>(
    null
  );

  const handleResendVerification = async () => {
    if (!supabase || !user.email || resendingVerification) {
      return;
    }
    setResendingVerification(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: user.email,
      });
      if (error) {
        throw error;
      }
      setVerificationSent(true);
      setShowToast({
        message: 'Verification email sent. Check your inbox.',
        type: 'success',
      });
      setTimeout(() => setShowToast(null), 4000);
    } catch (err) {
      logger.error('Failed to resend verification email:', err);
      setShowToast({
        message: 'Could not send verification email. Please try again later.',
        type: 'error',
      });
      setTimeout(() => setShowToast(null), 4000);
    } finally {
      setResendingVerification(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmation !== 'DELETE' || deletingAccount) {
      setDeleteError('Type DELETE in all caps to confirm.');
      return;
    }

    setDeletingAccount(true);
    setDeleteError(null);
    try {
      const response = await fetch('/api/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation: deleteConfirmation }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          payload?.error?.message || payload?.error || 'Failed to delete your account.';
        throw new Error(message);
      }

      if (supabase) {
        try {
          await supabase.auth.signOut();
        } catch {
          logger.warn('Sign-out after account deletion returned a warning');
        }
      }

      setShowDeleteModal(false);
      router.push('/?account=deleted');
      router.refresh();
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message ? err.message : 'Failed to delete your account.';
      setDeleteError(message);
    } finally {
      setDeletingAccount(false);
    }
  };

  const username = user.user_metadata?.username || user.email?.split('@')[0] || 'User';
  const email = user.email || '';
  const createdAt = formatUtcDate(user.created_at, 'long');
  const matchesPlayed = profile?.matches_played ?? 0;
  const hasRankedMatches = matchesPlayed > 0;
  const rankedWins = profile?.wins ?? 0;
  const rankedLosses = profile?.losses ?? 0;
  const rankedDraws = profile?.draws ?? 0;
  const winRate = hasRankedMatches ? Math.round((rankedWins / matchesPlayed) * 100) : null;

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="pt-24 pb-12 px-4">
        <div className="max-w-6xl mx-auto space-y-8">
          <section className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-6 lg:p-8 wr-surface">
            <div className="flex flex-col lg:flex-row items-start lg:items-center gap-6">
              <div className="flex items-center gap-5">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-yellow-500 flex items-center justify-center text-2xl sm:text-3xl font-bold text-zinc-950 wr-accent-bg shrink-0">
                  {username.charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Profile
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 mt-1">{username}</h1>
                  <p className="text-zinc-400 text-sm mt-1">Member since {createdAt}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 lg:ml-auto">
                <AppLink
                  href="/"
                  loadingMessage="Loading typing test…"
                  className="inline-flex items-center gap-2 rounded-lg bg-yellow-500 text-zinc-950 px-4 py-2.5 text-sm font-semibold hover:bg-yellow-400 transition-colors duration-150 wr-accent-bg"
                >
                  <Zap className="w-4 h-4" aria-hidden="true" />
                  Take Test
                </AppLink>
                <AppLink
                  href="/results"
                  loadingMessage="Fetching your results…"
                  className="inline-flex items-center gap-2 rounded-lg bg-zinc-900/70 border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors duration-150"
                >
                  <History className="w-4 h-4" aria-hidden="true" />
                  View Results
                </AppLink>
                <AppLink
                  href="/settings"
                  loadingMessage="Opening settings…"
                  className="inline-flex items-center gap-2 rounded-lg bg-zinc-900/70 border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors duration-150"
                >
                  <Settings className="w-4 h-4" aria-hidden="true" />
                  Settings
                </AppLink>
                <button
                  type="button"
                  onClick={() => setShowConfirm(true)}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-lg bg-zinc-800 border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-200 hover:bg-zinc-700 transition-colors duration-150 disabled:opacity-50"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  {loading ? 'Signing out...' : 'Sign Out'}
                </button>
              </div>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-4">
                <div className="flex items-center gap-2 text-zinc-400 text-xs font-medium">
                  <UserIcon className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                  Username
                </div>
                <p className="mt-2 text-base font-semibold text-zinc-100">{username}</p>
              </div>
              <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-4">
                <div className="flex items-center gap-2 text-zinc-400 text-xs font-medium">
                  <Mail className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                  Email
                </div>
                <p className="mt-2 text-sm font-mono text-zinc-200 break-all">{email}</p>
              </div>
              <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-4">
                <div className="flex items-center gap-2 text-zinc-400 text-xs font-medium">
                  <CalendarDays className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                  Account ID
                </div>
                <p className="mt-2 text-xs font-mono text-zinc-400 break-all">{user.id}</p>
              </div>
              <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-4">
                <div className="flex items-center gap-2 text-zinc-400 text-xs font-medium">
                  {user.email_confirmed_at ? (
                    <ShieldCheck className="w-4 h-4 text-green-400" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                  )}
                  Email Status
                </div>
                <p
                  className={`mt-2 text-base font-semibold ${user.email_confirmed_at ? 'text-green-400' : 'text-yellow-300'}`}
                >
                  {user.email_confirmed_at ? 'Verified' : 'Not Verified'}
                </p>
                {!user.email_confirmed_at && email && (
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resendingVerification || verificationSent}
                    className="mt-2 text-xs font-medium text-yellow-400 underline underline-offset-2 hover:text-yellow-300 disabled:opacity-60 disabled:no-underline"
                  >
                    {verificationSent
                      ? 'Verification email sent'
                      : resendingVerification
                        ? 'Sending…'
                        : 'Resend verification email'}
                  </button>
                )}
              </div>
            </div>
          </section>

          <Modal
            open={showConfirm}
            onClose={() => setShowConfirm(false)}
            title="Confirm sign out"
            description="Are you sure you want to sign out of your account?"
          >
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm font-medium hover:bg-zinc-700 transition-colors duration-150 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-yellow-500 text-zinc-950 text-sm font-semibold hover:bg-yellow-400 transition-colors duration-150 disabled:opacity-60 wr-accent-bg"
              >
                {loading ? 'Signing out...' : 'Sign out'}
              </button>
            </div>
          </Modal>

          {showToast && (
            <div
              role="status"
              aria-live="polite"
              className={`fixed right-4 bottom-20 z-50 max-w-xs rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
                showToast.type === 'success'
                  ? 'border-green-500/40 bg-zinc-900 text-green-300'
                  : 'border-red-500/40 bg-zinc-900 text-red-300'
              }`}
            >
              {showToast.message}
            </div>
          )}

          <section className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-6 lg:p-8 wr-surface">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Performance
                </p>
                <h2 className="mt-1 text-2xl font-bold text-zinc-100">Your Typing Stats</h2>
                <p className="text-zinc-400 text-sm mt-1">
                  Lifetime insights from your WordRush sessions
                </p>
              </div>
              <button
                type="button"
                onClick={loadStats}
                className="self-start inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3.5 py-2 text-sm font-medium text-zinc-200 hover:bg-zinc-800 transition-colors duration-150"
              >
                Refresh stats
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {loadingStats ? (
              <div className="flex flex-col items-center justify-center py-16 text-zinc-400">
                <div className="h-10 w-10 border-2 border-zinc-700 border-t-yellow-500 rounded-full animate-spin" />
                <p className="mt-4 text-sm">Crunching numbers...</p>
              </div>
            ) : stats && stats.totalTests > 0 ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                      Total Tests
                      <Activity className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                    </div>
                    <p className="mt-2.5 text-3xl font-bold text-zinc-100 tabular-nums">
                      {stats.totalTests}
                    </p>
                    <p className="text-xs text-zinc-400 mt-1">Sessions recorded</p>
                  </div>
                  <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/5 p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                      ELO Rating
                      <Trophy className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                    </div>
                    <p className="mt-2.5 text-3xl font-bold text-yellow-400 tabular-nums">
                      {profile?.elo_rating ?? 1000}
                    </p>
                    <p className="text-xs text-zinc-400 mt-1">Ranked multiplayer</p>
                  </div>
                  <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                      Average WPM
                      <Zap className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                    </div>
                    <p className="mt-2.5 text-3xl font-bold text-yellow-400 tabular-nums">
                      {stats.averageWpm}
                    </p>
                    <p className="text-xs text-zinc-400 mt-1">Across all durations</p>
                  </div>
                  <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                      Average Accuracy
                      <Target className="w-4 h-4 text-green-400" aria-hidden="true" />
                    </div>
                    <p className="mt-2.5 text-3xl font-bold text-green-400 tabular-nums">
                      {stats.averageAccuracy}%
                    </p>
                    <p className="text-xs text-zinc-400 mt-1">Precision matters</p>
                  </div>
                  <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                      Personal Best
                      <History className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                    </div>
                    <p className="mt-2.5 text-3xl font-bold text-zinc-100 tabular-nums">
                      {stats.highestWpm}
                    </p>
                    <p className="text-xs text-zinc-400 mt-1">Highest recorded WPM</p>
                  </div>
                </div>

                <div className="mt-8 grid gap-4 lg:grid-cols-3">
                  <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/5 p-5">
                    <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
                      Daily Streak
                      <Flame className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-4 tabular-nums">
                      <div>
                        <p className="text-xs text-zinc-400">Current</p>
                        <p className="mt-1 text-3xl font-bold text-yellow-400">
                          {streak.currentStreak}
                        </p>
                        <p className="text-xs text-zinc-400">days</p>
                      </div>
                      <div>
                        <p className="text-xs text-zinc-400">Longest</p>
                        <p className="mt-1 text-3xl font-bold text-zinc-100">
                          {streak.longestStreak}
                        </p>
                        <p className="text-xs text-zinc-400">days</p>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-zinc-400">
                      {streak.lastActivityDate
                        ? `Last active: ${streak.lastActivityDate}`
                        : 'Complete a test today to start your streak.'}
                    </p>
                  </div>

                  <div className="lg:col-span-2 rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
                        Personal Bests
                      </h3>
                      <span className="text-xs text-zinc-400">Ranked durations</span>
                    </div>
                    <div className="grid gap-3 grid-cols-2 sm:grid-cols-4 tabular-nums">
                      {DURATION_OPTIONS.map((duration) => {
                        const pb = personalBests[duration];
                        return (
                          <div
                            key={duration}
                            className="rounded-lg border border-zinc-700/60 bg-zinc-800/50 p-3.5"
                          >
                            <p className="text-xs font-medium text-zinc-400">{duration}s</p>
                            <p className="mt-1.5 text-2xl font-bold text-yellow-400">
                              {pb ? pb.wpm : '—'}
                            </p>
                            <p className="text-xs text-zinc-300">
                              {pb ? `${pb.accuracy}% acc` : 'No runs'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-8">
                  <h3 className="text-lg font-semibold text-zinc-100 mb-4">
                    WPM &amp; Accuracy Trend
                  </h3>
                  <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5">
                    <WidgetErrorBoundary
                      name="AccountTrendChart"
                      fallback={
                        <p className="py-8 text-center text-sm text-zinc-400">
                          Trend chart is temporarily unavailable. Reload the page to try again.
                        </p>
                      }
                    >
                      <AccountTrendChart points={trendPoints} />
                    </WidgetErrorBoundary>
                  </div>
                </div>

                <div className="mt-8">
                  <h3 className="text-lg font-semibold text-zinc-100 mb-4">Activity Overview</h3>
                  <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5">
                    <ActivityHeatmap results={stats.allResults} />
                  </div>
                </div>

                <div className="mt-8">
                  <h3 className="text-lg font-semibold text-zinc-100 mb-4">
                    Performance by Duration
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[15, 30, 60, 120].map((duration) => {
                      const testsForDuration = stats.allResults.filter(
                        (r) => r.duration === duration
                      );
                      const avgWpm =
                        testsForDuration.length > 0
                          ? Math.round(
                              testsForDuration.reduce((sum, r) => sum + r.wpm, 0) /
                                testsForDuration.length
                            )
                          : 0;
                      const avgAccuracy =
                        testsForDuration.length > 0
                          ? Math.round(
                              testsForDuration.reduce((sum, r) => sum + r.accuracy, 0) /
                                testsForDuration.length
                            )
                          : 0;

                      return (
                        <div
                          key={duration}
                          className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5 tabular-nums"
                        >
                          <div className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-3">
                            {duration} seconds
                          </div>
                          <div className="space-y-2.5">
                            <div>
                              <div className="text-xs text-zinc-400">Tests</div>
                              <div className="text-2xl font-semibold text-zinc-100">
                                {testsForDuration.length}
                              </div>
                            </div>
                            <div>
                              <div className="text-xs text-zinc-400">Avg WPM</div>
                              <div className="text-xl font-semibold text-yellow-400">{avgWpm}</div>
                            </div>
                            <div>
                              <div className="text-xs text-zinc-400">Avg Accuracy</div>
                              <div className="text-lg font-semibold text-green-400">
                                {avgAccuracy}%
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {stats.recentTests.length > 0 && (
                  <div className="mt-8">
                    <h3 className="text-lg font-semibold text-zinc-100 mb-4">Recent Sessions</h3>
                    <div className="space-y-3">
                      {stats.recentTests.slice(0, 4).map((result) => (
                        <div
                          key={result.id}
                          className="grid grid-cols-1 sm:grid-cols-4 items-center gap-3 rounded-xl border border-zinc-700/60 bg-zinc-900/50 px-5 py-4 tabular-nums"
                        >
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                              WPM
                            </p>
                            <p className="text-2xl font-semibold text-yellow-400">{result.wpm}</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                              Accuracy
                            </p>
                            <p className="text-lg font-medium text-green-400">{result.accuracy}%</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                              Session
                            </p>
                            <p className="text-sm text-zinc-200">
                              {result.duration}s • {result.theme}
                            </p>
                          </div>
                          <div className="text-sm text-zinc-400 sm:justify-self-end">
                            {formatDateTimeHydrationSafe(result.created_at, isClientMounted)}
                          </div>
                        </div>
                      ))}
                    </div>
                    <AppLink
                      href="/results"
                      loadingMessage="Opening full history…"
                      className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-zinc-200 hover:text-yellow-400 transition-colors duration-150"
                    >
                      View full history
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </AppLink>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-center text-zinc-400">
                <Activity className="w-10 h-10 text-zinc-400" aria-hidden="true" />
                <p className="mt-4 text-sm">Start taking tests to unlock your statistics.</p>
                <AppLink
                  href="/"
                  loadingMessage="Loading typing test…"
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-yellow-500 text-zinc-950 px-5 py-2.5 text-sm font-semibold hover:bg-yellow-400 transition-colors duration-150 wr-accent-bg"
                >
                  <Zap className="w-4 h-4" aria-hidden="true" />
                  Take your first test
                </AppLink>
              </div>
            )}
          </section>

          {profile && (
            <section className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-6 lg:p-8 wr-surface">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-11 h-11 rounded-xl bg-yellow-500/15 flex items-center justify-center border border-yellow-500/30">
                  <Swords className="w-5 h-5 text-yellow-400" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Multiplayer
                  </p>
                  <h2 className="text-2xl font-bold text-zinc-100">Ranked Stats</h2>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 tabular-nums">
                <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/5 p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                    ELO Rating
                    <Trophy className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-3xl font-bold text-yellow-400">
                    {profile.elo_rating ?? 1000}
                  </p>
                  <p className="text-xs text-zinc-400 mt-1">
                    {(profile.elo_rating ?? 1000) >= 1500
                      ? 'Expert'
                      : (profile.elo_rating ?? 1000) >= 1200
                        ? 'Advanced'
                        : (profile.elo_rating ?? 1000) >= 900
                          ? 'Intermediate'
                          : 'Beginner'}
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                    Matches Played
                    <Swords className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-3xl font-bold text-zinc-100">{matchesPlayed}</p>
                  <p className="text-xs text-zinc-400 mt-1">
                    {hasRankedMatches ? 'Total duels' : 'Play your first ranked match'}
                  </p>
                </div>

                <div className="rounded-xl border border-green-500/25 bg-green-500/5 p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                    Wins
                    <Trophy className="w-4 h-4 text-green-400" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-3xl font-bold text-green-400">{rankedWins}</p>
                  <p className="text-xs text-zinc-400 mt-1">
                    {hasRankedMatches ? `${winRate}% win rate` : 'No matches yet'}
                  </p>
                </div>

                <div className="rounded-xl border border-red-500/25 bg-red-500/5 p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                    Losses
                    <Target className="w-4 h-4 text-red-400" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-3xl font-bold text-red-400">{rankedLosses}</p>
                  <p className="text-xs text-zinc-400 mt-1">Keep improving</p>
                </div>

                <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
                    Draws
                    <Activity className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-3xl font-bold text-yellow-400">{rankedDraws}</p>
                  <p className="text-xs text-zinc-400 mt-1">Close matches</p>
                </div>
              </div>

              {profile.last_ranked_at && (
                <div className="mt-5 text-xs text-zinc-400">
                  Last ranked match:{' '}
                  {formatDateTimeHydrationSafe(profile.last_ranked_at, isClientMounted)}
                </div>
              )}

              {!hasRankedMatches && (
                <p className="mt-5 text-sm text-zinc-400">
                  Jump into a ranked match to begin tracking your competitive progress.
                </p>
              )}

              <AppLink
                href="/multiplayer"
                loadingMessage="Loading multiplayer…"
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-yellow-500 text-zinc-950 px-5 py-2.5 text-sm font-semibold hover:bg-yellow-400 transition-colors duration-150 wr-accent-bg"
              >
                <Swords className="w-4 h-4" aria-hidden="true" />
                Play Ranked Match
              </AppLink>
            </section>
          )}

          <section
            aria-labelledby="account-danger-zone"
            className="rounded-xl border border-red-500/30 bg-zinc-800/60 p-6 lg:p-8 wr-surface"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 id="account-danger-zone" className="text-lg font-semibold text-red-300">
                  Danger Zone
                </h2>
                <p className="mt-1 text-sm text-zinc-400">
                  Permanently delete your account, saved typing results, themes, and ranked history.
                  This action cannot be undone.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmation('');
                  setDeleteError(null);
                  setShowDeleteModal(true);
                }}
                className="self-start sm:self-center shrink-0 inline-flex items-center gap-2 rounded-lg border border-red-500/50 bg-red-500/10 px-4 py-2.5 text-sm font-semibold text-red-300 transition-colors duration-150 hover:bg-red-500/20"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Delete account
              </button>
            </div>
          </section>

          <Modal
            open={showDeleteModal}
            onClose={() => {
              if (!deletingAccount) {
                setShowDeleteModal(false);
              }
            }}
            title="Delete your account?"
            description="This permanently removes your profile, typing history, unlocked themes, and ranked stats."
          >
            <form onSubmit={handleDeleteAccount} className="space-y-4">
              {deleteError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300"
                >
                  {deleteError}
                </div>
              )}
              <div className="space-y-1.5">
                <label
                  htmlFor="delete-account-confirmation"
                  className="block text-sm font-medium text-zinc-200"
                >
                  Type DELETE to confirm
                </label>
                <input
                  id="delete-account-confirmation"
                  type="text"
                  value={deleteConfirmation}
                  onChange={(e) => {
                    setDeleteConfirmation(e.target.value);
                    if (deleteError) {
                      setDeleteError(null);
                    }
                  }}
                  autoComplete="off"
                  placeholder="DELETE"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950/80 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 transition-colors duration-150"
                />
              </div>
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  disabled={deletingAccount}
                  className="px-4 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm font-medium hover:bg-zinc-700 transition-colors duration-150 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deletingAccount || deleteConfirmation !== 'DELETE'}
                  className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-500 transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {deletingAccount ? 'Deleting…' : 'Delete my account'}
                </button>
              </div>
            </form>
          </Modal>
        </div>
      </main>
    </div>
  );
}
