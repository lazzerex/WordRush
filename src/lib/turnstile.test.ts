import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isTurnstileServerConfigured, verifyTurnstileToken } from './turnstile';

describe('turnstile verification', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('bypasses verification cleanly when TURNSTILE_SECRET_KEY is unset', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(isTurnstileServerConfigured()).toBe(false);
    const result = await verifyTurnstileToken(undefined);

    expect(result).toEqual({ success: true, skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects missing, empty, or oversized tokens when configured', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(isTurnstileServerConfigured()).toBe(true);
    expect(await verifyTurnstileToken(null)).toEqual({
      success: false,
      error: 'Verification challenge is required',
    });
    expect(await verifyTurnstileToken('   ')).toEqual({
      success: false,
      error: 'Verification challenge is required',
    });
    expect(await verifyTurnstileToken('a'.repeat(5000))).toEqual({
      success: false,
      error: 'Verification challenge is required',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('verifies a valid token with Cloudflare siteverify and forwards remoteip', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await verifyTurnstileToken('valid-token', '203.0.113.10');

    expect(result).toEqual({ success: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls[0];
    expect(firstCall).toBeDefined();
    const [url, init] = firstCall!;
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(init?.method).toBe('POST');
    const params = new URLSearchParams(String(init?.body));
    expect(params.get('secret')).toBe('test-secret');
    expect(params.get('response')).toBe('valid-token');
    expect(params.get('remoteip')).toBe('203.0.113.10');
  });

  it('rejects when Cloudflare returns success false', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }),
            { status: 200 }
          )
      )
    );

    const result = await verifyTurnstileToken('bad-token', 'unknown');
    expect(result).toEqual({
      success: false,
      error: 'Verification failed. Please retry the challenge.',
    });
  });

  it('fails closed on non-200 HTTP response from Cloudflare', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('upstream error', { status: 502 }))
    );

    const result = await verifyTurnstileToken('valid-token');
    expect(result).toEqual({
      success: false,
      error: 'Verification service unavailable. Please try again.',
    });
  });

  it('fails closed on network error or timeout', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('Aborted', 'AbortError');
      })
    );

    const result = await verifyTurnstileToken('valid-token');
    expect(result).toEqual({
      success: false,
      error: 'Verification timed out. Please try again.',
    });
  });
});
