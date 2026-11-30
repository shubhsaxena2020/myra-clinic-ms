# Myra Clinic MS

Clinic management system (staff dashboard) for **Myra Bone Joint and Spine Clinic**, Kalyanpur, Kanpur (Dr. S. K. Raj, M.S. Ortho, AO Trauma Fellow). Built for an Indian orthopaedic OPD: walk-in token queue, ortho EMR, bilingual prescriptions, GST-aware billing.

- **Live:** https://myra-clinic-ms.vercel.app (health: `/api/health`)
- **Repo:** https://github.com/shubhsaxena2020/myra-clinic-ms (private)
- Plan: [docs/PLAN.md](docs/PLAN.md) · QA findings: [docs/QA.md](docs/QA.md) · Research: [research/](research/)

> **Production runs on a real Postgres database loaded with DEMO data.** All patients are **fictional** (UHID `DEMO-xxxx` / `PERF-xxxx`, phones `9000…`, DEMO badges, yellow banner). Database: see "Database" below. If the database is unreachable when a server instance starts, the app falls back to a clearly labelled in-memory demo database (never after a successful connection).

## Demo logins (DEMO credentials, change before real use)

| Role | Email | Password |
|---|---|---|
| Admin | admin@myra.demo | Myra@Admin2026 |
| Doctor (Ortho) | doctor@myra.demo | Myra@Doctor2026 |
| Doctor (Eye care, DEMO) | eye.doctor@myra.demo | Myra@Doctor2026 |
| Receptionist | reception@myra.demo | Myra@Reception2026 |
| Billing | billing@myra.demo | Myra@Billing2026 |
| Nurse | nurse@myra.demo | Myra@Nurse2026 |
| Physiotherapist | physio@myra.demo | Myra@Physio2026 |

When a real database is connected, the seed creates these same accounts; change every password in **Settings → Staff & roles** before go-live.

## What's built

**P0**
- **Patients**: quick registration (name, mobile, sex, age/DOB), auto UHID (configurable pattern), family members on one mobile + duplicate warning, demographics, ABHA number/address, allergies (banner everywhere + Rx checks), history, current meds, documents & imaging upload (JPEG/PNG/WebP/PDF ≤ 4 MB, magic-byte checked), timeline, DPDP purpose-wise consent ledger, soft delete.
- **Reception desk**: walk-in token per doctor per day (atomic), priority lanes (emergency, elderly, follow-up), booked → waiting → with doctor → done, vitals, no-show/cancel/restore, wait time, call + WhatsApp buttons, quick bill, 20 s auto-refresh.
- **Appointments**: week view per doctor, slot or session-token booking, clash detection, configurable OPD sessions, transparent no-show risk, reminder links.
- **Doctor queue + EMR**: "call next", ortho templates (knee, shoulder, hip, lumbar, cervical, ankle, elbow/wrist, trauma) with +/− special tests, ROM table, VAS slider, fracture classifications (AO/OTA, Gartland, Garden, Schatzker, Weber, Neer, Salter-Harris, Gustilo, Frykman), ICD-10 search, plan/advice library, follow-up (auto-books an appointment), copy last visit, sign & lock.
- **Prescriptions**: drug master (generic-first), templates, repeat last Rx, optional bilingual (Hindi) dosing lines (Settings, off by default), deterministic safety checks (allergy, duplicate class, NSAID + anticoagulant/renal/GI/elderly, tramadol + SSRI, steroid + DM) that must be acknowledged, A4/A5 print on letterhead or pre-printed pad, generic names in CAPITALS, doctor reg. no.
- **Billing**: fee master with per-item GST/HSN, quick bill from the queue (fee by visit type/department), role-limited discounts with reason, cash/UPI/card, partial payments, dues, refunds, cancellation, receipts (Bill of Supply / Tax invoice, reg. no.), atomic over-payment protection, daily cash close with variance note and post-close lock.
- **Dashboard** with today's KPIs; **Settings** (branding/colours, sessions, fees, drugs, staff/roles/fees/reg. no., numbering formats, Rx print, WhatsApp templates, AI switches, PROM licences, clinical pick-list sign-off, privacy/retention/breach contact, branches); **Audit log** (logins, failures, clinical/financial/settings writes, prints, document views, exports, AI calls).

**Round 2**: authenticator-app 2FA (free, no SMS; can be enforced for admins), DB-backed account lockout with admin unlock, device/session list with sign-out-all (`/account`) · public website booking endpoint `POST /api/public/booking` + embeddable form `/book` (rate-limited, honeypot, time-trap, no data echoed) with a reception inbox (`/bookings`) · patient merge with audit trail and 24-hour undo · bone-health camp mode (bulk registration, BMD/uric-acid flags, printable sheet, OPD conversion) · Tally day-book CSV (Sales/Receipt/Payment vouchers, CGST/SGST split) and a printable daily summary.

**Also**: doctor leave / clinic holidays (block bookings and tokens), waiting-room TV display (`/display`, token numbers only), append-only addenda on signed notes.

**P1**: plaster/cast tracker with removal reminders · OT scheduling with post-op protocol checklist · physio packages + session log + pain trend · investigations worklist (in-house X-ray/BMD/uric acid + external) · pharmacy/implant/consumable inventory with batches, expiry alerts, FEFO dispensing · PROMs (KOOS on; WOMAC/ODI/QuickDASH behind licence toggle, score entry only) · bilingual consent templates (print) · WhatsApp click-to-chat reminder lists (wa.me, free) · reports (footfall, collections by mode, services, diagnoses, doctors, referral, no-show rate) + CSV · admin CSV export & JSON backup · multi-branch records.

**Round 3**: navigation latency fixed (see [docs/PERF.md](docs/PERF.md)) · English-only UI (Hindi UI removed; bilingual Rx is an option) · appointments rebuilt: virtualised day view (250+/day), week overview, flicker-free date switching · AI entry points show a clear reason when AI is paused · real clinic logo and colours everywhere incl. favicon and printouts · UI polish (contrast, tables, error and loading states) · relevance-ranked patient search.

**AI (assistive only)**: voice dictation (browser speech, en-IN/hi-IN) → structured note **draft** reviewed field by field; Rx template suggestion (safety checks still run); patient-friendly explanation (Hindi/English) for doctor preview; WhatsApp message drafts; "ask your clinic data" over aggregated stats (source data shown). Pseudonymised input, per-feature kill switch, AI consent required for dictation, every call logged with the human decision. If no AI credentials/credits exist, buttons show a clear message and nothing else is affected.

## Database

- **App connection**: `DATABASE_URL`, or Supabase/Vercel's pooled `POSTGRES_URL` (transaction pooler on port 6543; the app uses `prepare: false`). SSL is enforced; provider-only URL parameters are stripped.
- **Migrations and seed**: `MIGRATE_DATABASE_URL`, else `POSTGRES_URL_NON_POOLING` (direct, port 5432), else the app URL:
  `vercel env pull .env.production.local --environment=production` (git-ignored), then
  `npx tsx --env-file=.env.production.local scripts/migrate.ts && npx tsx --env-file=.env.production.local scripts/seed.ts` (seed is idempotent), optionally `scripts/seed-perf.ts` for the busy-month perf fixture.
- Postgres row-level security is **off**; authorisation is enforced in the app on every page, route and action.
- Functions run in the same region as the database (`vercel.json` → `regions`): `sin1` for a Singapore DB, `bom1` for a Mumbai (ap-south-1) DB.

## Run locally

```bash
npm install
npm run dev            # http://localhost:3000, demo mode (in-memory PGlite, auto-seeded)
npm test               # unit tests (Vitest)
npm run test:e2e       # Playwright against E2E_BASE_URL (default http://localhost:3217)
```

With a real Postgres:

```bash
export DATABASE_URL=postgres://...
npm run db:migrate && npm run db:seed    # seed is idempotent (skips if users exist)
```

After changing `src/db/schema.ts`: `npm run db:generate` (writes `drizzle/*.sql` and the embedded copy used by demo mode).

## Environment variables

| Name | Required | Purpose |
|---|---|---|
| `AUTH_SECRET` | yes (prod) | ≥ 32 chars, signs session cookies. Set in Vercel (all environments). |
| `DATABASE_URL` | no | Postgres connection string. Unset = demo mode (PGlite). |
| `AI_MODEL` | no | AI Gateway model id, default `openai/gpt-5-mini`. |
| `AI_GATEWAY_API_KEY` | local only | For AI locally. On Vercel the deployment authenticates via OIDC. |
| `DB_POOL_MAX` | no | Postgres connections per server instance (default 3). |
| `SHOW_DEMO_BANNER` | no | `1` shows the "DEMO DATA" banner (set in production now). |
| `POSTGRES_URL` / `POSTGRES_URL_NON_POOLING` | no | Supabase/Vercel Postgres pooled / direct URLs (used when `DATABASE_URL` is unset). |
| `SEED_PERF` | no | `1` adds the busy-month perf fixture to the in-memory demo DB (CI). |

## What the owner must do

0. **Fix this laptop's DNS (biggest speed issue on your side)**: Windows uses the Jio router's IPv6 DNS server, which times out on every lookup (10.2 s, even for google.com), so any site stalls ~10 s whenever its DNS cache expires. Either set the Wi-Fi adapter's DNS to 8.8.8.8 and 1.1.1.1 (Settings → Network → Wi-Fi → Hardware properties → DNS server assignment → Manual, for IPv4 and IPv6), or fix IPv6 DNS on the router. Details in docs/PERF.md.

1. **Keep the database (before 2 Dec 2026, ~03:25 IST (72 h after creation))**: open the `CLAIM_URL` in the git-ignored file `.env.db` in this folder (free Prisma account, no card). After claiming, nothing else changes.
   - Alternative: accept the Neon (or Supabase) marketplace terms once at https://vercel.com/shubh-saxena-s-projects/~/integrations/accept-terms/neon?source=cli, then run `vercel integration add neon --name myra-clinic-ms-db` (free plan), `vercel env pull .env.local`, `npm run db:migrate && npm run db:seed`, `vercel deploy --prod`. I did not accept marketplace terms on your behalf.
2. **AI**: the Vercel AI Gateway currently refuses requests for a billing reason (free credits usually need a card on file, which I must not add). Check Vercel → AI Gateway. Until then every AI button shows a clear "AI paused" message; everything else works. The provider's reason is recorded in Audit log → AI interactions.
3. **Before real patients**: set Dr. Raj's registration number + council (Settings → Staff; currently `REG-NO-TO-BE-SET`), change all demo passwords, deactivate unneeded demo users, review the clinical pick-lists and record sign-off (Settings → AI & PROMs), set grievance officer + breach contact (Settings → Privacy), confirm GST/HSN on pharmacy items, and start from a fresh database without demo patients (`npm run db:migrate` only, then create users in Settings), then remove `SHOW_DEMO_BANNER`.
4. Licensed PROMs (WOMAC, Oswestry, QuickDASH): enable only after the clinic obtains licences.

## Tests
- `npm test`: 52 unit tests (Vitest; services run against an in-memory Postgres).
- `npm run test:e2e`: Playwright (desktop + Pixel 7): logins for all roles, role denials, register → token → consult → Rx → sign → print, billing, refund, day-close validation, settings, print pages, phone widths, TV display, public booking → inbox, lockout + unlock, 2FA, camp mode, merge + undo, Tally/day summary, branding, appointments at volume (virtualisation, no layout shift), AI states, plaster/OT/physio/investigations/inventory flows, reports, messages, audit.
- Performance: `node scripts/perf-nav.mjs <url> [rounds] [gapMs]`, `scripts/perf-probe.mjs`, `scripts/perf-diag.mjs`; GitHub workflow "Perf" runs the benchmark from GitHub's network.
- Embedding the booking form on the clinic website: `<iframe src="https://myra-clinic-ms.vercel.app/book" style="width:100%;height:640px;border:0"></iframe>`, or POST JSON `{name, phone, preferredDate?, preferredSession?, reason?}` to `/api/public/booking`.
- CI (GitHub Actions) on every push: lint, typecheck, unit, migrate + seed a real Postgres 16, build, e2e.

## Security notes
Server-side authorisation on every page/action/route, zod validation, failed-login rate limiting (per IP and per account), AI and upload rate limits, CSP + HSTS + frame-deny headers, HttpOnly SameSite cookies, no PHI in logs or audit details, CSV formula-injection guard, documents served with `no-store` + sandbox CSP.
