import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('./supabase/admin', () => ({ createAdminClient: vi.fn() }));

import { normalizeAdminStats, sanitizeAuditDetails } from './admin';

describe('normalizeAdminStats', () => {
  it('normalizes RPC aggregate output and rounds averageWpm to one decimal', () => {
    const stats = normalizeAdminStats({
      totalUsers: 13,
      totalTests: 41,
      totalCoinsDistributed: 12581,
      activeUsersToday: 2,
      testsToday: 5,
      averageWpm: 58.36,
      topPlayers: [
        {
          id: 'u1',
          username: 'alice',
          email: 'alice@example.com',
          totalTests: 10,
          bestWpm: 98,
          coins: 4975,
        },
      ],
    });

    expect(stats).toEqual({
      totalUsers: 13,
      totalTests: 41,
      totalCoinsDistributed: 12581,
      activeUsersToday: 2,
      testsToday: 5,
      averageWpm: 58.4,
      topPlayers: [
        {
          id: 'u1',
          username: 'alice',
          email: 'alice@example.com',
          totalTests: 10,
          bestWpm: 98,
          coins: 4975,
        },
      ],
    });
  });

  it('returns zeroed defaults for null or malformed RPC payloads', () => {
    expect(normalizeAdminStats(null)).toEqual({
      totalUsers: 0,
      totalTests: 0,
      totalCoinsDistributed: 0,
      activeUsersToday: 0,
      testsToday: 0,
      averageWpm: 0,
      topPlayers: [],
    });
  });
});

describe('sanitizeAuditDetails', () => {
  it('redacts sensitive fields and ignores non-object inputs', () => {
    expect(sanitizeAuditDetails(null)).toBeNull();
    expect(sanitizeAuditDetails({ email: 'a@b.com', page: 1, token: 'xyz' })).toEqual({
      email: '[REDACTED]',
      page: 1,
      token: '[REDACTED]',
    });
  });
});
