import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { fmtDate, todayIST } from "@/lib/time";
import { fmtINR } from "@/lib/format";
import { dayTotals } from "@/server/billing";
import { Badge, Card, CardHeader, EmptyState, LinkButton, PageHeader, Stat, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Billing" };

export default async function BillingPage(props: PageProps<"/billing">) {
  const user = await requirePage("billing.view");
  const sp = await props.searchParams;
  const view = sp.view === "dues" ? "dues" : "recent";
  const db = await getDb();
  const today = todayIST();
  const [totals, rows, [{ dues }]] = await Promise.all([
    dayTotals(db, today, user.branchId),
    db
    .select({ i: s.invoices, name: s.patients.name, uhid: s.patients.uhid })
    .from(s.invoices)
    .innerJoin(s.patients, eq(s.patients.id, s.invoices.patientId))
    .where(view === "dues" ? and(sql`${s.invoices.status} IN ('unpaid','partial')`, sql`${s.invoices.total} > 0`) : sql`true`)
    .orderBy(desc(s.invoices.createdAt))
    .limit(100),
    db.select({ dues: sql<number>`coalesce(sum(${s.invoices.total} - (${s.invoices.paid} - ${s.invoices.refunded})),0)::float` }).from(s.invoices).where(sql`${s.invoices.status} IN ('unpaid','partial')`),
  ]);
  return (
    <div>
      <PageHeader
        title="Billing"
        subtitle={`Today ${fmtDate(today)}`}
        actions={
          <>
            {can(user.role, "billing.create") && <LinkButton href="/billing/new">+ New invoice</LinkButton>}
            {can(user.role, "billing.dayclose") && <LinkButton variant="secondary" href="/billing/day-close">Day close</LinkButton>}
          </>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Cash today" value={fmtINR(totals.cash)} />
        <Stat label="UPI today" value={fmtINR(totals.upi)} />
        <Stat label="Card today" value={fmtINR(totals.card)} />
        <Stat label="Refunds today" value={fmtINR(totals.refunds)} tone="amber" />
        <Stat label="Outstanding dues" value={fmtINR(dues)} tone="red" href="/billing?view=dues" />
      </div>
      <div className="mb-3 flex gap-2 text-sm">
        <Link prefetch={false} href="/billing" className={`rounded-full px-3 py-1 ${view === "recent" ? "bg-brand text-white" : "border border-slate-300 bg-white"}`}>Recent invoices</Link>
        <Link prefetch={false} href="/billing?view=dues" className={`rounded-full px-3 py-1 ${view === "dues" ? "bg-brand text-white" : "border border-slate-300 bg-white"}`}>Dues</Link>
      </div>
      <Card>
        <CardHeader title={view === "dues" ? "Invoices with dues" : "Recent invoices"} />
        {rows.length === 0 ? (
          <EmptyState title="No invoices" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Invoice</Th>
                <Th>Date</Th>
                <Th>Patient</Th>
                <Th className="text-right">Total</Th>
                <Th className="text-right">Due</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ i, name, uhid }) => (
                <tr key={i.id} className="hover:bg-slate-50">
                  <Td><Link prefetch={false} href={`/billing/${i.id}`} className="font-mono text-xs underline">{i.invoiceNo}</Link></Td>
                  <Td>{fmtDate(i.date)}</Td>
                  <Td>{name} <span className="text-xs text-slate-500">{uhid}</span></Td>
                  <Td className="text-right tabular">{fmtINR(i.total)}</Td>
                  <Td className="text-right tabular">{fmtINR(Math.max(0, i.total - (i.paid - i.refunded)))}</Td>
                  <Td><Badge color={i.status === "paid" ? "green" : i.status === "partial" ? "amber" : i.status === "cancelled" ? "slate" : i.status === "refunded" ? "violet" : "red"}>{i.status}</Badge></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
