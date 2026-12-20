import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const SAMPLE_WORDS = [
  'alpha',
  'bravo',
  'charlie',
  'delta',
  'echo',
  'foxtrot',
  'golf',
  'hotel',
  'india',
  'juliet',
  'kilo',
  'lima',
  'mike',
  'november',
  'oscar',
  'papa',
  'quebec',
  'romeo',
  'sierra',
  'tango',
];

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

async function stubBaseRoutes(page: Page) {
  await page.route('**/api/typing-session', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        sessionId: '550e8400-e29b-41d4-a716-446655440000',
        wordList: Array.from({ length: 180 }, (_, i) => SAMPLE_WORDS[i % SAMPLE_WORDS.length]),
        duration: 30,
        language: 'en',
        serverStartTime: Date.now(),
      }),
    });
  });

  await page.route('**/api/active-users', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { activeUsers: 3 } }),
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

test.describe('Settings, SEO endpoints, and chat moderation flows', () => {
  test('persists /settings preferences across reloads and applies reduced motion', async ({
    page,
  }) => {
    await stubBaseRoutes(page);
    await page.route('**/api/chat**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, messages: [], count: 0 }),
      });
    });
    await page.route(isSupabaseUrl, async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: 'application/json',
        body: JSON.stringify({}),
      });
    });

    await page.goto('/settings', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

    const soundSwitch = page.getByRole('switch', { name: 'Toggle keystroke sound' });
    const motionSwitch = page.getByRole('switch', { name: 'Toggle reduced motion' });
    const blockButton = page.getByRole('button', { name: 'Block', exact: true });
    const largeButton = page.getByRole('button', { name: 'Large', exact: true });

    await soundSwitch.click();
    await blockButton.click();
    await largeButton.click();
    await motionSwitch.click();

    await expect(soundSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(blockButton).toHaveAttribute('aria-pressed', 'true');
    await expect(largeButton).toHaveAttribute('aria-pressed', 'true');
    await expect(motionSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');

    await page.reload({ waitUntil: 'networkidle' });

    await expect(page.getByRole('switch', { name: 'Toggle keystroke sound' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    await expect(page.getByRole('button', { name: 'Block', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByRole('button', { name: 'Large', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByRole('switch', { name: 'Toggle reduced motion' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');

    await page.getByRole('button', { name: 'Reset defaults', exact: true }).click();
    await expect(page.getByRole('switch', { name: 'Toggle keystroke sound' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    await expect(page.getByRole('switch', { name: 'Toggle reduced motion' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    await expect(page.locator('html')).not.toHaveAttribute('data-reduced-motion', 'true');
  });

  test('reports, mutes, persists muted authors across reload, and unmutes in live chat', async ({
    page,
    context,
    baseURL,
  }) => {
    await stubBaseRoutes(page);
    await seedMockAuthCookie(context, baseURL || 'http://127.0.0.1:3000');

    let reportedPayload: { messageId?: string; reason?: string } | null = null;

    await page.route(isSupabaseUrl, async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: CORS_HEADERS, body: '' });
        return;
      }
      const url = new URL(request.url());
      if (url.pathname.includes('/rest/v1/profiles')) {
        await route.fulfill({
          status: 200,
          headers: CORS_HEADERS,
          contentType: 'application/json',
          body: JSON.stringify({ username: 'e2e_tester' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_USER),
      });
    });

    await page.route('**/api/chat/report', async (route) => {
      reportedPayload = route.request().postDataJSON() as { messageId?: string; reason?: string };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { reported: true } }),
      });
    });

    await page.route('**/api/chat?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          count: 2,
          messages: [
            {
              id: '550e8400-e29b-41d4-a716-446655440010',
              user_id: '22222222-2222-4222-8222-222222222222',
              guest_id: null,
              username: 'spammer_bot',
              message: 'Buy cheap clicks now',
              is_guest: false,
              created_at: '2026-12-20T10:00:00.000Z',
            },
            {
              id: '550e8400-e29b-41d4-a716-446655440011',
              user_id: '33333333-3333-4333-8333-333333333333',
              guest_id: null,
              username: 'alice_fast',
              message: 'Good luck everyone!',
              is_guest: false,
              created_at: '2026-12-20T10:01:00.000Z',
            },
          ],
        }),
      });
    });

    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Open live chat/i }).click();

    const chat = page.getByRole('region', { name: 'Live chat' });
    await expect(chat).toBeVisible();
    await expect(chat).toContainText('Buy cheap clicks now');
    await expect(chat).toContainText('Good luck everyone!');

    await chat.getByRole('button', { name: 'Report message from spammer_bot', exact: true }).click();
    await expect(chat.getByRole('status')).toContainText('Message reported for review.');
    expect(reportedPayload).toEqual({
      messageId: '550e8400-e29b-41d4-a716-446655440010',
      reason: 'inappropriate',
    });

    await chat.getByRole('button', { name: 'Mute spammer_bot', exact: true }).click();
    await expect(chat).not.toContainText('Buy cheap clicks now');
    await expect(chat).toContainText('Good luck everyone!');
    await expect(chat.getByRole('button', { name: '1 muted', exact: true })).toBeVisible();

    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Open live chat/i }).click();

    const reloadedChat = page.getByRole('region', { name: 'Live chat' });
    await expect(reloadedChat).not.toContainText('Buy cheap clicks now');
    await expect(reloadedChat).toContainText('Good luck everyone!');

    await reloadedChat.getByRole('button', { name: '1 muted', exact: true }).click();
    await reloadedChat.getByRole('button', { name: 'Unmute spammer_bot', exact: true }).click();
    await expect(reloadedChat).toContainText('Buy cheap clicks now');
    await expect(reloadedChat.getByRole('button', { name: '1 muted', exact: true })).toBeHidden();
  });

  test('serves manifest, robots, sitemap, and redirects unauthenticated /account to /login', async ({
    page,
  }) => {
    const manifestResponse = await page.request.get('/manifest.webmanifest');
    expect(manifestResponse.status()).toBe(200);
    const manifestJson = (await manifestResponse.json()) as {
      short_name?: string;
      display?: string;
    };
    expect(manifestJson.short_name).toBe('WordRush');
    expect(manifestJson.display).toBe('standalone');

    const robotsResponse = await page.request.get('/robots.txt');
    expect(robotsResponse.status()).toBe(200);
    const robotsText = await robotsResponse.text();
    expect(robotsText).toContain('Disallow: /api/');
    expect(robotsText).toContain('Disallow: /account');
    expect(robotsText).toContain('Sitemap:');

    const sitemapResponse = await page.request.get('/sitemap.xml');
    expect(sitemapResponse.status()).toBe(200);
    const sitemapText = await sitemapResponse.text();
    expect(sitemapText).toContain('/leaderboard');
    expect(sitemapText).toContain('/multiplayer');
    expect(sitemapText).toContain('/privacy');
    expect(sitemapText).toContain('/settings');

    await page.goto('/account', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/login(\?returnTo=%2Faccount)?$/);
  });
});
