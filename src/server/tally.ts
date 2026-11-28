import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import { r2 } from "@/lib/format";

/** Income ledger per service category (rename to match the accountant's Tally ledgers). */
export const LEDGERS: Record<string, string> = {
  consultation: "Consultation Fees",
  procedure: "Procedure Fees",
  investigation: "Investigation Fees",
  physio: "Physiotherapy Fees",
  pharmacy: "Pharmacy Sales",
  other: "Other Operating Income",
};
export const MODE_LEDGER: Record<string, string> = { cash: "Cash-in-Hand", upi: "Bank - UPI", card: "Bank - Card" };

export type TallyRow = {
  Date: string;
  "Voucher Type": string;
  "Voucher No": string;
  "Party Ledger": string;
  Ledger: string;
  "Taxable Value": number;
  "GST Rate": number;
  CGST: number;
  SGST: number;
  Amount: number;
  Narration: string;
};

const ddmmyyyy = (d: string) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;

/**
 * Day-book rows in a Tally-import-friendly shape: one Sales line per invoice item (with
 * discount pro-rated, GST split CGST/SGST for intra-state supply), Receipt per payment,
 * Payment voucher per refund. Cancelled invoices are excluded.
 */
export async function tallyRows(db: DB, from: string, to: string): Promise<TallyRow[]> {
  const inv = await db
    .select({ i: s.invoices, item: s.invoiceItems, cat: s.services.category, name: s.patients.name, uhid: s.patients.uhid })
    .from(s.invoiceItems)
    .innerJoin(s.invoices, eq(s.invoices.id, s.invoiceItems.invoiceId))
    .innerJoin(s.patients, eq(s.patients.id, s.invoices.patientId))
    .leftJoin(s.services, eq(s.services.id, s.invoiceItems.serviceId))
    .where(and(gte(s.invoices.date, from), lte(s.invoices.date, to), sql`${s.invoices.status} <> 'cancelled'`))
    .orderBy(asc(s.invoices.date), asc(s.invoices.invoiceNo));
  const rows: TallyRow[] = [];
  for (const { i, item, cat, name, uhid } of inv) {
    const ratio = i.subtotal > 0 ? (i.subtotal - i.discount) / i.subtotal : 0;
    const taxable = r2(item.amount * ratio);
    const gst = r2((taxable * item.gstRate) / 100);
    rows.push({
      Date: ddmmyyyy(i.date),
      "Voucher Type": "Sales",
      "Voucher No": i.invoiceNo,
      "Party Ledger": `${name} (${uhid})`,
      Ledger: LEDGERS[cat ?? "other"] ?? LEDGERS.other,
      "Taxable Value": taxable,
      "GST Rate": item.gstRate,
      CGST: r2(gst / 2),
      SGST: r2(gst - r2(gst / 2)),
      Amount: r2(taxable + gst),
      Narration: `${item.description} x${item.qty}${i.discount ? ` (discount pro-rated: ${i.discountReason})` : ""}`,
    });
  }
  const pays = await db
    .select({ p: s.payments, inv: s.invoices.invoiceNo, name: s.patients.name, uhid: s.patients.uhid })
    .from(s.payments)
    .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId))
    .innerJoin(s.patients, eq(s.patients.id, s.invoices.patientId))
    .where(and(gte(s.payments.date, from), lte(s.payments.date, to)))
    .orderBy(asc(s.payments.date), asc(s.payments.receiptNo));
  for (const { p, inv: invNo, name, uhid } of pays) {
    rows.push({
      Date: ddmmyyyy(p.date),
      "Voucher Type": p.kind === "refund" ? "Payment" : "Receipt",
      "Voucher No": p.receiptNo,
      "Party Ledger": `${name} (${uhid})`,
      Ledger: MODE_LEDGER[p.mode],
      "Taxable Value": 0,
      "GST Rate": 0,
      CGST: 0,
      SGST: 0,
      Amount: r2(p.amount),
      Narration: `${p.kind === "refund" ? "Refund" : "Received"} against ${invNo}${p.reference && p.kind === "payment" ? ` ref ${p.reference}` : ""}`,
    });
  }
  return rows;
}
