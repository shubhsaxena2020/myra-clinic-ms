import Link from "next/link";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { addDays, fmtDate, istTime, minutesBetween, todayIST } from "@/lib/time";
import { fmtINR } from "@/lib/format";
import { dayTotals } from "@/server/billing";
import { queueFor } from "@/server/queries";
import { Badge, Card, CardHeader, EmptyState, LinkButton, PageHeader, Stat } from "@/components/ui";
import { AutoRefresh } from "@/components/nav";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const user = await requirePage("dashboard.view");
  const db = await getDb();
  const today = todayIST();
  const hour = Number(istTime().slice(0, 2));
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
  const [castsDue, surgeries, pendingInv, lowStock, expiring, followUps] = await Promise.all([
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
    db.select({ n: sql<number>`count(*)::int` }).from(s.appointments).where(and(eq(s.appointments.date, today), eq(s.appointments.visitType, "follow_up"))),
  ]);

  return (
    <div className="space-y-5">
      <AutoRefresh seconds={60} />
      <PageHeader
        title={`Good ${hour >= 4 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : "evening"}, ${user.name.split(" (")[0]}`}
        subtitle={`${fmtDate(today)} · live clinic overview`}
        actions={
          <>
            {can(user.role, "appointments.manage") && <LinkButton href="/reception">Reception desk</LinkButton>}
            {can(user.role, "queue.consult") && <LinkButton href="/queue">My queue</LinkButton>}
            {can(user.role, "patients.edit") && <LinkButton variant="secondary" href="/patients/new">+ New patient</LinkButton>}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Tokens issued" value={arrived.length} sub={`${newCount} new · ${arrived.length - newCount} follow-up`} href="/reception" />
        <Stat label="Waiting now" value={waiting.length} tone={waiting.length > 8 ? "amber" : "teal"} href="/reception" />
        <Stat label="Seen" value={seen.length} tone="green" />
        <Stat label="Avg wait" value={avgWait === null ? "—" : `${avgWait} min`} sub="check-in → doctor" />
        <Stat label="No-shows" value={noShow.length} tone={noShow.length ? "red" : "slate"} />
        <Stat label="Follow-ups booked" value={followUps[0]?.n ?? 0} href="/appointments" />
        {totals && (
          <>
            <Stat label="Collected today" value={fmtINR(totals.cash + totals.upi + totals.card - totals.refunds)} tone="green" sub={`Cash ${fmtINR(totals.cash)} · UPI ${fmtINR(totals.upi)} · Card ${fmtINR(totals.card)}`} href="/billing" />
          </>
        )}
        {clinical && <Stat label="Casts due ≤3 days" value={castsDue.length} tone={castsDue.length ? "amber" : "slate"} href="/casts" />}
        {clinical && <Stat label="Pending results" value={pendingInv[0]?.n ?? 0} href="/investigations" />}
        {can(user.role, "inventory.view") && <Stat label="Low stock items" value={lowStock.length} tone={lowStock.length ? "red" : "slate"} href="/inventory" />}
        {can(user.role, "inventory.view") && <Stat label="Batches expiring ≤90d" value={expiring[0]?.n ?? 0} tone={(expiring[0]?.n ?? 0) > 0 ? "amber" : "slate"} href="/inventory" />}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Waiting room" action={<LinkButton size="sm" variant="ghost" href="/reception">Open desk</LinkButton>} />
          {waiting.length === 0 ? (
            <EmptyState title="Nobody waiting right now" />
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {waiting.map(({ a, p, doctorName }) => (
                <li key={a.id} className="flex items-center justify-between px-4 py-2">
                  <span>
                    <span className="mr-1.5 rounded bg-slate-900 px-1.5 text-xs text-white">#{a.tokenNo}</span>
                    <Link prefetch={false} href={`/patients/${p.id}`} className="hover:underline">{p.name}</Link> <span className="text-xs text-slate-500">· {doctorName}</span>
                  </span>
                  <span className="text-xs text-slate-500">{minutesBetween(a.checkedInAt, new Date())} min</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {clinical && (
          <Card>
            <CardHeader title="Plaster removal due" />
            {castsDue.length === 0 ? (
              <EmptyState title="None due" />
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {castsDue.map(({ c, name, pid }) => (
                  <li key={c.id} className="px-4 py-2">
                    <Link prefetch={false} href={`/patients/${pid}`} className="hover:underline">{name}</Link> · {c.site}{" "}
                    <Badge color={c.removalDue < today ? "red" : "amber"}>{c.removalDue < today ? "Overdue" : fmtDate(c.removalDue)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        {clinical && (
          <Card className="lg:col-span-3">
            <CardHeader title="Upcoming surgeries (14 days)" action={<LinkButton size="sm" variant="ghost" href="/surgeries">OT list</LinkButton>} />
            {surgeries.length === 0 ? (
              <EmptyState title="No surgeries scheduled" />
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {surgeries.map(({ x, name }) => (
                  <li key={x.id} className="px-4 py-2">{fmtDate(x.date)} {x.time} · {name} · {x.procedure} ({x.side}) · {x.venue}</li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
