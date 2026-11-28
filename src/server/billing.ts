import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { nextCounter, type DB } from "@/db";
import { cashCloses, invoiceItems, invoices, payments, services } from "@/db/schema";
import { UserError } from "@/lib/action";
import { counterScope, formatNumber, r2 } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { DISCOUNT_LIMIT, type Role } from "@/lib/permissions";
import { todayIST } from "@/lib/time";

export type Line = { serviceId?: string | null; description: string; qty: number; unitPrice: number; gstRate: number };

/** Pure invoice math. Prices are exclusive of GST; discount applies to the pre-tax subtotal. */
export function computeInvoice(lines: Line[], discount: number) {
  const computed = lines.map((l) => {
    const amount = r2(l.qty * l.unitPrice);
    return { ...l, amount, taxAmount: r2((amount * l.gstRate) / 100) };
  });
  const subtotal = r2(computed.reduce((s, l) => s + l.amount, 0));
  const d = r2(Math.min(Math.max(0, discount), subtotal));
  // Discount reduces taxable value proportionally.
  const ratio = subtotal > 0 ? (subtotal - d) / subtotal : 0;
  const taxTotal = r2(computed.reduce((s, l) => s + l.taxAmount * ratio, 0));
  const total = r2(subtotal - d + taxTotal);
  return { lines: computed, subtotal, discount: d, taxTotal, total };
}

export const InvoiceSchema = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional().or(z.literal("")).default(""),
  doctorId: z.string().uuid().optional().or(z.literal("")).default(""),
  lines: z
    .array(
      z.object({
        serviceId: z.string().uuid(),
        qty: z.coerce.number().int().min(1).max(100),
        unitPrice: z.coerce.number().min(0).max(1_000_000).optional(),
      }),
    )
    .min(1, "Add at least one service"),
  discount: z.coerce.number().min(0).max(1_000_000).default(0),
  discountReason: z.string().trim().max(200).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
  payNow: z.coerce.number().min(0).max(1_000_000).default(0),
  payMode: z.enum(["cash", "upi", "card"]).default("cash"),
  payRef: z.string().trim().max(80).optional().default(""),
});

export async function createInvoice(db: DB, raw: z.input<typeof InvoiceSchema>, user: { id: string; role: Role; branchId: string | null }) {
  const v = InvoiceSchema.parse(raw);
  const svcRows = await db.select().from(services);
  const lines: Line[] = v.lines.map((l) => {
    const s = svcRows.find((x) => x.id === l.serviceId);
    if (!s || !s.active) throw new UserError("A selected service is not available.");
    // Only admin/billing may override the fee-master price.
    const price = l.unitPrice !== undefined && (user.role === "admin" || user.role === "billing") ? l.unitPrice : s.price;
    return { serviceId: s.id, description: s.name, qty: l.qty, unitPrice: price, gstRate: s.gstRate };
  });
  const calc = computeInvoice(lines, v.discount);
  if (calc.discount > 0) {
    const pct = (calc.discount / calc.subtotal) * 100;
    if (pct > DISCOUNT_LIMIT[user.role] + 1e-9) throw new UserError(`Your role can give at most ${DISCOUNT_LIMIT[user.role]}% discount. Ask billing/admin.`);
    if (!v.discountReason) throw new UserError("A reason is required for any discount.");
  }
  if (v.payNow > calc.total) throw new UserError("Payment cannot be more than the invoice total.");
  const numbering = await getSetting(db, "numbering");
  const today = todayIST();
  const seq = await nextCounter(db, `invoice:${counterScope(numbering.invoice, today)}`);
  const invoiceNo = formatNumber(numbering.invoice, seq, today);
  const inv = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(invoices)
      .values({
        invoiceNo,
        patientId: v.patientId,
        appointmentId: v.appointmentId || null,
        doctorId: v.doctorId || null,
        branchId: user.branchId,
        date: today,
        subtotal: calc.subtotal,
        discount: calc.discount,
        discountReason: v.discountReason,
        taxTotal: calc.taxTotal,
        total: calc.total,
        status: calc.total === 0 ? "paid" : "unpaid",
        notes: v.notes,
        createdBy: user.id,
      })
      .returning();
    await tx.insert(invoiceItems).values(calc.lines.map((l) => ({ invoiceId: row.id, serviceId: l.serviceId ?? null, description: l.description, qty: l.qty, unitPrice: l.unitPrice, gstRate: l.gstRate, taxAmount: l.taxAmount, amount: l.amount })));
    return row;
  });
  if (v.payNow > 0) await recordPayment(db, { invoiceId: inv.id, amount: v.payNow, mode: v.payMode, reference: v.payRef }, user);
  return inv;
}

export function statusFor(total: number, paid: number, refunded: number) {
  if (refunded > 0 && refunded >= paid && paid > 0) return "refunded";
  const net = r2(paid - refunded);
  if (net >= total - 0.001) return "paid";
  if (net > 0) return "partial";
  return "unpaid";
}

export const PaymentSchema = z.object({
  invoiceId: z.string().uuid(),
  amount: z.coerce.number().positive("Amount must be more than 0").max(1_000_000),
  mode: z.enum(["cash", "upi", "card"]),
  reference: z.string().trim().max(80).optional().default(""),
});

async function assertDayOpen(db: DB, date: string, branchId: string | null, role: Role) {
  const closed = await db
    .select({ id: cashCloses.id })
    .from(cashCloses)
    .where(and(eq(cashCloses.date, date), branchId ? eq(cashCloses.branchId, branchId) : sql`true`));
  if (closed.length && role !== "admin") throw new UserError("Today's cash is already closed. Only an admin can post after day-close.");
}

/** Atomic: the conditional UPDATE prevents over-payment even with concurrent requests. */
export async function recordPayment(db: DB, raw: z.input<typeof PaymentSchema>, user: { id: string; role: Role; branchId: string | null }) {
  const v = PaymentSchema.parse(raw);
  const today = todayIST();
  await assertDayOpen(db, today, user.branchId, user.role);
  const amt = r2(v.amount);
  const updated = await db
    .update(invoices)
    .set({ paid: sql`${invoices.paid} + ${amt}` })
    .where(and(eq(invoices.id, v.invoiceId), sql`${invoices.status} <> 'cancelled'`, sql`${invoices.paid} - ${invoices.refunded} + ${amt} <= ${invoices.total} + 0.001`))
    .returning();
  if (!updated.length) throw new UserError("Payment is more than the amount due (or the invoice is cancelled).");
  const inv = updated[0];
  await db.update(invoices).set({ status: statusFor(inv.total, inv.paid, inv.refunded) }).where(eq(invoices.id, inv.id));
  const numbering = await getSetting(db, "numbering");
  const seq = await nextCounter(db, `receipt:${counterScope(numbering.receipt, today)}`);
  const [p] = await db
    .insert(payments)
    .values({ receiptNo: formatNumber(numbering.receipt, seq, today), invoiceId: inv.id, kind: "payment", mode: v.mode, amount: amt, reference: v.reference, date: today, branchId: user.branchId, receivedBy: user.id })
    .returning();
  return p;
}

export const RefundSchema = PaymentSchema.extend({ reason: z.string().trim().min(3, "Reason is required").max(200) });

export async function refundPayment(db: DB, raw: z.input<typeof RefundSchema>, user: { id: string; role: Role; branchId: string | null }) {
  const v = RefundSchema.parse(raw);
  const today = todayIST();
  await assertDayOpen(db, today, user.branchId, user.role);
  const amt = r2(v.amount);
  const updated = await db
    .update(invoices)
    .set({ refunded: sql`${invoices.refunded} + ${amt}` })
    .where(and(eq(invoices.id, v.invoiceId), sql`${invoices.refunded} + ${amt} <= ${invoices.paid} + 0.001`))
    .returning();
  if (!updated.length) throw new UserError("Refund cannot be more than the amount paid.");
  const inv = updated[0];
  await db.update(invoices).set({ status: statusFor(inv.total, inv.paid, inv.refunded) }).where(eq(invoices.id, inv.id));
  const numbering = await getSetting(db, "numbering");
  const seq = await nextCounter(db, `receipt:${counterScope(numbering.receipt, today)}`);
  const [p] = await db
    .insert(payments)
    .values({ receiptNo: formatNumber(numbering.receipt, seq, today), invoiceId: inv.id, kind: "refund", mode: v.mode, amount: amt, reference: v.reason, date: today, branchId: user.branchId, receivedBy: user.id })
    .returning();
  return p;
}

export async function dayTotals(db: DB, date: string, branchId: string | null) {
  const rows = await db
    .select({ kind: payments.kind, mode: payments.mode, total: sql<number>`coalesce(sum(${payments.amount}),0)::float` })
    .from(payments)
    .where(and(eq(payments.date, date), branchId ? eq(payments.branchId, branchId) : sql`true`))
    .groupBy(payments.kind, payments.mode);
  const get = (kind: string, mode: string) => Number(rows.find((r) => r.kind === kind && r.mode === mode)?.total ?? 0);
  const cashIn = get("payment", "cash");
  const cashOut = get("refund", "cash");
  return {
    cash: r2(cashIn),
    upi: r2(get("payment", "upi")),
    card: r2(get("payment", "card")),
    refunds: r2(get("refund", "cash") + get("refund", "upi") + get("refund", "card")),
    expectedCash: r2(cashIn - cashOut),
  };
}
