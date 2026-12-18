export default function ResultsLoading() {
  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main
        className="max-w-6xl mx-auto px-4 pt-24 pb-12"
        aria-busy="true"
        aria-label="Loading test results"
      >
        <div className="rounded-xl border border-zinc-700/60 bg-zinc-800/60 p-6 md:p-8 wr-surface animate-pulse space-y-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2">
              <div className="h-3 w-16 rounded bg-zinc-700/60" />
              <div className="h-8 w-44 rounded bg-zinc-700/60" />
              <div className="h-4 w-64 rounded bg-zinc-700/40" />
            </div>
            <div className="h-10 w-36 rounded-lg bg-zinc-700/60" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-16 rounded-lg bg-zinc-900/50 border border-zinc-800" />
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
