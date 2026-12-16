import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../StatsChart', () => ({
  default: () => React.createElement('div', { 'data-testid': 'stats-chart' }),
}));

vi.mock('../AppLink', () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => React.createElement('a', { href, className }, children),
}));

vi.mock('@/lib/leaderboard', async () => {
  const actual = await vi.importActual<typeof import('@/lib/leaderboard')>('@/lib/leaderboard');
  return {
    ...actual,
    getResultRank: vi.fn(),
  };
});

import { TestResults } from './TestResults';

const BASE_PROPS = {
  wpm: 72,
  accuracy: 98,
  correctChars: 180,
  incorrectChars: 4,
  duration: 30,
  onReset: () => {},
};

describe('TestResults guest prompt', () => {
  it('shows a sign-in prompt link for guest results', () => {
    const html = renderToStaticMarkup(
      React.createElement(TestResults, { ...BASE_PROPS, isGuest: true })
    );
    expect(html).toContain('Sign in to save this score');
    expect(html).toContain('href="/login?returnTo=/"');
  });

  it('omits the guest sign-in prompt for authenticated results', () => {
    const html = renderToStaticMarkup(
      React.createElement(TestResults, { ...BASE_PROPS, isGuest: false })
    );
    expect(html).not.toContain('Sign in to save this score');
  });
});
