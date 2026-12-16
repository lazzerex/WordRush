import { logger } from '@/lib/logger';

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TURNSTILE_TIMEOUT_MS = 5000;
const MAX_TOKEN_LENGTH = 4096;

export type TurnstileVerifyResult =
  | { success: true; skipped?: boolean }
  | { success: false; error: string };

export function isTurnstileServerConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
}

export async function verifyTurnstileToken(
  token: unknown,
  remoteIp?: string
): Promise<TurnstileVerifyResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return { success: true, skipped: true };
  }

  if (typeof token !== 'string') {
    return { success: false, error: 'Verification challenge is required' };
  }

  const trimmedToken = token.trim();
  if (!trimmedToken || trimmedToken.length > MAX_TOKEN_LENGTH) {
    return { success: false, error: 'Verification challenge is required' };
  }

  const body = new URLSearchParams({
    secret,
    response: trimmedToken,
  });

  if (remoteIp && remoteIp !== 'unknown') {
    body.set('remoteip', remoteIp);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TURNSTILE_TIMEOUT_MS);

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: controller.signal,
    });

    if (!response.ok) {
      logger.warn('Turnstile verification HTTP failure', { status: response.status });
      return { success: false, error: 'Verification service unavailable. Please try again.' };
    }

    const payload = (await response.json()) as {
      success?: boolean;
      'error-codes'?: string[];
    };

    if (!payload.success) {
      logger.warn('Turnstile verification rejected', {
        errorCodes: payload['error-codes'] ?? [],
      });
      return { success: false, error: 'Verification failed. Please retry the challenge.' };
    }

    return { success: true };
  } catch (error) {
    logger.warn('Turnstile verification request failed', error);
    return { success: false, error: 'Verification timed out. Please try again.' };
  } finally {
    clearTimeout(timeout);
  }
}
