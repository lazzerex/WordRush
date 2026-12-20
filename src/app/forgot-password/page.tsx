'use client';

import { useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import AppLink from '@/components/AppLink';
import { useSupabase } from '@/components/SupabaseProvider';
import TurnstileWidget from '@/components/TurnstileWidget';
import { buildPasswordResetRedirectUrl, validateResetEmail } from '@/lib/passwordReset';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const { supabase } = useSupabase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validation = validateResetEmail(email);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    if (turnstileEnabled && !turnstileToken) {
      setError('Please complete the verification challenge before continuing.');
      return;
    }

    setLoading(true);
    let attemptedTurnstile = false;

    try {
      if (!supabase) {
        throw new Error('Authentication service is not ready.');
      }
      if (turnstileEnabled) {
        attemptedTurnstile = true;
      }

      const siteUrl =
        process.env.NEXT_PUBLIC_SITE_URL ||
        (typeof window !== 'undefined' ? window.location.origin : '');
      const redirectTo = buildPasswordResetRedirectUrl(siteUrl);

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(validation.email, {
        redirectTo,
        ...(turnstileToken ? { captchaToken: turnstileToken } : {}),
      });

      if (resetError) {
        throw resetError;
      }

      setSubmitted(true);
    } catch (err: unknown) {
      if (attemptedTurnstile) {
        setTurnstileToken(null);
        setTurnstileResetKey((prev) => prev + 1);
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to send reset email right now. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetForm = () => {
    setSubmitted(false);
    setError(null);
    setTurnstileToken(null);
    setTurnstileResetKey((prev) => prev + 1);
  };

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="pt-24 pb-16 px-4 flex items-center justify-center">
        <div className="w-full max-w-md">
          <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface">
            <div className="text-center mb-8">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-yellow-500 text-zinc-950 wr-accent-bg">
                <KeyRound className="w-5 h-5" aria-hidden="true" />
              </div>
              <h1 className="mt-5 text-2xl sm:text-3xl font-bold text-zinc-100">
                Reset your password
              </h1>
              <p className="mt-2 text-sm text-zinc-400">
                Enter the email associated with your account and we&apos;ll send a reset link.
              </p>
            </div>

            {submitted ? (
              <div
                role="status"
                className="rounded-xl border border-green-500/30 bg-green-500/10 p-5 text-center space-y-4"
              >
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-green-500/15 text-green-400">
                  <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <p className="text-sm font-semibold text-zinc-100">Check your inbox</p>
                  <p className="text-sm text-zinc-300">
                    If an account exists for that email, we sent a password reset link. Check your
                    inbox and spam folder.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900/70 px-4 py-2.5 text-sm font-medium text-zinc-100 transition-colors duration-150 hover:bg-zinc-800"
                >
                  Send another link
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
                  >
                    {error}
                  </div>
                )}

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
                  disabled={loading}
                  className="w-full rounded-lg bg-yellow-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 disabled:cursor-not-allowed disabled:opacity-60 wr-accent-bg"
                >
                  {loading ? 'Sending reset link…' : 'Send reset link'}
                </button>
              </form>
            )}

            <div className="mt-7 text-center text-sm text-zinc-400">
              <p>
                Remembered your password?{' '}
                <AppLink
                  href="/login"
                  loadingMessage="Loading login…"
                  className="font-semibold text-zinc-100 hover:text-yellow-400 transition-colors duration-150"
                >
                  Back to sign in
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
