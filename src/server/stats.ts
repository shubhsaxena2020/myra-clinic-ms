import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import { addDays, todayIST } from "@/lib/time";
import { r2 } from "@/lib/format";

/** Aggregated, non-identifying clinic statistics (no names, phones or notes). */
export async function clinicStats(db: DB, from: string, to: string) {
  const inRange = and(gte(s.appointments.date, from), lte(s.appointments.date, to));
  const byStatus = await db.select({ status: s.appointments.status, n: sql<number>`count(*)::int` }).from(s.appointments).where(inRange).groupBy(s.appointments.status);
  const byDoctor = await db
    .select({ doctor: s.users.name, n: sql<number>`count(*)::int`, seen: sql<number>`sum(case when ${s.appointments.status}='done' then 1 else 0 end)::int` })
    .from(s.appointments)
    .leftJoin(s.users, eq(s.users.id, s.appointments.doctorId))
    .where(inRange)
    .groupBy(s.users.name);
  const byType = await db.select({ type: s.appointments.visitType, n: sql<number>`count(*)::int` }).from(s.appointments).where(and(inRange, eq(s.appointments.status, "done"))).groupBy(s.appointments.visitType);
  const daily = await db
    .select({ date: s.appointments.date, n: sql<number>`sum(case when ${s.appointments.status}='done' then 1 else 0 end)::int` })
    .from(s.appointments)
    .where(inRange)
    .groupBy(s.appointments.date)
    .orderBy(s.appointments.date);
  const wait = await db
    .select({ avg: sql<number>`avg(extract(epoch from (${s.appointments.consultStartedAt} - ${s.appointments.checkedInAt})) / 60)::float` })
    .from(s.appointments)
    .where(and(inRange, sql`${s.appointments.consultStartedAt} is not null and ${s.appointments.checkedInAt} is not null`));
  const revenue = await db
    .select({ date: s.payments.date, mode: s.payments.mode, kind: s.payments.kind, total: sql<number>`sum(${s.payments.amount})::float` })
    .from(s.payments)
    .where(and(gte(s.payments.date, from), lte(s.payments.date, to)))
    .groupBy(s.payments.date, s.payments.mode, s.payments.kind);
  const serviceRev = await db
    .select({ service: s.invoiceItems.description, n: sql<number>`sum(${s.invoiceItems.qty})::int`, total: sql<number>`sum(${s.invoiceItems.amount})::float` })
    .from(s.invoiceItems)
    .innerJoin(s.invoices, eq(s.invoices.id, s.invoiceItems.invoiceId))
    .where(and(gte(s.invoices.date, from), lte(s.invoices.date, to), sql`${s.invoices.status} <> 'cancelled'`))
    .groupBy(s.invoiceItems.description);
  const discounts = await db
    .select({ total: sql<number>`coalesce(sum(${s.invoices.discount}),0)::float`, n: sql<number>`sum(case when ${s.invoices.discount} > 0 then 1 else 0 end)::int` })
    .from(s.invoices)
    .where(and(gte(s.invoices.date, from), lte(s.invoices.date, to)));
  const dx = await db
    .select({ diagnoses: s.consultations.diagnoses })
    .from(s.consultations)
    .where(and(sql`(${s.consultations.createdAt} at time zone 'Asia/Kolkata')::date >= ${from}`, sql`(${s.consultations.createdAt} at time zone 'Asia/Kolkata')::date <= ${to}`));
  const dxCount = new Map<string, number>();
  for (const r of dx) for (const d of r.diagnoses) dxCount.set(`${d.code} ${d.name}`, (dxCount.get(`${d.code} ${d.name}`) ?? 0) + 1);
  const referral = await db.select({ source: s.patients.referredBy, n: sql<number>`count(*)::int` }).from(s.patients).groupBy(s.patients.referredBy);

  const total = byStatus.reduce((a, b) => a + b.n, 0);
  const noShows = byStatus.find((b) => b.status === "no_show")?.n ?? 0;
  const pay = (kind: string) => revenue.filter((r) => r.kind === kind).reduce((a, b) => a + Number(b.total), 0);
  const byMode = ["cash", "upi", "card"].map((m) => ({ mode: m, total: r2(revenue.filter((r) => r.mode === m && r.kind === "payment").reduce((a, b) => a + Number(b.total), 0)) }));
  const revDaily = new Map<string, number>();
  for (const r of revenue) revDaily.set(r.date, (revDaily.get(r.date) ?? 0) + (r.kind === "refund" ? -1 : 1) * Number(r.total));

  return {
    period: { from, to },
    appointments: { total, byStatus: Object.fromEntries(byStatus.map((b) => [b.status, b.n])), noShowRatePct: total ? r2((noShows / total) * 100) : 0 },
    visitsByType: Object.fromEntries(byType.map((b) => [b.type, b.n])),
    byDoctor: byDoctor.map((d) => ({ doctor: d.doctor ?? "Unassigned", appointments: d.n, seen: d.seen })),
    avgWaitMinutes: wait[0]?.avg ? Math.round(wait[0].avg) : null,
    dailyFootfall: daily.map((d) => ({ date: d.date, seen: d.n })),
    revenue: { collected: r2(pay("payment")), refunds: r2(pay("refund")), net: r2(pay("payment") - pay("refund")), byMode, daily: [...revDaily.entries()].sort().map(([date, total]) => ({ date, total: r2(total) })) },
    topServices: serviceRev.sort((a, b) => b.total - a.total).slice(0, 10).map((x) => ({ service: x.service, count: x.n, total: r2(x.total) })),
    discounts: { total: r2(discounts[0]?.total ?? 0), invoices: discounts[0]?.n ?? 0 },
    topDiagnoses: [...dxCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([dx, n]) => ({ diagnosis: dx, count: n })),
    referralSources: referral.filter((r) => r.source).map((r) => ({ source: r.source, patients: r.n })),
  };
}

export const defaultRange = (days = 30) => ({ from: addDays(todayIST(), -days + 1), to: todayIST() });
