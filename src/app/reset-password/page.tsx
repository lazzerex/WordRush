'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import AppLink from '@/components/AppLink';
import { useSupabase } from '@/components/SupabaseProvider';
import { broadcastLoadingEvent } from '@/lib/ui-events';
import { logger } from '@/lib/logger';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  RECOVERY_LINK_INVALID_ERROR,
  validateNewPassword,
} from '@/lib/passwordReset';

type RecoverySessionState = 'checking' | 'ready' | 'invalid';

function ResetPasswordPageContent() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<RecoverySessionState>('checking');
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkInvalidParam = searchParams.get('error') === RECOVERY_LINK_INVALID_ERROR;
  const { supabase } = useSupabase();

  useEffect(() => {
    if (linkInvalidParam) {
      setSessionState('invalid');
      return;
    }

    if (!supabase) {
      return;
    }

    let active = true;
    let resolvedReady = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) {
        return;
      }
      if (event === 'PASSWORD_RECOVERY' || (session && event !== 'SIGNED_OUT')) {
        resolvedReady = true;
        setSessionState('ready');
      }
    });

    void supabase.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) {
          return;
        }
        if (sessionError) {
          logger.warn('Failed to verify password recovery session:', sessionError);
        }
        if (data.session) {
          resolvedReady = true;
          setSessionState('ready');
        } else if (!resolvedReady) {
          setSessionState('invalid');
        }
      })
      .catch((err) => {
        if (!active) {
          return;
        }
        logger.error('Exception verifying password recovery session:', err);
        if (!resolvedReady) {
          setSessionState('invalid');
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [linkInvalidParam, supabase]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validation = validateNewPassword(password, confirmPassword);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    let redirecting = false;

    try {
      if (!supabase) {
        throw new Error('Authentication service is not ready.');
      }

      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        throw updateError;
      }

      try {
        await supabase.auth.signOut();
      } catch (signOutErr) {
        logger.warn('Failed to clear recovery session after password reset:', signOutErr);
      }

      broadcastLoadingEvent({ active: true, message: 'Redirecting to login…' });
      redirecting = true;
      router.push('/login?reset=success');
      router.refresh();
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to update your password. Please request a new reset link.';
      setError(message);
    } finally {
      setSubmitting(false);
      if (!redirecting) {
        broadcastLoadingEvent({ active: false });
      }
    }
  };

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="pt-24 pb-16 px-4 flex items-center justify-center">
        <div className="w-full max-w-md">
          <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface">
            <div className="text-center mb-8">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-yellow-500 text-zinc-950 wr-accent-bg">
                <LockKeyhole className="w-5 h-5" aria-hidden="true" />
              </div>
              <h1 className="mt-5 text-2xl sm:text-3xl font-bold text-zinc-100">
                Set a new password
              </h1>
              <p className="mt-2 text-sm text-zinc-400">
                Choose a new password for your WordRush account.
              </p>
            </div>

            {sessionState === 'checking' && (
              <div role="status" className="py-6 text-center text-sm text-zinc-400">
                Verifying your reset link…
              </div>
            )}

            {sessionState === 'invalid' && (
              <div className="space-y-5">
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
                >
                  This password reset link is invalid or has expired. Request a new link to
                  continue.
                </div>
                <AppLink
                  href="/forgot-password"
                  loadingMessage="Loading password reset…"
                  className="w-full inline-flex items-center justify-center rounded-lg bg-yellow-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
                >
                  Request a new reset link
                </AppLink>
              </div>
            )}

            {sessionState === 'ready' && (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
                  >
                    {error}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="newPassword" className="block text-sm font-medium text-zinc-200">
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="newPassword"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={MIN_PASSWORD_LENGTH}
                      maxLength={MAX_PASSWORD_LENGTH}
                      autoComplete="new-password"
                      aria-describedby="reset-password-hint"
                      aria-invalid={Boolean(error)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900/80 px-3.5 py-2.5 pr-11 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-yellow-500 transition-colors duration-150 [&::-ms-reveal]:hidden [&::-ms-clear]:hidden"
                      placeholder="••••••••"
                      style={{ backgroundImage: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute inset-y-0 right-2.5 flex items-center justify-center p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 transition-colors duration-150"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <p id="reset-password-hint" className="text-xs text-zinc-400">
                    Use at least {MIN_PASSWORD_LENGTH} characters.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="confirmNewPassword"
                    className="block text-sm font-medium text-zinc-200"
                  >
                    Confirm new password
                  </label>
                  <div className="relative">
                    <input
                      id="confirmNewPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={MIN_PASSWORD_LENGTH}
                      maxLength={MAX_PASSWORD_LENGTH}
                      autoComplete="new-password"
                      aria-invalid={Boolean(error)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900/80 px-3.5 py-2.5 pr-11 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-yellow-500 transition-colors duration-150 [&::-ms-reveal]:hidden [&::-ms-clear]:hidden"
                      placeholder="••••••••"
                      style={{ backgroundImage: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((s) => !s)}
                      className="absolute inset-y-0 right-2.5 flex items-center justify-center p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 transition-colors duration-150"
                      aria-label={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                      title={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-yellow-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 disabled:cursor-not-allowed disabled:opacity-60 wr-accent-bg"
                >
                  {submitting ? 'Updating password…' : 'Update password'}
                </button>
              </form>
            )}

            <div className="mt-7 text-center text-sm text-zinc-400">
              <AppLink
                href="/login"
                loadingMessage="Loading login…"
                className="font-semibold text-zinc-100 hover:text-yellow-400 transition-colors duration-150"
              >
                Back to sign in
              </AppLink>
            </div>

            <div className="mt-5 text-center">
              <AppLink
                href="/"
                loadingMessage="Loading typing test…"
                className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-zinc-100 transition-colors duration-150"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Back to typing test
              </AppLink>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
          <main className="pt-24 pb-16 px-4 flex items-center justify-center">
            <div className="w-full max-w-md">
              <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-8 text-center wr-surface">
                <p className="text-sm text-zinc-400">Loading password reset…</p>
              </div>
            </div>
          </main>
        </div>
      }
    >
      <ResetPasswordPageContent />
    </Suspense>
  );
}
