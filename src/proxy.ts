import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { logger } from '@/lib/logger';

function sentryIngestOrigin(): string {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return '';
  try {
    return new URL(dsn).origin;
  } catch {
    return '';
  }
}

function buildCsp(nonce: string) {
  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const turnstileOrigin = turnstileEnabled ? 'https://challenges.cloudflare.com' : '';
  const frameSrcDirective = turnstileEnabled ? `frame-src 'self' ${turnstileOrigin};` : '';
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseWsUrl = supabaseUrl.replace(/^https?:\/\//, (scheme) =>
    scheme === 'https://' ? 'wss://' : 'ws://'
  );

  return `
    default-src 'self';
    script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${turnstileOrigin};
    style-src 'self' 'unsafe-inline';
    img-src 'self' data: blob: https:;
    font-src 'self' data:;
    connect-src 'self' ${supabaseUrl} ${supabaseWsUrl} ${sentryIngestOrigin()} ${turnstileOrigin};
    ${frameSrcDirective}
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    upgrade-insecure-requests;
  `
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+;/g, ';')
    .trim();
}

const PUBLIC_STATELESS_API_PATHS = [
  '/api/health',
  '/api/word-pool',
  '/api/leaderboard',
  '/api/chat/cleanup',
];

const PUBLIC_READ_ONLY_API_PATHS = ['/api/active-users', '/api/chat'];

function isSupabaseAuthCookie(name: string): boolean {
  return name.startsWith('sb-') || name.includes('auth-token');
}

export function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some((cookie) => isSupabaseAuthCookie(cookie.name));
}

export function shouldSkipProxyAuth(pathname: string, method: string): boolean {
  if (
    PUBLIC_STATELESS_API_PATHS.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )
  ) {
    return true;
  }

  const upperMethod = method.toUpperCase();
  if (upperMethod === 'GET' || upperMethod === 'HEAD' || upperMethod === 'OPTIONS') {
    return PUBLIC_READ_ONLY_API_PATHS.some((path) => pathname === path);
  }

  return false;
}

function withCsp(response: NextResponse, csp: string) {
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  let supabaseResponse = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  if (shouldSkipProxyAuth(request.nextUrl.pathname, request.method)) {
    return withCsp(supabaseResponse, csp);
  }

  const protectedRoutes = ['/account', '/admin', '/shop', '/customize'];
  const isProtectedRoute = protectedRoutes.some((route) =>
    request.nextUrl.pathname.startsWith(route)
  );

  if (!hasSupabaseAuthCookie(request)) {
    if (isProtectedRoute) {
      const redirectUrl = new URL('/login', request.url);
      redirectUrl.searchParams.set('returnTo', request.nextUrl.pathname);
      return withCsp(NextResponse.redirect(redirectUrl), csp);
    }
    return withCsp(supabaseResponse, csp);
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refreshing the auth token
  let user = null;
  try {
    const { data, error } = await supabase.auth.getUser();

    // If there's a refresh token error, clear the auth cookies
    if (error && error.message.includes('refresh_token_not_found')) {
      const cookiesToClear = request.cookies
        .getAll()
        .filter((cookie) => isSupabaseAuthCookie(cookie.name));

      const response = isProtectedRoute
        ? (() => {
            const redirectUrl = new URL('/login', request.url);
            redirectUrl.searchParams.set('returnTo', request.nextUrl.pathname);
            return NextResponse.redirect(redirectUrl);
          })()
        : NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          });

      cookiesToClear.forEach(({ name }) => {
        response.cookies.delete(name);
      });

      return withCsp(response, csp);
    }

    user = data.user;
  } catch (error) {
    // Handle any other auth errors gracefully
    logger.error('Auth error in proxy:', error);
  }

  // Protect authenticated routes - redirect to login if not authenticated
  if (isProtectedRoute && !user) {
    const redirectUrl = new URL('/login', request.url);
    redirectUrl.searchParams.set('returnTo', request.nextUrl.pathname);
    return withCsp(NextResponse.redirect(redirectUrl), csp);
  }

  // Protect admin routes - check if user is admin
  if (request.nextUrl.pathname.startsWith('/admin')) {
    if (!user) {
      return withCsp(NextResponse.redirect(new URL('/login', request.url)), csp);
    }

    // Check admin status
    const { data: profile } = await supabase
      .from('profiles')
      .select('is_admin')
      .eq('id', user.id)
      .single();

    if (!profile?.is_admin) {
      return withCsp(NextResponse.redirect(new URL('/', request.url)), csp);
    }
  }

  // Redirect authenticated users away from login/register pages
  if (
    (request.nextUrl.pathname.startsWith('/login') ||
      request.nextUrl.pathname.startsWith('/register')) &&
    user
  ) {
    return withCsp(NextResponse.redirect(new URL('/account', request.url)), csp);
  }

  return withCsp(supabaseResponse, csp);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * will modify this to include more paths for future update
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
