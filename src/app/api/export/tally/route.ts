import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/format";
import { daysBetween, todayIST } from "@/lib/time";
import { tallyRows } from "@/server/tally";

/** Accountant export (Tally day book). Admin/billing only. */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user || !can(user.role, "billing.dayclose")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const to = re.test(sp.get("to") ?? "") ? sp.get("to")! : todayIST();
  const from = re.test(sp.get("from") ?? "") ? sp.get("from")! : to.slice(0, 8) + "01";
  if (from > to || daysBetween(from, to) > 400) return NextResponse.json({ error: "Invalid range (max ~13 months)" }, { status: 400 });
  const db = await getDb();
  const rows = await tallyRows(db, from, to);
  await audit(db, { userId: user.id, userName: user.name, action: "export.tally", entity: "export", entityId: `${from}..${to}`, details: { rows: rows.length } });
  return new NextResponse("﻿" + toCsv(rows as unknown as Record<string, unknown>[]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="tally-daybook-${from}-to-${to}.csv"`, "Cache-Control": "no-store" },
  });
}
