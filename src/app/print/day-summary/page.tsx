import { and, asc, eq, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getAllSettings } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { fmtDate, fmtDateTime, todayIST } from "@/lib/time";
import { fmtINR } from "@/lib/format";
import { dayTotals } from "@/server/billing";
import { PrintButton } from "@/components/nav";

export const metadata = { title: "Daily summary" };

export default async function DaySummary(props: PageProps<"/print/day-summary">) {
  const user = await requirePage("billing.dayclose");
  const sp = await props.searchParams;
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayIST();
  const db = await getDb();
  const st = await getAllSettings(db);
  const t = await dayTotals(db, date, null);
  const visits = await db.select({ status: s.appointments.status, type: s.appointments.visitType, n: sql<number>`count(*)::int` }).from(s.appointments).where(eq(s.appointments.date, date)).groupBy(s.appointments.status, s.appointments.visitType);
  const invs = await db.select({ i: s.invoices, name: s.patients.name }).from(s.invoices).innerJoin(s.patients, eq(s.patients.id, s.invoices.patientId)).where(eq(s.invoices.date, date)).orderBy(asc(s.invoices.invoiceNo));
  const close = await db.select().from(s.cashCloses).where(and(eq(s.cashCloses.date, date)));
  await audit(db, { userId: user.id, userName: user.name, action: "report.day_summary", entity: "report", entityId: date });
  const count = (f: (v: (typeof visits)[number]) => boolean) => visits.filter(f).reduce((a, b) => a + b.n, 0);
  const billed = invs.filter((x) => x.i.status !== "cancelled");
  const sum = (k: "total" | "discount" | "taxTotal") => billed.reduce((a, b) => a + b.i[k], 0);
  const dues = billed.reduce((a, b) => a + Math.max(0, b.i.total - (b.i.paid - b.i.refunded)), 0);
  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 12mm; }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-3xl flex-wrap items-center gap-2 px-4">
        <PrintButton label="Print / save as PDF" />
        <form className="flex gap-2">
          <input type="date" name="date" defaultValue={date} className="h-9 rounded-md border border-slate-300 px-2 text-sm" aria-label="Date" />
          <button className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm">Show</button>
        </form>
        <a className="text-sm underline" href={`/api/export/tally?from=${date}&to=${date}`}>Tally CSV for this day</a>
      </div>
      <div className="mx-auto w-[210mm] bg-white p-10 text-[12px] text-black shadow print:shadow-none">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-lg font-bold">{st.clinic.name}: daily summary</h1>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-mark.webp" alt="" className="h-12 w-12" />
        </div>
        <p className="text-xs">{fmtDate(date)} · printed {fmtDateTime(new Date())} by {user.name}</p>
        <section className="mt-4 grid grid-cols-4 gap-3">
          {[
            ["Appointments", count(() => true)],
            ["Seen", count((v) => v.status === "done")],
            ["New / Follow-up", `${count((v) => v.status === "done" && v.type === "new")} / ${count((v) => v.status === "done" && v.type !== "new")}`],
            ["No-shows", count((v) => v.status === "no_show")],
          ].map(([k, v]) => (
            <div key={k as string} className="rounded border p-2"><p className="text-[10px] uppercase text-slate-600">{k}</p><p className="text-lg font-semibold">{v}</p></div>
          ))}
        </section>
        <section className="mt-4 grid grid-cols-2 gap-6">
          <table className="w-full">
            <tbody>
              {[
                ["Billed (net of discount, incl. GST)", sum("total")],
                ["Discounts", sum("discount")],
                ["GST collected", sum("taxTotal")],
                ["Outstanding on today's bills", dues],
              ].map(([k, v]) => (
                <tr key={k as string} className="border-b"><td className="py-1">{k}</td><td className="text-right">{fmtINR(v as number)}</td></tr>
              ))}
            </tbody>
          </table>
          <table className="w-full">
            <tbody>
              {[
                ["Cash received", t.cash],
                ["UPI", t.upi],
                ["Card", t.card],
                ["Refunds", -t.refunds],
                ["Net collection", t.cash + t.upi + t.card - t.refunds],
                ["Expected cash in drawer", t.expectedCash],
              ].map(([k, v]) => (
                <tr key={k as string} className="border-b"><td className="py-1">{k}</td><td className="text-right">{fmtINR(v as number)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <p className="mt-3">{close.length ? `Day closed: counted ${fmtINR(close[0].countedCash)} (variance ${fmtINR(close[0].countedCash - close[0].expectedCash)})${close[0].notes ? ` - ${close[0].notes}` : ""}` : "Day not closed yet."}</p>
        <h2 className="mt-4 font-semibold">Invoices ({invs.length})</h2>
        <table className="mt-1 w-full">
          <thead><tr className="border-y text-left"><th className="py-1">Invoice</th><th>Patient</th><th>Status</th><th className="text-right">Total</th><th className="text-right">Paid</th></tr></thead>
          <tbody>
            {invs.map(({ i, name }) => (
              <tr key={i.id} className="border-b"><td className="py-0.5">{i.invoiceNo}</td><td>{name}</td><td>{i.status}</td><td className="text-right">{fmtINR(i.total)}</td><td className="text-right">{fmtINR(i.paid - i.refunded)}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="mt-10 grid grid-cols-2 gap-10 text-xs"><div className="border-t pt-1">Prepared by</div><div className="border-t pt-1">Checked by (doctor / owner)</div></div>
      </div>
    </div>
  );
}
