import { sql } from "drizzle-orm";
import type { DB } from "@/db";

/**
 * Fixed-window rate limiter backed by the database (table `rate_limits`), so limits hold across
 * serverless instances and cannot be reset by hitting a different instance. Every call takes the
 * db handle. Counting is a single atomic upsert; the window is judged by the database clock.
 */

type Row = { count: number; retry: number };
const rows = (r: unknown): Row[] => (Array.isArray(r) ? r : (r as { rows: Row[] }).rows) as Row[];

/** Count one event against `key`; returns ok=false once the count in the window exceeds `limit`. */
export async function rateLimit(db: DB, key: string, limit: number, windowMs: number): Promise<{ ok: boolean; retryAfterSec: number }> {
  const secs = Math.max(1, Math.ceil(windowMs / 1000));
  const r = rows(
    await db.execute(
      sql`INSERT INTO rate_limits (key, count, reset_at) VALUES (${key}, 1, now() + make_interval(secs => ${secs}))
          ON CONFLICT (key) DO UPDATE SET
            count = CASE WHEN rate_limits.reset_at < now() THEN 1 ELSE rate_limits.count + 1 END,
            reset_at = CASE WHEN rate_limits.reset_at < now() THEN now() + make_interval(secs => ${secs}) ELSE rate_limits.reset_at END
          RETURNING count, ceil(extract(epoch FROM (reset_at - now())))::int AS retry`,
    ),
  );
  // Opportunistic cleanup of expired windows (about 1 call in 50).
  if (Math.random() < 0.02) await db.execute(sql`DELETE FROM rate_limits WHERE reset_at < now() - interval '1 hour'`).catch(() => {});
  const { count, retry } = rows2(r);
  return count > limit ? { ok: false, retryAfterSec: Math.max(1, retry) } : { ok: true, retryAfterSec: 0 };
}
const rows2 = (r: Row[]) => ({ count: Number(r[0].count), retry: Number(r[0].retry) });

export async function resetRateLimit(db: DB, key: string) {
  await db.execute(sql`DELETE FROM rate_limits WHERE key = ${key}`);
}

/** Read-only check: is `key` at/over `limit` in its current window? */
export async function isLimited(db: DB, key: string, limit: number): Promise<{ limited: boolean; retryAfterSec: number }> {
  const r = rows(await db.execute(sql`SELECT count, ceil(extract(epoch FROM (reset_at - now())))::int AS retry FROM rate_limits WHERE key = ${key} AND reset_at >= now()`));
  if (!r[0]) return { limited: false, retryAfterSec: 0 };
  return { limited: Number(r[0].count) >= limit, retryAfterSec: Math.max(1, Number(r[0].retry)) };
}

/** Record one event (e.g. a failed login) against `key`. */
export async function hit(db: DB, key: string, windowMs: number) {
  await rateLimit(db, key, Number.MAX_SAFE_INTEGER, windowMs);
}
