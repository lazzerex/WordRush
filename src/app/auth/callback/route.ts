import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getSafeRedirectPath } from '@/lib/redirect';
import { logger } from '@/lib/logger';
import {
  PASSWORD_RESET_PATH,
  RECOVERY_LINK_INVALID_ERROR,
  isPasswordRecoveryFlow,
} from '@/lib/passwordReset';

function buildAuthErrorRedirect(origin: string, isRecovery: boolean): URL {
  if (isRecovery) {
    const recoveryErrorUrl = new URL(PASSWORD_RESET_PATH, origin);
    recoveryErrorUrl.searchParams.set('error', RECOVERY_LINK_INVALID_ERROR);
    return recoveryErrorUrl;
  }

  const loginErrorUrl = new URL('/login', origin);
  loginErrorUrl.searchParams.set('error', 'google_oauth_failed');
  return loginErrorUrl;
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const type = requestUrl.searchParams.get('type');
  const authError = requestUrl.searchParams.get('error');
  const fallbackPath = type === 'recovery' ? PASSWORD_RESET_PATH : '/account';
  const redirectPath = getSafeRedirectPath(requestUrl.searchParams.get('next'), fallbackPath);
  const isRecovery = isPasswordRecoveryFlow(redirectPath, type);
  const redirectUrl = new URL(redirectPath, requestUrl.origin);

  if (authError) {
    logger.error('Auth callback error from provider:', authError);
    return NextResponse.redirect(buildAuthErrorRedirect(requestUrl.origin, isRecovery));
  }

  const hasRecoveryTokenHash = Boolean(tokenHash && type === 'recovery');

  if (!code && !hasRecoveryTokenHash) {
    if (isRecovery) {
      return NextResponse.redirect(buildAuthErrorRedirect(requestUrl.origin, true));
    }
    return NextResponse.redirect(redirectUrl);
  }

  const response = NextResponse.redirect(redirectUrl);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const { error } = hasRecoveryTokenHash
    ? await supabase.auth.verifyOtp({
        type: 'recovery',
        token_hash: tokenHash!,
      })
    : await supabase.auth.exchangeCodeForSession(code!);

  if (error) {
    logger.error('Failed to complete auth callback session exchange:', error);
    return NextResponse.redirect(buildAuthErrorRedirect(requestUrl.origin, isRecovery));
  }

  return response;
}
