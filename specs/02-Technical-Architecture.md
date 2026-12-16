# QueueLess Technical Architecture

**Version 1.0 · Proposed MVP · Companion to the [PRD](01-Product-Requirements.md)**

## System and deployment

Use a TypeScript Next.js PWA with Tailwind, PostgreSQL and Supabase Auth for owner and staff identities. Keep domain rules on the server and enforce write consistency in PostgreSQL. Use private Supabase Realtime broadcasts for revision hints, with HTTP snapshots as the source of truth. Run the web app and local database on Windows using Node and a Docker-backed local Supabase setup. Pin compatible versions and commit the lockfile. Hosted deployment can use a Next.js-capable host and managed PostgreSQL with HTTPS, migrations, backups and separate staging credentials. Confirm service terms, costs and capacity before choosing a pilot host.

A customer scans a static sign QR, opens the salon join route and submits a service bundle. The API commits the ticket and revision, then the client fetches its own projection. Staff mutations use the same write path and trigger refreshed guest, staff and board projections. ETA is calculated server-side on snapshot reads so elapsed time can change the result even when there are no writes.

## Persistence

All salon-owned relations carry salon_id. Use composite foreign keys to keep related rows within the same salon. Store times in UTC and render in the salon's IANA zone, initially Asia/Kolkata. Use injected clocks for tests and server/database time for production mutations.

| Relation | Important fields and constraints |
|---|---|
| salons | ID, public slug, labels, IANA time zone, intake settings, capacity, remote limits, queue revision, next sequence |
| salon_hours | Local weekday windows and optional date overrides |
| memberships | Salon, authenticated user, owner/operator/barber role, active flag, linked chair identity where applicable |
| barbers and barber_skills | Barber ID, salon, availability, pending post-visit status and allowed service IDs |
| services | Stable ID, bilingual labels, configured duration, active flag |
| tickets | Internal ID, public display code unique within salon, channel, stage, order sequence, ticket version, barber ID where assigned, called/deadline/started/completed timestamps, training eligibility |
| ticket_services | Current bundle with stable IDs plus snapshotted names and duration defaults. One row per distinct service |
| ticket_events | Immutable event with actor, timestamp, previous and next state, edit delta and reason where required. Admission event preserves original selection |
| visit_samples | Ticket-unique completed duration, final canonical bundle, barber, completion timestamp and exclusion state |
| join_forecasts | Ticket-unique initial prediction, baseline prediction, version and timestamp for later outcome evaluation |
| request_keys | Actor or guest-session scope, operation, key, request hash and protected replay response with expiry |
| revision_outbox | Salon, revision, creation time and publication status |

Store private tracking credentials as hashes and issue cryptographically random secrets with at least 128 bits of entropy. Exchange a shareable tracking link for a ticket-scoped credential without exposing it in referrer headers or routine logs. A link can carry its secret in a URL fragment and exchange it with a POST. Keep replay material needed to restore the same join result short-lived and encrypted. Store a public-board credential separately and allow the owner to rotate it. The board credential authorizes only a token-only projection.

## Commands and consistency

Validate input, resolve the actor, lock the salon row and re-read relevant tickets and staffing before applying a mutation. For the proposed pilot scale this serializes conflicting operations per salon. All paths affecting dispatch use this lock. Use a partial unique index on salon and barber for Called or In service to protect reservations. Allocate the order sequence in the same transaction as admission or tail requeue. Direct start and call verify the target is the oldest compatible waiting ticket under the lock. Starting a called ticket requires its reserving barber and a live call. After expiry the operator must resolve the call first. Skill or roster edits may not invalidate an existing reservation, active assignment or a queued bundle's last rostered match. Marking a barber off duty is permitted and can make estimates unavailable.

Require idempotency keys on mutations and expected ticket versions on ticket edits and actions. Check authorized idempotent replays before rejecting an old version. Reject key reuse with a different payload. Return a conflict with enough information to reload the current view. Apply state, service revision, visit sample, audit event and outbox insert atomically. Complete and void release the chair and apply pending availability. Excluding a completed sample remains an audited correction. No-show expiry is derived from server time, and it does not release capacity until a staff resolution.

## HTTP interface

| Route | Projection or command |
|---|---|
| GET /api/salons/{slug}/join | Public availability, active services, intake messaging |
| POST /api/salons/{slug}/tickets | Guest admission with channel route, bundle and idempotency key |
| POST /api/ticket-access | Exchange private tracking secret for scoped access |
| GET /api/tickets/{id} | Private token, status, bundle, count ahead, ETA bounds, deadline, server time and revision |
| PATCH /api/tickets/{id}/services | Replace waiting bundle. Staff active add uses its own command |
| POST /api/tickets/{id}/cancel | Guest or staff cancellation before start |
| GET /api/staff/salons/{id}/queue | Staff queue, assigned chairs, skills and permitted actions |
| POST /api/staff/salons/{id}/walk-ins | Staff admission with same sequencer |
| POST /api/staff/tickets/{id}/actions | Explicit action enum for call, start, release, tail requeue, no-show, add service, complete, void and exclude sample |
| PATCH /api/staff/barbers/{id}/availability | Immediate or post-visit status change |
| GET and PATCH /api/owner/salons/{id}/settings | Services, hours, roster, skill and admission configuration via validated commands |
| GET /api/owner/salons/{id}/metrics | Aggregated queue and forecast metrics |
| GET /api/board/{id} | Authorized called and active token codes only |

Set private responses to no-store, validate session and membership on every request, and use same-origin cookie protections and origin checks for writes. Limit admission by salon, browser session and IP with thresholds configurable for the pilot. Use structured errors for validation, denied access, state conflict, capacity and rate limit. Route authorization must also check that a barber acts on an eligible or assigned ticket. Scope database grants and row policies to deny direct client mutations. Keep service credentials server-side, redact tracking secrets and apply retention to closed tickets, audits, idempotency records and logs. Pilot retention requires owner agreement.

## ETA model

1. Form a canonical bundle key by sorting stable service IDs. For eligible completed visits use elapsed chair time. Discard invalid timestamps, voids, flagged mistakes and rows outside an initial configurable plausibility band of 1–480 minutes. Preserve audit records. Query the latest 100 eligible observations per group from the last 90 days.
2. Cold start uses the sum of configured service durations. Use three duration scenarios with multipliers 0.75, 1.00 and 1.35. With at least 10 exact salon bundle observations, use empirical P20, median and P80, shrunk toward the configured scenarios with weight n/(n+10). For a sparse multi-service bundle, compose independently estimated single-service scenarios from actual single-service records. With at least 15 exact barber-bundle observations, blend that barber's quantiles toward the salon estimate using n/(n+15). Use linear interpolation for empirical quantiles and keep scenarios ordered.
3. An available barber starts with zero backlog. For a busy barber use the same model for their final recorded bundle as currently known. With at least five comparable observations longer than elapsed time, use quantiles of their residual durations. Otherwise subtract elapsed time from each scenario with positive fallback floors of 5, 10 and 15 minutes. A called ticket blocks its reserved chair through the remaining grace plus estimated service time. An expired unresolved call blocks its chair from the simulation and prompts staff action. Exclude break and off-duty barbers and barbers due to leave after their current visit.
4. For each of the three scenarios process waiting tickets in order. Assign each to the eligible projected chair with earliest availability, using stable barber ID as a tie-breaker. If no eligible projected chair exists, mark that ticket unavailable and continue simulating other tickets. Each assignment advances only the chosen barber's availability. For salon scale a filtered scan of the chairs is sufficient, with O(3 × tickets × barbers) work after duration estimates are prepared.
5. Convert the three projected starts to elapsed waits. Use the minimum and maximum as scenario bounds and round outward to five-minute steps, widening a collapsed interval by five minutes. These bounds represent modeled scenarios. Dispatch may differ and the bounds require calibration. Store the admission forecast and a baseline with the same dispatch policy and configured durations. Evaluate predictions against actual join-to-start minutes for tickets that start. For error use the rounded displayed range midpoint, and report range coverage, sample size and no-show or cancellation counts separately.

Example with interchangeable available-at offsets of 5 and 12 minutes, followed by a 20-minute haircut and a 10-minute beard trim. The haircut starts on the first chair at minute 5, the trim on the second at minute 12, and a third compatible guest can start on the second at minute 22 in this scenario. In production the three scenarios produce the displayed range.

## Synchronization and failure recovery

A committed mutation increments the salon revision. An outbox worker publishes revision hints promptly and retries failed publishes. Hints carry no customer data. Private subscriptions are scoped to the authorized salon or ticket through short-lived purpose-scoped tokens. Refetch on hint, reconnect, page visibility and a 15-second timer. While queue work is active, the timer also refreshes time-driven predictions. Coalesce duplicate hints and use revision plus snapshot generation time to discard out-of-order responses. After 45 seconds without a successful refresh, keep the last view with a stale indicator. Use a PWA shell and static asset cache only. An offline write shows as unconfirmed until the server acknowledges it, and its retry reuses the same key.

## Verification and operational limits

Unit test eligibility, state transitions, late-service residuals, fallback hierarchy and deterministic scheduling. Use real PostgreSQL integration tests for competing starts, replay, rollback, cross-salon access and history exclusions. Use multi-browser tests for both languages, private guest access, board redaction, reconnect and a mixed queue. Measure update latency at the PRD design load. Track command failures, update lag, overdue visits and forecast sample coverage without logging secrets. Keep a deterministic demo seed isolated from pilot data.

The model assumes one uninterrupted visit per ticket and has limited visibility into temporary absence, unrecorded work and interruptible services. The defaults above are proposed engineering parameters. Predictive accuracy and deployment reliability require real operating data and environment verification.
