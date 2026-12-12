# WordRush 
<p align="center">
   <img width="255" height="255" alt="wordrush" src="https://github.com/user-attachments/assets/880b8bf3-0c84-44a4-8b87-84850fd6c236" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js%2016-black?style=flat&logo=next.js&logoColor=white"/>
  <img src="https://img.shields.io/badge/React%2019-61DAFB?style=flat&logo=react&logoColor=black"/>
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white"/>
  <img src="https://img.shields.io/badge/Tailwind%20CSS%204-38B2AC?style=flat&logo=tailwind-css&logoColor=white"/>
  <img src="https://img.shields.io/badge/Supabase-3ECF8E?style=flat&logo=supabase&logoColor=white"/>
  <img src="https://img.shields.io/badge/Redis-DC382D?style=flat&logo=redis&logoColor=white"/>
  <img src="https://img.shields.io/badge/Vercel-000000?style=flat&logo=vercel&logoColor=white"/>
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=flat&logo=vitest&logoColor=white"/>
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=flat&logo=playwright&logoColor=white"/>
  <img src="https://img.shields.io/badge/Biome-60A5FA?style=flat&logo=biome&logoColor=white"/>
  <img src="https://img.shields.io/badge/Sentry-362D59?style=flat&logo=sentry&logoColor=white"/>
  <img src="https://img.shields.io/badge/Husky-42B983?style=flat&logo=husky&logoColor=white"/>
</p>
<p align="center">
  <img src="https://img.shields.io/github/stars/lazzerex/WordRush?style=flat&logo=github"/>
  <img src="https://img.shields.io/github/forks/lazzerex/WordRush?style=flat&logo=github"/>
  <img src="https://img.shields.io/github/contributors/lazzerex/WordRush?style=flat"/>
  <img src="https://img.shields.io/github/issues-pr-raw/lazzerex/WordRush?label=pull%20requests&style=flat&color=yellow"/>
  <img src="https://img.shields.io/github/issues/lazzerex/WordRush?label=issues&style=flat&color=red"/>
  <img src="https://img.shields.io/badge/Live%20Demo-online-brightgreen?style=flat&logo=vercel"/>
  <img src="https://img.shields.io/badge/Real--time-enabled-blue?style=flat&logo=supabase"/>
</p>

<p align="center">
  <strong>A modern, feature-rich typing test application with real-time leaderboards, gamification, and multiplayer duels</strong>
</p>

**Live Demo:** [wordrush-io.vercel.app](https://wordrush-io.vercel.app/)

<img width="1897" height="871" alt="image" src="https://github.com/user-attachments/assets/d8700093-c28f-4b52-be3a-03a7a6c97cf5" />

<img width="1767" height="830" alt="image" src="https://github.com/user-attachments/assets/9ac4537f-616b-4e90-848e-deced8205752" />

<img width="1737" height="822" alt="image" src="https://github.com/user-attachments/assets/4bd8c4c3-3326-48dc-9037-93af64322410" />

<img width="1695" height="832" alt="image" src="https://github.com/user-attachments/assets/414c2a2d-6931-4edc-bcd0-7191a0d25740" />

<img width="1440" height="836" alt="image" src="https://github.com/user-attachments/assets/1b261163-8804-453f-a8d2-a0cdd64370e5" />


## Features

### Core Typing Experience
- **Multiple Durations** - Test your speed at 15s, 30s, 60s, or 120s
- **Real-time Stats** - Live WPM and accuracy tracking
- **Word Highlighting** - Clear visual feedback for correct/incorrect typing
- **Instant Reset** - Quick restart without page reload
- **Multi-language Support** - English and Vietnamese (Beta)

### Competitive Features
- **Global Leaderboard** - Compete with players worldwide
- **Live Updates** - Supabase Realtime-driven updates (page 1 auto-refresh, manual refresh on other pages)
- **Multiplayer Duels** - Real-time simultaneous 1v1 matches with ELO ratings
- **Countdown System** - 3-second countdown when both players ready
- **Statistics Dashboard** - Track your progress over time with charts
- **Daily Streaks** - Maintain consecutive day activity tracking
- **Results + Mini Leaderboard** - Post-test split view with a live top-6 preview and full leaderboard link

### Gamification System
- **WRCoins** - Earn currency based on WPM and duration (`coins ≈ round(wpm * duration / 7)`)
- **Theme Shop** - Purchase beautiful themes with earned coins
- **Customization** - 7+ themes including Cyberpunk, Sunset, and Light Mode
- **Active Users Counter** - See how many players are online

### Live Chat System
- **Real-time Messaging** - Instant chat with Supabase Realtime
- **Guest Support** - Chat without signing up (messages expire in 1 hour)
- **Authenticated Chat** - Sign in to keep messages for 24 hours
- **Content Moderation** - Profanity filter and spam detection
- **Rate Limiting** - 5 messages per minute to prevent abuse
- **Live User Count** - See how many people are online

### Admin Management
- **Admin Dashboard** - Comprehensive system monitoring and user management
- **User Moderation** - Promote/demote admins, manage user accounts
- **Result Oversight** - Review and remove suspicious typing results
- **Audit Logging** - Complete trail of all admin actions for accountability
- **Statistics Panel** - Real-time metrics on users, tests, and activity

### Security & Performance
- **Server-Issued Typing Sessions** - Server generates `sessionId`, `wordList`, and start time with SHA-256 idempotency payload fingerprinting
- **Server-Authoritative Multiplayer** - Match state transitions, live typing scoring, and ELO forfeit settlement run through validated server endpoints and Postgres RPCs
- **Rate Limiting** - Sliding-window Upstash Redis rate limiting with automatic in-memory LRU fallback
- **Redis Caching** - Leaderboard sorted-set caching with bounded entry TTLs and automatic DB fallback
- **Optimized Performance** - Fast page loads with Next.js 16 (Turbopack) and SSR initial data hydration on account, shop, and customize pages
- **Cache Consistency** - Automatic recovery from cache inconsistencies

## Tech Stack

| Category | Technology |
|----------|------------|
| **Frontend** | Next.js 16.5.x (App Router, Turbopack), React 19, TypeScript (`strict` + `noUncheckedIndexedAccess`) |
| **Styling** | Tailwind CSS 4.x |
| **Database** | Supabase (PostgreSQL + versioned SQL migrations in `supabase/migrations/`) |
| **Authentication** | Supabase Auth (Email/Password, Google OAuth) |
| **Real-time** | Supabase Realtime (PostgreSQL pub/sub) |
| **Caching** | Upstash Redis (sorted sets, hashes, typing sessions, idempotency, rate limiting) |
| **Charts** | Recharts |
| **Icons** | Lucide React |
| **Testing** | Vitest + V8 coverage thresholds (unit, API route, middleware, SSR a11y, OpenAPI contract) & Playwright + `@axe-core/playwright` (Chromium WCAG 2.1 AA & 4× CPU typing perf budgets) |
| **Formatting** | Biome |
| **Linting** | ESLint 9 flat config (`eslint . --max-warnings 0`, `eslint-config-next`) |
| **Error Tracking** | Sentry (`@sentry/nextjs` v11) |
| **Deployment** | Vercel |

### Architecture Highlights

- **Instant Real-time Updates**: PostgreSQL LISTEN/NOTIFY via Supabase Realtime
- **High-Performance Caching**: Redis sorted sets with pipeline batching (90% DB load reduction)
- **Intelligent Rate Limiting**: Sliding window algorithm protects against spam and abuse
- **Advanced Anti-Cheat**: Multi-layer keystroke validation with lenient natural typing support
- **Server-Side Validation**: Keystroke tracking and WPM recalculation prevent cheating
- **Row Level Security**: Database-level policies enforce data access controls
- **Cache Consistency Checks**: Cache-read integrity checks with DB fallback + refresh on cache misses
- **Admin System**: Comprehensive management tools with audit logging
- **Live Chat**: Real-time messaging with guest support and automatic expiry

### Leaderboard Notes

- Live leaderboard transport is **Supabase Realtime** (not Redis Pub/Sub).
- Redis is used for cache/rate-limit/session/idempotency.
- Current UI behavior: page 1 auto-refreshes on new inserts; other pages can be manually refreshed.
- If Redis keys are manually edited/deleted, cache can become inconsistent; clear the duration key (for example `leaderboard:30`) to force DB repopulation.

**Detailed Documentation:** See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/REDIS.md`](docs/REDIS.md), and [`docs/ELO_SYSTEM.md`](docs/ELO_SYSTEM.md) for in-depth technical details.

### Code Quality & CI

- **Unit, Route & Contract Tests** - Vitest suite (`28` files / `160` tests) covering anti-cheat/session validation, multiplayer route guards, chat/shop/admin/leaderboard routes, middleware CSP/auth redirects, WCAG contrast tokens, SSR accessibility, and OpenAPI schema integrity, backed by tiered V8 coverage thresholds (`npm run test:coverage`)
- **Browser A11y & Performance Budgets** - Playwright Chromium suite (`npm run test:e2e`) enforcing `@axe-core/playwright` WCAG 2.1 AA, zero mobile/desktop horizontal overflow (`375px` & `1280px`), zero hydration/runtime errors, and CDP 4× CPU typing frame latency + LCP/CLS budgets
- **Formatting & Linting** - Biome enforces formatting (`npm run format:check`); ESLint 9 flat config enforces `--max-warnings 0`, `no-floating-promises`, and `no-misused-promises` (`npm run lint`)
- **Type Safety** - `npm run typecheck` runs `next typegen && tsc --noEmit` with `strict` and `noUncheckedIndexedAccess`
- **Pre-push Gate** - Husky runs format check, lint, typecheck, and tests before every push
- **CI Pipeline** - GitHub Actions (SHA-pinned actions, `permissions: contents: read`) runs format check, lint, typecheck, tests, build, and `npm audit --audit-level=critical` on every push/PR to `main`

### Error Tracking (Sentry)

- **Full-stack coverage** - `src/instrumentation.ts` initializes Sentry for the Node.js and edge runtimes (API routes, middleware); `src/instrumentation-client.ts` initializes it in the browser.
- **Error Boundaries** - `src/app/error.tsx` and `src/app/global-error.tsx` catch unhandled render errors, show a fallback UI, and report to Sentry via `Sentry.captureException`.
- **Leveled Logging Integration** - server-side errors also go through the structured `logger` (see below), so they land in both Sentry and console/log-aggregator output.
- **CSP-aware** - the Sentry ingest origin is parsed from the DSN and allow-listed in the per-request CSP `connect-src` (`src/middleware.ts`), so browser error reporting isn't blocked.
- **Optional** - the app runs fine with no DSN configured; Sentry simply stays disabled. Source map upload at build time also requires `SENTRY_ORG` / `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN`, otherwise builds still succeed with unminified-but-unmapped stack traces.

## Quick Start

### Prerequisites
- **Node.js 22+** - [Download here](https://nodejs.org/)
- **Supabase Account** - [Sign up free](https://supabase.com/)
- **Upstash Account** (optional) - [Sign up free](https://upstash.com/)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/lazzerex/WordRush.git
   cd WordRush
   npm install
   ```

2. **Set up Supabase:**
   - Create a new project at [supabase.com/dashboard](https://supabase.com/dashboard)
   - Go to **Project Settings → API** and copy your credentials
   - Enable Email authentication: **Authentication → Providers → Email**

3. **Configure environment variables:**
   ```bash
   cp .env.example .env.local
   ```
   
   Edit `.env.local`:
   ```bash
   # Required
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   
   # Optional (for caching, rate limiting, streaks)
   UPSTASH_REDIS_REST_URL=https://your-redis.upstash.io
   UPSTASH_REDIS_REST_TOKEN=your-redis-token

   # Optional (for error tracking - see Error Tracking section below)
   NEXT_PUBLIC_SENTRY_DSN=your-sentry-dsn
   ```

4. **Start development server:**
   ```bash
   npm run dev
   ```
   
   Open [http://localhost:3000](http://localhost:3000)

### Optional: Redis Setup

For enhanced performance and features:

1. Create free Redis database at [console.upstash.com](https://console.upstash.com)
2. Copy REST URL and token to `.env.local`
3. Restart dev server

**Without Redis:**
- Leaderboard works via direct DB queries
- Rate limiting, typing sessions, and submit idempotency fall back to per-instance in-memory LRU caches
- No cross-instance active users counter or daily streaks

## Project Structure

```
WordRush/
├── src/
│   ├── app/                  # Next.js App Router & pages
│   │   ├── api/              # API routes (active-users, leaderboard, multiplayer, redis-health, submit-result, user, etc.)
│   │   ├── account/          # User dashboard
│   │   ├── customize/        # Theme customization
│   │   ├── leaderboard/      # Global rankings
│   │   ├── multiplayer/      # Multiplayer mode
│   │   ├── shop/             # Theme shop
│   │   ├── results/          # Test results
│   │   ├── login/            # Login page
│   │   ├── register/         # Registration page
│   │   ├── layout.tsx        # App layout
│   │   ├── globals.css       # Global styles
│   │   └── page.tsx          # Main typing test
│   ├── components/           # Shared React components
│   │   ├── TypingTest/       # Typing test UI (Dock, WordsDisplay, etc.)
│   │   ├── Multiplayer/      # Multiplayer UI components
│   │   ├── Navigation.tsx    # Top navigation bar
│   │   ├── StatsChart.tsx    # Progress charts
│   │   ├── ActivityHeatmap.tsx # User activity heatmap
│   │   └── ...               # Other UI components
│   ├── constants/            # Static config (testConfig, etc.)
│   ├── hooks/                # Custom React hooks (useMultiplayerMatch, useRankedProfileStats, useAnimatedNumber)
│   ├── lib/                  # Core server/client logic (apiHandler, session, submitResultValidation, multiplayerValidation, ratelimit, logger, leaderboard, supabase)
│   ├── services/             # Business logic (leaderboardCacheService, multiplayerService, typingResultsService, wordPoolService)
│   └── types/                # TypeScript types
├── e2e/                      # Playwright Chromium a11y & typing performance specs
├── supabase/                 # Tracked SQL migrations and seed data
├── docs/                     # Documentation
│   ├── ARCHITECTURE.md       # System architecture
│   ├── ELO_SYSTEM.md         # ELO rating details
│   └── REDIS.md              # Redis features guide
├── public/                   # Static assets (favicon, images)
├── scripts/                  # Utility scripts (cache-manager)
├── README.md                 # Project overview
└── ...
```

## Current API Endpoint Map

This is the current API surface in this repository (`src/app/api/**/route.ts`):

| Endpoint | Method(s) | Auth | Purpose |
|----------|-----------|------|---------|
| `/api/me` | `GET` | Optional | Returns current user summary, coins, and admin flag |
| `/api/typing-session` | `POST` | Optional | Issues server-generated `sessionId`, `wordList`, duration, and `serverStartTime` |
| `/api/submit-result` | `POST` | Required | Validates keystrokes against server session, enforces idempotency fingerprinting, saves result, awards coins, updates streak/cache |
| `/api/leaderboard` | `GET` | Public | Returns paginated leaderboard with cache-first strategy (no PII) |
| `/api/word-pool` | `GET` | Public | Returns cached word pool by language |
| `/api/active-users` | `GET` | Public | Returns active users count |
| `/api/active-users` | `POST` | Guest/Auth | Marks current user/guest active (per-IP capped for guests) |
| `/api/user/streak` | `GET` | Required | Returns current streak data |
| `/api/shop/purchase` | `POST` | Required | Atomic server-side theme purchase via `purchase_theme` RPC |
| `/api/customize/theme` | `POST` | Required | Verifies theme ownership before activating theme |
| `/api/chat` | `GET` | Public | Returns non-expired chat messages |
| `/api/chat` | `POST` | Guest/Auth | Sends chat message with server-derived username, moderation, and rate limiting |
| `/api/chat` | `DELETE` | Required | Deletes own authenticated message |
| `/api/chat/cleanup` | `GET`, `POST` | Cron secret | Cleans expired chat messages (`timingSafeEqual`) |
| `/api/multiplayer/queue` | `POST`, `DELETE` | Required | Queue/cancel ranked matchmaking |
| `/api/multiplayer/matches/[matchId]/start-countdown` | `POST` | Participant | Moves match to `countdown` when both players ready |
| `/api/multiplayer/matches/[matchId]/start-game` | `POST` | Participant | Enforces countdown duration and moves match to `in-progress` |
| `/api/multiplayer/matches/[matchId]/progress` | `POST` | Participant | Server-authoritative ready toggle and live/final typing scoring |
| `/api/multiplayer/matches/[matchId]/finalize` | `POST` | Participant | Finalizes completed ranked match and settles ELO atomically |
| `/api/multiplayer/matches/[matchId]/abandon` | `POST` | Participant | Cancels pre-game match or settles ELO forfeit for in-progress match |
| `/api/admin/stats` | `GET` | Admin | SQL-aggregated admin dashboard overview metrics |
| `/api/admin/users` | `GET`, `PATCH`, `DELETE` | Admin | User list, admin/coin updates, user deletion |
| `/api/admin/results` | `GET`, `DELETE` | Admin | Typing result moderation with Redis cache invalidation |
| `/api/admin/logs` | `GET` | Admin | Sanitized admin audit trail |
| `/api/admin/openapi` | `GET` | Admin | OpenAPI 3.0 specification JSON |
| `/api/redis-health` | `GET` | Admin | Redis diagnostics endpoint |
| `/api/health/live` | `GET` | Public | Zero-dependency liveness probe |
| `/api/health/ready` | `GET` | Public | Bounded 2s readiness probe for Supabase + Redis |

## Current Runtime Architecture Map

```text
Browser (Next.js App Router UI)
   |
   |---> Next.js Route Handlers (/api/*)
               |
               |---> Supabase Auth (session checks)
               |---> Supabase Postgres (profiles, typing_results, chat, multiplayer)
               |---> Supabase Realtime (leaderboard/chat/multiplayer live updates)
               |---> Upstash Redis (rate limit, leaderboard cache, streaks, idempotency, active users)
               |
               '---> Admin RPCs + DB functions (audit logs, validated insert, elo finalization, cleanup)

Deployment options:
- Vercel (recommended)
- Docker Compose: Next.js app + Nginx reverse proxy
```

## Security Features

WordRush implements layered security to ensure fair competition:

### Multi-Layer Protection

1. **Authentication Required** - Supabase Auth (email/password, OAuth)
2. **Keystroke Tracking** - Every keystroke timestamped and validated
3. **Lenient Timing Validation** - Server verifies test duration with generous tolerance for natural typing
4. **Smart Pause Detection** - Allows thinking breaks (up to 10s, max 3 per test)
5. **Server-Side Recalculation** - WPM/accuracy computed from raw keystrokes
6. **Sanity Checks** - WPM ≤ 300, accuracy 0-100%, valid durations only
7. **Row Level Security** - PostgreSQL RLS blocks direct client inserts
8. **Rate Limiting** - Sliding window algorithm prevents spam (20 submissions/min)
9. **Flexible Validation** - Supports broad natural range (0.1 to 100 keystrokes/sec) with anti-abuse checks

### Data Flow

```
User Types → Keystrokes Tracked → API Validates → Server Recalculates → Database
                                        ↓
                                  Rate Limit Check
                                  Timing Verification
                                  Sanity Checks
```

### Protected Against

- Console manipulation  
- Direct database insertion  
- Timing manipulation  
- Impossible scores (>300 WPM)  
- Fake keystroke data  
- API spam/abuse  
- Robotic typing patterns

While maintaining natural typing experience with support for:
- Thinking pauses and breaks (up to 3 long pauses >10s)
- Varied typing speeds (slow to fast)
- Natural rhythm variations
- Correction delays  

### Testing Security & Quality

Run the automated test, coverage, and browser accessibility/performance suites:
```bash
npm test
npm run test:coverage
npm run test:e2e
```

## Deployment

### Vercel (Recommended)

1. **Push to GitHub:**
   ```bash
   git add .
   git commit -m "Deploy to production"
   git push origin main
   ```

2. **Import to Vercel:**
   - Go to [vercel.com](https://vercel.com) and sign in
   - Click "New Project" and import your repository
   - Configure environment variables (see below)
   - Click "Deploy"

3. **Environment Variables:**
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   NEXT_PUBLIC_SITE_URL=https://your-app.vercel.app
   UPSTASH_REDIS_REST_URL=https://your-redis.upstash.io
   UPSTASH_REDIS_REST_TOKEN=your-redis-token
   ```

4. **Update Supabase Auth URLs:**
   - Go to Supabase Dashboard → Authentication → URL Configuration
   - **Site URL**: `https://your-app.vercel.app`
   - **Redirect URLs**: Add `https://your-app.vercel.app/auth/callback`

5. **Enable Realtime:**
   - Go to Supabase Dashboard → Database → Replication
   - Enable replication for `typing_results` and `multiplayer_match_players` tables

### Other Platforms

Compatible with any Next.js 16 hosting:
- **Netlify**: Add build command `npm run build`
- **Railway**: Auto-deploy from GitHub
- **AWS Amplify**: Use SSR configuration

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
| `npm run test:e2e` | Run Playwright Chromium WCAG 2.1 AA and 4× CPU typing perf specs |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run format` | Format codebase with Biome |
| `npm run format:check` | Check formatting without writing |

## Troubleshooting

### Common Issues

<details>
<summary><b>"new row violates row-level security policy"</b></summary>

This is expected! It means security is working correctly.
- Users cannot insert directly to the database
- All submissions must go through the secure API
- Run migrations if this blocks legitimate submissions
</details>

<details>
<summary><b>Scores not saving</b></summary>

1. Check browser console for errors
2. Verify user is authenticated (logged in)
3. Confirm migrations were run in Supabase
4. Check Supabase logs for detailed error messages
</details>

<details>
<summary><b>Rate limit error (429)</b></summary>

You've exceeded the rate limit:
- **Test submissions**: 20 per minute per user
- **Leaderboard API**: 30 per minute per IP
- Wait 60 seconds and try again
</details>

<details>
<summary><b>Leaderboard not updating</b></summary>

1. Check Redis connection (if enabled)
2. Verify Realtime is enabled in Supabase
3. Check browser console for WebSocket errors
4. Ensure `typing_results` table has replication enabled
5. Note: auto-refresh currently focuses on page 1; use manual refresh on other pages
</details>

<details>
<summary><b>Leaderboard rank looks wrong after manual Redis key deletion</b></summary>

1. Delete the duration sorted-set key (for example `leaderboard:30`), not only `entry:*` hashes
2. Hit `/api/leaderboard?duration=30&page=1` once to repopulate from DB
3. Repeat for other durations (`15`, `60`, `120`) if needed
</details>

<details>
<summary><b>Coins not awarded</b></summary>

1. Verify you're logged in
2. Verify the `add_coins` RPC function exists in Supabase
3. Check server logs for RPC errors
</details>

<details>
<summary><b>Theme not applying</b></summary>

1. Clear browser cache and refresh
2. Check you've purchased the theme
3. Verify `user_settings` and `user_themes` tables exist
4. Inspect CSS variables in browser DevTools
</details>

### Getting Help

If issues persist:
1. Review [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for system details
2. Check Supabase logs for detailed error messages
3. Open an issue on GitHub with:
   - Error message
   - Browser console logs
   - Steps to reproduce

## Documentation

| Document | Description |
|----------|-------------|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | System architecture, data flow, and design decisions |
| [`docs/REDIS.md`](docs/REDIS.md) | Complete Redis features guide with examples |
| [`docs/ELO_SYSTEM.md`](docs/ELO_SYSTEM.md) | ELO rating system implementation |
| `supabase/migrations/` | Tracked PostgreSQL schema, RLS policies, constraints, and RPCs |

### External Resources

- [Supabase Documentation](https://supabase.com/docs) - Database and auth reference
- [Next.js 16 Docs](https://nextjs.org/docs) - Framework documentation
- [Upstash Redis Docs](https://docs.upstash.com/redis) - Redis client reference
- [Tailwind CSS](https://tailwindcss.com/docs) - Styling reference

## Roadmap

### Completed
- Core typing test with multiple durations
- User authentication and accounts
- Global leaderboard with live updates
- Advanced server-side score validation with lenient keystroke checking
- WRCoins reward system
- Theme shop and customization
- Multiplayer simultaneous duels with countdown
- Real-time match synchronization
- Rate limiting and spam protection
- Daily streak tracking
- Statistics dashboard with charts
- Active users counter
- Cache consistency detection and recovery

### In Progress
- Achievement system
- Mobile responsive improvements
- Performance optimizations

### Planned
- Daily login rewards
- Custom word lists
- Practice mode with categories (code, quotes, common words)
- Social features (friends, challenges)
- Mobile app (React Native)
- Tournament mode (multi-player brackets)
- Leaderboard filtering (by country, time period)
- Profile customization (avatars, badges)
- Spectator mode for multiplayer matches

## Contributing

Contributions are welcome! Here's how to get started:

1. **Fork the repository**
2. **Create a feature branch**: `git checkout -b feature/amazing-feature`
3. **Make your changes** and test thoroughly
4. **Commit your changes**: `git commit -m 'Add amazing feature'`
5. **Push to the branch**: `git push origin feature/amazing-feature`
6. **Open a Pull Request**

### Development Guidelines

- Follow existing code style and conventions
- Write meaningful commit messages
- Update documentation for new features
- Test security implications of changes
- Ensure all TypeScript types are properly defined

## License

This project is open source and available under the [MIT License](LICENSE).

## Support & Community

- **Issues**: [GitHub Issues](https://github.com/lazzerex/WordRush/issues)
- **Discussions**: [GitHub Discussions](https://github.com/lazzerex/WordRush/discussions)
- **Live Demo**: [wordrush-io.vercel.app](https://wordrush-io.vercel.app/)

## Acknowledgments

Built with amazing open-source technologies:

- [Next.js](https://nextjs.org) - React framework
- [Supabase](https://supabase.com) - Backend infrastructure
- [Upstash](https://upstash.com) - Serverless Redis
- [Tailwind CSS](https://tailwindcss.com) - Styling
- [Lucide](https://lucide.dev) - Icons
- [Recharts](https://recharts.org) - Charts
- [Vercel](https://vercel.com) - Hosting

---

**Made by [@lazzerex](https://github.com/lazzerex)**

*If you find this project helpful, consider giving it a star on GitHub!*
