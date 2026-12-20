export function isChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const maybeError = error as { name?: unknown; message?: unknown };
  const name = typeof maybeError.name === 'string' ? maybeError.name : '';
  const message = typeof maybeError.message === 'string' ? maybeError.message : '';
  return (
    name === 'ChunkLoadError' ||
    /ChunkLoadError|Failed to load chunk|Loading chunk [^\s]+ failed|Importing a module script failed/i.test(
      message
    )
  );
}
