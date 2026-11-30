import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getAllSettings } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { fmtDate, fmtDateTime } from "@/lib/time";
import { fmtINR } from "@/lib/format";
import { ageSex } from "@/server/queries";
import { PrintButton } from "@/components/nav";

export const metadata = { title: "Invoice" };

export default async function PrintInvoice(props: PageProps<"/print/invoice/[id]">) {
  const user = await requirePage("billing.view");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const inv = await db.query.invoices.findFirst({ where: eq(s.invoices.id, id) });
  if (!inv) notFound();
  const [p, items, pays, doc, settings] = await Promise.all([
    db.query.patients.findFirst({ where: eq(s.patients.id, inv.patientId) }),
    db.select().from(s.invoiceItems).where(eq(s.invoiceItems.invoiceId, id)),
    db.select().from(s.payments).where(eq(s.payments.invoiceId, id)).orderBy(asc(s.payments.createdAt)),
    inv.doctorId ? db.query.users.findFirst({ where: eq(s.users.id, inv.doctorId) }) : Promise.resolve(undefined),
    getAllSettings(db),
  ]);
  if (!p) notFound();
  await audit(db, { userId: user.id, userName: user.name, action: "invoice.print", entity: "invoice", entityId: inv.id });
  const clinic = settings.clinic;
  const hasTax = items.some((i) => i.gstRate > 0);
  const due = Math.max(0, inv.total - (inv.paid - inv.refunded));
  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`@page { size: A5; margin: 10mm; }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-xl gap-2 px-4">
        <PrintButton label="Print receipt" />
        <a className="text-sm underline" href={`/billing/${inv.id}`}>Back</a>
      </div>
      <div className="mx-auto w-[148mm] bg-white p-7 text-[12px] text-black shadow print:shadow-none">
        <header className="border-b-2 pb-2 text-center" style={{ borderColor: clinic.primaryColor }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-full.webp" alt={clinic.name} className="mx-auto h-12 w-auto" />
          <p className="text-[11px]">{clinic.address}, {clinic.city} · Ph {clinic.phone}</p>
          {clinic.gstin && <p className="text-[11px]">GSTIN: {clinic.gstin}</p>}
          <p className="mt-1 text-sm font-semibold">{hasTax ? "TAX INVOICE / BILL OF SUPPLY" : "BILL OF SUPPLY (exempt healthcare services)"}</p>
        </header>
        <section className="mt-2 grid grid-cols-2 gap-1 text-[11px]">
          <p>Invoice: <strong>{inv.invoiceNo}</strong></p>
          <p className="text-right">Date: {fmtDate(inv.date)}</p>
          <p>Patient: <strong>{p.name}</strong> ({ageSex(p)})</p>
          <p className="text-right">UHID: {p.uhid}</p>
          {doc && (
            <p className="col-span-2">
              Doctor: {doc.name} · Reg. No. {doc.regNo || "—"}
            </p>
          )}
        </section>
        <table className="mt-2 w-full text-[11px]">
          <thead>
            <tr className="border-y border-black text-left">
              <th className="py-1">Service</th>
              <th className="text-right">Qty</th>
              <th className="text-right">Rate</th>
              {hasTax && <th className="text-right">GST</th>}
              <th className="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-b border-slate-200">
                <td className="py-1">{i.description}</td>
                <td className="text-right">{i.qty}</td>
                <td className="text-right">{fmtINR(i.unitPrice)}</td>
                {hasTax && <td className="text-right">{i.gstRate ? `${i.gstRate}%` : "Exempt"}</td>}
                <td className="text-right">{fmtINR(i.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="ml-auto mt-2 w-56 space-y-0.5 text-[11px]">
          <p className="flex justify-between"><span>Subtotal</span><span>{fmtINR(inv.subtotal)}</span></p>
          {inv.discount > 0 && <p className="flex justify-between"><span>Discount ({inv.discountReason})</span><span>-{fmtINR(inv.discount)}</span></p>}
          {inv.taxTotal > 0 && <p className="flex justify-between"><span>GST</span><span>{fmtINR(inv.taxTotal)}</span></p>}
          <p className="flex justify-between border-t border-black pt-0.5 text-sm font-bold"><span>Total</span><span>{fmtINR(inv.total)}</span></p>
          <p className="flex justify-between"><span>Paid</span><span>{fmtINR(inv.paid)}</span></p>
          {inv.refunded > 0 && <p className="flex justify-between"><span>Refunded</span><span>-{fmtINR(inv.refunded)}</span></p>}
          <p className="flex justify-between font-semibold"><span>Balance due</span><span>{fmtINR(due)}</span></p>
        </div>
        {pays.length > 0 && (
          <section className="mt-3 text-[11px]">
            <p className="font-semibold">Receipts</p>
            {pays.map((x) => (
              <p key={x.id}>
                {x.receiptNo} · {fmtDateTime(x.createdAt)} · {x.kind === "refund" ? "REFUND" : "Paid"} {fmtINR(x.amount)} by {x.mode.toUpperCase()} {x.reference && x.kind === "payment" ? `(ref ${x.reference})` : ""}
              </p>
            ))}
          </section>
        )}
        <p className="mt-6 text-right text-[11px]">Authorised signatory</p>
        <p className="mt-3 text-center text-[10px] text-slate-600">Computer-generated receipt. {p.isDemo ? "DEMO record - not a real transaction." : ""}</p>
      </div>
    </div>
  );
}
