import { expect, test, type Page } from '@playwright/test';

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
];

async function stubTypingRoutes(page: Page) {
  await page.route(
    (url) => url.hostname.endsWith('.supabase.co') || url.host === '127.0.0.1:54321',
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: null, error: null }),
      });
    }
  );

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

  await page.route('**/api/word-pool**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ words: SAMPLE_WORDS }),
    });
  });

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
}

test.describe('Test mode customization flows', () => {
  test('switches to words mode, toggles code and punctuation, and persists across reload', async ({
    page,
  }) => {
    await stubTypingRoutes(page);
    await page.goto('/', { waitUntil: 'networkidle' });

    const toolbar = page.getByRole('toolbar', { name: 'Test customization' });
    await expect(toolbar).toBeVisible();
    await expect(toolbar.getByText('Practice', { exact: true })).toBeHidden();

    await toolbar.getByRole('button', { name: 'Words', exact: true }).click();
    await expect(toolbar.getByText('Practice', { exact: true })).toBeVisible();
    await expect(page.locator('main')).toContainText('words completed');
    await expect(page.locator('main')).toContainText('/ 25');

    await toolbar.getByRole('button', { name: '10 words', exact: true }).click();
    await expect(page.locator('main')).toContainText('/ 10');

    await toolbar.getByRole('button', { name: 'Code', exact: true }).click();
    await toolbar.getByRole('button', { name: 'Punctuation', exact: true }).click();

    await expect(toolbar.getByRole('button', { name: 'Words', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(toolbar.getByRole('button', { name: '10 words', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(toolbar.getByRole('button', { name: 'Code', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(toolbar.getByRole('button', { name: 'Punctuation', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await page.reload({ waitUntil: 'networkidle' });
    const reloadedToolbar = page.getByRole('toolbar', { name: 'Test customization' });
    await expect(reloadedToolbar.getByRole('button', { name: 'Words', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(
      reloadedToolbar.getByRole('button', { name: '10 words', exact: true })
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(reloadedToolbar.getByRole('button', { name: 'Code', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(
      reloadedToolbar.getByRole('button', { name: 'Punctuation', exact: true })
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('completes a custom text practice run without submitting to ranked leaderboard', async ({
    page,
  }) => {
    await stubTypingRoutes(page);

    let submitResultCalled = false;
    await page.route('**/api/submit-result', async (route) => {
      submitResultCalled = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
    });

    await page.goto('/', { waitUntil: 'networkidle' });

    const toolbar = page.getByRole('toolbar', { name: 'Test customization' });
    await toolbar.getByRole('button', { name: 'Custom', exact: true }).click();

    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Use custom text' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Enter at least one word');

    await dialog.getByLabel('Practice text', { exact: true }).fill('alpha beta gamma');
    await dialog.getByRole('button', { name: 'Use custom text' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('main')).toContainText('/ 3');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.keyboard.type('alpha beta gamma', { delay: 15 });

    await expect(page.getByRole('heading', { level: 2, name: 'Practice Complete' })).toBeVisible();
    await expect(page.locator('main').getByRole('status')).toContainText(
      'Practice mode: custom settings are not ranked on the leaderboard.'
    );
    const tryAgainButton = page.getByRole('button', { name: 'Try Again' });
    await expect(tryAgainButton).toBeVisible();
    const box = await tryAgainButton.boundingBox();
    expect(box ? box.y + box.height : 9999).toBeLessThanOrEqual(900);
    expect(submitResultCalled).toBe(false);
  });
});
