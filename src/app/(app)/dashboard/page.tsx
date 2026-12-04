import Link from "next/link";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { addDays, fmtDate, istTime, minutesBetween, todayIST } from "@/lib/time";
import { fmtINR } from "@/lib/format";
import { dayTotals } from "@/server/billing";
import { listDoctors, queueFor } from "@/server/queries";
import { getAllSettings } from "@/lib/settings";
import { freeSlotsLeft } from "@/lib/free-slots";
import { AutoRefresh } from "@/components/nav";
import { quickActionsFor } from "@/lib/quick-actions";
import { ActionBar, AttentionList, DCard, Fold, KpiCard, PrimaryCta, QuickLinks, secondaryBtn, SectionTitle, TrendChart, type AttentionRow } from "@/components/dashboard-kit";
import { CalendarCheck, Clock, IndianRupee, UserX, Users } from "lucide-react";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const user = await requirePage("dashboard.view");
  const db = await getDb();
  const today = todayIST();
  const showMoneyEarly = can(user.role, "billing.view");
  const [queue, totalsEarly] = await Promise.all([queueFor(db, today), showMoneyEarly ? dayTotals(db, today, null) : Promise.resolve(null)]);
  const arrived = queue.filter((r) => r.a.tokenNo !== null && r.a.status !== "cancelled");
  const waiting = queue.filter((r) => r.a.status === "checked_in");
  const seen = queue.filter((r) => r.a.status === "done");
  const noShow = queue.filter((r) => r.a.status === "no_show");
  const waits = queue.map((r) => minutesBetween(r.a.checkedInAt, r.a.consultStartedAt)).filter((x): x is number => x !== null);
  const avgWait = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;
  const newCount = arrived.filter((r) => r.a.visitType === "new").length;
  const showMoney = can(user.role, "billing.view");
  const totals = showMoney ? totalsEarly : null;
  const clinical = can(user.role, "clinical.view");
  const from14 = addDays(today, -13);
  const [castsDue, surgeries, pendingInv, lowStock, expiring, daily] = await Promise.all([
    clinical
      ? db.select({ c: s.casts, name: s.patients.name, pid: s.patients.id }).from(s.casts).innerJoin(s.patients, eq(s.patients.id, s.casts.patientId)).where(and(eq(s.casts.status, "on"), lte(s.casts.removalDue, addDays(today, 3)))).orderBy(asc(s.casts.removalDue))
      : [],
    clinical
      ? db.select({ x: s.surgeries, name: s.patients.name }).from(s.surgeries).innerJoin(s.patients, eq(s.patients.id, s.surgeries.patientId)).where(and(eq(s.surgeries.status, "planned"), gte(s.surgeries.date, today), lte(s.surgeries.date, addDays(today, 14)))).orderBy(asc(s.surgeries.date))
      : [],
    clinical ? db.select({ n: sql<number>`count(*)::int` }).from(s.investigations).where(eq(s.investigations.status, "ordered")) : [{ n: 0 }],
    can(user.role, "inventory.view")
      ? db
          .select({ name: s.inventoryItems.name, qty: sql<number>`coalesce(sum(${s.inventoryBatches.qty}),0)::int`, reorder: s.inventoryItems.reorderLevel })
          .from(s.inventoryItems)
          .leftJoin(s.inventoryBatches, eq(s.inventoryBatches.itemId, s.inventoryItems.id))
          .groupBy(s.inventoryItems.id, s.inventoryItems.name, s.inventoryItems.reorderLevel)
          .having(sql`coalesce(sum(${s.inventoryBatches.qty}),0) <= ${s.inventoryItems.reorderLevel}`)
      : [],
    can(user.role, "inventory.view") ? db.select({ n: sql<number>`count(*)::int` }).from(s.inventoryBatches).where(and(lte(s.inventoryBatches.expiry, addDays(today, 90)), sql`${s.inventoryBatches.qty} > 0`)) : [{ n: 0 }],
    db
      .select({ date: s.appointments.date, n: sql<number>`count(*)::int` })
      .from(s.appointments)
      .where(and(gte(s.appointments.date, from14), lte(s.appointments.date, today), eq(s.appointments.status, "done")))
      .groupBy(s.appointments.date),
  ]);
  const seenByDate = new Map(daily.map((d) => [d.date, d.n]));
  const points = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(from14, i);
    return { x: new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z")), y: seenByDate.get(d) ?? 0 };
  });
  const actions = quickActionsFor(user.role);
  const primary = actions[0];
  // Stake shown on the CTA's hover: only where a real number already exists. Physio and other CTAs have none.
  let stake: string | undefined;
  if (primary?.id === "new-appointment") {
    const [doctors, st] = await Promise.all([listDoctors(db), getAllSettings(db)]);
    const n = freeSlotsLeft({ date: today, now: istTime(), hours: st.hours, leaves: st.leaves, doctorIds: doctors.map((d) => d.id), booked: queue.map((r) => ({ doctorId: r.a.doctorId, time: r.a.time, status: r.a.status })) });
    if (n > 0) stake = `${primary.label} · ${n} slot${n === 1 ? "" : "s"} free today`;
  } else if (primary?.id === "new-invoice" && showMoney) {
    const [{ dues }] = await db.select({ dues: sql<number>`coalesce(sum(${s.invoices.total} - (${s.invoices.paid} - ${s.invoices.refunded})),0)::float` }).from(s.invoices).where(sql`${s.invoices.status} IN ('unpaid','partial')`);
    if (dues > 0) stake = `${primary.label} · ${fmtINR(dues)} pending dues`;
  }
  const secondaryActions = actions.slice(1, 4);
  const lowN = lowStock.length;
  const expN = expiring[0]?.n ?? 0;
  const pendN = pendingInv[0]?.n ?? 0;
  const attention: AttentionRow[] = [
    ...castsDue.slice(0, 5).map(({ c, name, pid }) => ({ key: `cast-${c.id}`, label: `Plaster removal · ${name} · ${c.site}`, meta: c.removalDue < today ? "Overdue" : fmtDate(c.removalDue), bad: c.removalDue < today, href: `/patients/${pid}` })),
    ...(castsDue.length > 5 ? [{ key: "casts-more", label: `${castsDue.length - 5} more casts due`, meta: "Casts", href: "/casts" }] : []),
    ...(noShow.length ? [{ key: "noshow", label: `${noShow.length} no-show${noShow.length > 1 ? "s" : ""} today`, meta: "Today", bad: true, href: "/appointments" }] : []),
    ...(pendN ? [{ key: "inv", label: `${pendN} investigation result${pendN > 1 ? "s" : ""} pending`, meta: "Investigations", href: "/investigations" }] : []),
    ...(lowN ? [{ key: "low", label: `${lowN} item${lowN > 1 ? "s" : ""} at or below reorder level`, meta: "Inventory", bad: true, href: "/inventory" }] : []),
    ...(expN ? [{ key: "exp", label: `${expN} batch${expN > 1 ? "es" : ""} expiring within 90 days`, meta: "Inventory", href: "/inventory" }] : []),
  ];
  const links = [
    { href: "/patients", label: "Patients", show: can(user.role, "patients.view") },
    { href: "/appointments", label: "Appointments", show: can(user.role, "appointments.view") },
    { href: "/billing", label: "Billing", show: showMoney },
    { href: "/inventory", label: "Inventory", show: can(user.role, "inventory.view") },
    { href: "/reports", label: "Reports", show: can(user.role, "reports.view") },
    { href: "/surgeries", label: "Surgery / OT", show: clinical },
  ].filter((l) => l.show);
  const collected = totals ? totals.cash + totals.upi + totals.card - totals.refunds : 0;


  return (
    <div className="space-y-4">
      <AutoRefresh seconds={60} />
      <ActionBar
        title="Dashboard"
        subtitle={fmtDate(today)}
        secondary={secondaryActions.map((a) => (
          <Link key={a.id} prefetch={false} href={a.href} className={secondaryBtn}>{a.label}</Link>
        ))}
        primary={primary && <PrimaryCta href={primary.href} label={primary.label} stake={stake} />}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Waiting now" icon={Users} value={waiting.length} context={waiting.length > 8 ? "Long queue" : `${arrived.length} token${arrived.length === 1 ? "" : "s"} issued`} tone={waiting.length > 8 ? "warn" : "muted"} href="/reception" />
        <KpiCard label="Seen today" icon={CalendarCheck} value={seen.length} context={`${newCount} new · ${arrived.length - newCount} follow-up`} />
        <KpiCard label="Avg wait" icon={Clock} value={avgWait === null ? "—" : `${avgWait} min`} context="Check-in to doctor" />
        {totals ? (
          <KpiCard label="Collected today" icon={IndianRupee} value={fmtINR(collected)} context={`Cash ${fmtINR(totals.cash)} · UPI ${fmtINR(totals.upi)}`} tone={collected > 0 ? "good" : "muted"} href="/billing" />
        ) : (
          <KpiCard label="No-shows" icon={UserX} value={noShow.length} context={noShow.length ? "Today" : "None today"} tone={noShow.length ? "bad" : "muted"} href="/appointments" />
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <DCard className="lg:col-span-3">
          <SectionTitle meta="Last 14 days">Patients seen</SectionTitle>
          <TrendChart points={points} label="Patients seen per day" />
        </DCard>
        <DCard className="lg:col-span-2">
          <SectionTitle meta={attention.length ? `${attention.length} open` : undefined}>Needs attention</SectionTitle>
          <AttentionList rows={attention} />
        </DCard>
      </div>
      <QuickLinks links={links} />
      <div className="space-y-2">
        <Fold title="Waiting room" summary={waiting.length ? `${waiting.length} waiting` : "nobody waiting"}>
          {waiting.length === 0 ? (
            <p className="py-4 text-[13px] text-slate-600">Nobody waiting right now.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-[13px]">
              {waiting.map(({ a, p, doctorName }) => (
                <li key={a.id} className="flex items-center justify-between py-2">
                  <span>
                    <span className="mr-2 tabular-nums text-slate-600">#{a.tokenNo}</span>
                    <Link prefetch={false} href={`/patients/${p.id}`} className="hover:underline">{p.name}</Link> <span className="text-slate-600">· {doctorName}</span>
                  </span>
                  <span className="tabular-nums text-slate-600">{minutesBetween(a.checkedInAt, new Date())} min</span>
                </li>
              ))}
            </ul>
          )}
        </Fold>
        {clinical && (
          <Fold title="Upcoming surgeries" summary={surgeries.length ? `${surgeries.length} in the next 14 days` : "none in the next 14 days"}>
            {surgeries.length === 0 ? (
              <p className="py-4 text-[13px] text-slate-600">No surgeries scheduled.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-[13px]">
                {surgeries.map(({ x, name }) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">{name} · {x.procedure} ({x.side})</span>
                    <span className="shrink-0 text-slate-600">{fmtDate(x.date)} {x.time}</span>
                  </li>
                ))}
              </ul>
            )}
          </Fold>
        )}
      </div>
    </div>
  );
}
