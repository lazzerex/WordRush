import { describe, expect, it } from 'vitest';
import { PRESENCE_COOLDOWN_MS, shouldSyncPresence } from './OnlinePlayersCounter';

describe('shouldSyncPresence', () => {
  it('allows initial sync when no prior sync timestamp exists', () => {
    expect(shouldSyncPresence(0, 1000)).toBe(true);
  });

  it('throttles remount pings inside the cooldown window', () => {
    const base = 100_000;
    expect(shouldSyncPresence(base, base + PRESENCE_COOLDOWN_MS - 1)).toBe(false);
    expect(shouldSyncPresence(base, base + PRESENCE_COOLDOWN_MS)).toBe(true);
  });
});
