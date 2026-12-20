'use client';

import { useEffect, useState } from 'react';
import AppLink from '@/components/AppLink';

export const COOKIE_NOTICE_STORAGE_KEY = 'wordrush_notice_dismissed_v1';

export function isNoticeDismissed(value: string | null): boolean {
  return value === '1';
}

export default function CookieNotice({ initialVisible = false }: { initialVisible?: boolean }) {
  const [visible, setVisible] = useState(initialVisible);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    try {
      const stored = window.localStorage.getItem(COOKIE_NOTICE_STORAGE_KEY);
      if (!isNoticeDismissed(stored)) {
        setVisible(true);
      }
    } catch {
      setVisible(true);
    }
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(COOKIE_NOTICE_STORAGE_KEY, '1');
    } catch {
      return;
    }
  };

  if (!visible) {
    return null;
  }

  return (
    <aside
      aria-label="Cookie and third-party notice"
      className="fixed bottom-4 left-4 right-20 sm:right-auto sm:max-w-md z-10 rounded-xl border border-zinc-700/80 bg-zinc-900/95 px-4 py-3 text-xs text-zinc-200 shadow-lg backdrop-blur-md wr-surface wr-border"
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <p className="leading-relaxed">
          WordRush uses essential auth cookies, Cloudflare Turnstile for bot protection, and Sentry
          for error monitoring.{' '}
          <AppLink
            href="/privacy"
            loadingMessage="Loading privacy policy…"
            className="font-medium text-yellow-400 underline underline-offset-2 hover:text-yellow-300 wr-accent"
          >
            Privacy Policy
          </AppLink>
        </p>
        <button
          type="button"
          onClick={handleDismiss}
          className="self-start sm:self-center shrink-0 min-h-[36px] rounded-lg bg-yellow-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
        >
          Got it
        </button>
      </div>
    </aside>
  );
}
