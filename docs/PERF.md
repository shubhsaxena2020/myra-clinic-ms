# Performance: navigation latency (round 3)

All numbers are measured on **production** (https://myra-clinic-ms.vercel.app) with Playwright from a desktop in India:
`scripts/perf-nav.mjs` clicks sidebar links and stops the clock when the new page's `<h1>` is visible (real content, not the skeleton).
"Human-paced" runs wait 20 s between clicks, the way a receptionist actually works; "back-to-back" runs click immediately.
`scripts/perf-probe.mjs` reads server-side timings from the admin-only `/api/perf` probe; `scripts/perf-diag.mjs` logs every request's timing.

## Before (functions in bom1/Mumbai, database in Singapore, round-2 code)

| Run | p50 | p95 | max |
|---|---|---|---|
| Back-to-back (23 navigations) | 803 ms | 1,667 ms | 20,300 ms |
| **Human-paced, 20 s gaps (7 navigations)** | **2,387 ms** | **11,316 ms** | 11,316 ms |

`/login` TTFB 338 ms. Three of seven human-paced navigations took ~11 s, matching the 6-11 s Shubh saw.

## Root causes found (with evidence)

1. **Every query crossed Mumbai → Singapore** (~60-70 ms per round trip) and pages ran 5-15 queries, several sequentially, plus 2 auth queries per request.
   After moving functions next to the DB: pooled query **3 ms**, fresh connection **26 ms**, cached auth **1 ms** (`/api/perf`).
2. **Dead pooled connections after idle**: serverless instances are frozen between requests; a pooled socket that died while frozen made the next query hang until a TCP timeout. A single ping is not enough because parallel queries (`Promise.all`) fan out to other dead sockets. Fix: replace the whole pool after 5 s of idleness (`db.recycle` + `db.connect` ≈ 110-140 ms in logs).
3. **This laptop's DNS (not the app)**: on the clinic laptop, after ~20 s idle some navigations still stalled 6-20 s although Vercel's function logs show those same requests finished on the server in < 250 ms. curl and Node (HTTP/1.1, HTTP/2, compressed) never stalled, and the same human-paced benchmark run from a GitHub-hosted runner showed **no stalls at all** (max 1.84 s). Root cause: Windows on this Wi-Fi uses the router's **IPv6 DNS server (2405:201:…, Jio router), which times out on every lookup: 10.2 s even for google.com**, while the same router over IPv4 (192.168.29.1) answers in 197 ms and 8.8.8.8 in 274 ms. Whenever the browser's DNS cache entry expires (Vercel uses short TTLs) the next navigation waits ~10 s for DNS. This affects every website on that laptop; fix it in the network settings (see README → "What Shubh must do"). A small keep-alive (HEAD of a static logo every 8 s while the tab is visible) reduces how often a new connection, and so a DNS lookup, is needed.
4. Smaller items: settings were re-read on every request (now cached 60 s), session check did 2 queries + a synchronous `last_seen` write (now a 30 s per-instance cache, one joined query on miss, fire-and-forget write), sequential page queries (now `Promise.all`), no loading boundary (now an instant skeleton; sidebar prefetch stops at the skeleton).

## After (functions in sin1 next to the database)

| Run (where from) | p50 | p95 | max |
|---|---|---|---|
| Back-to-back, India laptop (23 navigations) | **379 ms** | **864 ms** | 875 ms |
| Back-to-back, GitHub runner, US (15) | 822 ms | 1,356 ms | 1,356 ms |
| Human-paced 20 s gaps, GitHub runner, US (15), first run | 827 ms | 1,841 ms | 1,841 ms |
| **Human-paced 20 s gaps, GitHub runner, US (15), final build** | **813 ms** | **1,109 ms** | 1,109 ms |
| Back-to-back, GitHub runner, US (15), final build | 817 ms | 1,117 ms | 1,117 ms |
| Human-paced 20 s gaps, India laptop (15) | 889 ms | 19,918 ms* | 19,918 ms* |

\* DNS stalls from the laptop's broken IPv6 resolver (see cause 3); the server finished each of those requests in < 250 ms.
The US runner adds ~250 ms per round trip to Singapore; from India with working DNS, navigations are ~0.4-0.9 s.

Server side (`/api/perf`, sin1): pooled query 2-3 ms, fresh connection 26 ms, cached auth 1 ms (127 ms on a cache miss with pool recycle).

Appointments at volume (production, Playwright, `tests/e2e/round3.spec.ts`): 250 bookings on one day → 13 rows in the DOM (virtualised), page load 767-820 ms, date switch 442-967 ms, cumulative layout shift 0.000.

## Supabase (Mumbai) migration

Planned per Shubh: database in ap-south-1 (Mumbai) with functions back in bom1. Numbers will be added once the Supabase project is connected.
