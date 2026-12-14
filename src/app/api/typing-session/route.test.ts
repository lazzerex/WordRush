import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetUser = vi.fn();
const mockOrder = vi.fn();
const mockCreateTypingSession = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: () => ({
      select: () => ({
        eq: () => ({
          order: mockOrder,
        }),
      }),
    }),
  })),
}));

vi.mock('@/lib/session', () => ({
  createTypingSession: (...args: unknown[]) => mockCreateTypingSession(...args),
}));

vi.mock('@/lib/ratelimit', () => ({
  generalLimiter: null,
  getRateLimitIdentifier: () => 'test-client',
  checkRateLimit: vi.fn(async () => ({ success: true })),
  createRateLimitResponse: vi.fn(),
}));

import { POST } from './route';

function makeRequest(body: unknown, origin = 'http://localhost:3000') {
  return new NextRequest('http://localhost:3000/api/typing-session', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/typing-session', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockOrder.mockResolvedValue({
      data: [{ word: 'alpha' }, { word: 'beta' }, { word: 'gamma' }],
      error: null,
    });
    mockCreateTypingSession.mockResolvedValue(true);
  });

  it('rejects cross-origin requests', async () => {
    const res = await POST(makeRequest({ duration: 30 }, 'https://evil.example'));
    expect(res.status).toBe(403);
  });

  it('rejects invalid duration and language', async () => {
    const badDuration = await POST(makeRequest({ duration: 45 }));
    expect(badDuration.status).toBe(400);

    const badLang = await POST(makeRequest({ duration: 30, language: 'en;drop' }));
    expect(badLang.status).toBe(400);
  });

  it('returns 503 when word pool is empty', async () => {
    mockOrder.mockResolvedValue({ data: [], error: null });
    const res = await POST(makeRequest({ duration: 30 }));
    expect(res.status).toBe(503);
  });

  it('issues server session and persists it for authenticated users', async () => {
    const res = await POST(makeRequest({ duration: 30, language: 'en', theme: 'amber' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const json = await res.json();
    expect(json.sessionId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
    expect(json.wordList).toHaveLength(180);
    expect(json.duration).toBe(30);
    expect(typeof json.serverStartTime).toBe('number');
    expect(mockCreateTypingSession).toHaveBeenCalledTimes(1);
  });

  it('returns words for guests without persisting a user session', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await POST(makeRequest({ duration: 15, language: 'en' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.wordList).toHaveLength(180);
    expect(mockCreateTypingSession).not.toHaveBeenCalled();
  });

  it('caches word pool per language across subsequent session requests', async () => {
    const first = await POST(makeRequest({ duration: 15, language: 'vi' }));
    expect(first.status).toBe(200);
    expect(mockOrder).toHaveBeenCalledTimes(1);

    const second = await POST(makeRequest({ duration: 30, language: 'vi' }));
    expect(second.status).toBe(200);
    expect(mockOrder).toHaveBeenCalledTimes(1);
  });
});
