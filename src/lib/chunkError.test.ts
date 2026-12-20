import { describe, expect, it } from 'vitest';
import { isChunkLoadError } from './chunkError';

describe('isChunkLoadError', () => {
  it('matches ChunkLoadError by name or Turbopack/Webpack chunk failure messages', () => {
    const namedError = new Error('Something failed');
    namedError.name = 'ChunkLoadError';
    expect(isChunkLoadError(namedError)).toBe(true);

    expect(
      isChunkLoadError(
        new Error('Failed to load chunk /_next/static/immutable/chunks/22t0dkx84e2s0.js')
      )
    ).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 434718 failed'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed'))).toBe(true);
  });

  it('returns false for ordinary errors and non-error values', () => {
    expect(isChunkLoadError(new Error('Network request failed'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError('ChunkLoadError')).toBe(false);
  });
});
