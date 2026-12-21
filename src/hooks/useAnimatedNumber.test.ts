import { afterEach, describe, expect, it, vi } from 'vitest';
import { isReducedMotionPreferred } from './useAnimatedNumber';

describe('isReducedMotionPreferred', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns true when data-reduced-motion attribute is enabled on html', () => {
    vi.stubGlobal('document', {
      documentElement: { dataset: { reducedMotion: 'true' } },
    });
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
    });

    expect(isReducedMotionPreferred()).toBe(true);
  });

  it('falls back to prefers-reduced-motion media query when attribute is unset', () => {
    vi.stubGlobal('document', {
      documentElement: { dataset: {} },
    });
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: true }),
    });

    expect(isReducedMotionPreferred()).toBe(true);

    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
    });

    expect(isReducedMotionPreferred()).toBe(false);
  });
});
