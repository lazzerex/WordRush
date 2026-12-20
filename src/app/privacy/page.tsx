import type { Metadata } from 'next';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import AppLink from '@/components/AppLink';
import { buildPageMetadata } from '@/lib/siteMetadata';

export const metadata: Metadata = buildPageMetadata({
  title: 'Privacy Policy',
  description:
    'How WordRush uses essential authentication cookies, browser storage, Cloudflare Turnstile, and Sentry error monitoring.',
  path: '/privacy',
});

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="pt-24 pb-20 px-4">
        <div className="mx-auto w-full max-w-3xl space-y-6">
          <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-500 text-zinc-950 wr-accent-bg">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100">Privacy Policy</h1>
                <p className="text-xs text-zinc-400">Last updated: December 20, 2026</p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-zinc-300">
              WordRush collects only the data needed to run typing tests, leaderboards, ranked 1v1
              matches, and live chat safely. We do not sell personal data or run third-party ad
              trackers.
            </p>
          </div>

          <section
            aria-labelledby="privacy-cookies-heading"
            className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface space-y-3"
          >
            <h2 id="privacy-cookies-heading" className="text-lg font-semibold text-zinc-100">
              1. Essential Cookies and Browser Storage
            </h2>
            <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed text-zinc-300">
              <li>
                <span className="font-medium text-zinc-100">Authentication cookies:</span> When you
                sign in, Supabase Auth sets strictly necessary session cookies so your account stays
                authenticated across pages and API requests.
              </li>
              <li>
                <span className="font-medium text-zinc-100">Local browser storage:</span> WordRush
                stores non-tracking client state in your browser (selected theme, guest chat
                identifier and last-read timestamp, temporary active multiplayer match state, and
                dismissal of the privacy notice).
              </li>
              <li>
                <span className="font-medium text-zinc-100">No advertising cookies:</span> WordRush
                does not set cross-site advertising or behavioral marketing cookies.
              </li>
            </ul>
          </section>

          <section
            aria-labelledby="privacy-third-party-heading"
            className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface space-y-3"
          >
            <h2 id="privacy-third-party-heading" className="text-lg font-semibold text-zinc-100">
              2. Third-Party Services
            </h2>
            <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed text-zinc-300">
              <li>
                <span className="font-medium text-zinc-100">Cloudflare Turnstile:</span> Used to
                protect sign-in, account registration, password reset, and guest live chat against
                automated abuse. When enabled, Turnstile loads from{' '}
                <code className="rounded bg-zinc-900/80 px-1.5 py-0.5 text-xs text-zinc-200">
                  challenges.cloudflare.com
                </code>{' '}
                and processes browser and network signals under Cloudflare&apos;s privacy terms.
              </li>
              <li>
                <span className="font-medium text-zinc-100">Sentry:</span> Used for error monitoring
                and crash diagnostics so bugs can be investigated and fixed. Application logs redact
                sensitive credentials and account fields (such as passwords, tokens, cookies, and
                email addresses).
              </li>
              <li>
                <span className="font-medium text-zinc-100">Supabase and Upstash Redis:</span> Used
                for account authentication, database storage, realtime match/chat updates, and
                short-lived rate-limiting and active-player counters.
              </li>
            </ul>
          </section>

          <section
            aria-labelledby="privacy-data-heading"
            className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface space-y-3"
          >
            <h2 id="privacy-data-heading" className="text-lg font-semibold text-zinc-100">
              3. Data Stored and Retention
            </h2>
            <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed text-zinc-300">
              <li>
                <span className="font-medium text-zinc-100">Account and profile:</span> Email
                address (kept private in authentication records and never shown on public
                leaderboards), username, coin balance, unlocked themes, and ranked multiplayer
                statistics.
              </li>
              <li>
                <span className="font-medium text-zinc-100">Typing results:</span> WPM, accuracy,
                test duration, and timestamps associated with your account. Top scores appear on the
                public leaderboard with your username only.
              </li>
              <li>
                <span className="font-medium text-zinc-100">Live chat:</span> Messages are ephemeral
                and automatically expire after 1 hour for guests and 24 hours for signed-in
                accounts.
              </li>
            </ul>
          </section>

          <section
            aria-labelledby="privacy-choices-heading"
            className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface space-y-3"
          >
            <h2 id="privacy-choices-heading" className="text-lg font-semibold text-zinc-100">
              4. Your Controls
            </h2>
            <p className="text-sm leading-relaxed text-zinc-300">
              You can practice typing as a guest without creating an account. Signed-in users can
              sign out to clear authentication cookies, delete their own saved typing results from
              the results page, or delete their own live chat messages. You can also clear browser
              cookies and site storage at any time in your browser settings.
            </p>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-sm">
            <AppLink
              href="/"
              loadingMessage="Loading typing test…"
              className="inline-flex items-center gap-2 text-zinc-400 hover:text-zinc-100 transition-colors duration-150"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to typing test
            </AppLink>
            <AppLink
              href="/login"
              loadingMessage="Loading login…"
              className="font-medium text-zinc-300 hover:text-yellow-400 transition-colors duration-150"
            >
              Sign in
            </AppLink>
          </div>
        </div>
      </main>
    </div>
  );
}
