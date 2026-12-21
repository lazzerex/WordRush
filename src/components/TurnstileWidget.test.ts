import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TurnstileWidget from './TurnstileWidget';

describe('TurnstileWidget', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('renders nothing when no site key is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '');
    const html = renderToStaticMarkup(React.createElement(TurnstileWidget, { onVerify: () => {} }));
    expect(html).toBe('');
  });

  it('renders dark-framed container element when a site key is provided', () => {
    const html = renderToStaticMarkup(
      React.createElement(TurnstileWidget, {
        siteKey: '0x4AAAAAA-test-key',
        className: 'turnstile-box',
        onVerify: () => {},
      })
    );
    expect(html).toContain('turnstile-box');
    expect(html).toContain('bg-zinc-950/90');
    expect(html).toContain('color-scheme:dark');
  });
});
