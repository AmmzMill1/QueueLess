# QueueLess development guide

## Local database and authentication

Use Node.js 24 or later, pnpm 11.25.0, Docker with a running Linux container engine, and the Supabase CLI. From the project root in PowerShell:

```powershell
pnpm install --frozen-lockfile
supabase start
supabase status -o env
Copy-Item .env.example .env.local
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Fill in `.env.local` using the local API and database URLs and the publishable and secret keys from the CLI. Older versions label the keys `ANON_KEY` and `SERVICE_ROLE_KEY`. Set `APP_SECRET` to the generated value and set `APP_ORIGIN` to the exact browser origin, including the port.

The local stack applies SQL migrations on first startup. Set `QUEUELESS_DEMO=1` and choose a local `DEMO_PASSWORD` of at least 12 characters. Then run:

```powershell
pnpm seed
pnpm dev
```

Open the [guest join page](http://localhost:3000/join/demo) and [owner sign-in](http://localhost:3000/owner) in separate browser sessions. Sign in as `owner@queueless.test` with the password you chose when first seeding. The owner can print a guest QR sign under **Settings → QR and display**.

QueueLess polls snapshots by default. To enable private Realtime revision hints, configure a compatible local legacy JWT signing secret in `SUPABASE_JWT_SECRET` and run `pnpm outbox` separately.

## Tests and build

```powershell
pnpm lint
pnpm build
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
```

The queue tests apply migrations to a fresh embedded PostgreSQL database and cover queue order, permissions, price retention, and wait forecasts. For the browser flow, create an empty disposable PostgreSQL database. The database user needs permission to create roles and schemas. Use a fresh database for each run.

```powershell
$env:QUEUELESS_BROWSER_DATABASE = 'postgresql://USER:PASSWORD@127.0.0.1:54322/queueless_browser_test'
pnpm test:e2e --grep 'shared queue'
```

Set `QUEUELESS_E2E_PRODUCTION=1` after building to run against the production server and check the service worker. Set `QUEUELESS_BROWSER` to an installed Edge or Chromium executable to use it in place of the Playwright browser. Set `QUEUELESS_TEST_DATABASE` to a different empty disposable PostgreSQL database to run `pnpm test` on native PostgreSQL.

The core flows have been exercised with local PostgreSQL and a loopback Auth fixture. Docker-backed Supabase Auth and private Realtime delivery still need an end-to-end run. The [original specs](../specs/) record the initial design. The current app uses a single owner login for salon operations.
