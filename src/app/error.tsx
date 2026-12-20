'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import * as Sentry from '@sentry/nextjs';
import { isChunkLoadError } from '@/lib/chunkError';
import { logger } from '@/lib/logger';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkError = isChunkLoadError(error);

  useEffect(() => {
    logger.error('Unhandled route error', error);
    Sentry.captureException(error);
  }, [error]);

  const handleRetry = () => {
    if (chunkError && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    reset();
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-zinc-900 px-4 wr-bg-primary wr-text-primary">
      <div className="w-full max-w-md rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-8 text-center space-y-6 wr-surface">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Something went wrong</h1>
          <p className="mt-2 text-sm text-zinc-400">
            {chunkError
              ? 'A page script failed to load or a newer version is available. Reload to refresh.'
              : 'An unexpected error occurred. Try again, or head back home.'}
          </p>
        </div>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleRetry}
            className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
          >
            {chunkError ? 'Reload page' : 'Try again'}
          </button>
          <Link
            href="/"
            className="rounded-lg border border-zinc-700 bg-zinc-900/70 px-4 py-2 text-sm font-semibold text-zinc-100 transition-colors duration-150 hover:bg-zinc-800"
          >
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
