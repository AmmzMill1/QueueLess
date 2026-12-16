# QueueLess Product Requirements Document

**Version 1.0 · Proposed MVP · 28 November 2026**

QueueLess helps local Indian salons and barbershops run one live queue for guests who scan a QR code, customers who join remotely and people who walk in without a smartphone. Customers get a token, a count of people ahead and an estimated wait range. Staff manage the queue from a phone or shared tablet, and owners configure services and staffing.

## Goals and pilot measures

- Give each admission channel the same queue rules. A staff-entered walk-in receives the same treatment as a digital guest.
- Keep routine chair work to **Start service** and **Complete service**. Calling, recording changes and handling exceptions are available when needed.
- Learn chair-occupancy durations from recorded service bundles and timestamps. Refresh estimates as work, staffing and queue conditions change.
- Pilot measures include admissions by channel, abandonment and no-shows, percentage of started tickets completed with usable timings, median absolute ETA error and displayed range coverage. Compare against a configured-duration baseline using the ETA captured when each ticket joined and actual time from join to start. Report sample counts and excluded outcomes. Establish accuracy targets after observing real data.

## People and responsibilities

| Role | Main actions |
|---|---|
| Guest | Select services, join without an account, track a private ticket, edit while waiting and cancel before start |
| Reception or queue operator | Enter walk-ins, call or requeue guests, edit before start, manage the floor and resolve exceptions |
| Barber | View requested services, start and complete work, add an eligible service during a visit and set chair availability |
| Owner | Manage salon settings, bilingual services, staff permissions and skills, QR and display access, and pilot metrics |
| Public display viewer | See called and in-service token codes on a salon screen |

## Requirements and acceptance criteria

### QL-01 · Salon setup and availability

An owner configures a location, opening hours, guest admission mode, services with English and Hindi labels, initial duration per service, and barbers with eligible services. A service can be retired without invalidating existing tickets. A barber is available, busy, on break or off duty. Busy is derived from active work. Break or off-duty can be scheduled after the current assignment but cannot silently release it. Closing or pausing intake preserves the ability to serve the existing queue.

**Accept when** an owner can set up a salon with two barbers and print a QR sign, and pausing intake prevents new joins while existing tickets remain actionable.

### QL-02 · Admission, service selection and recovery

The sign QR opens the salon join page in the browser. A shared remote link opens the remote entry route when the owner enables it. Neither link proves physical presence. Customers select one or more distinct services before submission. A staff-entered walk-in uses the same service menu and gets a token that staff can say aloud or write down. Display codes are distinct from private tracking links. Guests can reopen a saved link or the stored ticket on the original browser. The salon remains the fallback for a lost link.

**Accept when** the three channels produce tickets in the same ordered queue, repeated submission creates one ticket, and a walk-in can follow the public display without a phone.

### QL-03 · Queue order, dispatch and attendance

Queue order is by admission sequence across channels. For each available barber, the oldest waiting ticket that this barber can serve is eligible to be called or started. An older ticket may be bypassed when this barber lacks a required service skill. One barber must cover the entire bundle. Called tickets reserve one barber while the guest has a chance to arrive. A proposed five-minute grace period starts at call. Upon expiry staff can mark the ticket no-show or release it to the tail, with the same token and a recorded reason. Staff may start an eligible waiting ticket directly when no call is needed. Called tickets remain ahead of waiting tickets for the count shown to later guests if they originally precede them.

**Accept when** two barbers acting simultaneously cannot claim the same token, a later compatible ticket can move while an earlier incompatible one waits, and an expired call can be resolved without creating a duplicate ticket.

### QL-04 · Service edits and chair timestamps

For waiting tickets, guests or staff may replace the service selection while retaining queue order. Validate current service availability and ensure at least one rostered barber is qualified for the resulting bundle. Called tickets may be edited by staff if the assigned barber can still perform the bundle. Staff release the call back to its original position before an incompatible pre-start edit. While in service, the assigned barber or owner can add eligible services with an audit trail. The chair visit stays open with its original start time. A service cannot be removed after start through the normal flow. Owners can flag mistaken completions or unreliable timing with a reason so those records are excluded from learning.

**Accept when** a haircut plus beard trim is visible before Start, an added head massage updates queue estimates during work, and Complete records one elapsed duration against the final bundle while preserving the original selection and edits.

### QL-05 · Statistical ETA and live tracking

Display time until service begins as a rounded range with the count ahead and a freshness indicator. The count covers earlier waiting or called tickets and excludes active work. Skill eligibility can cause that count and service order to differ. Start from owner-configured durations, then learn from completed visits by service or exact bundle, with barber-specific estimates once sufficient history exists. Simulate parallel chairs. Recalculate after joins, edits, starts, completions, cancellations, calls, no-shows and staffing changes, and periodically while a salon queue is active. Show ETA unavailable when no eligible on-duty barber can be projected. Guests must see called, in service and terminal states as well as waiting.

**Accept when** separate customer and staff devices converge after updates and reconnect, an overdue service no longer displays zero work remaining, and a guest sees a stale indicator during prolonged loss of updates.

### QL-06 · Business and public views

Staff see live active chairs, ordered tokens and requested services. Owners see completed visit counts, wait time summaries and forecast error with sample size. The optional public-board link shows only called and active token codes. Guests see only their own ticket details. Show an in-page alert when a guest is called. Background alerts are a later feature.

**Accept when** the owner can show a token-only board, a guest can switch between English and Hindi, and a waiting customer sees the call on an open ticket page.

## Lifecycle and exception rules

| State | Allowed next states |
|---|---|
| Waiting | Called, In service, Cancelled |
| Called | Waiting, In service, Cancelled, No-show |
| In service | Completed, Voided by owner with reason |
| Completed, Cancelled, No-show, Voided | Terminal |

Guest cancellation is allowed in Waiting or Called and releases any reservation. Staff release before grace expiry returns a called ticket to its original position. Requeue after expiry moves it to the tail. Only staff can mark no-show and only after expiry. A busy barber stays unavailable until their active ticket is completed or voided. Disable new guest joins when nobody is on duty, but preserve existing tickets and let staff record walk-ins while paused or unstaffed if eligible services remain on the roster. Provide explicit errors for stale edits, closed admissions, capacity reached and ineligible or deactivated services.

## Quality targets and launch checks

- Pilot design load per location is 100 active tickets, 10 barbers and 30 connected viewers. Target 95% of successful changes visible within five seconds on connected devices under that load. Use 15-second fallback polling and mark data stale after 45 seconds without a successful refresh.
- Support mobile browser use, keyboard and screen-reader navigation, Hindi script, and larger text. Keep current ticket state legible during a connection interruption and require a confirmed server response for writes.
- Pilot with real staff to verify the join-to-chair workflow, mixed admission, add-ons, no-show handling and recovery. Use fabricated records for the portfolio demo and label them.

## Assumptions, limitations and future scope

The MVP is salon-first, with one queue per location and one continuous chair visit per ticket. English and Hindi, a lightweight PWA, remote joining as an owner opt-in, the five-minute grace and the pilot load targets are planning defaults. Staff roles may share a device using an authorized account. Owner analytics are operational summaries. A pilot should confirm remote intake limits, grace timing, service labels and data retention before a public launch.

Estimates depend on recorded actions. Missing Start or Complete events, unrecorded add-ons, late arrivals and staffing changes can distort estimates. A multi-service visit yields one duration for the entire bundle. Hair colouring can be modeled as continuous occupancy, which may overstate chair usage during passive processing. A stale warning detects communication failures, while overdue feedback helps staff notice missed actions. The app has no physical observation of chairs or customers.

Appointments, payments, business discovery, phone verification, SMS or web push, automatic check-in, multi-chair handoffs, resource phases, multi-branch reporting and other industries are outside this MVP.

Source discussion · [Project Ideas for Resume](chatgpt-conversation://6b0a79b5-0094-83e8-bbf3-03f64b5b61da)
