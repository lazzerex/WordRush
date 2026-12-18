export default function LeaderboardLoading() {
  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main
        className="max-w-6xl mx-auto px-4 pt-24 pb-12 space-y-8"
        aria-busy="true"
        aria-label="Loading leaderboard"
      >
        <div className="flex flex-col items-center gap-3 animate-pulse">
          <div className="h-3 w-28 rounded bg-zinc-800" />
          <div className="h-9 w-56 rounded-lg bg-zinc-800" />
          <div className="h-4 w-72 rounded bg-zinc-800/80" />
        </div>
        <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-5 sm:p-6 wr-surface animate-pulse">
          <div className="h-3 w-24 rounded bg-zinc-700/70 mb-4" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="h-10 rounded-lg bg-zinc-700/50" />
            <div className="h-10 rounded-lg bg-zinc-700/50" />
            <div className="h-10 rounded-lg bg-zinc-700/50" />
            <div className="h-10 rounded-lg bg-zinc-700/50" />
          </div>
        </div>
        <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl overflow-hidden wr-surface animate-pulse">
          <div className="h-24 border-b border-zinc-700/60 bg-zinc-900/40" />
          <div className="divide-y divide-zinc-800/80">
            {Array.from({ length: 10 }).map((_, index) => (
              <div key={index} className="h-[68px] px-6 flex items-center justify-between gap-4">
                <div className="h-5 w-10 rounded bg-zinc-700/50" />
                <div className="h-5 w-40 rounded bg-zinc-700/50" />
                <div className="h-5 w-16 rounded bg-zinc-700/50" />
                <div className="h-5 w-16 rounded bg-zinc-700/50" />
                <div className="h-5 w-24 rounded bg-zinc-700/40" />
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
