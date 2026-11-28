import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { dbMode, getDb } from "@/db";
import { aiConfigured } from "@/server/ai";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return NextResponse.json({ ok: true, db: dbMode(), ai: aiConfigured() ? "configured" : "off" });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
