# Review: a11y + dashboard CTA stake (2b082ca, c73b075, 0e94447, 04cbe47)

First pass was a read-only review. The follow-up fixes below are now implemented and VERIFIED (typecheck, lint, vitest, Playwright; see the end).

## Findings

### 1. FIXED, VERIFIED - PrimaryCta hides the stake from screen readers and fails label-in-name
`src/components/dashboard-kit.tsx` (PrimaryCta, added in 0e94447)
- `aria-label={label}` overrode the content. Screen readers announced "New appointment" and never the stake. `title` was the only other channel. It is a hover tooltip, is not reliably announced, and does not exist on touch.
- On hover/focus the visible text became "New appointment · 6 slots free today", but the accessible name stayed "New appointment". The name does not contain the visible text, which fails WCAG 2.5.3 (Label in Name) for voice-control users.
- Touch (390px) never sees the stake: there is no hover, and `focus-visible` rarely fires on tap.
- Fix: dropped `aria-label` and `title`. The label span is always rendered. The stake is a second span that is `sr-only` at rest and `not-sr-only` on `group-hover` / `group-focus-visible`. It is always in the accessibility tree, so the name is "New appointment · 6 slots free today" and the visible text is always a prefix of it. The dashboard now passes only the suffix ("6 slots free today") as `stake`.
- Touch: below `lg` the same text is also shown as an always-visible `aria-hidden` caption under the button (outside the link, so the accessible name is not doubled). The inline hover/focus reveal now applies at `lg` and up only. VERIFIED by e2e at 1440 (hover) and 390 (caption, name not doubled).

### 2. FIXED, VERIFIED - the e2e test locked in the 2.5.3 failure
`tests/e2e/a11y.spec.ts` ("primary CTA stake" block)
- It asserted `toHaveAccessibleName("New invoice")` while the visible text changed, so it enforced the defect. It also asserted `title`.
- Rewritten: the name must match `/^New invoice · .*pending dues$/`, and the stake span must be <=1px wide at rest and >20px wide on hover.
- The physio test now asserts that no stake span exists. Before, it only asserted there was no `title`.

### 3. FIXED, VERIFIED - free-slot count overstated free slots for soft-deleted patients
`src/app/(app)/dashboard/page.tsx` (stake block builds `booked` from `queue`), `src/server/queries.ts:29`
- `queueFor` inner-joins patients with `isNull(patients.deletedAt)`. `bookAppointment` (`src/server/queue.ts:55-59`) does not filter on the patient, so a scheduled appointment of a soft-deleted patient still blocks the slot there.
- Scenario: a patient with a 10:00 booking is soft-deleted. The CTA counts 10:00 as free, but booking it throws "slot already booked".
- Fix: query booked times with the same predicate as `bookAppointment` (doctor, date, status NOT IN cancelled/no_show) and no patient join.
- Fix: `slotHeld()` in `src/server/queue.ts` is the single predicate (date, optional doctor, status NOT IN cancelled/no_show, no patient join). `bookAppointment` and the new `heldSlots()` both use it, and the dashboard counts from `heldSlots`. Integration test in `tests/unit/services.test.ts` (soft-deleted patient's booking still holds the slot; cancelling frees it).

### 4. FIXED, VERIFIED - free-slot logic (`src/lib/free-slots.ts`)
- Timezone is correct. `istTime()` and `todayIST()` use `Intl` with `Asia/Kolkata`, so a UTC server on Vercel is fine. `t > now` compares zero-padded "HH:MM" strings, which is correct. VERIFIED by reading `src/lib/time.ts`.
- The closing time is exclusive (`m < end`), so there is no off-by-one at close.
- Closed days, clinic leave (`doctorId: "all"`) and per-doctor leave match `assertDoctor`. No separate holiday list exists apart from `leaves`.
- A slot is dropped the minute it starts (10:00 is gone at 10:00). `bookAppointment` accepts any time today, so a walk-in can still book it. This is a product choice, not a defect.
- If two sessions overlap, `slotTimes` emits duplicate times and they get double counted. I did not check whether the settings UI prevents overlap. FIXED: `slotTimes` now dedupes and sorts.
- Appointments with a null `doctorId` or null `time` take no slot, which matches the clash check.
- Test gaps in `tests/unit/free-slots.test.ts`: no case for `now` exactly on a slot, a "10:00:00" time string, two sessions, or a non-working weekday combined with a leave. Added unit tests for all four (now exactly on a slot, "10:00:00", two and overlapping sessions, non-working weekday plus leave).

### 5. Pending dues: right sum and scope (no defect)
`src/app/(app)/dashboard/page.tsx:74`
- The SQL is identical to the billing page total (`src/app/(app)/billing/page.tsx:29`), so the CTA and the billing page agree.
- It is gated by `billing.view`. The CTA only exists for `billing.create`, which is a subset (`src/lib/permissions.ts:29-30`).
- Roles are staff only (`src/lib/permissions.ts:1`). Patients have no dashboard, so no clinic-wide number reaches a patient. No role leakage found.
- The slot stake shows for roles with `appointments.manage` (admin, receptionist, doctor, nurse), who can already open the appointments page.
- Small gap: the SQL has no per-invoice clamp at 0 like `invoiceDue` (`src/lib/format.ts:84`). An overpaid partial invoice would reduce the total. `recordPayment` guards against that (`src/server/billing.ts:129`).

### 6. FIXED, VERIFIED - palette focus return also fired after navigation
`src/components/command-palette.tsx` (effect on `open`)
- Choosing an item calls `go()`, which closes the palette and runs `router.push`. The effect then refocuses the header trigger on the new page. Nothing moves focus to `main` after a route change.
- Impact: a keyboard user lands on the header button after navigating and tabs through the header again. Escape-close behaves correctly.
- Fix: `go()` sets a `navigating` ref; the restore effect skips, and a `usePathname` effect focuses `#main` after the route changes (same-route links focus `#main` directly). Escape/toggle close still restores the trigger. e2e: "choosing a palette page moves focus to #main".

### 7. Mobile menu and aria ids (no defect)
`src/components/nav.tsx`, `src/app/(app)/layout.tsx`
- `max-lg:invisible` with `transition-[transform,visibility]` removes the closed drawer from the tab order and the accessibility tree once the transition ends. On open, visibility flips immediately.
- `href="#main"` matches `id="main"`. No aria attribute points at a missing id.
- The menu button has `aria-expanded` but no `aria-controls`. Opening the drawer does not move focus into it or make the page inert. Neither was in scope of these commits.
- The "My account:" and "Open command palette:" sr-only prefixes keep the visible text inside the name (2.5.3 OK).

### 8. FIXED, VERIFIED - weak tests
`tests/e2e/a11y.spec.ts`
- "sidebar More ... Tab" now asserts focus actually leaves `nav[aria-label=Main]` onto a page element, and that Shift+Tab returns.
- "focus is visible" now accepts an outline or a box-shadow ring.
- Axe tests filter to serious and critical, and the label-content-name-mismatch rule is not on by default. That is why item 1 was not caught (still true; item 1 now has its own e2e).
- The billing stake test now creates its own unpaid invoice through the UI first.

### 9. React / hydration (no defect)
- PrimaryCta is a server-rendered component with no client Date use. `AutoRefresh` clears its interval. The palette key listener has cleanup. No hook-order problems found.
- The stake is computed per server render and refreshed every 20 s by `AutoRefresh`, so it can be up to 20 s stale.

## Verified vs not
- VERIFIED this session: `tsc --noEmit` clean, eslint clean, vitest 62/62, Playwright results in the final report/commit message.
- Still open (not in scope): findings 5 (clamp at 0 in the dues SQL, small) and 7 (no `aria-controls` on the menu button, no focus move into the open drawer). Axe label-content-name-mismatch is not enabled.
