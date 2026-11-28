import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, isDemoMode } from "@/db";
import { aiConfigured } from "@/server/ai";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return NextResponse.json({ ok: true, db: isDemoMode() ? "demo-pglite" : "postgres", ai: aiConfigured() ? "configured" : "off" });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
