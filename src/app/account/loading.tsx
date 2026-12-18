export default function AccountLoading() {
  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main
        className="pt-24 pb-12 px-4 max-w-5xl mx-auto space-y-6 animate-pulse"
        aria-busy="true"
        aria-label="Loading account"
      >
        <div className="rounded-xl border border-zinc-700/60 bg-zinc-800/60 p-6 sm:p-8 wr-surface">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="h-16 w-16 rounded-full bg-zinc-700/60 shrink-0" />
            <div className="space-y-2.5 flex-1">
              <div className="h-7 w-44 rounded bg-zinc-700/60" />
              <div className="h-4 w-60 rounded bg-zinc-700/40" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-28 rounded-xl border border-zinc-700/60 bg-zinc-800/60 p-5 wr-surface"
            />
          ))}
        </div>
        <div className="h-52 rounded-xl border border-zinc-700/60 bg-zinc-800/60 wr-surface" />
      </main>
    </div>
  );
}
