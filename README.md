![QueueLess cover showing a demo guest ticket called to the counter](docs/branding/readme-cover.png)

# QueueLess

**A mobile-first virtual queue for salons.** Guests scan a QR code, choose their services, and see when it’s their turn. Owners manage walk-ins and chairs from one dashboard.

[See it in action](#see-it-in-action) · [How it works](#how-it-works) · [Run locally](#run-locally)

## See it in action

### 1. Join from a phone

<a href="docs/screenshots/mobile-join.png"><img src="docs/screenshots/mobile-join.png" width="350" alt="Demo Salon’s illustrated popular services with a 20-minute haircut selected at ₹250"></a>

The guest selects a ₹250 haircut and reviews the price before joining.

### 2. Call the guest from the dashboard

<a href="docs/screenshots/owner-live-queue.png"><img src="docs/screenshots/owner-live-queue.png" width="100%" alt="Owner dashboard showing Q003 called at the selected chair, Start service, and two walk-ins waiting"></a>

The owner calls Q003 from the selected chair. The dashboard shows who’s waiting and when the call expires.

### 3. See the ticket update

<a href="docs/screenshots/mobile-ticket-called.png"><img src="docs/screenshots/mobile-ticket-called.png" width="350" alt="Guest ticket Q003 in the Called state, with an instruction to show the token at the counter"></a>

Q003 now tells the guest to show their token at the counter.

## How it works

- **Estimates across eligible chairs.** The forecast considers queue order, chair availability, active work, and barber skills. If only one barber can do a haircut and is still finishing a visit, a free chair with a different barber may leave that guest’s wait unchanged.
- **Retained price quotes.** If a guest adds a ₹250 haircut, that line keeps its ₹250 quote even if the salon later raises the menu price to ₹300. Removing the line and adding it again uses the current price.

## Stack

Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, PostgreSQL 17, and Supabase Auth. Queue updates use HTTP snapshots with polling and optional Supabase Realtime hints. Tests use Playwright and PGlite. Selected animations use React Bits under its [upstream terms](docs/licenses/react-bits.md).

## Run locally

Use Node.js 24 or later, pnpm 11.25.0, Docker, and the Supabase CLI.

1. Run `pnpm install --frozen-lockfile` and `supabase start`.
2. Copy `.env.example` to `.env.local`. Set the local connection values and demo settings from the [development guide](docs/development.md#local-database-and-authentication).
3. Run `pnpm seed` and `pnpm dev`. Open the [guest join page](http://localhost:3000/join/demo) and [owner sign-in](http://localhost:3000/owner) in separate browser sessions.

See the [development guide](docs/development.md) for database setup, environment variables, and browser tests.

**Demo status.** QueueLess is a working local portfolio demo with synthetic data. The walkthrough uses PostgreSQL and a local Auth fixture. Docker-backed Supabase Auth and private Realtime delivery still need an end-to-end run.
