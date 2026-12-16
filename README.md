# QueueLess

QueueLess is a mobile-first virtual queue for salons. Guests scan a QR code, choose services with prices and durations, and follow their estimated wait on a private ticket. The owner manages walk-ins, chairs, and the live queue from one dashboard. Guests can use the app in English or Hindi.

| Mobile guest join | Desktop owner dashboard |
| --- | --- |
| <img src="docs/screenshots/mobile-join.png" width="230" alt="Mobile demo showing popular services with a haircut selected and its price"> | <img src="docs/screenshots/owner-live-queue.png" width="610" alt="Owner dashboard with one visit in service and two walk-ins waiting"> |

**Demo status:** This is a portfolio project with a working local demo and synthetic salon data. The screenshots show the local demo. The core guest and owner flows have been exercised with PostgreSQL and a loopback Auth fixture. Docker-backed Supabase Auth and private Realtime delivery still need an end-to-end run.

## Stack

- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, and a service worker for the installable app shell.
- PostgreSQL 17 with SQL migrations, Supabase Auth for owner sign-in, and optional Supabase Realtime revision hints. HTTP snapshots provide queue updates with polling fallback.
- Playwright for browser tests and PGlite for the default database test suite.
- React Bits for selected interface animations. See [the upstream notice](docs/licenses/react-bits.md).

## Local setup

Use Node.js 24 or later, pnpm 11.25.0, Docker with a running Linux container engine, and the Supabase CLI. From the project root in PowerShell:

```powershell
pnpm install --frozen-lockfile
supabase start
supabase status -o env
Copy-Item .env.example .env.local
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Fill in `.env.local` with the local API and database URLs and the publishable and secret keys from the CLI. Older versions label the keys `ANON_KEY` and `SERVICE_ROLE_KEY`. Set `APP_SECRET` to the generated value and keep `APP_ORIGIN` equal to the exact browser origin, including the port. Leave `SUPABASE_JWT_SECRET` empty for polling, or configure the local legacy JWT signing secret and run `pnpm outbox` separately for private Realtime hints.

The local stack applies the SQL migrations on first startup. To seed the demo, set `QUEUELESS_DEMO=1` and choose a local `DEMO_PASSWORD` of at least 12 characters, then run:

```powershell
pnpm seed
pnpm dev
```

Open the [guest join page](http://localhost:3000/join/demo) and the [owner sign-in](http://localhost:3000/owner) in separate browser sessions. Sign in as `owner@queueless.test` with the password you chose when first seeding. The owner can print a guest QR sign under **Settings → QR and display**. Start with a haircut on the guest phone, add a beard-trim walk-in from the dashboard, and call the guest to see the ticket update.

## Queue estimates and price snapshots

- **Wait estimates** simulate eligible chairs working in parallel. The forecast uses queue order, chair availability, active work, and barber skills. It starts with configured service durations and can use eligible visit history once enough samples exist. Guests see a rounded range when a start time can be projected.
- **Price snapshots** store each service's quoted amount in paise when that line is added to a ticket. Later menu edits leave that line's quote intact. A service added again uses the current menu price. Free and unlisted prices are distinct.

## Checks

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
```

The queue tests apply the migrations to a fresh embedded PostgreSQL database and cover queue order, permissions, price retention, and wait forecasts. For the browser flow, create an empty disposable PostgreSQL database and point the test fixture to it. The database user needs permission to create roles and schemas. Use a fresh database for each run.

```powershell
$env:QUEUELESS_BROWSER_DATABASE = 'postgresql://USER:PASSWORD@127.0.0.1:54322/queueless_browser_test'
pnpm test:e2e --grep 'shared queue'
```

Set `QUEUELESS_E2E_PRODUCTION=1` after building to exercise the production server and service worker. To use an installed Edge browser, set `QUEUELESS_BROWSER` to its executable path. For a native database run of the queue tests, set `QUEUELESS_TEST_DATABASE` to another empty disposable PostgreSQL database before running `pnpm test`.

The [original project specs](specs/) document the initial product design. The implementation now uses a single owner login for salon operations.
