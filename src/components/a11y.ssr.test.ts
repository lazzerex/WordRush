import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/dynamic', () => ({
  default: () => () => React.createElement('div', { 'data-testid': 'typing-test' }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/components/SupabaseProvider', () => ({
  useSupabase: () => ({ supabase: null, isInitialized: false }),
}));

vi.mock('@/components/OnlinePlayersCounter', () => ({
  default: () => null,
}));

vi.mock('@/components/AppLink', () => ({
  default: ({
    href,
    children,
    className,
    'aria-current': ariaCurrent,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    'aria-current'?: 'page' | 'step' | 'location' | 'date' | 'time' | boolean;
  }) => React.createElement('a', { href, className, 'aria-current': ariaCurrent }, children),
}));

import type { User } from '@supabase/supabase-js';
import AccountClient from '@/app/account/AccountClient';
import ForgotPasswordPage from '@/app/forgot-password/page';
import HomeClient from '@/app/HomeClient';
import LeaderboardClient from '@/app/leaderboard/LeaderboardClient';
import manifest from '@/app/manifest';
import NotFound from '@/app/not-found';
import PrivacyPage from '@/app/privacy/page';
import ResetPasswordPage from '@/app/reset-password/page';
import robots from '@/app/robots';
import SettingsClient from '@/app/settings/SettingsClient';
import sitemap from '@/app/sitemap';
import { DEFAULT_TEST_CUSTOMIZATION } from '@/lib/testCustomization';
import ChatBox from './ChatBox';
import CookieNotice, { isNoticeDismissed } from './CookieNotice';
import Dock from './Dock';
import Navigation from './Navigation';
import OfflineBanner from './OfflineBanner';
import { TestConfigBar } from './TypingTest/TestConfigBar';
import { TestTimer } from './TypingTest/TestTimer';
import { Word } from './TypingTest/Word';
import Modal from './ui/Modal';

function assertEveryButtonHasAccessibleName(html: string) {
  const buttonRegex = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
  let match = buttonRegex.exec(html);
  while (match !== null) {
    const attrs = match[1] ?? '';
    const innerText = (match[2] ?? '').replace(/<[^>]+>/g, '').trim();
    const ariaLabelMatch = attrs.match(/aria-label="([^"]+)"/i);
    const hasAccessibleName = Boolean(
      (ariaLabelMatch && (ariaLabelMatch[1] ?? '').trim().length > 0) || innerText.length > 0
    );
    expect(hasAccessibleName).toBe(true);
    match = buttonRegex.exec(html);
  }
}

describe('SSR accessibility invariants', () => {
  it('renders HomeClient with exactly one h1 landmark and a Play 1v1 link', () => {
    const html = renderToStaticMarkup(
      React.createElement(HomeClient, { initialIsAuthenticated: false })
    );
    const h1Matches = html.match(/<h1[\s>]/gi) ?? [];
    expect(h1Matches.length).toBe(1);
    expect(html).toContain('<main');
    expect(html).toContain('href="/multiplayer"');
    expect(html).toContain('Play 1v1');
    expect(html).toContain('href="/privacy"');
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders Navigation landmark with instant links and without an h1 tag', () => {
    const html = renderToStaticMarkup(React.createElement(Navigation));
    expect(html).toContain('<nav');
    expect(html).toContain('aria-label="Primary navigation"');
    expect(html).toContain('href="/multiplayer"');
    expect(html).toContain('href="/leaderboard"');
    expect(html).toContain('href="/shop"');
    expect(html).toContain('href="/settings"');
    expect(html).toContain('flex items-center gap-2 lg:gap-3 shrink-0');
    expect(html).not.toMatch(/<h1[\s>]/i);
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders Dock as a toolbar of native buttons with non-focusable dividers', () => {
    const html = renderToStaticMarkup(
      React.createElement(Dock, {
        items: [
          {
            icon: React.createElement('span', null, 'S'),
            label: 'Shop',
            onClick: () => {},
          },
          { kind: 'divider' },
          {
            icon: React.createElement('span', null, '30s'),
            label: '30 seconds',
            active: true,
            onClick: () => {},
          },
        ],
      })
    );

    expect(html).toContain('role="toolbar"');
    expect(html).not.toContain('aria-haspopup');
    expect(html).not.toContain('role="button"');
    const buttonMatches = html.match(/<button\b/gi) ?? [];
    expect(buttonMatches.length).toBe(2);
    expect(html).toContain('aria-label="Shop"');
    expect(html).toContain('aria-label="30 seconds"');
    expect(html).toContain('aria-pressed="true"');
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders ChatBox launcher with accessible name and zero unlabeled buttons', () => {
    const html = renderToStaticMarkup(React.createElement(ChatBox));
    expect(html).toContain('aria-label="Open live chat"');
    expect(html).toContain('type="button"');
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders Modal using native dialog with ARIA labeling and labeled close button', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Modal,
        {
          open: true,
          onClose: () => {},
          title: 'Delete Result',
          description: 'This action cannot be undone.',
        },
        React.createElement('button', { type: 'button' }, 'Confirm')
      )
    );

    expect(html).toContain('<dialog');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby=');
    expect(html).toContain('aria-describedby=');
    expect(html).toContain('Delete Result');
    expect(html).toContain('aria-label="Close dialog"');
    expect(html).not.toMatch(/<h1[\s>]/i);
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders nothing for Modal when closed', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Modal,
        {
          open: false,
          onClose: () => {},
          title: 'Hidden',
        },
        React.createElement('p', null, 'Body')
      )
    );
    expect(html).toBe('');
  });

  it('renders custom NotFound page with one h1, main landmark, and home link', () => {
    const html = renderToStaticMarkup(React.createElement(NotFound));
    const h1Matches = html.match(/<h1[\s>]/gi) ?? [];
    expect(h1Matches.length).toBe(1);
    expect(html).toContain('<main');
    expect(html).toContain('Page not found');
    expect(html).toContain('href="/"');
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders nothing for OfflineBanner during SSR', () => {
    const html = renderToStaticMarkup(React.createElement(OfflineBanner));
    expect(html).toBe('');
  });

  it('renders LeaderboardClient with valid direct rowgroup children inside role=table', () => {
    const html = renderToStaticMarkup(
      React.createElement(LeaderboardClient, {
        initialTotal: 1,
        initialEntries: [
          {
            id: 'entry-1',
            user_id: 'user-1',
            username: 'alice',
            wpm: 112,
            accuracy: 98,
            created_at: '2026-12-18T10:00:00.000Z',
            rank: 1,
          },
        ],
      })
    );
    expect(html).toMatch(/<div role="table" aria-label="Leaderboard"[^>]*><div role="rowgroup">/);
    expect(html).toContain('tabindex="0"');
    expect(html).not.toContain('min-w-[720px]');
    expect(html).toContain('role="columnheader"');
    expect(html).toContain('role="cell"');
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders PrivacyPage with one h1, main landmark, and required third-party disclosures', () => {
    const html = renderToStaticMarkup(React.createElement(PrivacyPage));
    const h1Matches = html.match(/<h1[\s>]/gi) ?? [];
    expect(h1Matches.length).toBe(1);
    expect(html).toContain('<main');
    expect(html).toContain('Privacy Policy');
    expect(html).toContain('Cloudflare Turnstile');
    expect(html).toContain('Sentry');
    expect(html).toContain('Authentication cookies');
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders ForgotPasswordPage and ResetPasswordPage with single h1 and accessible controls', () => {
    const forgotHtml = renderToStaticMarkup(React.createElement(ForgotPasswordPage));
    expect((forgotHtml.match(/<h1[\s>]/gi) ?? []).length).toBe(1);
    expect(forgotHtml).toContain('<main');
    expect(forgotHtml).toContain('Reset your password');
    expect(forgotHtml).toContain('href="/privacy"');
    assertEveryButtonHasAccessibleName(forgotHtml);

    const resetHtml = renderToStaticMarkup(React.createElement(ResetPasswordPage));
    expect((resetHtml.match(/<h1[\s>]/gi) ?? []).length).toBe(1);
    expect(resetHtml).toContain('<main');
    expect(resetHtml).toContain('Set a new password');
    assertEveryButtonHasAccessibleName(resetHtml);
  });

  it('renders CookieNotice only when visible and discloses cookies, Turnstile, and Sentry', () => {
    expect(renderToStaticMarkup(React.createElement(CookieNotice))).toBe('');
    expect(isNoticeDismissed(null)).toBe(false);
    expect(isNoticeDismissed('0')).toBe(false);
    expect(isNoticeDismissed('1')).toBe(true);

    const html = renderToStaticMarkup(React.createElement(CookieNotice, { initialVisible: true }));
    expect(html).toContain('<aside');
    expect(html).toContain('aria-label="Cookie and third-party notice"');
    expect(html).toContain('Cloudflare Turnstile');
    expect(html).toContain('Sentry');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('Got it');
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders TestConfigBar and TestTimer across ranked and practice modes with accessible controls', () => {
    const rankedHtml = renderToStaticMarkup(
      React.createElement(TestConfigBar, {
        config: DEFAULT_TEST_CUSTOMIZATION,
        selectedDuration: 30,
        onDurationChange: () => {},
        onToggleLanguage: () => {},
        onReset: () => {},
        onChange: () => {},
      })
    );
    expect(rankedHtml).toContain('role="toolbar"');
    expect(rankedHtml).toContain('aria-label="Test customization"');
    expect(rankedHtml).toContain('aria-label="30s duration"');
    expect(rankedHtml).toContain('aria-label="Reset test"');
    expect(rankedHtml).not.toContain('>Practice<');
    assertEveryButtonHasAccessibleName(rankedHtml);

    const wordsHtml = renderToStaticMarkup(
      React.createElement(TestConfigBar, {
        config: {
          ...DEFAULT_TEST_CUSTOMIZATION,
          mode: 'words',
          wordCount: 25,
          punctuation: true,
        },
        onChange: () => {},
      })
    );
    expect(wordsHtml).toContain('>Practice<');
    expect(wordsHtml).toContain('aria-label="25 words"');
    assertEveryButtonHasAccessibleName(wordsHtml);

    const wordsTimerHtml = renderToStaticMarkup(
      React.createElement(TestTimer, {
        timeLeft: 30,
        mode: 'words',
        wordsCompleted: 7,
        totalWords: 25,
      })
    );
    expect(wordsTimerHtml).toContain('words completed');
    expect(wordsTimerHtml).toContain('7');
    expect(wordsTimerHtml).toContain('/ 25');

    const activeWordHtml = renderToStaticMarkup(
      React.createElement(Word, {
        word: 'rush',
        index: 0,
        currentWordIndex: 0,
        currentInput: 'rushx',
        wordStatus: 'pending',
        pauseCaretBlink: true,
      })
    );
    expect(activeWordHtml).not.toContain('animate-shake');
    expect(activeWordHtml).not.toContain('bg-zinc-700/70');
    expect(activeWordHtml).not.toContain('animate-caret');

    const idleWordHtml = renderToStaticMarkup(
      React.createElement(Word, {
        word: 'rush',
        index: 0,
        currentWordIndex: 0,
        currentInput: 'r',
        wordStatus: 'pending',
        pauseCaretBlink: false,
      })
    );
    expect(idleWordHtml).toContain('animate-caret');
  });

  it('renders SettingsClient with one h1, main landmark, and labeled setting controls', () => {
    const html = renderToStaticMarkup(React.createElement(SettingsClient));
    expect((html.match(/<h1[\s>]/gi) ?? []).length).toBe(1);
    expect(html).toContain('<main');
    expect(html).toContain('Settings');
    expect(html).toContain('Test sound');
    expect(html).toContain('Reset defaults');
    expect(html).toContain('role="switch"');
    assertEveryButtonHasAccessibleName(html);
  });

  it('renders AccountClient with PBs, daily streak, verification resend, and delete control', () => {
    const mockUser = {
      id: '11111111-1111-4111-8111-111111111111',
      aud: 'authenticated',
      role: 'authenticated',
      email: 'alice@example.test',
      email_confirmed_at: null,
      created_at: '2026-01-01T00:00:00.000Z',
      app_metadata: {},
      user_metadata: { username: 'alice' },
    } as unknown as User;

    const sampleResult = {
      id: 'result-1',
      user_id: mockUser.id,
      wpm: 112,
      accuracy: 98,
      duration: 30,
      correct_chars: 280,
      incorrect_chars: 5,
      theme: 'default',
      created_at: '2026-12-20T10:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      React.createElement(AccountClient, {
        user: mockUser,
        initialProfile: {
          elo_rating: 1240,
          wins: 8,
          losses: 3,
          draws: 1,
          matches_played: 12,
          last_ranked_at: '2026-12-20T09:00:00.000Z',
          is_admin: false,
        },
        initialStats: {
          totalTests: 1,
          averageWpm: 112,
          averageAccuracy: 98,
          highestWpm: 112,
          recentTests: [sampleResult],
          allResults: [sampleResult],
        },
        initialStreak: {
          currentStreak: 4,
          longestStreak: 9,
          lastActivityDate: '2026-12-20',
        },
      })
    );

    expect((html.match(/<h1[\s>]/gi) ?? []).length).toBe(1);
    expect(html).toContain('<main');
    expect(html).toContain('Personal Bests');
    expect(html).toContain('Daily Streak');
    expect(html).toContain('Resend verification email');
    expect(html).toContain('Delete account');
    expect(html).toContain('href="/settings"');
    assertEveryButtonHasAccessibleName(html);
  });

  it('produces valid SEO metadata route outputs for manifest, robots, and sitemap', () => {
    const appManifest = manifest();
    expect(appManifest.short_name).toBe('WordRush');
    expect(appManifest.name).toContain('WordRush');
    expect(appManifest.display).toBe('standalone');
    expect(appManifest.start_url).toBe('/');

    const appRobots = robots();
    expect(appRobots.sitemap).toMatch(/\/sitemap\.xml$/);
    const rules = Array.isArray(appRobots.rules) ? appRobots.rules : [appRobots.rules];
    expect(rules[0]?.disallow).toEqual(
      expect.arrayContaining(['/api/', '/admin', '/account', '/reset-password'])
    );

    const appSitemap = sitemap();
    const urls = appSitemap.map((entry) => entry.url);
    expect(urls.some((url) => url.endsWith('/leaderboard'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/multiplayer'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/privacy'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/settings'))).toBe(true);
  });
});
