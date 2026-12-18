import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockMarkUserActive = vi.fn();
const mockMarkGuestActiveForIp = vi.fn();
const mockCheckRateLimit = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

vi.mock('@/lib/session', () => ({
  getActiveUsersCount: vi.fn(async () => 3),
  markUserActive: (...args: unknown[]) => mockMarkUserActive(...args),
  markGuestActiveForIp: (...args: unknown[]) => mockMarkGuestActiveForIp(...args),
}));

vi.mock('@/lib/ratelimit', () => ({
  generalLimiter: null,
  getRateLimitIdentifier: (_req: Request, userId?: string) =>
    userId ? `user:${userId}` : 'ip:1.2.3.4',
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  createRateLimitResponse: vi.fn(() => new Response(null, { status: 429 })),
}));

import { POST } from './route';

describe('POST /api/active-users', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u-1' } } });
    mockCheckRateLimit.mockResolvedValue({ success: true });
    mockMarkUserActive.mockResolvedValue(undefined);
    mockMarkGuestActiveForIp.mockResolvedValue(true);
  });

  it('rejects cross-origin POST requests with 403', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/active-users', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
      })
    );
    expect(res.status).toBe(403);
    expect(mockMarkUserActive).not.toHaveBeenCalled();
  });

  it('records active presence for valid same-origin requests', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/active-users', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(res.status).toBe(200);
    expect(mockMarkUserActive).toHaveBeenCalledWith('u-1');
    await expect(res.json()).resolves.toEqual({
      success: true,
      data: { activeUsers: 3 },
    });
  });
});
