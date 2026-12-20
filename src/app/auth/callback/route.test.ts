import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockExchangeCodeForSession = vi.fn();
const mockVerifyOtp = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
      verifyOtp: mockVerifyOtp,
    },
  }),
}));

import { GET } from './route';

describe('GET /auth/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    mockExchangeCodeForSession.mockResolvedValue({ error: null });
    mockVerifyOtp.mockResolvedValue({ error: null });
  });

  it('exchanges PKCE code and redirects to safe next path', async () => {
    const res = await GET(
      new NextRequest('http://localhost:3000/auth/callback?code=pkce-123&next=/reset-password')
    );
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('pkce-123');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/reset-password');
  });

  it('verifies recovery token_hash and defaults redirect to /reset-password', async () => {
    const res = await GET(
      new NextRequest('http://localhost:3000/auth/callback?token_hash=hash-abc&type=recovery')
    );
    expect(mockVerifyOtp).toHaveBeenCalledWith({
      type: 'recovery',
      token_hash: 'hash-abc',
    });
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/reset-password');
  });

  it('routes failed recovery exchange to /reset-password with recovery_link_invalid', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: { message: 'expired' } });
    const res = await GET(
      new NextRequest('http://localhost:3000/auth/callback?code=bad&next=/reset-password')
    );
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'http://localhost:3000/reset-password?error=recovery_link_invalid'
    );
  });

  it('routes recovery provider error or missing credentials to /reset-password error', async () => {
    const providerErr = await GET(
      new NextRequest(
        'http://localhost:3000/auth/callback?error=access_denied&next=/reset-password'
      )
    );
    expect(providerErr.headers.get('location')).toBe(
      'http://localhost:3000/reset-password?error=recovery_link_invalid'
    );

    const missingCode = await GET(
      new NextRequest('http://localhost:3000/auth/callback?next=/reset-password')
    );
    expect(missingCode.headers.get('location')).toBe(
      'http://localhost:3000/reset-password?error=recovery_link_invalid'
    );
  });

  it('keeps OAuth error routing and blocks open redirects on next parameter', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: { message: 'invalid_grant' } });
    const failedOauth = await GET(
      new NextRequest('http://localhost:3000/auth/callback?code=bad&next=https://evil.test')
    );
    expect(failedOauth.headers.get('location')).toBe(
      'http://localhost:3000/login?error=google_oauth_failed'
    );

    mockExchangeCodeForSession.mockResolvedValue({ error: null });
    const blockedRedirect = await GET(
      new NextRequest('http://localhost:3000/auth/callback?code=ok&next=//evil.test')
    );
    expect(blockedRedirect.headers.get('location')).toBe('http://localhost:3000/account');
  });
});
