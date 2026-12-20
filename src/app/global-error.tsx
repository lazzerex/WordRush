'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { isChunkLoadError } from '@/lib/chunkError';
import { logger } from '@/lib/logger';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkError = isChunkLoadError(error);

  useEffect(() => {
    logger.error('Unhandled root layout error', error);
    Sentry.captureException(error);
  }, [error]);

  const handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    reset();
  };

  return (
    <html lang="en">
      <body className="bg-zinc-950 text-zinc-100">
        <main className="min-h-screen flex items-center justify-center px-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-900 p-8 text-center space-y-5">
            <h1 className="text-2xl font-bold text-zinc-100">Something went wrong</h1>
            <p className="text-sm text-zinc-400">
              {chunkError
                ? 'A page script failed to load or a newer version is available. Reload to refresh.'
                : 'The app hit an unexpected error. Reloading usually fixes it.'}
            </p>
            <button
              type="button"
              onClick={handleReload}
              className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-yellow-400 transition-colors duration-150"
            >
              Reload
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
