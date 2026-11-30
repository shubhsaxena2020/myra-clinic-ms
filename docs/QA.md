# QA and bug-hunt log

Date: 2026-11-29 (IST). Environments: local dev (PGlite demo DB) and production https://myra-clinic-ms.vercel.app (Postgres).

## Automated coverage
- **Unit (Vitest, 38 tests)**: Rx safety rules (allergy by class/component, duplicate NSAIDs incl. COX-2, NSAID + anticoagulant/renal/GI/elderly, tramadol + SSRI, topical exemption), PROM scoring (KOOS, ODI, QuickDASH, min answers, ranges), no-show heuristic bounds, number formats + counter scope per year/FY/month, mobile/ABHA normalisation, wa.me encoding, CSV formula-injection guard, IST day boundaries (00:30 IST = next day), FY rollover, age from DOB, invoice GST/discount math, invoice status, AI pseudonymisation, permission matrix, failed-login rate limiting; services on an in-memory Postgres: UHID sequence and validation, **12 concurrent walk-ins get 12 unique consecutive tokens**, walk-in idempotency, leave/holiday blocking, status lifecycle + optimistic concurrency (two simultaneous "start consult" → one wins), slot double-booking, past dates, non-doctor booking, **3 concurrent payments on a ₹500 bill → only one accepted**, over-refund blocked, role discount limits + mandatory reason, receptionist cannot override fee-master price.
- **E2E (Playwright, 18 runs across desktop + Pixel 7)**: all 7 demo logins + role-specific navigation; wrong password; 8 role/page denials; API denials (export, AI) for receptionist; invalid patient form shows all field errors; register → walk-in token → doctor queue → ortho template + ICD-10 → Rx with allergy warning that must be acknowledged → sign → printed Rx shows GENERIC CAPS + reg. no.; billing partial → full payment; settings save; receipt + consent print; no horizontal overflow at 375/390 px on reception, patients, appointments, billing, patient profile, queue, consultation.
- **CI** (GitHub Actions): lint, typecheck, unit, migrate + seed (twice, idempotent) on a real Postgres 16 service, production build, e2e.
- **Production**: full e2e suite run against the live URL (see README for latest result).

## Bugs found and fixed
| # | Finding | Fix |
|---|---|---|
| 1 | Production returned 404 for every route | Project created without a framework preset; added `vercel.json` (`framework: nextjs`) |
| 2 | Production CSS missing | The scaffold's Turbopack Tailwind loader rule was dropped from `next.config.ts`; restored |
| 3 | Form labels not associated with inputs (screen readers / getByLabel) | `Field` wraps the control in its `<label>` |
| 4 | Successful logins counted toward the IP rate limit (shared reception PC could be locked out) | Only failed attempts are counted (per IP and per account) |
| 5 | In-memory demo DB diverged across serverless instances (patient created on one instance missing on another) | Production moved to a free Postgres; demo mode kept as an automatic, labelled fallback |
| 6 | Prefetch storm: each page view fired 20+ RSC requests to DB-backed pages, exhausting the pool | `prefetch={false}` on dynamic links; smaller per-instance pool (`DB_POOL_MAX`) |
| 7 | "Enter age or DOB" error only appeared after other fields were valid | Cross-field rule runs with `when: () => true` |
| 8 | Patient profile overflowed 254 px at phone width | `min-w-0` on cards (grid items with wide tables) |
| 9 | Rx print showed an empty segment for frequency `0-1-0` | Added 0-1-0 / 1-1-0 / 0-1-1 to the bilingual frequency master; empty parts filtered |
| 10 | A patient could receive two walk-in tokens for the same doctor/day (double click, two desks) | Walk-in is idempotent; an existing booking is checked in instead |
| 11 | Signing the note could submit a stale `finalize` flag | Flag sent via the submit button's own name/value |
| 12 | Dashboard greeting used UTC hour arithmetic | Uses IST time |

## Checked and OK
- **Timezone**: all calendar dates are computed in Asia/Kolkata (server runs in UTC); payments/invoices/appointments store the IST date; reports filter consultations by IST date.
- **Concurrency**: tokens, UHIDs, invoice/receipt/Rx numbers use an atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING`; payments/refunds use conditional UPDATEs; status changes use compare-and-set.
- **Printing**: Rx A4/A5 + "body only" for pre-printed pads; receipt (Bill of Supply / Tax invoice) with doctor reg. no.; consent forms bilingual.
- **Security**: authz on every page/action/route; zod on all inputs; uploads magic-byte sniffed, ≤ 4 MB, served `no-store` with sandbox CSP; CSV injection guard; secure headers (CSP, HSTS, frame-deny, nosniff); no PHI in audit details or logs; AI input pseudonymised.

## Round 2 (2026-11-29, 04:00-05:00 IST)
Added: 2FA (TOTP, RFC 6238 vectors tested), account lockout, session registry + sign-out-all, public booking API + `/book` + inbox, patient merge/undo, camp mode, Tally CSV, daily summary print, Hindi everywhere.

Bug-hunt findings and fixes:
| # | Finding | Fix |
|---|---|---|
| 13 | Two receptionists could accept the same web booking twice | Claim-first compare-and-set; failures revert the request to pending (unit-tested with concurrent accepts) |
| 14 | Camp batch could half-save when a later row had a bad mobile | All rows validated (incl. mobile) before any insert |
| 15 | Translation completeness test silently skipped all attribute strings (`` in a template literal became a backspace) | Fixed extractor; 396 more strings translated; test now covers 856 strings |
| 16 | In-memory per-account limiter fired before the DB lockout and survived admin unlock | DB lockout is primary (configurable); unlock also clears the limiter |
| 17 | Public booking IP limit (5/h) too tight for a clinic front desk testing the form | 10/h per IP plus 3/day per phone |
| 18 | Success messages vanish when the handled card unmounts (inbox, payments) | Handled requests listed under "Recently handled" with status; receipts table updates |
| 20 | "Sign out all other devices" revoked sessions but the device list stayed stale | Revalidate `/account` after revocation (caught by e2e on production) |
| 21 | Switching Hindi -> English left Hindi text on screen until a reload | Language switch is now a full navigation via `/api/lang` |
| 19 | Hindi mode would machine-translate printed legal documents | Print pages are marked `data-no-translate`; Rx/consent were already bilingual by design |

Note for testers: the public booking endpoint silently drops a 4th request per phone per day and rate-limits 10/hour per IP. Repeated e2e runs from one machine therefore need a unique phone and can hit the IP cap (expected behaviour; a redeploy resets the in-memory counter).

Checked: phone width (375 px) on `/bookings`, `/camps`, `/account`, `/book`; printing of camp sheet (A4 landscape) and daily summary (A4); public endpoint never echoes submitted data (spam and validation responses); public form is iframe-embeddable while every other page keeps `frame-ancestors 'none'`.

## Round 3 (2026-11-30): Shubh's live-site feedback

| # | Finding | Fix |
|---|---|---|
| 22 | Every navigation 6-11 s on the live site (human-paced: p50 2.4 s, p95 11.3 s) | See docs/PERF.md: functions moved next to the DB, pool recycled after idle, session + settings caches, parallel queries, skeletons. Server steps now < 250 ms |
| 23 | Parallel queries after an idle gap hung ~10 s on sockets that died while the instance was frozen (a single ping only checked one socket) | Whole pool replaced after 5 s idle; no silent fallback to demo data once connected |
| 24 | Hindi toggle unwanted in a professional dashboard | Removed entirely (translator, dictionaries, tests, toggles); bilingual Rx/consent kept as an optional setting, off by default |
| 25 | Appointments page "flicky": date header and list jumped on load/date change; slow with many bookings | Rebuilt: virtualised day list (250/day: 13 rows in DOM), week overview with aggregates, transitions + same-geometry skeleton (CLS 0.000, switch 442 ms on production) |
| 26 | AI assistant button did nothing (Ask disabled until 5 characters with no explanation; AI unavailable gave no up-front signal) | Server-side AI readiness probe; every AI entry point shows the reason and disables only AI actions; example questions; clear validation message |
| 27 | Generic "M" placeholder instead of the clinic's logo | Real logo (from the website project) in sidebar, sign-in, favicon/app icon and all printouts; brand colours from the logo |
| 28 | Searching "DEMO-0005" returned other patients first (phone digits matched, newest-first order) | Digit matching only for numeric queries; ranked by exact UHID/phone, then prefixes |
| 29 | `Alert` dropped `data-testid`/aria attributes | Props passed through |
| 30 | No error boundary: a failing page showed the framework's blank error | Friendly error state with retry for all app pages |
| 31 | Small grey text (`slate-400`) below WCAG AA contrast | Raised to `slate-500` (4.8:1) across the app |

## Open issues / limitations
- **AI is paused on production**: the AI Gateway refuses requests for billing reasons (free credits typically require a card on file, which I must not add). Owner action in README. All AI buttons show a clear message; the rest works. The exact provider message is visible in Audit log → AI interactions.
- **Database is a temporary free Prisma Postgres (72 h TTL)**: owner must claim it (link in the git-ignored `.env.db`) or connect Neon/Supabase. If it disappears, the app falls back to the labelled in-memory demo mode automatically.
- Hindi/English toggle covers navigation and key labels only; printed Rx, advice, consent and WhatsApp templates are fully bilingual.
- Signed notes are locked; versioned addenda (EM-18) are not built yet.
- 2FA is TOTP only (no SMS/WhatsApp OTP, which would cost money); recovery is an admin reset.
- Rate limiting is per serverless instance (in-memory); use a shared store for multi-instance hard limits.
- Documents are stored in Postgres (bytea, 4 MB cap) - fine for a single clinic; move to object storage at scale.
- Not built yet from FEATURES.md: DICOM viewer, ABDM integration (fields only), PROM patient self-fill links, offline mode.
- Hindi is applied by a phrase dictionary in the browser: dynamic messages that include values (e.g. "Token 5 issued") stay partly English; patient data is never translated.
- Drug interaction checks are a small rule set, not a licensed DDI database (labelled in the UI).
