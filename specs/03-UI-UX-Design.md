# QueueLess UI/UX Design Specification

**Version 1.0 · Proposed MVP · [PRD](01-Product-Requirements.md) · [Architecture](02-Technical-Architecture.md)**

Design for a guest reading a phone outdoors and a barber tapping a shared device between customers. Put the current status and next action first. Use English and Hindi across customer, staff, owner and public-board views.

## Navigation and responsive layout

| Audience | Entry and navigation |
|---|---|
| Guest | QR or remote link → salon join → service selection → private ticket. Use a single-column flow with language picker and an accessible back action |
| Staff | Sign in → location selector for members of multiple salons → live queue. Keep My chair and Add walk-in reachable from the queue header |
| Owner | Queue → Services, Staff, Salon settings, QR and display, Metrics. Use a desktop side navigation or a labeled mobile menu |
| Public board | Owner-issued link opens a full-screen status display with a prominent freshness state |

Use 16 px mobile gutters and a 520 px maximum guest content width. Staff screens use a stacked chair and queue layout on phones and side-by-side panels when both fit. Keep the primary action visible at 360 px without overlapping content or operating system controls. Public display uses large type and a responsive two-column layout for Called and In service, stacking on narrow screens.

## Visual and interaction system

Use a pale neutral background (#F6F7F4), white surfaces, near-black text (#18221E) and deep green primary actions (#14543D) with white text. Use dark amber for warnings and dark red for errors, with a text label and optional icon. Use a visible focus ring and verify contrast against actual backgrounds. Set Latin type in Inter with a system fallback and Devanagari in Noto Sans Devanagari with script-aware fallbacks. Body text is at least 16 px. Use tabular numbers for times and tokens, with the guest token at 32–40 px. Use 8 px layout increments, 12 px card corners and 44 px minimum touch targets.

Use visible labels for controls, meaningful heading order, keyboard navigation, focus restoration after dialogs and reduced-motion support. Announce meaningful status changes in a polite live region and announce a new call once prominently. Avoid announcing every countdown tick. Test text expansion and Devanagari wrapping with actual translations and browser zoom. Preserve the selected language locally and use locale-aware dates and times. Example labels include Join queue / कतार में जुड़ें and Start service / सेवा शुरू करें. Obtain native-speaker review before pilot use.

## Guest screens

### Salon join and service selection

Show salon name, intake status, arrival guidance and bilingual language control. Display services as selectable rows with name, configured duration and checkbox. Keep the selected count and Join queue button below the list. Use example services Regular haircut, Beard trim, Head massage and Hair colouring. Display the configured time for each service separately from the queue wait estimate. Disable submit until there is a selection. Preserve selection through recoverable failures. Loading shows skeleton rows or a status message. Closed or paused intake, disabled remote joining, no on-duty staff and full queue each show specific text with a refresh action. Unknown salon links provide an error and a route to retry via the salon.

### Private ticket

Show token, state and updated time at the top. Waiting shows an estimated range in minutes, the number ahead and the selected services. Include helper text explaining that some barbers handle different services. Actions are Save ticket link, Change services and Cancel ticket. Open the same service selector for edits with the current bundle selected. Explain that a waiting edit keeps the guest's queue order. Cancellation needs confirmation and removes the ticket from the queue.

| Ticket state | Guest presentation |
|---|---|
| Waiting | Estimated wait, people ahead and controls. Show “Wait estimate unavailable” when a range cannot be computed |
| Called | “It’s your turn” with go-to-salon or chair instructions and the server-based deadline. Disable guest service edits |
| Call expired | Ask the guest to speak to staff. Keep the token and indicate that staff resolution is pending |
| In service | Show current services, including staff-recorded additions, and current status |
| Completed | Show completion and token with no active queue controls |
| Cancelled, No-show or Voided | Show a clear terminal message and link back to the salon join page |
| Private link invalid or expired | Explain how to reopen the saved link or contact the salon. Keep ticket details hidden |

Keep the last successful projection during a connection interruption. After 45 seconds show “Updates paused” with the last update time and a Retry button. Treat a submitted command with unknown outcome as pending and offer a safe retry. Refresh the ticket after a version conflict and keep any unsaved selection available for review.

## Staff screens

### Live queue and My chair

Show a location header, freshness indicator, Add walk-in and a list ordered by admission. Each row shows token, requested services, source and state. Mark the oldest eligible candidate for the selected available barber. Explain when a ticket needs skills the chosen barber lacks. A chair card has the current token and selected services, plus the next relevant action. Allow Call next or Start service for the oldest compatible waiting ticket. Called cards show the deadline, Start service and staff release. After expiry expose Requeue at end and Mark no-show, with the consequence explained.

During service show the server-derived elapsed timer, selected services, Add service and Complete service. Add service opens a filtered selection sheet with a before-and-after bundle and Save. One tap completes the ordinary visit, with pending feedback until committed and a success state returning the chair to availability or its scheduled break. An owner can flag unreliable timings or void an active visit through a reason dialog. Errors explain conflicts and refresh the board. Disable duplicate taps while pending.

### Walk-in entry and availability

Walk-in entry mirrors the service picker, with staff entering the requested bundle. The success view shows a large token and an action to return to the queue. Staff can read the token aloud or write it down. Provide availability controls for available, break and off-duty. Busy is displayed from the assignment. For an active visit, offer to apply the requested availability after completion, with feedback on the active chair card.

## Owner screens

- **Services** shows bilingual names, duration, status and edit controls. Deactivation explains that existing ticket history is preserved.
- **Staff** shows active members, roles, barbers and skill assignments. Explain blocked edits that would strand a bundle or invalidate a chair assignment.
- **Salon settings** includes hours, admission pause, remote toggle, capacity, grace period and time zone. Validate the form and show saved or unsaved state.
- **QR and display** shows a printable join sign with salon name, QR, a short visible URL and a walk-in instruction. Preview and verify print contrast. Offer separately labeled remote link and public display controls. Rotation replaces the board link and asks for confirmation.
- **Metrics** shows date range, completed counts, wait summaries, no-show and cancellation counts, ETA error and coverage with counts and baseline comparison. Empty estimates show “Collecting data” with the eligible sample count.

## Public display

Show the salon name, Called tokens and In-service tokens. Show an empty message when neither list contains a token. Keep the previous display visible with a stale banner if updates fail, and offer reload when connected. Display no guest names, services or private links. Test readability from the salon seating area.

## Design verification and limits

Review the complete flow at 360 px, tablet, desktop and on a shared display. Test keyboard-only use, screen-reader status announcements, 200% zoom, English and Hindi layouts, conflict errors, and loss of connection. Color, spacing and copy are proposed design choices. Screen layouts are specified in text for implementation. The open guest page can announce a call. Guests who close it depend on reopening their ticket or hearing the salon call.
