export default function CustomizeLoading() {
  return (
    <div className="min-h-screen bg-zinc-900 wr-bg-primary wr-text-primary">
      <main
        className="pt-24 pb-12 px-4 max-w-6xl mx-auto space-y-8 animate-pulse"
        aria-busy="true"
        aria-label="Loading themes"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-2">
            <div className="h-8 w-48 rounded-lg bg-zinc-800" />
            <div className="h-4 w-64 rounded bg-zinc-800/80" />
          </div>
          <div className="h-10 w-32 rounded-lg bg-zinc-800" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-64 rounded-xl border border-zinc-700/60 bg-zinc-800/60 p-6 wr-surface"
            />
          ))}
        </div>
      </main>
    </div>
  );
}
