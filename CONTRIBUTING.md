# Contributing to WordRush

By participating in this project, you agree to abide by the [Code of Conduct](CODE_OF_CONDUCT.md). For security vulnerabilities, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Prerequisites

- Node.js 22+
- A non-production Supabase project (for running the app locally)
- Optional: Upstash Redis database and Cloudflare Turnstile widget keys

Never run write tests, Playwright E2E specs, or SQL migrations against production credentials.

## Local Setup

1. Fork the repository and clone your fork:
   ```bash
   git clone https://github.com/<your-username>/WordRush.git
   cd WordRush
   npm ci
   ```
2. Copy `.env.example` to `.env.local` and fill in your local/staging Supabase values:
   ```bash
   cp .env.example .env.local
   ```
3. Apply the SQL migrations in `supabase/migrations/` in chronological order, followed by `supabase/seed.sql`.
4. Start the development server:
   ```bash
   npm run dev
   ```

## Workflow

1. Create a focused branch from `main`:
   ```bash
   git checkout -b fix/short-description
   ```
2. Keep changes scoped to one logical concern. Avoid unrelated formatting or refactors.
3. Add or update unit/route tests in `src/**/*.test.ts` for any bug fix or new behavior.
4. Run all required verification checks before opening a pull request:
   ```bash
   npm run format:check
   npm run lint
   npm run typecheck
   npm run test:coverage
   npm run build
   ```
   If you have a non-production environment configured in `.env.local`, also run:
   ```bash
   npm run test:e2e
   ```

## Commit Style

Use concise imperative commit subjects under 72 characters following Conventional Commits:

- `feat:` new user-facing capability
- `fix:` bug fix or security patch
- `refactor:` internal restructuring with no behavior change
- `style:` UI/CSS/layout changes
- `test:` test additions or fixes
- `docs:` documentation updates
- `chore:` tooling, dependencies, or CI updates

## Database & Environment Changes

- Place schema, RLS, or RPC changes in a new timestamped file under `supabase/migrations/`.
- Include rollback steps and any new environment variable names (also added to `.env.example`) in your pull request description.
- Never commit secrets, `.env.local`, or production data.
