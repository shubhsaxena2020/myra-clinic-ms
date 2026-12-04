import { NextResponse } from "next/server";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/format";
import { todayIST } from "@/lib/time";
import { rateLimit } from "@/lib/rate-limit";

const TABLES = {
  patients: s.patients,
  appointments: s.appointments,
  invoices: s.invoices,
  payments: s.payments,
  consultations: s.consultations,
  prescriptions: s.prescriptions,
  services: s.services,
  drugs: s.drugs,
  casts: s.casts,
  surgeries: s.surgeries,
  investigations: s.investigations,
  inventory: s.inventoryItems,
  audit: s.auditLog,
} as const;

/** Admin-only CSV export per table, or a full JSON backup (documents' binary data excluded). */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user || !can(user.role, "export.data")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const db = await getDb();
  if (!(await rateLimit(db, `export:${user.id}`, 10, 60_000)).ok) return NextResponse.json({ error: "Too many exports" }, { status: 429 });
  const table = new URL(req.url).searchParams.get("table") ?? "";
  const stamp = todayIST();
  if (table === "backup") {
    const out: Record<string, unknown[]> = {};
    for (const [k, t] of Object.entries(TABLES)) out[k] = await db.select().from(t);
    const docs = await db.select({ id: s.documents.id, patientId: s.documents.patientId, kind: s.documents.kind, title: s.documents.title, filename: s.documents.filename, mime: s.documents.mime, size: s.documents.size, createdAt: s.documents.createdAt }).from(s.documents);
    out.documents_meta = docs;
    out.consent_records = await db.select().from(s.consentRecords);
    await audit(db, { userId: user.id, userName: user.name, action: "export.backup", entity: "export", entityId: "all" });
    return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), tables: out }, null, 1), {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="myra-backup-${stamp}.json"`, "Cache-Control": "no-store" },
    });
  }
  if (!(table in TABLES)) return NextResponse.json({ error: "Unknown table" }, { status: 400 });
  const rows = (await db.select().from(TABLES[table as keyof typeof TABLES])) as Record<string, unknown>[];
  await audit(db, { userId: user.id, userName: user.name, action: "export.csv", entity: "export", entityId: table, details: { rows: rows.length } });
  return new NextResponse("﻿" + toCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${table}-${stamp}.csv"`, "Cache-Control": "no-store" },
  });
}
