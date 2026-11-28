# Build plan: Myra Clinic MS (staff dashboard)

Scope: the staff-facing clinic management system for Myra Bone Joint and Spine Clinic (Kanpur). The public website is a separate project and is out of scope.

## Architecture

| Layer | Choice | Why |
|---|---|---|
| App | Next.js 16 App Router, TypeScript, Server Components + Server Actions | One deployable; server-side authz on every mutation |
| UI | Tailwind v4 + hand-rolled shadcn-style primitives (`src/components/ui.tsx`) | Same look as shadcn/ui without pulling Radix for a dozen components; keeps the bundle small for the reception PC |
| DB | Postgres via Drizzle ORM; migrations in `drizzle/` | Plain SQL migrations, typed queries |
| Demo DB | PGlite (in-process Postgres) when `DATABASE_URL` is unset | Production can run before a managed DB is connected; same schema and SQL |
| Auth | Email + password (bcrypt), HS256 JWT cookie (12 h), user + `session_version` re-checked in the DB on every request | Works across serverless instances; instant revocation by bumping the version |
| Authz | Permission matrix (`src/lib/permissions.ts`) checked in each page (`requirePage`), route and server action (`requirePerm`) | No client-side-only checks |
| Validation | zod on every action and route | |
| AI | Vercel AI SDK v7 + AI Gateway (`AI_MODEL`, default `openai/gpt-5-mini`) | OIDC on Vercel; graceful "AI unavailable" messages |
| Tests | Vitest (pure logic + services on PGlite), Playwright (main flows, desktop + mobile) | |
| CI | GitHub Actions: lint, typecheck, unit, migrate+seed real Postgres, build, e2e | |

## Data model (high level)
branches · settings (key/value JSON) · users · counters (atomic sequences) · patients · consent_records · appointments (token, status, priority, vitals) · consultations (exam JSON, VAS, fracture, ICD-10 diagnoses) · drugs · prescriptions · rx_templates · services (GST per item) · invoices · invoice_items · payments (payment/refund) · cash_closes · documents (bytea, 4 MB cap) · casts · surgeries (post-op protocol) · physio_plans/sessions · investigations · inventory_items/batches · prom_scores · consent_templates/forms · ai_interactions · audit_log.

## Order of work
1. Scaffold, schema, migrations, seed, demo mode  ✅
2. Auth + RBAC + app shell + Hindi/English toggle  ✅
3. P0: reception desk + token queue, patients, appointments, doctor queue, EMR, Rx + print, billing + day close, dashboard, settings, audit  ✅
4. P1: casts, OT + post-op protocol, physio, investigations, inventory, PROMs, consent print, WhatsApp click-to-chat, reports + CSV, AI features  ✅
5. Tests (unit + e2e), CI, deploy, bug-hunt (docs/QA.md)  ✅

## Research inputs folded in (research/FEATURES.md)
- Multi-doctor (ortho + eye care on the same premises): per-doctor tokens, fees, Rx letterhead.
- Walk-in token queue as the core flow; configurable morning/evening OPD sessions.
- NMC: generic names in CAPITALS; doctor registration number on Rx and receipts.
- GST per service/item (clinical services exempt; pharmacy items e.g. 5%).
- PROMs: KOOS on; WOMAC/ODI/QuickDASH gated behind "clinic holds licence"; no licensed wording shipped (score entry only).
- DPDP: purpose-wise consent ledger, retention + breach contact settings, audit log ≥ 1 year.
- ABHA number/address fields (no live ABDM integration).
- WhatsApp via free wa.me links only.
- AI guardrails: drafts only, deterministic Rx checks always run, per-feature kill switch, every call logged, pseudonymised input.
- Clinical pick-lists flagged "needs doctor sign-off" in Settings.
