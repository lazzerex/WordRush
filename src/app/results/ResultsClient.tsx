'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import { createTypingResultsService } from '@/services/typingResultsService';
import { createSynchronousActionLock } from '@/lib/actionLock';
import { formatDateTimeHydrationSafe } from '@/lib/dateFormat';
import type { TypingResult } from '@/types/database';
import AppLink from '@/components/AppLink';
import Modal from '@/components/ui/Modal';
import { ArrowRight, Trash2, Check, X } from 'lucide-react';

interface ResultsClientProps {
  user: User;
  initialResults?: TypingResult[];
  initialTotal?: number;
}

export default function ResultsClient({
  user: _user,
  initialResults,
  initialTotal,
}: ResultsClientProps) {
  const PAGE_SIZE = 10;
  const hasInitialData = initialResults !== undefined;
  const [results, setResults] = useState<TypingResult[]>(initialResults ?? []);
  const [loading, setLoading] = useState(!hasInitialData);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(initialTotal ?? 0);
  const [isClientMounted, setIsClientMounted] = useState(false);
  const deleteLockRef = useRef(createSynchronousActionLock());
  const initialHydrationPendingRef = useRef(hasInitialData);

  useEffect(() => {
    setIsClientMounted(true);
  }, []);

  const loadResults = useCallback(async (requestedPage: number = 1) => {
    setLoading(true);
    const safePage = Math.max(1, requestedPage);
    const offset = (safePage - 1) * PAGE_SIZE;

    const { results: pageResults, total } =
      await createTypingResultsService().getUserResultsPaginated(PAGE_SIZE, offset);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const normalizedPage = Math.min(safePage, totalPages);

    if (normalizedPage !== safePage) {
      setPage(normalizedPage);
      return;
    }

    setResults(pageResults);
    setTotalCount(total);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (initialHydrationPendingRef.current && page === 1) {
      initialHydrationPendingRef.current = false;
      return;
    }
    void loadResults(page);
  }, [page, loadResults]);

  const handleDelete = async (resultId: string) => {
    await deleteLockRef.current.run(async () => {
      setDeleting(resultId);
      setDeleteError(null);
      const success = await createTypingResultsService().deleteResult(resultId);

      if (success) {
        await loadResults(page);
      } else {
        setDeleteError('Failed to delete result. Please try again.');
      }

      setDeleting(null);
      setConfirmDelete(null);
    });
  };

  const formatDate = (dateString: string) => {
    return formatDateTimeHydrationSafe(dateString, isClientMounted);
  };

  const getThemeColor = (theme: string) => {
    if (theme === 'sepia') {
      return 'border-yellow-500/40 bg-yellow-500/10 text-yellow-300';
    }
    return 'border-zinc-700 bg-zinc-800/70 text-zinc-200';
  };

  const getWpmColor = (wpm: number) => {
    if (wpm >= 80) return 'text-yellow-400';
    if (wpm >= 60) return 'text-green-400';
    return 'text-zinc-200';
  };

  const getAccuracyColor = (accuracy: number) => {
    if (accuracy >= 95) return 'text-green-400';
    if (accuracy >= 85) return 'text-zinc-100';
    if (accuracy >= 75) return 'text-yellow-400';
    return 'text-red-400';
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const showingFrom = totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const showingTo = totalCount === 0 ? 0 : Math.min(page * PAGE_SIZE, totalCount);

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="max-w-6xl mx-auto px-4 pt-24 pb-12">
        <div className="rounded-xl border border-zinc-700/60 bg-zinc-800/60 p-6 md:p-8 wr-surface">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between mb-6">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">History</p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-zinc-100">Test results</h1>
              <p className="mt-1 text-sm text-zinc-400">
                Review your recent sessions and track progress.
              </p>
            </div>
            <AppLink
              href="/"
              loadingMessage="Preparing a fresh test…"
              className="self-start md:self-auto inline-flex items-center gap-2 rounded-lg bg-yellow-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
            >
              Start new test
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </AppLink>
          </div>

          {deleteError && (
            <div
              role="alert"
              className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
            >
              <span>{deleteError}</span>
              <button
                type="button"
                onClick={() => setDeleteError(null)}
                aria-label="Dismiss error"
                className="rounded-lg p-1 text-red-200 hover:bg-red-500/20 transition-colors duration-150"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 text-zinc-400">
              <div className="h-10 w-10 rounded-full border-2 border-zinc-700 border-t-yellow-500 animate-spin" />
              <p className="mt-4 text-sm">Loading results…</p>
            </div>
          ) : results.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center text-zinc-400">
              <p className="text-sm">No results yet.</p>
              <p className="mt-1 text-xs text-zinc-400">Run a test to populate your history.</p>
              <AppLink
                href="/"
                loadingMessage="Setting up your first run…"
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-yellow-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
              >
                Take your first test
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </AppLink>
            </div>
          ) : (
            <div
              role="region"
              aria-label="Typing results history"
              tabIndex={0}
              className="overflow-x-auto"
            >
              <table className="w-full text-left">
                <thead className="border-b border-zinc-700/60 bg-zinc-900/40 text-xs font-medium uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-4 sm:px-6 py-3.5">Date</th>
                    <th className="px-4 sm:px-6 py-3.5">WPM</th>
                    <th className="px-4 sm:px-6 py-3.5">Accuracy</th>
                    <th className="px-4 sm:px-6 py-3.5">Duration</th>
                    <th className="px-4 sm:px-6 py-3.5">Theme</th>
                    <th className="px-4 sm:px-6 py-3.5">Characters</th>
                    <th className="px-4 sm:px-6 py-3.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {results.map((result) => (
                    <tr
                      key={result.id}
                      className="transition-colors duration-150 hover:bg-zinc-900/40"
                    >
                      <td className="px-4 sm:px-6 py-4 text-sm text-zinc-400 whitespace-nowrap">
                        {formatDate(result.created_at)}
                      </td>
                      <td className="px-4 sm:px-6 py-4 tabular-nums">
                        <span className={`text-xl font-semibold ${getWpmColor(result.wpm)}`}>
                          {result.wpm}
                        </span>
                      </td>
                      <td className="px-4 sm:px-6 py-4 tabular-nums">
                        <span
                          className={`text-base font-semibold ${getAccuracyColor(result.accuracy)}`}
                        >
                          {result.accuracy}%
                        </span>
                      </td>
                      <td className="px-4 sm:px-6 py-4 text-sm text-zinc-200 tabular-nums">
                        {result.duration}s
                      </td>
                      <td className="px-4 sm:px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${getThemeColor(
                            result.theme
                          )}`}
                        >
                          {result.theme}
                        </span>
                      </td>
                      <td className="px-4 sm:px-6 py-4 tabular-nums">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-green-500/40 bg-green-500/10 px-2.5 py-0.5 text-xs font-semibold text-green-300">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            {result.correct_chars}
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/10 px-2.5 py-0.5 text-xs font-semibold text-red-300">
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            {result.incorrect_chars}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-4 text-sm">
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(result.id)}
                          disabled={deleting === result.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-1.5 text-sm font-medium text-red-300 transition-colors duration-150 hover:bg-red-500/10 disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                          {deleting === result.id ? 'Deleting…' : 'Delete'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalCount > 0 && (
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 bg-zinc-900/40 border border-zinc-700/60 rounded-xl px-4 py-3 tabular-nums">
              <div className="text-xs font-medium text-zinc-400">
                Showing {showingFrom}-{showingTo} of {totalCount}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  disabled={page === 1 || loading}
                  className="rounded-lg border border-zinc-700 px-3.5 py-1.5 text-sm font-medium text-zinc-200 transition-colors duration-150 hover:border-zinc-500 hover:text-zinc-100 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <div className="rounded-lg border border-zinc-700 bg-zinc-900/60 px-3.5 py-1.5 text-sm font-semibold text-zinc-200">
                  Page {page} of {totalPages}
                </div>
                <button
                  type="button"
                  onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                  disabled={page >= totalPages || loading}
                  className="rounded-lg border border-zinc-700 px-3.5 py-1.5 text-sm font-medium text-zinc-200 transition-colors duration-150 hover:border-zinc-500 hover:text-zinc-100 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {results.length > 0 && (
            <div className="mt-8 border-t border-zinc-700/60 pt-6">
              <h2 className="text-lg font-semibold text-zinc-100 mb-4">Page Summary</h2>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4 tabular-nums">
                <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Total on page
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-zinc-100">{results.length}</p>
                </div>
                <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Highest WPM
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-yellow-400">
                    {Math.max(...results.map((r) => r.wpm))}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Best accuracy
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-green-400">
                    {Math.max(...results.map((r) => r.accuracy))}%
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Total characters
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-zinc-100">
                    {results.reduce((sum, r) => sum + r.correct_chars + r.incorrect_chars, 0)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => {
          if (deleting === null) {
            setConfirmDelete(null);
          }
        }}
        title="Delete Result"
        description="Are you sure you want to delete this test result? This action cannot be undone."
        dismissible={deleting === null}
      >
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => setConfirmDelete(null)}
            disabled={deleting !== null}
            className="px-4 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm font-medium hover:bg-zinc-700 transition-colors duration-150 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirmDelete) {
                void handleDelete(confirmDelete);
              }
            }}
            disabled={deleting !== null}
            className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-500 transition-colors duration-150 disabled:opacity-50 flex items-center gap-2"
          >
            {deleting === confirmDelete ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Deleting…
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Delete
              </>
            )}
          </button>
        </div>
      </Modal>
    </div>
  );
}
