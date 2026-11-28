import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { toCsv } from "@/lib/format";
import { clinicStats, defaultRange } from "@/server/stats";
import { audit } from "@/lib/audit";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user || !can(user.role, "reports.view")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const d = Number(new URL(req.url).searchParams.get("days"));
  const days = [7, 30, 90, 365].includes(d) ? d : 30;
  const range = defaultRange(days);
  const db = await getDb();
  const st = await clinicStats(db, range.from, range.to);
  const money = can(user.role, "billing.view");
  const sections = [
    ["Daily footfall", toCsv(st.dailyFootfall)],
    ["Top diagnoses", toCsv(st.topDiagnoses)],
    ["By doctor", toCsv(st.byDoctor)],
    ...(money ? [["Daily collection", toCsv(st.revenue.daily)], ["Service revenue", toCsv(st.topServices)], ["Collection by mode", toCsv(st.revenue.byMode)]] : []),
  ];
  await audit(db, { userId: user.id, userName: user.name, action: "report.export", entity: "report", entityId: String(days) });
  const body = `Myra Clinic report ${range.from} to ${range.to}\r\n\r\n` + sections.map(([t, c]) => `${t}\r\n${c}`).join("\r\n\r\n");
  return new NextResponse("﻿" + body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="report-${range.from}-${range.to}.csv"`, "Cache-Control": "no-store" } });
}
