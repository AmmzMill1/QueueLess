# QueueLess Master Codex Prompt

Use this prompt in a Codex chat opened in the application project folder. Make these three editable specs available in that folder or attach them to the chat.

- [01 Product Requirements](01-Product-Requirements.md)
- [02 Technical Architecture](02-Technical-Architecture.md)
- [03 UI/UX Design Specification](03-UI-UX-Design.md)

## Prompt to paste

Build QueueLess, a working salon-first virtual queue PWA for local Indian salons and barbershops. Read the three companion specs before editing. The PRD governs scope and acceptance, the architecture governs data, state, ETA and synchronization, and the design spec governs interaction and presentation. Keep an implementation checklist keyed to QL-01 through QL-06. For material conflicts, preserve the acceptance behavior and document your interpretation. Ask only when the decision changes the product or essential access is missing.

Inspect the project and its instructions first. Preserve existing work and reuse suitable existing components. In an empty project, scaffold a TypeScript Next.js PWA with Tailwind and local PostgreSQL and Supabase services as specified. Pin compatible dependencies and provide Windows-friendly setup. Use real persistence and migrations. Use demo data only as an explicit seed. Keep credentials outside version control and document the required environment variables.

### Build and verify in order

1. **Foundation and salon setup.** Add migrations, tenant isolation, role-based staff login, salon settings, bilingual service catalog, barber skills and a deterministic demo seed. Confirm the database can be initialized from a clean local environment. Verify owner, operator and barber authorization paths.
2. **Admission and the shared queue.** Add QR and remote browser entry, guest service selection, private ticket recovery and staff walk-ins. Implement queue order, admission controls, idempotent joins, waiting edits and cancellation. Test all entry modes together. Verify that a walk-in needs no phone and that display codes grant no private access.
3. **Chair workflow.** Implement call grace and reservations, direct start, start and complete timestamps, staff-released calls, requeues, no-shows, availability and in-service add-ons. Preserve the original service request and final bundle in history. Test that competing staff requests cannot double-claim a ticket or occupy a chair twice. Ensure a rejected or retried command preserves a consistent state.
4. **Prediction and live delivery.** Implement configured defaults, learned bundle and barber duration estimates, residuals for overdue visits, three-scenario multi-barber simulation, rounded ranges, unavailable states, and join-time forecast and baseline capture. Add private revision hints, snapshot fallback, stale states and reconnect handling. Use the same real queue across customer, staff and display screens. Test synchronization across browser contexts.
5. **Usability and delivery.** Finish English and Hindi, responsive staff and owner views, a token-only board, printable QR, owner metrics and the PWA shell. Support an interruption with last-known state and safe retry. Run lint, type checks, build, test suites and the local end-to-end demo. Fix recoverable failures and rerun affected checks. Write setup and demo instructions with the exact commands used, test results and outstanding limitations.

### Acceptance scenarios to demonstrate

- A QR guest requests a haircut, an operator records a beard-trim walk-in, and a remote guest requests two services. They share one ordered queue and have distinct tokens. Repeated submission returns the original ticket.
- Two barbers with different skills take jobs concurrently. The oldest compatible waiting token advances for each. A competing claim returns a conflict or an idempotent replay as appropriate.
- A waiting guest changes services and keeps their position. A barber adds head massage during an active haircut, the ETA changes, and completion stores one whole-visit duration tied to the final bundle.
- A reservation expires. Staff requeue the guest at the tail or mark no-show. Completing, cancelling or releasing a reservation updates downstream estimates and projections as applicable.
- Sparse history uses configured fallbacks. Seeded eligible observations change forecasts. Long-running service retains a positive residual, and a ticket without a projected compatible barber shows ETA unavailable.
- During a network interruption the UI preserves its last confirmed state and marks it stale after the specified threshold. Reconnect restores current state. A retried mutation applies once.
- Disallowed access across salons and tickets fails. The public board exposes only called and in-service token codes. Both languages and keyboard flows work at phone and desktop widths.
- Check the PRD load and latency target with a repeatable local or staging run. Report measured results and environment details. State explicitly if the target could not be measured in the available environment.

### Delivery conditions

Provide a runnable local app, migration and seed commands, role/demo setup, test commands and a short guided demo. Include evidence of what ran and list any failures or unverified conditions. Document any changed assumptions, forecast limitations, and what a pilot must validate. Keep hosting optional unless separately authorized. If required tools or data are missing, finish independent work and identify the specific dependency and impact.

MVP scope is one queue per location and one continuous chair visit per ticket. Statistical learning uses measured whole visits. Business launch, pilot data, hosting costs and forecast accuracy depend on real operating conditions. Keep appointments, payments, external notifications, public discovery and other industries outside the build. Use an open-page call alert and label sample analytics as demo data.

Begin by reading the companion files and inspecting the workspace, then implement the first working slice and continue through the acceptance scenarios.
