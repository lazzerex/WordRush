import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const MOCK_USER_ID = '11111111-1111-4111-8111-111111111111';
const OPPONENT_USER_ID = '22222222-2222-4222-8222-222222222222';
const FORFEIT_MATCH_ID = '550e8400-e29b-41d4-a716-446655440001';
const ACTIVE_MATCH_ID = '550e8400-e29b-41d4-a716-446655440002';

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
  id: MOCK_USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e@example.test',
  app_metadata: {},
  user_metadata: { username: 'e2e_tester' },
  created_at: '2026-01-01T00:00:00.000Z',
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

async function stubCommonAppRoutes(page: Page) {
  await page.route('**/api/active-users', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { activeUsers: 4 } }),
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
      body: JSON.stringify({
        user: { id: MOCK_USER_ID, email: 'e2e@example.test', username: 'e2e_tester' },
        profile: {
          id: MOCK_USER_ID,
          username: 'e2e_tester',
          coins: 200,
          is_admin: false,
          elo_rating: 1034,
        },
      }),
    });
  });

  await page.route('**/api/user/streak', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ streak: 2 }),
    });
  });
}

function buildMockLeaderboardEntries(count: number) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `entry-${idx + 1}`,
    user_id: `user-${idx + 1}`,
    username: `racer_${idx + 1}`,
    wpm: 145 - idx * 2,
    accuracy: 99,
    created_at: new Date(Date.UTC(2026, 11, 18, 12, idx, 0)).toISOString(),
    rank: idx + 1,
  }));
}

test.describe('Leaderboard pagination and mini-leaderboard regressions', () => {
  test('paginates /leaderboard in 10-row pages across Next and Previous controls', async ({
    page,
  }) => {
    const allEntries = buildMockLeaderboardEntries(15);

    await page.route(isSupabaseUrl, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '[]',
      });
    });

    await stubCommonAppRoutes(page);

    await page.route('**/api/leaderboard**', async (route) => {
      const url = new URL(route.request().url());
      const pageNum = Math.max(1, Number(url.searchParams.get('page') || '1'));
      const pageSize = Math.max(1, Number(url.searchParams.get('pageSize') || '10'));
      const start = (pageNum - 1) * pageSize;
      const entries = allEntries.slice(start, start + pageSize);

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            entries,
            total: allEntries.length,
            page: pageNum,
            pageSize,
            totalPages: Math.ceil(allEntries.length / pageSize),
            source: 'cache',
          },
        }),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/leaderboard', { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: 'Refresh' }).click();

    const rows = page.locator('[role="rowgroup"][aria-label="Leaderboard rows"] [role="row"]');
    await expect(rows).toHaveCount(10);
    await expect(page.getByText('Showing 1–10 of 15')).toBeVisible();
    await expect(page.getByText('Page 1 of 2', { exact: true })).toBeVisible();
    await expect(page.getByText('racer_1', { exact: true })).toBeVisible();
    await expect(page.getByText('racer_10', { exact: true })).toBeVisible();
    await expect(page.getByText('racer_11', { exact: true })).toHaveCount(0);

    const nextButton = page.getByRole('button', { name: 'Next' });
    const prevButton = page.getByRole('button', { name: 'Previous' });
    await expect(prevButton).toBeDisabled();
    await expect(nextButton).toBeEnabled();

    await nextButton.click();

    await expect(rows).toHaveCount(5);
    await expect(page.getByText('Showing 11–15 of 15')).toBeVisible();
    await expect(page.getByText('Page 2 of 2', { exact: true })).toBeVisible();
    await expect(page.getByText('racer_11', { exact: true })).toBeVisible();
    await expect(page.getByText('racer_15', { exact: true })).toBeVisible();
    await expect(page.getByText('racer_1', { exact: true })).toHaveCount(0);
    await expect(nextButton).toBeDisabled();
    await expect(prevButton).toBeEnabled();

    await prevButton.click();

    await expect(rows).toHaveCount(10);
    await expect(page.getByText('Page 1 of 2', { exact: true })).toBeVisible();
    await expect(page.getByText('racer_1', { exact: true })).toBeVisible();

    const allRunsButton = page.getByRole('button', { name: 'All runs', exact: true });
    const bestPerPlayerButton = page.getByRole('button', { name: 'Best per player', exact: true });
    await expect(bestPerPlayerButton).toHaveAttribute('aria-pressed', 'true');
    await allRunsButton.click();
    await expect(allRunsButton).toHaveAttribute('aria-pressed', 'true');
    await expect(bestPerPlayerButton).toHaveAttribute('aria-pressed', 'false');
  });

  test('pins an outside-top-10 run in a separate mini-leaderboard footer row after completing a test', async ({
    page,
    context,
    baseURL,
  }) => {
    const resolvedBaseUrl = baseURL || 'http://127.0.0.1:3100';
    const topTenEntries = buildMockLeaderboardEntries(10);
    const submittedResultId = 'result-outside-top-10';
    const submittedCreatedAt = '2026-12-19T00:00:00.000Z';

    await seedMockAuthCookie(context, resolvedBaseUrl);

    const allowedOrigin = new URL(resolvedBaseUrl).origin;
    const makeCorsHeaders = (requestedHeaders?: string) => ({
      'access-control-allow-origin': allowedOrigin,
      'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, HEAD, OPTIONS',
      'access-control-allow-headers':
        requestedHeaders ||
        'apikey, authorization, content-type, accept, prefer, x-client-info, x-supabase-api-version',
      'access-control-expose-headers': 'content-range',
    });

    await page.route(isSupabaseUrl, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const corsHeaders = makeCorsHeaders(request.headers()['access-control-request-headers']);

      if (request.method() === 'OPTIONS') {
        await route.fulfill({
          status: 204,
          headers: corsHeaders,
        });
        return;
      }

      if (url.pathname === '/auth/v1/user') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: corsHeaders,
          body: JSON.stringify(MOCK_USER),
        });
        return;
      }

      if (url.pathname === '/rest/v1/typing_results') {
        if (request.method() === 'HEAD') {
          const isBetterQuery = url.searchParams.has('or');
          await route.fulfill({
            status: 200,
            headers: {
              ...corsHeaders,
              'content-range': isBetterQuery ? '*/11' : '*/20',
            },
          });
          return;
        }

        if (url.searchParams.get('id') === `eq.${submittedResultId}`) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            headers: corsHeaders,
            body: JSON.stringify({
              wpm: 48,
              accuracy: 96,
              created_at: submittedCreatedAt,
            }),
          });
          return;
        }
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: corsHeaders,
        body: '[]',
      });
    });

    await stubCommonAppRoutes(page);

    await page.route('**/api/typing-session', async (route) => {
      const reqBody = route.request().postDataJSON() as { duration?: number } | null;
      const duration = reqBody?.duration ?? 30;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          sessionId: '550e8400-e29b-41d4-a716-446655440099',
          wordList: Array.from({ length: 180 }, (_, i) => SAMPLE_WORDS[i % SAMPLE_WORDS.length]),
          duration,
          language: 'en',
          serverStartTime: Date.now(),
        }),
      });
    });

    await page.route('**/api/submit-result', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            id: submittedResultId,
            user_id: MOCK_USER_ID,
            wpm: 48,
            accuracy: 96,
            created_at: submittedCreatedAt,
            coinsEarned: 25,
            totalCoins: 225,
          },
        }),
      });
    });

    await page.route('**/api/leaderboard**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            entries: topTenEntries,
            total: 20,
            page: 1,
            pageSize: 10,
            totalPages: 2,
            source: 'cache',
          },
        }),
      });
    });

    await page.clock.install();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: '15s duration' }).click();
    await expect(page.getByText('alpha').first()).toBeVisible();

    const typingInput = page.locator('input[type="text"], input:not([type])').first();
    await page.locator('main').click({ position: { x: 240, y: 280 } });
    await typingInput.focus();
    await page.keyboard.type('alpha bravo ', { delay: 10 });

    await page.clock.runFor(16_000);
    await page.clock.resume();

    await expect(page.getByRole('heading', { name: 'Test Complete' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { name: 'Top 10 for 15s' })).toBeVisible();
    await expect(page.getByText('racer_1', { exact: true })).toBeVisible();
    await expect(page.getByText('racer_10', { exact: true })).toBeVisible();

    await expect(page.getByText('Your latest run')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('#12', { exact: true })).toBeVisible();
    await expect(page.getByText('48 WPM', { exact: true }).first()).toBeVisible();
  });
});

test.describe('Multiplayer forfeit and opponent board regressions', () => {
  test('surfaces reload forfeit notice, keeps early-finish opponent board untyped words neutral, and sends abandon on leave', async ({
    page,
    context,
    baseURL,
  }) => {
    const resolvedBaseUrl = baseURL || 'http://127.0.0.1:3100';
    const matchWords = Array.from({ length: 40 }, (_, i) => `${SAMPLE_WORDS[i % 20]}${i + 1}`);
    let abandonCalled = false;

    await seedMockAuthCookie(context, resolvedBaseUrl);

    await page.addInitScript(
      ({ matchId, userId }) => {
        window.localStorage.setItem(
          'wordrush:active_multiplayer_match',
          JSON.stringify({
            matchId,
            userId,
            eloBefore: 1050,
            savedAt: Date.now(),
          })
        );
      },
      { matchId: FORFEIT_MATCH_ID, userId: MOCK_USER_ID }
    );

    await page.route(isSupabaseUrl, async (route) => {
      const request = route.request();
      const url = new URL(request.url());

      if (url.pathname === '/auth/v1/user') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(MOCK_USER),
        });
        return;
      }

      if (url.pathname === '/rest/v1/profiles') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            elo_rating: 1034,
            wins: 3,
            losses: 2,
            draws: 0,
            matches_played: 5,
          }),
        });
        return;
      }

      if (url.pathname === '/rest/v1/public_profiles') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            { id: MOCK_USER_ID, username: 'e2e_tester' },
            { id: OPPONENT_USER_ID, username: 'rival_bot' },
          ]),
        });
        return;
      }

      if (url.pathname === '/rest/v1/multiplayer_matches') {
        const idFilter = url.searchParams.get('id');
        if (idFilter === `eq.${FORFEIT_MATCH_ID}`) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              id: FORFEIT_MATCH_ID,
              duration: 30,
              state: 'completed',
              word_sequence: matchWords,
              created_at: '2026-12-19T00:00:00.000Z',
              started_at: '2026-12-19T00:00:05.000Z',
              completed_at: '2026-12-19T00:00:18.000Z',
              countdown_started_at: '2026-12-19T00:00:02.000Z',
            }),
          });
          return;
        }
        if (idFilter === `eq.${ACTIVE_MATCH_ID}`) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              id: ACTIVE_MATCH_ID,
              duration: 30,
              state: 'in-progress',
              word_sequence: matchWords,
              created_at: new Date().toISOString(),
              started_at: new Date().toISOString(),
              completed_at: null,
              countdown_started_at: null,
            }),
          });
          return;
        }
      }

      if (url.pathname === '/rest/v1/multiplayer_match_players') {
        const matchFilter = url.searchParams.get('match_id');
        if (matchFilter === `eq.${FORFEIT_MATCH_ID}`) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify([
              {
                id: 'mp-forfeit-1',
                match_id: FORFEIT_MATCH_ID,
                user_id: MOCK_USER_ID,
                is_host: true,
                wpm: 42,
                accuracy: 95,
                progress: 0.2,
                is_ready: false,
                is_finished: true,
                result: 'loss',
                created_at: '2026-12-19T00:00:00.000Z',
                updated_at: '2026-12-19T00:00:18.000Z',
              },
              {
                id: 'mp-forfeit-2',
                match_id: FORFEIT_MATCH_ID,
                user_id: OPPONENT_USER_ID,
                is_host: false,
                wpm: 70,
                accuracy: 98,
                progress: 0.5,
                is_ready: false,
                is_finished: true,
                result: 'win',
                created_at: '2026-12-19T00:00:00.000Z',
                updated_at: '2026-12-19T00:00:18.000Z',
              },
            ]),
          });
          return;
        }

        if (matchFilter === `eq.${ACTIVE_MATCH_ID}`) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify([
              {
                id: 'mp-active-1',
                match_id: ACTIVE_MATCH_ID,
                user_id: MOCK_USER_ID,
                is_host: true,
                wpm: 60,
                accuracy: 100,
                progress: 0.1,
                is_ready: true,
                is_finished: false,
                result: null,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
              {
                id: 'mp-active-2',
                match_id: ACTIVE_MATCH_ID,
                user_id: OPPONENT_USER_ID,
                is_host: false,
                wpm: 20,
                accuracy: 95,
                progress: 0.05,
                is_ready: false,
                is_finished: true,
                result: null,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
            ]),
          });
          return;
        }

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '[]',
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '[]',
      });
    });

    await stubCommonAppRoutes(page);

    await page.route('**/api/multiplayer/queue', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'matched',
          matchId: ACTIVE_MATCH_ID,
          duration: 30,
          wordSequence: matchWords,
        }),
      });
    });

    await page.route(`**/api/multiplayer/matches/${ACTIVE_MATCH_ID}/progress`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'alive' }),
      });
    });

    await page.route(`**/api/multiplayer/matches/${ACTIVE_MATCH_ID}/abandon`, async (route) => {
      abandonCalled = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'forfeited',
          results: [
            { player_id: MOCK_USER_ID, result: 'loss', elo_change: -16 },
            { player_id: OPPONENT_USER_ID, result: 'win', elo_change: 16 },
          ],
        }),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/multiplayer', { waitUntil: 'networkidle' });

    const notice = page.getByText('You forfeited your previous match (-16 ELO)');
    await expect(notice).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Dismiss forfeit notice' }).click();
    await expect(notice).toHaveCount(0);

    await page.getByRole('button', { name: 'Find Match', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ranked Match' })).toBeVisible({
      timeout: 10_000,
    });

    const opponentCard = page.getByRole('heading', { name: 'Opponent Progress' }).locator('..');
    await expect(opponentCard.locator('span')).toHaveCount(40);
    await expect(opponentCard.locator('span.bg-green-500\\/20')).toHaveCount(2);
    await expect(opponentCard.locator('span.text-zinc-300')).toHaveCount(38);

    await page.getByRole('button', { name: 'Leave Match' }).click();
    await expect.poll(() => abandonCalled).toBe(true);
    await expect(page.getByRole('button', { name: 'Find Match', exact: true })).toBeVisible();
  });
});
