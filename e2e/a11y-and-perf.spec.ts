import AxeBuilder from '@axe-core/playwright';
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
  'quebec',
  'romeo',
  'sierra',
  'tango',
];

async function stubBackendRoutes(page: Page) {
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

  await page.route('**/api/chat**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, messages: [], count: 0 }),
    });
  });

  await page.route('**/api/leaderboard**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          entries: [
            {
              id: 'entry-1',
              user_id: 'user-1',
              username: 'alice',
              wpm: 112,
              accuracy: 98,
              created_at: '2026-12-12T10:00:00.000Z',
              rank: 1,
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
          totalPages: 1,
          source: 'cache',
        },
      }),
    });
  });

  await page.route('**/api/submit-result', async (route) => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Unauthorized' }),
    });
  });
}

test.describe('Accessibility and layout regression suite', () => {
  const routes = [
    '/',
    '/leaderboard',
    '/multiplayer',
    '/login',
    '/forgot-password',
    '/privacy',
    '/settings',
  ];
  const viewports = [
    { name: 'mobile-375', width: 375, height: 812 },
    { name: 'desktop-1280', width: 1280, height: 800 },
  ];

  for (const routePath of routes) {
    test(`meets WCAG 2.1 AA, zero pageerror/hydration/CSP issues, and zero horizontal overflow on ${routePath}`, async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      const hydrationWarnings: string[] = [];
      const cspConsoleErrors: string[] = [];

      await page.addInitScript(() => {
        const violations: Array<{ directive: string; blockedURI: string }> = [];
        (window as unknown as Record<string, unknown>).__cspViolations = violations;
        document.addEventListener('securitypolicyviolation', (event) => {
          violations.push({
            directive: event.effectiveDirective,
            blockedURI: event.blockedURI,
          });
        });
      });

      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        const text = msg.text();
        if (/hydration|did not match|server html/i.test(text)) {
          hydrationWarnings.push(text);
        }
        if (
          msg.type() === 'error' &&
          /content security policy|refused to execute|refused to load/i.test(text)
        ) {
          cspConsoleErrors.push(text);
        }
      });

      await stubBackendRoutes(page);

      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const response = await page.goto(routePath, { waitUntil: 'networkidle' });

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(overflow, `Horizontal overflow on ${routePath} at ${vp.name}`).toBeLessThanOrEqual(0);

        const cspViolations = await page.evaluate(
          () =>
            (window as unknown as Record<string, Array<{ directive: string; blockedURI: string }>>)
              .__cspViolations ?? []
        );
        expect(
          cspViolations,
          `CSP violations on ${routePath} at ${vp.name}: ${JSON.stringify(cspViolations)}`
        ).toEqual([]);

        if (vp.name === 'desktop-1280') {
          const cspHeader = response?.headers()['content-security-policy'] ?? '';
          const headerNonce = cspHeader.match(/'nonce-([^']+)'/)?.[1];
          expect(headerNonce, `Missing CSP nonce header on ${routePath}`).toBeTruthy();

          const html = (await response?.text()) ?? '';
          const ssrScripts = html.match(/<script\b[^>]*>/gi) ?? [];
          expect(ssrScripts.length, `Expected SSR scripts on ${routePath}`).toBeGreaterThan(0);
          expect(
            ssrScripts.every((tag) => tag.includes(`nonce="${headerNonce}"`)),
            `Missing matching nonce attribute on SSR script tag for ${routePath}`
          ).toBe(true);

          const axeResults = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
            .analyze();
          const blockingViolations = axeResults.violations.filter(
            (v) => v.impact === 'serious' || v.impact === 'critical'
          );
          expect(
            blockingViolations,
            `Axe violations on ${routePath}: ${JSON.stringify(blockingViolations.map((v) => v.id))}`
          ).toEqual([]);
        }
      }

      if (routePath === '/') {
        await page.setViewportSize({ width: 375, height: 812 });
        const chatToggle = page.getByRole('button', { name: /open live chat/i });
        if (await chatToggle.isVisible()) {
          await chatToggle.click();
          const openChatOverflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth
          );
          expect(openChatOverflow, 'Horizontal overflow with open ChatBox at 375px').toBeLessThanOrEqual(0);
        }
      }

      expect(pageErrors).toEqual([]);
      expect(hydrationWarnings).toEqual([]);
      expect(cspConsoleErrors).toEqual([]);
    });
  }
});

test.describe('Typing performance and Web Vitals budgets', () => {
  test('enforces LCP, CLS, and 4x CPU throttled keystroke frame latency budgets on /', async ({
    page,
    context,
  }) => {
    await stubBackendRoutes(page);

    await page.addInitScript(() => {
      const state = { lcp: 0, cls: 0 };
      (window as unknown as Record<string, unknown>).__perfState = state;

      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) {
          state.lcp = last.startTime;
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });

      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<{ value?: number; hadRecentInput?: boolean }>) {
          if (!entry.hadRecentInput && typeof entry.value === 'number') {
            state.cls += entry.value;
          }
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const wordsContainer = page.locator('input[type="text"], input:not([type])').first();
    await page.locator('main').click({ position: { x: 200, y: 260 } });
    await wordsContainer.focus();
    await page.keyboard.type('a');
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));

    await page.evaluate(() => {
      const latencies: number[] = [];
      (window as unknown as Record<string, unknown>).__keyLatencies = latencies;
      window.addEventListener(
        'keydown',
        () => {
          const startedAt = performance.now();
          requestAnimationFrame(() => {
            latencies.push(performance.now() - startedAt);
          });
        },
        true
      );
    });

    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    const sampleText = 'lpha bravo charlie delta echo ';
    await page.keyboard.type(sampleText, { delay: 30 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));

    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

    const keystrokeLatencies = await page.evaluate(
      () => (window as unknown as Record<string, number[]>).__keyLatencies ?? []
    );
    expect(keystrokeLatencies.length).toBeGreaterThanOrEqual(25);

    keystrokeLatencies.sort((a, b) => a - b);
    const p95Index = Math.max(0, Math.ceil(keystrokeLatencies.length * 0.95) - 1);
    const p95Latency = keystrokeLatencies[p95Index] ?? 0;

    const metrics = await page.evaluate(
      () => (window as unknown as Record<string, { lcp: number; cls: number }>).__perfState
    );

    expect(metrics?.lcp ?? 0).toBeLessThanOrEqual(2500);
    expect(metrics?.cls ?? 0).toBeLessThanOrEqual(0.1);
    expect(p95Latency).toBeLessThanOrEqual(150);
  });

  test('keeps /multiplayer layout shift below 0.05 on desktop', async ({ page }) => {
    await stubBackendRoutes(page);
    await page.addInitScript(() => {
      const state = { cls: 0 };
      (window as unknown as Record<string, unknown>).__mpCls = state;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<{ value?: number; hadRecentInput?: boolean }>) {
          if (!entry.hadRecentInput && typeof entry.value === 'number') {
            state.cls += entry.value;
          }
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/multiplayer', { waitUntil: 'networkidle' });
    const cls = await page.evaluate(
      () => ((window as unknown as Record<string, { cls: number }>).__mpCls?.cls ?? 0)
    );
    expect(cls).toBeLessThanOrEqual(0.05);
  });
});
