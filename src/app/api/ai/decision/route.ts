import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getUser } from "@/lib/auth";
import { setDecision } from "@/server/ai";

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const v = z.object({ id: z.string().uuid(), decision: z.enum(["accepted", "edited", "rejected"]) }).safeParse(await req.json().catch(() => null));
  if (!v.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const updated = await setDecision(await getDb(), v.data.id, user.id, v.data.decision);
  if (!updated) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
