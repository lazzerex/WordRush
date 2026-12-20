'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AppLink from '@/components/AppLink';
import { UserPlus, CheckCircle2, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { broadcastLoadingEvent } from '@/lib/ui-events';
import { getSafeRedirectPath } from '@/lib/redirect';
import { useSupabase } from '@/components/SupabaseProvider';
import TurnstileWidget from '@/components/TurnstileWidget';
import { logger } from '@/lib/logger';

function RegisterPageContent() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = getSafeRedirectPath(searchParams.get('returnTo'), '/account');
  const { supabase } = useSupabase();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setOauthLoading(false);
    setError(null);
    let registrationSucceeded = false;
    let attemptedTurnstile = false;

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long');
      setLoading(false);
      return;
    }

    if (turnstileEnabled && !turnstileToken) {
      setError('Please complete the verification challenge before signing up.');
      setLoading(false);
      return;
    }

    try {
      if (!supabase) throw new Error('Supabase not ready');
      if (turnstileEnabled) {
        attemptedTurnstile = true;
      }
      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            username: username || email.split('@')[0],
          },
          ...(turnstileToken ? { captchaToken: turnstileToken } : {}),
        },
      });

      if (signUpError) throw signUpError;

      registrationSucceeded = true;
      setSuccess(true);
      broadcastLoadingEvent({ active: true, message: 'Preparing your profile…' });
      router.push(returnTo);
    } catch (error: any) {
      if (attemptedTurnstile) {
        setTurnstileToken(null);
        setTurnstileResetKey((prev) => prev + 1);
      }
      setError(error.message || 'An error occurred during registration');
      broadcastLoadingEvent({ active: false });
    } finally {
      setLoading(false);
      if (!registrationSucceeded) {
        broadcastLoadingEvent({ active: false });
      }
    }
  };

  const handleGoogleSignUp = async () => {
    try {
      setError(null);
      setOauthLoading(true);
      broadcastLoadingEvent({ active: true, message: 'Connecting to Google…' });

      const siteUrl =
        process.env.NEXT_PUBLIC_SITE_URL ||
        (typeof window !== 'undefined' ? window.location.origin : '');
      if (!supabase) throw new Error('Supabase not ready');
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${siteUrl}/auth/callback?next=${encodeURIComponent(returnTo)}`,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (oauthError) {
        throw oauthError;
      }
    } catch (error: any) {
      logger.error('Google sign-in failed:', error);
      setError(error?.message || 'Unable to continue with Google');
      setOauthLoading(false);
      broadcastLoadingEvent({ active: false });
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
        <main className="pt-32 pb-16 px-4 flex items-center justify-center">
          <div className="w-full max-w-md">
            <div className="rounded-xl border border-green-500/30 bg-zinc-800/70 p-8 text-center wr-surface">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-500/15 text-green-400">
                <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
              </div>
              <h1 className="mt-5 text-2xl font-bold text-zinc-100">Registration successful</h1>
              <p className="mt-2 text-sm text-zinc-400">Redirecting you to your profile…</p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="pt-24 pb-16 px-4 flex items-center justify-center">
        <div className="w-full max-w-md">
          <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface">
            <div className="text-center mb-8">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-yellow-500 text-zinc-950 wr-accent-bg">
                <UserPlus className="w-5 h-5" aria-hidden="true" />
              </div>
              <h1 className="mt-5 text-2xl sm:text-3xl font-bold text-zinc-100">
                Create your account
              </h1>
              <p className="mt-2 text-sm text-zinc-400">
                Save your progress and compete on the leaderboard.
              </p>
            </div>

            <div className="space-y-4">
              <button
                type="button"
                onClick={handleGoogleSignUp}
                disabled={loading || oauthLoading}
                className="w-full inline-flex items-center justify-center gap-3 rounded-lg border border-zinc-700 bg-zinc-900/70 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition-colors duration-150 hover:bg-zinc-800 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs font-bold text-zinc-950"
                  aria-hidden="true"
                >
                  G
                </span>
                {oauthLoading ? 'Connecting…' : 'Continue with Google'}
              </button>
              <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-zinc-400">
                <span className="h-px w-full bg-zinc-700/70" />
                <span>or</span>
                <span className="h-px w-full bg-zinc-700/70" />
              </div>
            </div>

            <form onSubmit={handleRegister} className="mt-5 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
                >
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="username" className="block text-sm font-medium text-zinc-200">
                  Username (optional)
                </label>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900/80 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-yellow-500 transition-colors duration-150"
                  placeholder="cooluser123"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-sm font-medium text-zinc-200">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  aria-invalid={Boolean(error)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900/80 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-yellow-500 transition-colors duration-150"
                  placeholder="you@example.com"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="password" className="block text-sm font-medium text-zinc-200">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    aria-describedby="register-password-hint"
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
                <p id="register-password-hint" className="text-xs text-zinc-400">
                  Use at least 6 characters.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="confirmPassword"
                  className="block text-sm font-medium text-zinc-200"
                >
                  Confirm password
                </label>
                <div className="relative">
                  <input
                    id="confirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={6}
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
                    title={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {turnstileEnabled && (
                <div className="flex justify-center">
                  <TurnstileWidget
                    resetKey={turnstileResetKey}
                    onVerify={(token) => {
                      setTurnstileToken(token);
                      setError(null);
                    }}
                    onExpire={() => setTurnstileToken(null)}
                    onError={() => {
                      setTurnstileToken(null);
                      setError('Verification challenge failed to load. Please retry.');
                    }}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading || oauthLoading}
                className="w-full rounded-lg bg-yellow-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 disabled:cursor-not-allowed disabled:opacity-60 wr-accent-bg"
              >
                {loading ? 'Creating account…' : 'Sign up'}
              </button>
            </form>

            <div className="mt-7 text-center text-sm text-zinc-400">
              <p>
                Already have an account?{' '}
                <AppLink
                  href="/login"
                  loadingMessage="Loading login…"
                  className="font-semibold text-zinc-100 hover:text-yellow-400 transition-colors duration-150"
                >
                  Sign in
                </AppLink>
              </p>
            </div>

            <div className="mt-5 flex items-center justify-center gap-4 text-sm text-zinc-400">
              <AppLink
                href="/"
                loadingMessage="Loading typing test…"
                className="inline-flex items-center gap-2 hover:text-zinc-100 transition-colors duration-150"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Back to typing test
              </AppLink>
              <span aria-hidden="true">·</span>
              <AppLink
                href="/privacy"
                loadingMessage="Loading privacy policy…"
                className="hover:text-zinc-100 transition-colors duration-150"
              >
                Privacy
              </AppLink>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
          <main className="pt-24 pb-16 px-4 flex items-center justify-center">
            <div className="w-full max-w-md">
              <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-8 text-center wr-surface">
                <p className="text-sm text-zinc-400">Loading sign up…</p>
              </div>
            </div>
          </main>
        </div>
      }
    >
      <RegisterPageContent />
    </Suspense>
  );
}
