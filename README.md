# Myra Clinic MS

Clinic management system (staff dashboard) for **Myra Bone Joint and Spine Clinic**, Kalyanpur, Kanpur (Dr. S. K. Raj, M.S. Ortho, AO Trauma Fellow). Built for an Indian orthopaedic OPD: walk-in token queue, ortho EMR, bilingual prescriptions, GST-aware billing.

- **Live (demo mode):** https://myra-clinic-ms.vercel.app
- **Repo:** https://github.com/shubhsaxena2020/myra-clinic-ms (private)
- Plan: [docs/PLAN.md](docs/PLAN.md) · QA findings: [docs/QA.md](docs/QA.md) · Research: [research/](research/)

> **DEMO MODE is on in production** until a Postgres database is connected (see "What the owner must do"). All patients are **fictional** (UHID `DEMO-xxxx`, phones `90000xxxxx`, yellow DEMO badges). Demo data lives in memory and resets on redeploy/cold start.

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
- **Prescriptions**: drug master (generic-first), templates, repeat last Rx, Hindi + English dosing, deterministic safety checks (allergy, duplicate class, NSAID + anticoagulant/renal/GI/elderly, tramadol + SSRI, steroid + DM) that must be acknowledged, A4/A5 print on letterhead or pre-printed pad, generic names in CAPITALS, doctor reg. no.
- **Billing**: fee master with per-item GST/HSN, quick bill from the queue (fee by visit type/department), role-limited discounts with reason, cash/UPI/card, partial payments, dues, refunds, cancellation, receipts (Bill of Supply / Tax invoice, reg. no.), atomic over-payment protection, daily cash close with variance note and post-close lock.
- **Dashboard** with today's KPIs; **Settings** (branding/colours, sessions, fees, drugs, staff/roles/fees/reg. no., numbering formats, Rx print, WhatsApp templates, AI switches, PROM licences, clinical pick-list sign-off, privacy/retention/breach contact, branches); **Audit log** (logins, failures, clinical/financial/settings writes, prints, document views, exports, AI calls).

**P1**: plaster/cast tracker with removal reminders · OT scheduling with post-op protocol checklist · physio packages + session log + pain trend · investigations worklist (in-house X-ray/BMD/uric acid + external) · pharmacy/implant/consumable inventory with batches, expiry alerts, FEFO dispensing · PROMs (KOOS on; WOMAC/ODI/QuickDASH behind licence toggle, score entry only) · bilingual consent templates (print) · WhatsApp click-to-chat reminder lists (wa.me, free) · reports (footfall, collections by mode, services, diagnoses, doctors, referral, no-show rate) + CSV · admin CSV export & JSON backup · multi-branch records · Hindi/English UI toggle.

**AI (assistive only)**: voice dictation (browser speech, en-IN/hi-IN) → structured note **draft** reviewed field by field; Rx template suggestion (safety checks still run); patient-friendly explanation (Hindi/English) for doctor preview; WhatsApp message drafts; "ask your clinic data" over aggregated stats (source data shown). Pseudonymised input, per-feature kill switch, AI consent required for dictation, every call logged with the human decision. If no AI credentials/credits exist, buttons show a clear message and nothing else is affected.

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

## What the owner must do

1. **Connect a free Postgres** (needs one browser click to accept the marketplace terms, which I did not accept on your behalf):
   - Open https://vercel.com/shubh-saxena-s-projects/~/integrations/accept-terms/neon?source=cli (or `/supabase`), accept, then run in this folder:
     `vercel integration add neon --name myra-clinic-ms-db` (free plan) — it adds `DATABASE_URL` to the project.
   - Then `vercel env pull .env.local`, `npm run db:migrate && npm run db:seed`, and `vercel deploy --prod`. Demo mode switches off automatically.
2. **AI**: check AI Gateway free credits in the Vercel dashboard (AI → Gateway). No card is needed for the free monthly credit; if credits are unavailable the AI buttons explain that and everything else works.
3. **Before real patients**: set Dr. Raj's registration number and council (Settings → Staff), change all demo passwords, deactivate demo users you don't need, review the clinical pick-lists and record sign-off (Settings → AI & PROMs), set grievance officer + breach contact (Settings → Privacy), confirm GST/HSN on pharmacy items, and decide whether to delete DEMO patients (connect a fresh DB without seeding patients, or archive them).
4. Licensed PROMs (WOMAC, Oswestry, QuickDASH): enable only after the clinic obtains licences.

## Security notes
Server-side authorisation on every page/action/route, zod validation, failed-login rate limiting (per IP and per account), AI and upload rate limits, CSP + HSTS + frame-deny headers, HttpOnly SameSite cookies, no PHI in logs or audit details, CSV formula-injection guard, documents served with `no-store` + sandbox CSP.
