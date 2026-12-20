import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { captureExceptionMock, loggerErrorMock } = vi.hoisted(() => ({
  captureExceptionMock: vi.fn(),
  loggerErrorMock: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureException: captureExceptionMock,
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    error: loggerErrorMock,
  },
}));

import WidgetErrorBoundary from './WidgetErrorBoundary';

describe('WidgetErrorBoundary', () => {
  it('renders children when no error has occurred', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        WidgetErrorBoundary,
        { name: 'ChatBox', fallback: React.createElement('p', null, 'Unavailable') },
        React.createElement('div', null, 'Chat Ready')
      )
    );
    expect(html).toContain('Chat Ready');
    expect(html).not.toContain('Unavailable');
  });

  it('transitions to fallback state and reports caught errors without crashing the page', () => {
    expect(WidgetErrorBoundary.getDerivedStateFromError()).toEqual({ hasError: true });

    const boundary = new WidgetErrorBoundary({
      name: 'ChatBox',
      fallback: React.createElement('span', null, 'Fallback'),
      children: React.createElement('div', null, 'Child'),
    });
    boundary.state = { hasError: true };
    const fallbackHtml = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(fallbackHtml).toContain('Fallback');

    const nullFallbackBoundary = new WidgetErrorBoundary({
      name: 'ChatBox',
      children: React.createElement('div', null, 'Child'),
    });
    nullFallbackBoundary.state = { hasError: true };
    expect(nullFallbackBoundary.render()).toBeNull();

    const chunkError = new Error('Failed to load chunk');
    boundary.componentDidCatch(chunkError, { componentStack: '\n at ChatBox' });
    expect(loggerErrorMock).toHaveBeenCalledTimes(1);
    expect(captureExceptionMock).toHaveBeenCalledWith(chunkError, {
      tags: { widget: 'ChatBox' },
    });
  });
});
