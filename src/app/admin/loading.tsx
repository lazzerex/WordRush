export default function AdminLoading() {
  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main
        className="max-w-7xl mx-auto px-4 pt-24 pb-12 space-y-6 animate-pulse"
        aria-busy="true"
        aria-label="Loading admin dashboard"
      >
        <div className="space-y-2">
          <div className="h-8 w-52 rounded-lg bg-zinc-800" />
          <div className="h-4 w-72 rounded bg-zinc-800/80" />
        </div>
        <div className="flex gap-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-10 w-24 rounded-lg bg-zinc-800" />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-28 rounded-xl border border-zinc-700/60 bg-zinc-800/60 wr-surface"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-zinc-700/60 bg-zinc-800/60 wr-surface" />
      </main>
    </div>
  );
}
