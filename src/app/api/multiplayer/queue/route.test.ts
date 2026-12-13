import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockProfileSingle = vi.fn();
const mockAdminRpc = vi.fn();
const mockAdminFrom = vi.fn();
const mockCheckRateLimit = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: (table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              single: mockProfileSingle,
            }),
          }),
        };
      }
      throw new Error(`Unexpected user-client table: ${table}`);
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    rpc: (...args: unknown[]) => mockAdminRpc(...args),
    from: (...args: unknown[]) => mockAdminFrom(...args),
  })),
}));

vi.mock('@/lib/ratelimit', () => ({
  generalLimiter: null,
  getRateLimitIdentifier: (_req: Request, userId?: string) => `user:${userId ?? 'anon'}`,
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  createRateLimitResponse: vi.fn(() => new Response(null, { status: 429 })),
}));

import { DELETE, POST } from './route';

describe('/api/multiplayer/queue route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'player-1' } }, error: null });
    mockProfileSingle.mockResolvedValue({ data: { elo_rating: 1200 }, error: null });
    mockCheckRateLimit.mockResolvedValue({ success: true });
    mockAdminRpc.mockResolvedValue({ data: [{ match_id: null }], error: null });
    mockAdminFrom.mockImplementation((table: string) => {
      if (table === 'multiplayer_matches') {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: 'match-1',
                  duration: 30,
                  word_sequence: ['alpha', 'beta'],
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'multiplayer_queue') {
        return {
          delete: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      throw new Error(`Unexpected admin table: ${table}`);
    });
  });

  it('rejects cross-origin and unauthenticated POST requests', async () => {
    const crossOrigin = await POST(
      new NextRequest('http://localhost:3000/api/multiplayer/queue', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
      })
    );
    expect(crossOrigin.status).toBe(403);

    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const unauth = await POST(
      new NextRequest('http://localhost:3000/api/multiplayer/queue', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(unauth.status).toBe(401);
  });

  it('enqueues via service-role RPC using server-derived user and ELO bounds', async () => {
    const queued = await POST(
      new NextRequest('http://localhost:3000/api/multiplayer/queue', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(queued.status).toBe(200);
    expect(await queued.json()).toEqual({ status: 'queued' });
    expect(mockAdminRpc).toHaveBeenCalledWith('enqueue_ranked_match', {
      p_user_id: 'player-1',
      p_min_elo: 1000,
      p_max_elo: 1400,
    });

    mockAdminRpc.mockResolvedValueOnce({ data: [{ match_id: 'match-1' }], error: null });
    const matched = await POST(
      new NextRequest('http://localhost:3000/api/multiplayer/queue', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(matched.status).toBe(200);
    expect(await matched.json()).toEqual({
      status: 'matched',
      matchId: 'match-1',
      duration: 30,
      wordSequence: ['alpha', 'beta'],
    });
  });

  it('cancels own queue entry via service-role client on DELETE', async () => {
    const res = await DELETE(
      new NextRequest('http://localhost:3000/api/multiplayer/queue', {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'cancelled' });
    expect(mockAdminFrom).toHaveBeenCalledWith('multiplayer_queue');
  });
});
