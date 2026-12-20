import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockMessageMaybeSingle = vi.fn();
const mockReportInsert = vi.fn();
const mockCheckRateLimit = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mockGetUser },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'chat_messages') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: mockMessageMaybeSingle,
            }),
          }),
        };
      }
      return {
        insert: mockReportInsert,
      };
    },
  }),
}));

vi.mock('@/lib/ratelimit', () => ({
  chatLimiter: {},
  getRateLimitIdentifier: () => 'user-1',
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

import { POST } from './route';

const MESSAGE_ID = '550e8400-e29b-41d4-a716-446655440000';

function makeReportRequest(body: unknown) {
  return new NextRequest('http://localhost:3000/api/chat/report', {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/chat/report', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockCheckRateLimit.mockResolvedValue({ success: true });
    mockMessageMaybeSingle.mockResolvedValue({
      data: { id: MESSAGE_ID, user_id: 'user-2', username: 'bob' },
      error: null,
    });
    mockReportInsert.mockResolvedValue({ error: null });
  });

  it('rejects guests and self-reports', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const guestRes = await POST(makeReportRequest({ messageId: MESSAGE_ID, reason: 'spam' }));
    expect(guestRes.status).toBe(401);

    mockMessageMaybeSingle.mockResolvedValueOnce({
      data: { id: MESSAGE_ID, user_id: 'user-1', username: 'alice' },
      error: null,
    });
    const selfRes = await POST(makeReportRequest({ messageId: MESSAGE_ID, reason: 'spam' }));
    expect(selfRes.status).toBe(400);
  });

  it('records a report and handles duplicate 23505 and pre-migration 42P01 gracefully', async () => {
    const okRes = await POST(
      makeReportRequest({ messageId: MESSAGE_ID, reason: 'spam', details: 'links' })
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      success: true,
      data: { reported: true, alreadyReported: false, persisted: true },
    });

    mockReportInsert.mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate' } });
    const dupRes = await POST(makeReportRequest({ messageId: MESSAGE_ID, reason: 'spam' }));
    expect(dupRes.status).toBe(200);
    expect((await dupRes.json()).data.alreadyReported).toBe(true);

    mockReportInsert.mockResolvedValueOnce({
      error: { code: '42P01', message: 'relation public.chat_reports does not exist' },
    });
    const fallbackRes = await POST(makeReportRequest({ messageId: MESSAGE_ID, reason: 'spam' }));
    expect(fallbackRes.status).toBe(200);
    expect((await fallbackRes.json()).data.persisted).toBe(false);
  });
});
