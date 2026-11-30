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
3. **Browser↔edge idle connection drop**: even with the server finishing in < 250 ms (server logs show no slow step), Chromium navigations after ~20 s idle sometimes waited ~10 s for the body, always on a re-established connection. curl (HTTP/1.1 and compressed) and Node HTTP/2 with fresh connections never reproduced it (0.3-0.8 s), and disabling QUIC did not help, which points to a silently dropped idle HTTP/2 connection being reused. Fix: `ConnectionKeepAlive` sends a HEAD for a static brand image every 8 s while the tab is visible (CDN edge, no function or DB cost). Experiment: stalls went from 4 of 15 to 1 of 8 navigations.
4. Smaller items: settings were re-read on every request (now cached 60 s), session check did 2 queries + a synchronous `last_seen` write (now a 30 s per-instance cache, one joined query on miss, fire-and-forget write), sequential page queries (now `Promise.all`), no loading boundary (now an instant skeleton; sidebar prefetch stops at the skeleton).

## After (functions in sin1 next to the database)

| Run | p50 | p95 | max |
|---|---|---|---|
| Back-to-back (23 navigations) | 379 ms | 864 ms | 875 ms |
| Human-paced, 20 s gaps | see below | see below | see below |

## Supabase (Mumbai) migration

Planned per Shubh: database in ap-south-1 (Mumbai) with functions back in bom1. Numbers will be added once the Supabase project is connected.
