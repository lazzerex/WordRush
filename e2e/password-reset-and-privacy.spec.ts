import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const MOCK_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e@example.test',
  app_metadata: {},
  user_metadata: { username: 'e2e_tester' },
  created_at: '2026-01-01T00:00:00.000Z',
};

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': '*',
};

function getAuthCookieName(): string {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
  const hostPrefix = new URL(supabaseUrl).hostname.split('.')[0] || '127';
  return `sb-${hostPrefix}-auth-token`;
}

async function seedMockAuthCookie(context: BrowserContext, baseURL: string) {
  const session = {
    access_token: 'mock-e2e-token',
    refresh_token: 'mock-e2e-refresh',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user: MOCK_USER,
  };
  const encoded = `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
  const origin = new URL(baseURL);
  await context.addCookies([
    {
      name: getAuthCookieName(),
      value: encoded,
      domain: origin.hostname,
      path: '/',
      httpOnly: false,
      secure: origin.protocol === 'https:',
      sameSite: 'Lax',
    },
  ]);
}

function isSupabaseUrl(url: URL): boolean {
  return url.hostname.endsWith('.supabase.co') || url.host === '127.0.0.1:54321';
}

async function stubCommonRoutes(page: Page) {
  await page.route('**/api/active-users', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { activeUsers: 3 } }),
    });
  });

  await page.route('**/api/chat**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, messages: [], count: 0 }),
    });
  });

  await page.route('**/api/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: null, coins: 0, isAdmin: false }),
    });
  });
}

test.describe('Password reset and privacy notice flows', () => {
  test('navigates from /login to /forgot-password, validates email, and shows neutral confirmation', async ({
    page,
  }) => {
    await stubCommonRoutes(page);

    let capturedEmail: string | null = null;
    let capturedRedirectTo: string | null = null;

    await page.route(isSupabaseUrl, async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: CORS_HEADERS, body: '' });
        return;
      }
      const url = new URL(request.url());
      if (url.pathname.endsWith('/auth/v1/recover') && request.method() === 'POST') {
        const body = request.postDataJSON() as { email?: string } | null;
        capturedEmail = body?.email ?? null;
        capturedRedirectTo = url.searchParams.get('redirect_to');
        await route.fulfill({
          status: 200,
          headers: CORS_HEADERS,
          contentType: 'application/json',
          body: JSON.stringify({}),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: 'application/json',
        body: JSON.stringify({}),
      });
    });

    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);

    await page.getByLabel('Email', { exact: true }).fill('invalid-email');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.locator('main').getByRole('alert')).toContainText(
      'Please enter a valid email address.'
    );

    await page.getByLabel('Email', { exact: true }).fill('player@example.test');
    await page.getByRole('button', { name: 'Send reset link' }).click();

    await expect(page.locator('main').getByRole('status')).toContainText('Check your inbox');
    await expect(page.locator('main').getByRole('status')).toContainText(
      'If an account exists for that email'
    );
    expect(capturedEmail).toBe('player@example.test');
    expect(capturedRedirectTo).toContain('/auth/callback?next=%2Freset-password');
  });

  test('shows invalid link alert on /reset-password?error=recovery_link_invalid', async ({
    page,
  }) => {
    await stubCommonRoutes(page);
    await page.route(isSupabaseUrl, async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: 'application/json',
        body: JSON.stringify({}),
      });
    });

    await page.goto('/reset-password?error=recovery_link_invalid', { waitUntil: 'networkidle' });
    await expect(page.locator('main').getByRole('alert')).toContainText(
      'This password reset link is invalid or has expired.'
    );
    await expect(page.getByRole('link', { name: 'Request a new reset link' })).toHaveAttribute(
      'href',
      '/forgot-password'
    );
  });

  test('updates password with an active recovery session and redirects to /login?reset=success', async ({
    page,
    context,
    baseURL,
  }) => {
    await stubCommonRoutes(page);
    await seedMockAuthCookie(context, baseURL || 'http://127.0.0.1:3000');

    let updatedPassword: string | null = null;
    let logoutCalled = false;

    await page.route(isSupabaseUrl, async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: CORS_HEADERS, body: '' });
        return;
      }
      const url = new URL(request.url());
      if (url.pathname.endsWith('/auth/v1/user') && request.method() === 'PUT') {
        const body = request.postDataJSON() as { password?: string } | null;
        updatedPassword = body?.password ?? null;
        await route.fulfill({
          status: 200,
          headers: CORS_HEADERS,
          contentType: 'application/json',
          body: JSON.stringify(MOCK_USER),
        });
        return;
      }
      if (url.pathname.endsWith('/auth/v1/logout')) {
        logoutCalled = true;
        await route.fulfill({ status: 204, headers: CORS_HEADERS, body: '' });
        return;
      }
      await route.fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_USER),
      });
    });

    await page.goto('/reset-password', { waitUntil: 'networkidle' });
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();

    await page.getByLabel('New password', { exact: true }).fill('newsecret123');
    await page.getByLabel('Confirm new password', { exact: true }).fill('different123');
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page.locator('main').getByRole('alert')).toContainText('Passwords do not match.');

    await page.getByLabel('Confirm new password', { exact: true }).fill('newsecret123');
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page).toHaveURL(/\/login\?reset=success$/);
    await expect(page.locator('main').getByRole('status')).toContainText(
      'Your password has been updated. Sign in with your new password.'
    );
    expect(updatedPassword).toBe('newsecret123');
    expect(logoutCalled).toBe(true);
  });

  test('renders cookie/third-party notice, opens /privacy, and persists dismissal across reload', async ({
    page,
  }) => {
    await stubCommonRoutes(page);
    await page.route(isSupabaseUrl, async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: 'application/json',
        body: JSON.stringify({}),
      });
    });

    await page.goto('/', { waitUntil: 'networkidle' });

    const notice = page.getByRole('complementary', { name: 'Cookie and third-party notice' });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('Cloudflare Turnstile');
    await expect(notice).toContainText('Sentry');

    await notice.getByRole('link', { name: 'Privacy Policy' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
    await expect(page.locator('main')).toContainText('Cloudflare Turnstile');
    await expect(page.locator('main')).toContainText('Sentry');
    await expect(page.locator('main')).toContainText('Authentication cookies');

    await notice.getByRole('button', { name: 'Got it' }).click();
    await expect(notice).toBeHidden();

    await page.reload({ waitUntil: 'networkidle' });
    await expect(notice).toBeHidden();
  });
});
