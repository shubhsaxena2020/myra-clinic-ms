import { and, desc, eq, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { fmtDate, fmtDateTime, todayIST } from "@/lib/time";
import { fmtINR } from "@/lib/format";
import { dayTotals } from "@/server/billing";
import { dayCloseAction } from "@/actions/billing";
import { Alert, Card, CardBody, CardHeader, Field, Input, PageHeader, Stat, Table, Td, Th } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";

export const metadata = { title: "Day close" };

export default async function DayClosePage() {
  const user = await requirePage("billing.dayclose");
  const db = await getDb();
  const today = todayIST();
  const t = await dayTotals(db, today, user.branchId);
  const closed = await db.select().from(s.cashCloses).where(and(eq(s.cashCloses.date, today), user.branchId ? eq(s.cashCloses.branchId, user.branchId) : sql`true`));
  const history = await db.select({ c: s.cashCloses, by: s.users.name }).from(s.cashCloses).leftJoin(s.users, eq(s.users.id, s.cashCloses.closedBy)).orderBy(desc(s.cashCloses.date)).limit(30);
  const byUser = await db
    .select({ name: s.users.name, mode: s.payments.mode, total: sql<number>`sum(case when ${s.payments.kind}='refund' then -${s.payments.amount} else ${s.payments.amount} end)::float` })
    .from(s.payments)
    .leftJoin(s.users, eq(s.users.id, s.payments.receivedBy))
    .where(eq(s.payments.date, today))
    .groupBy(s.users.name, s.payments.mode);
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title="Daily cash close"
        subtitle={fmtDate(today)}
        actions={
          <>
            <a className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-sm" href={`/print/day-summary?date=${today}`} target="_blank" rel="noreferrer">Daily summary (print/PDF)</a>
            <a className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-sm" href={`/api/export/tally?from=${today.slice(0, 8)}01&to=${today}`}>Tally CSV (this month)</a>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Expected cash in drawer" value={fmtINR(t.expectedCash)} sub="Cash received - cash refunds" />
        <Stat label="UPI" value={fmtINR(t.upi)} />
        <Stat label="Card" value={fmtINR(t.card)} />
        <Stat label="Refunds" value={fmtINR(t.refunds)} tone="amber" />
      </div>
      <Card>
        <CardHeader title="Collections by user" />
        <Table>
          <thead>
            <tr><Th>User</Th><Th>Mode</Th><Th className="text-right">Net</Th></tr>
          </thead>
          <tbody>
            {byUser.map((r, i) => (
              <tr key={i}><Td>{r.name}</Td><Td>{r.mode.toUpperCase()}</Td><Td className="text-right tabular">{fmtINR(r.total)}</Td></tr>
            ))}
            {byUser.length === 0 && <tr><Td colSpan={3} className="text-slate-500">No collections yet today.</Td></tr>}
          </tbody>
        </Table>
      </Card>
      {closed.length ? (
        <Alert tone="success">Today was closed at {fmtDateTime(closed[0].createdAt)}. Counted {fmtINR(closed[0].countedCash)} vs expected {fmtINR(closed[0].expectedCash)}. Further payments today need an admin.</Alert>
      ) : (
        <Card>
          <CardHeader title="Close the day" subtitle="Count the cash drawer and enter the amount. After closing, only an admin can post payments for today." />
          <CardBody>
            <ActionForm action={dayCloseAction} className="grid gap-3 sm:grid-cols-3">
              <Field label="Counted cash (₹)">
                <Input name="countedCash" type="number" min={0} step="0.01" required />
              </Field>
              <Field label="Notes (required if there is a difference)" className="sm:col-span-2">
                <Input name="notes" maxLength={500} />
              </Field>
              <SubmitButton className="sm:col-span-3">Close day</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title="Recent day closes" />
        <Table>
          <thead>
            <tr><Th>Date</Th><Th className="text-right">Expected</Th><Th className="text-right">Counted</Th><Th className="text-right">Variance</Th><Th>By</Th></tr>
          </thead>
          <tbody>
            {history.map(({ c, by }) => (
              <tr key={c.id}>
                <Td>{fmtDate(c.date)}</Td>
                <Td className="text-right tabular">{fmtINR(c.expectedCash)}</Td>
                <Td className="text-right tabular">{fmtINR(c.countedCash)}</Td>
                <Td className={`text-right tabular ${c.countedCash - c.expectedCash !== 0 ? "text-red-600" : ""}`}>{fmtINR(c.countedCash - c.expectedCash)}</Td>
                <Td>{by}</Td>
              </tr>
            ))}
            {history.length === 0 && <tr><Td colSpan={5} className="text-slate-500">No closes yet.</Td></tr>}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
