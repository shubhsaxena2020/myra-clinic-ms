import { NextResponse } from "next/server";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { dbMode, getDb } from "@/db";
import { getUser } from "@/lib/auth";
import { appDbUrl } from "@/db/url";

export const dynamic = "force-dynamic";

/**
 * Admin-only latency probe used for docs/PERF.md: where the function runs, what a fresh DB
 * connection costs (TCP + TLS + auth + first query), what a pooled round-trip costs, and how
 * long the per-request auth check takes. Returns timings only, never data.
 */
export async function GET() {
  const t0 = performance.now();
  const user = await getUser();
  const authMs = performance.now() - t0;
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const out: Record<string, unknown> = { region: process.env.VERCEL_REGION ?? "local", db: dbMode(), authMs: Math.round(authMs) };
  const db = await getDb();
  const pooled: number[] = [];
  for (let i = 0; i < 5; i++) {
    const s = performance.now();
    await db.execute(sql`select 1`);
    pooled.push(Math.round(performance.now() - s));
  }
  out.pooledQueryMs = pooled;
  const url = appDbUrl();
  if (url) {
    const c = postgres(url, { max: 1, max_pipeline: 1, prepare: false, connect_timeout: 10 });
    const s = performance.now();
    await c`select 1`;
    out.freshConnectFirstQueryMs = Math.round(performance.now() - s);
    const s2 = performance.now();
    await c`select 1`;
    out.freshSecondQueryMs = Math.round(performance.now() - s2);
    await c.end({ timeout: 1 });
  }
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}
