# WordRush

<p align="center">
   <img width="255" height="255" alt="wordrush" src="https://github.com/user-attachments/assets/880b8bf3-0c84-44a4-8b87-84850fd6c236" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js%2016-black?style=flat&logo=next.js&logoColor=white"/>
  <img src="https://img.shields.io/badge/Node.js%2022-339933?style=flat&logo=nodedotjs&logoColor=white"/>
  <img src="https://img.shields.io/badge/React%2019-61DAFB?style=flat&logo=react&logoColor=black"/>
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white"/>
  <img src="https://img.shields.io/badge/Tailwind%20CSS%204-38B2AC?style=flat&logo=tailwind-css&logoColor=white"/>
  <img src="https://img.shields.io/badge/Supabase-3ECF8E?style=flat&logo=supabase&logoColor=white"/>
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat&logo=postgresql&logoColor=white"/>
  <img src="https://img.shields.io/badge/Redis-DC382D?style=flat&logo=redis&logoColor=white"/>
  <img src="https://img.shields.io/badge/Upstash-00E9A3?style=flat&logo=upstash&logoColor=black"/>
  <img src="https://img.shields.io/badge/Cloudflare%20Turnstile-F38020?style=flat&logo=cloudflare&logoColor=white"/>
  <img src="https://img.shields.io/badge/Vercel-000000?style=flat&logo=vercel&logoColor=white"/>
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=flat&logo=vitest&logoColor=white"/>
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=flat&logo=playwright&logoColor=white"/>
  <img src="https://img.shields.io/badge/Biome-60A5FA?style=flat&logo=biome&logoColor=white"/>
  <img src="https://img.shields.io/badge/Sentry-362D59?style=flat&logo=sentry&logoColor=white"/>
  <img src="https://img.shields.io/badge/Husky-42B983?style=flat&logo=husky&logoColor=white"/>
  <img src="https://img.shields.io/badge/Docker-2496ED?style=flat&logo=docker&logoColor=white"/>
  <img src="https://img.shields.io/badge/Nginx-009639?style=flat&logo=nginx&logoColor=white"/>
  <img src="https://img.shields.io/badge/Swagger%20%2F%20OpenAPI-85EA2D?style=flat&logo=swagger&logoColor=black"/>
   
</p>
<p align="center">
  <img src="https://img.shields.io/github/stars/lazzerex/WordRush?style=flat&logo=github"/>
  <img src="https://img.shields.io/github/forks/lazzerex/WordRush?style=flat&logo=github"/>
  <img src="https://img.shields.io/github/contributors/lazzerex/WordRush?style=flat"/>
  <img src="https://img.shields.io/github/issues-pr-raw/lazzerex/WordRush?label=pull%20requests&style=flat&color=yellow"/>
  <img src="https://img.shields.io/github/issues/lazzerex/WordRush?label=issues&style=flat&color=red"/>
  <img src="https://img.shields.io/github/actions/workflow/status/lazzerex/WordRush/ci.yml?branch=main&label=CI&style=flat&logo=githubactions&logoColor=white"/>
  <img src="https://img.shields.io/badge/Live%20Demo-online-brightgreen?style=flat&logo=vercel"/>
  <img src="https://img.shields.io/badge/Real--time-enabled-blue?style=flat&logo=supabase"/>
  <img src="https://img.shields.io/github/license/lazzerex/WordRush?style=flat&color=blue"/>
</p>

<p align="center">
  <strong>Typing speed workbench with real-time leaderboards, ranked 1v1 duels, live chat, and server-side score verification.</strong>
</p>

**Live Demo:** [wordrush-io.vercel.app](https://wordrush-io.vercel.app/)

<img width="1703" height="911" alt="image" src="https://github.com/user-attachments/assets/26f767f7-4713-4432-a121-5196cc1f0998" />


## Features

### Core Typing Experience
- **Direct Workbench Entry** - Drops straight into the typing test on `/` with a quick link to 1v1 multiplayer
- **Multiple Durations** - 15s, 30s, 60s, and 120s tests
- **Real-time Stats & Progression Chart** - Live WPM, accuracy, and per-second WPM progression built from recorded keystrokes
- **Guest Mode Without Noise** - Unauthenticated runs display local stats and a sign-in prompt without triggering `401` API errors
- **Multi-language Word Pools** - English (`en`) and Vietnamese Beta (`vi`) with 5-minute server-side LRU pool caching

### Competitive Features
- **Global Leaderboard** - Per-duration rankings served from non-PII `public_profiles` with cache-first reads
- **Live Updates** - Supabase Realtime updates on `/leaderboard` (page 1 auto-refreshes; other pages refresh manually)
- **Ranked 1v1 Multiplayer** - Simultaneous head-to-head 30s matches with ELO matchmaking, 3-second countdown, and server-authoritative scoring/forfeit settlement
- **Account Dashboard & Heatmap** - Historical stats, activity heatmap, and daily streak tracking
- **Results + Mini Leaderboard** - Post-test split view with a live top-7 preview and link to `/leaderboard`

### Gamification & Customization
- **WRCoins** - Earned from verified runs (`coins ≈ round(wpm * duration / 7)`)
- **Theme Shop & Customization** - 7 seeded themes (Default Dark, Midnight Blue, Sunset Orange, Forest Green, Light Mode, Cyberpunk, and more) with atomic server-side purchases (`POST /api/shop/purchase`) and ownership-checked activation (`POST /api/customize/theme`)
- **Active Players Counter** - Redis-backed online presence count with per-IP guest caps

### Live Chat
- **Real-time Messaging** - Supabase Realtime `postgres_changes` + presence on a shared browser client
- **Guest & Authenticated Expiry** - Guest messages expire after 1 hour; signed-in user messages expire after 24 hours (enforced at query time and cleaned by scheduled cron)
- **Abuse Controls** - Profanity/spam validation, server-derived authenticated usernames, 5 messages/min rate limit, and optional Cloudflare Turnstile verification for guests

### Admin & API Docs
- **Admin Dashboard (`/admin`)** - SQL-aggregated metrics, user role/coin management, suspicious result removal with Redis cache invalidation, and redacted audit logs
- **OpenAPI Spec (`/api-docs`, `/api/admin/openapi`)** - Admin-gated Swagger UI and OpenAPI 3.0 JSON

### Security & Stability
- **Bot Protection (Cloudflare Turnstile)** - Zero-dependency Turnstile widget (`src/components/TurnstileWidget.tsx`) and server `siteverify` verifier (`src/lib/turnstile.ts`) wired into guest `POST /api/chat` and `/login` + `/register` via Supabase Auth `captchaToken` (gracefully disabled when env vars are unset)
- **Server-Issued Typing Sessions** - `POST /api/typing-session` issues `sessionId`, `wordList`, and `serverStartTime`; `POST /api/submit-result` anchors timing bounds to `serverStartTime` and enforces SHA-256 idempotency fingerprinting (`409` on mismatch)
- **Server-Authoritative Multiplayer** - Match transitions, progress scoring, finalization, and TOCTOU-safe forfeit settlement run through validated API routes and Postgres RPCs (`enqueue_ranked_match`, `finalize_ranked_match`, `forfeit_ranked_match`)
- **Hardened RLS & Grants** - `public.profiles` `SELECT` restricted to `auth.uid() = id`, cross-user reads routed through `public.public_profiles`, direct PostgREST writes revoked on `chat_messages`, `multiplayer_queue`, and ranked profile columns
- **Transport & Request Hardening** - Production `Strict-Transport-Security` (HSTS), per-request CSP nonces with conditional Turnstile allowlist, `verifyOrigin` CSRF checks on cookie-authenticated mutations, and Upstash Redis sliding-window rate limits with in-memory LRU fallback and verified edge IP headers
- **Auth Hydration & Console Hygiene** - Stale-while-revalidate `Navigation` avoids skeleton flicker on tab focus/token refresh, `/multiplayer` clears ranked state immediately on sign-out, Realtime uses a shared browser client with `removeChannel()`, and browser production logs default to `warn`

## Tech Stack

| Category | Technology |
|----------|------------|
| **Frontend** | Next.js 16.5.x (App Router, Turbopack), React 19, TypeScript (`strict` + `noUncheckedIndexedAccess`) |
| **Styling** | Tailwind CSS 4.x, self-hosted `Inter` and `Roboto Mono` (`next/font/local`) |
| **Database** | Supabase (PostgreSQL + versioned SQL migrations in `supabase/migrations/`) |
| **Authentication** | Supabase Auth (Email/Password, Google OAuth, Turnstile `captchaToken`) |
| **Bot Protection** | Cloudflare Turnstile (zero-dependency widget, server `siteverify`, conditional CSP allowlist) |
| **Real-time** | Supabase Realtime (PostgreSQL `postgres_changes` + Presence) |
| **Caching & Rate Limits** | Upstash Redis (sorted sets, hashes, typing sessions, idempotency, sliding-window rate limits) + `lru-cache` fallback |
| **Charts & Icons** | Recharts, Lucide React |
| **Testing** | Vitest + V8 tiered coverage thresholds & Playwright Chromium + `@axe-core/playwright` |
| **Formatting & Linting** | Biome (`format:check`), ESLint 9 flat config (`--max-warnings 0`, `eslint-config-next`) |
| **Error Tracking** | Sentry (`@sentry/nextjs` v11) |
| **Deployment** | Vercel (or Docker Compose with Nginx) |

### Architecture Notes

- **Live Leaderboard Transport**: Supabase Realtime delivers live inserts; Redis handles caching, rate limits, sessions, idempotency, streaks, and active users.
- **Cache Recovery**: Leaderboard cache reads validate integrity and fall back to PostgreSQL on misses. If Redis keys are edited manually, delete the duration sorted-set key (for example `leaderboard:30`) to trigger repopulation.
- **Database Schema**: Tracked in `supabase/migrations/` (5 migrations covering baseline schema, security hardening, server-side shop purchase, server-authoritative multiplayer, and profiles/chat/queue RLS hardening) plus `supabase/seed.sql`.

**Detailed Documentation:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/REDIS.md`](docs/REDIS.md), and [`docs/ELO_SYSTEM.md`](docs/ELO_SYSTEM.md).

### Code Quality & CI

- **Vitest Suite (`36` files / `195` tests)** - Covers anti-cheat/session validation, multiplayer route guards, Turnstile verification, chat/shop/admin/leaderboard/active-users routes, middleware CSP/auth redirects, navigation/ranked-stats auth state reducers, WCAG contrast tokens, SSR accessibility, and OpenAPI schema integrity, with tiered V8 coverage thresholds (`npm run test:coverage`)
- **Playwright Suite (`npm run test:e2e`)** - Chromium specs enforcing `@axe-core/playwright` WCAG 2.1 AA, zero horizontal overflow (`375px` and `1280px`), zero hydration/runtime errors, and CDP 4x CPU typing latency + LCP/CLS budgets
- **Formatting & Linting** - Biome (`npm run format:check`) and ESLint 9 flat config scoped to `src`, `e2e`, and root configs with `--max-warnings 0`, `no-floating-promises`, and `no-misused-promises` (`npm run lint`)
- **Type Safety** - `npm run typecheck` runs `next typegen && tsc --noEmit`
- **Pre-push & CI Gates** - Husky runs format check, lint, typecheck, and tests before push; GitHub Actions (SHA-pinned actions, `permissions: contents: read`) runs format check, lint, typecheck, tests, build, and `npm audit --audit-level=critical` on pushes and PRs to `main`

### Error Tracking (Sentry)

- `src/instrumentation.ts` initializes Sentry on Node.js and edge runtimes; `src/instrumentation-client.ts` initializes it in the browser.
- `src/app/error.tsx` and `src/app/global-error.tsx` catch unhandled render errors and report via `Sentry.captureException`.
- `src/middleware.ts` parses the Sentry ingest origin from `NEXT_PUBLIC_SENTRY_DSN` and allowlists it in CSP `connect-src`.
- Build-time source map upload uses `SENTRY_ORG`, `SENTRY_PROJECT`, and `SENTRY_AUTH_TOKEN` in `next.config.ts`.
- Optional: leave Sentry env vars unset to run with Sentry disabled; builds still succeed without source map upload credentials.

## Quick Start

### Prerequisites
- **Node.js 22+** - [nodejs.org](https://nodejs.org/)
- **Supabase Account** - [supabase.com](https://supabase.com/)
- **Upstash Redis Account** (optional) - [upstash.com](https://upstash.com/)
- **Cloudflare Turnstile Widget** (optional) - [dash.cloudflare.com](https://dash.cloudflare.com/)

### Installation

1. **Clone and install:**
   ```bash
   git clone https://github.com/lazzerex/WordRush.git
   cd WordRush
   npm ci
   ```

2. **Set up Supabase:**
   - Create a project at [supabase.com/dashboard](https://supabase.com/dashboard)
   - Copy URL, anon key, and service role key from **Project Settings -> API**
   - Enable Email authentication in **Authentication -> Providers -> Email**
   - Apply the SQL migrations in `supabase/migrations/` in chronological order, then `supabase/seed.sql`

3. **Configure environment variables:**
   ```bash
   cp .env.example .env.local
   ```

   Edit `.env.local`:
   ```env
   # Required
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   NEXT_PUBLIC_SITE_URL=http://localhost:3000

   # Optional: Redis caching, distributed rate limiting, streaks, active users
   UPSTASH_REDIS_REST_URL=https://your-redis.upstash.io
   UPSTASH_REDIS_REST_TOKEN=your-redis-token

   # Optional: Chat cleanup cron (/api/chat/cleanup)
   CRON_SECRET=your-cron-secret

   # Optional: Cloudflare Turnstile bot protection (/login, /register, guest /api/chat)
   NEXT_PUBLIC_TURNSTILE_SITE_KEY=your-turnstile-site-key
   TURNSTILE_SECRET_KEY=your-turnstile-secret-key

   # Optional: Sentry error tracking, source map upload & logging
   NEXT_PUBLIC_SENTRY_DSN=your-sentry-dsn
   SENTRY_ORG=your-sentry-org-slug
   SENTRY_PROJECT=your-sentry-project-slug
   SENTRY_AUTH_TOKEN=your-sentry-auth-token
   LOG_LEVEL=info
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

### Optional: Redis Setup

1. Create a Redis database at [console.upstash.com](https://console.upstash.com)
2. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in `.env.local`
3. Restart the dev server

**Without Redis:**
- Leaderboard falls back to direct PostgreSQL queries
- Rate limiting, typing sessions, and submit idempotency fall back to per-instance in-memory LRU caches
- Cross-instance active user counts and daily streaks are unavailable

### Optional: Cloudflare Turnstile Setup

1. Create a **Managed** Turnstile widget in Cloudflare Dashboard with your production domain and `localhost` as allowed hostnames.
2. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in `.env.local` and Vercel, then deploy so the client renders the widget and `src/middleware.ts` allowlists `https://challenges.cloudflare.com` in CSP.
3. After the deployment is live, enable **Captcha protection -> Cloudflare Turnstile** in Supabase Dashboard (**Authentication -> Attack Protection**) with the same secret key so Supabase enforces `captchaToken` on `/login` and `/register`.

**Without Turnstile:**
- The widget renders nothing, CSP excludes `challenges.cloudflare.com`, and `verifyTurnstileToken` no-ops so local development and CI run without keys.

## Project Structure

```text
WordRush/
├── src/
│   ├── app/                  # Next.js App Router pages and route handlers
│   │   ├── api/              # 25 API route handlers
│   │   ├── account/          # User dashboard and activity heatmap
│   │   ├── admin/            # Admin dashboard
│   │   ├── api-docs/         # Admin-gated Swagger UI
│   │   ├── customize/        # Theme activation
│   │   ├── leaderboard/      # Global rankings
│   │   ├── login/            # Email/Google sign-in (+ Turnstile)
│   │   ├── multiplayer/      # Ranked 1v1 matchmaking and arena
│   │   ├── register/         # Registration (+ Turnstile)
│   │   ├── results/          # Personal result history
│   │   ├── shop/             # Theme shop
│   │   └── page.tsx          # Direct typing test workbench
│   ├── components/           # Shared React components (Navigation, ChatBox, TurnstileWidget, TypingTest/*, Multiplayer/*)
│   ├── constants/            # Static config (testConfig)
│   ├── hooks/                # Custom hooks (useMultiplayerMatch, useRankedProfileStats, useAnimatedNumber)
│   ├── lib/                  # Core server/client logic (apiHandler, turnstile, session, submitResultValidation, multiplayerValidation, ratelimit, logger, leaderboard, supabase)
│   ├── services/             # Data/realtime services (leaderboardCacheService, multiplayerService, typingResultsService, wordPoolService)
│   ├── types/                # TypeScript definitions
│   └── middleware.ts         # CSP nonce header, conditional Turnstile allowlist, auth route guards
├── e2e/                      # Playwright Chromium WCAG 2.1 AA and typing perf specs
├── supabase/                 # Tracked SQL migrations and seed.sql
├── docs/                     # ARCHITECTURE.md, ELO_SYSTEM.md, REDIS.md
├── public/                   # Static assets
└── scripts/                  # Cache management utility
```

## API Endpoint Map

All 25 route files under `src/app/api/**/route.ts`:

| Endpoint | Method(s) | Auth | Purpose |
|----------|-----------|------|---------|
| `/api/me` | `GET` | Optional | Returns current user summary, coins, and admin flag |
| `/api/typing-session` | `POST` | Optional | Issues server-generated `sessionId`, `wordList`, duration, and `serverStartTime` |
| `/api/submit-result` | `POST` | Required | Validates keystrokes against server session and `serverStartTime`, enforces idempotency fingerprinting, saves result, awards coins, updates streak/cache |
| `/api/leaderboard` | `GET` | Public | Returns paginated leaderboard with cache-first reads (`public_profiles`, no PII) |
| `/api/word-pool` | `GET` | Public | Returns cached word pool by language |
| `/api/active-users` | `GET` | Public | Returns active users count |
| `/api/active-users` | `POST` | Guest/Auth | Marks current user/guest active (CSRF-checked, per-IP capped for guests) |
| `/api/user/streak` | `GET` | Required | Returns current streak data |
| `/api/shop/purchase` | `POST` | Required | Atomic server-side theme purchase via `purchase_theme` RPC |
| `/api/customize/theme` | `POST` | Required | Verifies theme ownership before activating theme |
| `/api/chat` | `GET` | Public | Returns non-expired chat messages |
| `/api/chat` | `POST` | Guest/Auth | Sends chat message with server-derived username, moderation, rate limiting, and guest Turnstile check |
| `/api/chat` | `DELETE` | Required | Deletes own authenticated message |
| `/api/chat/cleanup` | `GET`, `POST` | Cron secret | Cleans expired chat messages (`timingSafeEqual`) |
| `/api/multiplayer/queue` | `POST`, `DELETE` | Required | Queue/cancel ranked matchmaking via service-role RPC |
| `/api/multiplayer/matches/[matchId]/start-countdown` | `POST` | Participant | Moves match to `countdown` when both players are ready |
| `/api/multiplayer/matches/[matchId]/start-game` | `POST` | Participant | Enforces countdown duration and moves match to `in-progress` |
| `/api/multiplayer/matches/[matchId]/progress` | `POST` | Participant | Server-authoritative ready toggle and live/final typing scoring (120 req/60s limit) |
| `/api/multiplayer/matches/[matchId]/finalize` | `POST` | Participant | Finalizes completed ranked match and settles ELO atomically |
| `/api/multiplayer/matches/[matchId]/abandon` | `POST` | Participant | Cancels pre-game match or settles ELO forfeit for in-progress match |
| `/api/admin/stats` | `GET` | Admin | SQL-aggregated admin dashboard overview metrics |
| `/api/admin/users` | `GET`, `PATCH`, `DELETE` | Admin | User list, admin/coin updates, user deletion |
| `/api/admin/results` | `GET`, `DELETE` | Admin | Typing result moderation with Redis cache invalidation |
| `/api/admin/logs` | `GET` | Admin | Redacted admin audit trail |
| `/api/admin/openapi` | `GET` | Admin | OpenAPI 3.0 specification JSON (`Cache-Control: no-store`) |
| `/api/redis-health` | `GET` | Admin | Redis diagnostics endpoint |
| `/api/health/live` | `GET` | Public | Zero-dependency liveness probe |
| `/api/health/ready` | `GET` | Public | Bounded 2s readiness probe for Supabase + Redis |

## Runtime Architecture

```text
Browser (Next.js 16 App Router UI + TurnstileWidget)
   |
   |---> Next.js Middleware (per-request CSP nonce, Turnstile CSP allowlist, route guards)
   |---> Next.js Route Handlers (/api/*)
               |
               |---> Cloudflare Turnstile (siteverify for guest chat; Supabase Auth captchaToken)
               |---> Supabase Auth (session checks, email/password, Google OAuth)
               |---> Supabase Postgres (profiles, public_profiles, typing_results, chat, multiplayer)
               |---> Supabase Realtime (shared client: leaderboard, chat, multiplayer)
               |---> Upstash Redis (rate limits, leaderboard cache, streaks, sessions, idempotency, active users)
               |---> Sentry (client/server error tracking and build-time source maps)
               '---> Postgres RPCs (purchase_theme, enqueue/finalize/forfeit_ranked_match, get_admin_dashboard_stats)

Deployment options:
- Vercel (recommended)
- Docker Compose: Next.js standalone app + Nginx reverse proxy
```

## Anti-Cheat & Security Summary

1. **Server-Issued Sessions** - `POST /api/typing-session` generates the authoritative word list and `serverStartTime`.
2. **Keystroke & Timing Validation** - Server recalculates WPM and accuracy from raw keystrokes, checks `serverStartTime` bounds, allows natural pauses (up to 3 pauses over 10s), and rejects out-of-range scores (WPM > 300, invalid accuracy or duration).
3. **Idempotency & Replay Protection** - SHA-256 payload fingerprinting replays identical retries and rejects tampered resubmissions with `409`.
4. **Row Level Security & RPC Isolation** - Direct client inserts into `typing_results`, `chat_messages`, `multiplayer_queue`, and `user_themes` are blocked; ranked profile columns and admin RPCs are restricted to server-side `service_role` calls.
5. **Rate Limiting, CSRF & Turnstile** - Sliding-window rate limits with LRU fallback, `verifyOrigin` CSRF checks, production HSTS, and Cloudflare Turnstile on auth and guest chat.

Run automated checks locally:
```bash
npm run format:check
npm run lint
npm run typecheck
npm run test:coverage
npm run build
```

For browser accessibility and performance budgets (point `.env.local` at a non-production environment before running):
```bash
npm run test:e2e
```

## Deployment

### Vercel (Recommended)

1. **Import to Vercel:**
   - Connect the repository at [vercel.com](https://vercel.com)
   - Set environment variables:
     ```env
     NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
     NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
     SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
     NEXT_PUBLIC_SITE_URL=https://your-app.vercel.app
     UPSTASH_REDIS_REST_URL=https://your-redis.upstash.io
     UPSTASH_REDIS_REST_TOKEN=your-redis-token
     CRON_SECRET=your-cron-secret
     NEXT_PUBLIC_TURNSTILE_SITE_KEY=your-turnstile-site-key
     TURNSTILE_SECRET_KEY=your-turnstile-secret-key
     NEXT_PUBLIC_SENTRY_DSN=your-sentry-dsn
     SENTRY_ORG=your-sentry-org-slug
     SENTRY_PROJECT=your-sentry-project-slug
     SENTRY_AUTH_TOKEN=your-sentry-auth-token
     ```
   - Deploy

2. **Configure Supabase Auth URLs & Captcha:**
   - **Authentication -> URL Configuration**: set **Site URL** to `https://your-app.vercel.app` and add `https://your-app.vercel.app/auth/callback` to **Redirect URLs**
   - **Authentication -> Attack Protection**: after the Vercel build with `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is live, enable Cloudflare Turnstile with the matching `TURNSTILE_SECRET_KEY`

3. **Enable Realtime Replication:**
   - **Database -> Replication**: enable replication for `typing_results`, `profiles`, `chat_messages`, `multiplayer_matches`, and `multiplayer_match_players`

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Build for production (Next.js 16 Turbopack) |
| `npm start` | Start production server |
| `npm run lint` | Run ESLint 9 flat config (`--max-warnings 0`) |
| `npm run typecheck` | Run `next typegen && tsc --noEmit` |
| `npm test` | Run Vitest unit, route, middleware, and contract tests |
| `npm run test:coverage` | Run Vitest with V8 tiered coverage thresholds |
| `npm run test:e2e` | Run Playwright Chromium WCAG 2.1 AA and 4x CPU typing perf specs |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run format` | Format codebase with Biome |
| `npm run format:check` | Check formatting without writing |

## Troubleshooting

<details>
<summary><b>"new row violates row-level security policy"</b></summary>

Direct browser writes to protected tables (`typing_results`, `chat_messages`, `multiplayer_queue`, `user_themes`) are intentionally blocked by RLS. All writes must go through the `/api/*` endpoints, and all files in `supabase/migrations/` must be applied in order.
</details>

<details>
<summary><b>Turnstile verification fails on /login, /register, or guest chat</b></summary>

1. Verify `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` belong to the same Cloudflare Turnstile widget and that the current hostname (`localhost` or `wordrush-io.vercel.app`) is listed on that widget.
2. Confirm `https://challenges.cloudflare.com` appears in the `Content-Security-Policy` response header (`script-src`, `frame-src`, `connect-src`).
3. Confirm Supabase Dashboard (**Authentication -> Attack Protection**) uses the exact same Turnstile secret key.
</details>

<details>
<summary><b>Scores not saving</b></summary>

1. Guests see local results only; sign in to save runs to the database and leaderboard.
2. Confirm all migrations in `supabase/migrations/` are applied.
3. Check server logs for `/api/submit-result` validation or RPC errors.
</details>

<details>
<summary><b>Rate limit error (429)</b></summary>

- **Test submissions**: 20/min per user
- **Leaderboard API**: 30/min per IP
- **Chat messages**: 5/min per user or guest IP
- **Multiplayer progress**: 120/min per user
- Wait for the `Retry-After` interval and retry.
</details>

<details>
<summary><b>Leaderboard rank looks wrong after manual Redis key deletion</b></summary>

1. Delete the duration sorted-set key (for example `leaderboard:30`), not only `entry:*` hashes.
2. Call `/api/leaderboard?duration=30&page=1` once to repopulate from PostgreSQL.
3. Repeat for `15`, `60`, and `120` if needed.
</details>

## Documentation

| Document | Description |
|----------|-------------|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | System architecture, data flow, and design decisions |
| [`docs/REDIS.md`](docs/REDIS.md) | Redis caching, rate limits, sessions, and streak keys |
| [`docs/ELO_SYSTEM.md`](docs/ELO_SYSTEM.md) | Ranked ELO rating calculation |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Local setup, verification checks, and PR workflow |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | Community standards and reporting |
| [`SECURITY.md`](SECURITY.md) | Supported versions and private vulnerability reporting |
| `supabase/migrations/` | Tracked PostgreSQL schema, RLS policies, constraints, and RPCs |

## Roadmap

### Shipped
- Direct typing workbench (15s/30s/60s/120s, English and Vietnamese Beta) with server-issued sessions and keystroke anti-cheat
- Global leaderboard with Redis caching, `public_profiles` PII isolation, and Supabase Realtime updates
- Ranked 1v1 multiplayer with ELO matchmaking, server-authoritative progress/finalization, and forfeit settlement
- WRCoins economy, 7 seeded themes, and server-side theme purchase/activation
- Real-time global chat with guest/auth expiry, rate limiting, and moderation
- Admin dashboard, audit logging, OpenAPI docs, health probes, and Sentry integration
- Production HSTS, per-request CSP nonces, Cloudflare Turnstile bot protection, stale-while-revalidate navbar, and shared Realtime client hygiene

### Next Up
- Realtime leaderboard pagination/reconnect polish, multiplayer result/forfeit/live-opponent-word-status fixes, and chat optimistic send + delete UI
- Persistent navigation shell, route loading skeletons, and typing startup optimization
- Vietnamese glyph support in self-hosted fonts, theme contrast sync, and interaction polish

### Planned
- Configurable test modes (punctuation, numbers, word count, custom text)
- Dedicated settings page (caret style, sound, font size)
- Account personal bests, historical trend charts, and password reset / self-service account deletion

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for local setup, verification commands, and commit conventions, and review the [`Code of Conduct`](CODE_OF_CONDUCT.md).

## License

[MIT License](LICENSE).

## Support

- **Issues**: [GitHub Issues](https://github.com/lazzerex/WordRush/issues)
- **Discussions**: [GitHub Discussions](https://github.com/lazzerex/WordRush/discussions)
- **Live Demo**: [wordrush-io.vercel.app](https://wordrush-io.vercel.app/)
