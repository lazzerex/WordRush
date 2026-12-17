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


## Highlights

- **Full-stack, production-deployed.** Built with Next.js, React, TypeScript, Supabase (PostgreSQL, Auth, Realtime), and Redis, deployed on Vercel with CI running on every push.
- **Fair by design.** Typing sessions are issued and verified on the server, so leaderboard scores can't be faked from the client.
- **Real-time multiplayer.** Ranked 1v1 duels with ELO matchmaking, where the server decides the outcome rather than the players' browsers.
- **Live features.** Leaderboard updates and global chat are pushed to clients in real time.
- **Security-minded.** Row Level Security, rate limiting, bot protection, and standard web hardening across the app.
- **Accessible and fast.** End-to-end tests check accessibility (WCAG 2.1 AA), responsive layout, and typing performance under CPU throttling.
- **Tested and maintained.** Unit and end-to-end tests, linting, type checking, and automated CI gates before code reaches `main`.
- **Complete product loop.** Accounts, stats and streaks, a coin economy with a theme shop, an admin dashboard, and error tracking, not just a typing box.

## Features

### Typing Test
- **Instant start** - The typing test is the home page, with a quick link to 1v1 multiplayer
- **Multiple durations** - 15s, 30s, 60s, and 120s tests
- **Live stats and progress chart** - WPM and accuracy while you type, plus a per-second WPM chart on the results screen
- **Guest mode** - Try the test without an account; sign in to save results
- **Languages** - English and Vietnamese (beta) word lists

### Competitive
- **Global leaderboard** - Rankings per test duration that update live
- **Ranked 1v1 multiplayer** - Head-to-head 30-second matches with ELO-based matchmaking
- **Account dashboard** - Personal stats, activity heatmap, and daily streaks
- **Results view** - See how your run compares against the top 10 on the leaderboard right after a test

### Customization
- **WRCoins** - Earn coins from verified runs
- **Theme shop** - Spend coins on themes and switch between the ones you own

### Live Chat
- **Real-time chat** - Open to guests and signed-in users
- **Message expiry** - Messages are automatically removed after a set time
- **Moderation** - Content filtering and rate limiting to keep chat usable

### Security
- Scores are verified server-side before they reach the leaderboard
- Row Level Security on all database tables
- Rate limiting and bot protection on sensitive endpoints
- Standard web hardening (CSP, HSTS, CSRF protection)

## Tech Stack

| Category | Technology |
|----------|------------|
| **Frontend** | Next.js (App Router), React, TypeScript |
| **Styling** | Tailwind CSS |
| **Database & Auth** | Supabase (PostgreSQL, Auth, Realtime) |
| **Caching** | Upstash Redis |
| **Bot Protection** | Cloudflare Turnstile |
| **Error Tracking** | Sentry |
| **Testing** | Vitest, Playwright |
| **Tooling** | Biome, ESLint, Husky, GitHub Actions |
| **Deployment** | Vercel, or Docker Compose with Nginx |

## Quick Start

### Prerequisites
- **Node.js 22+** - [nodejs.org](https://nodejs.org/)
- **Supabase account** - [supabase.com](https://supabase.com/)
- **Upstash Redis account** (optional) - [upstash.com](https://upstash.com/)
- **Cloudflare Turnstile widget** (optional) - [dash.cloudflare.com](https://dash.cloudflare.com/)

### Installation

1. **Clone and install:**
   ```bash
   git clone https://github.com/lazzerex/WordRush.git
   cd WordRush
   npm ci
   ```

2. **Set up Supabase:**
   - Create a project at [supabase.com/dashboard](https://supabase.com/dashboard)
   - Copy the project URL, anon key, and service role key from **Project Settings -> API**
   - Enable Email authentication in **Authentication -> Providers -> Email**
   - Apply the SQL migrations in `supabase/migrations/` in chronological order, then run `supabase/seed.sql`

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

   # Optional: Redis caching and distributed rate limiting
   UPSTASH_REDIS_REST_URL=https://your-redis.upstash.io
   UPSTASH_REDIS_REST_TOKEN=your-redis-token

   # Optional: scheduled chat cleanup
   CRON_SECRET=your-cron-secret

   # Optional: Cloudflare Turnstile bot protection
   NEXT_PUBLIC_TURNSTILE_SITE_KEY=your-turnstile-site-key
   TURNSTILE_SECRET_KEY=your-turnstile-secret-key

   # Optional: Sentry error tracking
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

### Optional Services

**Redis (Upstash)**

1. Create a Redis database at [console.upstash.com](https://console.upstash.com)
2. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in `.env.local`
3. Restart the dev server

Without Redis, the app falls back to database queries and per-instance caching. Features that depend on shared state across instances, such as the global active-player count and daily streaks, are unavailable.

**Cloudflare Turnstile**

1. Create a **Managed** Turnstile widget in the Cloudflare dashboard, with your production domain and `localhost` as allowed hostnames
2. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in your environment and redeploy
3. In the Supabase dashboard (**Authentication -> Attack Protection**), enable Cloudflare Turnstile with the same secret key

Turnstile is recommended for any public deployment.

**Sentry**

Set the Sentry variables from the environment example above to enable error tracking and source map upload. Leave them unset to run without Sentry.

## Project Structure

```text
WordRush/
├── src/          # Application source (pages, API routes, components, hooks, services)
├── e2e/          # Playwright end-to-end tests
├── supabase/     # SQL migrations and seed data
├── public/       # Static assets
└── scripts/      # Maintenance utilities
```

## Development

| Command | Description |
|---------|-------------|
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run the TypeScript type check |
| `npm test` | Run unit tests |
| `npm run test:coverage` | Run unit tests with coverage |
| `npm run test:e2e` | Run Playwright end-to-end tests |
| `npm run test:watch` | Run unit tests in watch mode |
| `npm run format` | Format the codebase with Biome |
| `npm run format:check` | Check formatting without writing changes |

Before opening a pull request, make sure these pass:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

End-to-end tests should be run against a non-production environment.

## Deployment

### Vercel (Recommended)

1. **Import the repository** at [vercel.com](https://vercel.com) and add the same environment variables used locally. Set `NEXT_PUBLIC_SITE_URL` to your production URL.

2. **Configure Supabase Auth URLs:**
   - In **Authentication -> URL Configuration**, set **Site URL** to your production URL
   - Add `https://your-app.vercel.app/auth/callback` to **Redirect URLs**
   - If you use Turnstile, enable it under **Authentication -> Attack Protection** once the deployment is live

3. **Enable Realtime:** In **Database -> Replication**, enable replication for the tables used by the leaderboard, chat, and multiplayer features (created by the migrations).

### Docker

A Docker Compose setup with an Nginx reverse proxy is also supported for self-hosting.

## Troubleshooting

<details>
<summary><b>"new row violates row-level security policy"</b></summary>

Direct browser writes to protected tables are intentionally blocked. All writes go through the app's API, and all migrations in `supabase/migrations/` must be applied in order.
</details>

<details>
<summary><b>Turnstile verification fails</b></summary>

1. Check that the site key and secret key belong to the same Turnstile widget and that your hostname is listed on it.
2. Check that the Supabase Turnstile setting uses the same secret key.
3. Redeploy after changing environment variables.
</details>

<details>
<summary><b>Scores not saving</b></summary>

1. Guests only see local results. Sign in to save runs and appear on the leaderboard.
2. Confirm all migrations have been applied.
3. Check the server logs for errors.
</details>

<details>
<summary><b>Rate limit error (429)</b></summary>

You are sending requests too quickly. Wait for the `Retry-After` interval and try again.
</details>

<details>
<summary><b>Leaderboard looks out of date</b></summary>

If you use Redis and changed cached data manually, clear the leaderboard cache keys and reload the leaderboard to repopulate from the database.
</details>

## Roadmap

### Shipped
- Typing test with multiple durations, English and Vietnamese (beta) word lists, and server-verified scores
- Global leaderboard with live updates
- Ranked 1v1 multiplayer with ELO matchmaking
- WRCoins and a theme shop
- Real-time global chat
- Admin tooling and error tracking

### Planned
- Configurable test modes (punctuation, numbers, word count, custom text)
- Settings page (caret style, sound, font size)
- Personal bests and historical trend charts
- Password reset and self-service account deletion

## Contributing

Contributions are welcome. Open an issue to discuss larger changes first, and make sure the checks listed under **Development** pass before submitting a pull request.

## License

Released under the MIT License.

## Support

- **Issues**: [GitHub Issues](https://github.com/lazzerex/WordRush/issues)
- **Discussions**: [GitHub Discussions](https://github.com/lazzerex/WordRush/discussions)
- **Live Demo**: [wordrush-io.vercel.app](https://wordrush-io.vercel.app/)
