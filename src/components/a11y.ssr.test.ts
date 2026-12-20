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

import ForgotPasswordPage from '@/app/forgot-password/page';
import HomeClient from '@/app/HomeClient';
import LeaderboardClient from '@/app/leaderboard/LeaderboardClient';
import NotFound from '@/app/not-found';
import PrivacyPage from '@/app/privacy/page';
import ResetPasswordPage from '@/app/reset-password/page';
import { DEFAULT_TEST_CUSTOMIZATION } from '@/lib/testCustomization';
import ChatBox from './ChatBox';
import CookieNotice, { isNoticeDismissed } from './CookieNotice';
import Dock from './Dock';
import Navigation from './Navigation';
import OfflineBanner from './OfflineBanner';
import { TestConfigBar } from './TypingTest/TestConfigBar';
import { TestTimer } from './TypingTest/TestTimer';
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

  it('renders Navigation landmark without an h1 tag or unlabeled buttons', () => {
    const html = renderToStaticMarkup(React.createElement(Navigation));
    expect(html).toContain('<nav');
    expect(html).toContain('aria-label="Primary navigation"');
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
        onChange: () => {},
      })
    );
    expect(rankedHtml).toContain('role="toolbar"');
    expect(rankedHtml).toContain('aria-label="Test customization"');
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
  });
});
