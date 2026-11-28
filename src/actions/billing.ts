"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { cashCloses, invoices } from "@/db/schema";
import { requirePerm, clientIp } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formObject, toActionError, UserError, type ActionState } from "@/lib/action";
import { createInvoice, dayTotals, recordPayment, refundPayment } from "@/server/billing";
import { todayIST } from "@/lib/time";
import { r2 } from "@/lib/format";

export async function createInvoiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const user = await requirePerm("billing.create");
    const db = await getDb();
    const o = formObject(fd);
    const serviceIds = fd.getAll("serviceId").map(String);
    const qtys = fd.getAll("qty").map(String);
    const prices = fd.getAll("unitPrice").map(String);
    const lines = serviceIds
      .map((sid, i) => ({ serviceId: sid, qty: qtys[i] || "1", unitPrice: prices[i] === "" || prices[i] === undefined ? undefined : prices[i] }))
      .filter((l) => l.serviceId);
    const inv = await createInvoice(db, { ...o, lines } as never, user);
    await audit(db, { userId: user.id, userName: user.name, action: "invoice.create", entity: "invoice", entityId: inv.id, details: { total: inv.total, discount: inv.discount, paidNow: Number(o.payNow || 0) }, ip: await clientIp() });
    id = inv.id;
    revalidatePath("/billing");
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/billing/${id}`);
}

export async function paymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("billing.create");
    const db = await getDb();
    const p = await recordPayment(db, formObject(fd) as never, user);
    await audit(db, { userId: user.id, userName: user.name, action: "payment.record", entity: "invoice", entityId: p.invoiceId, details: { amount: p.amount, mode: p.mode, receipt: p.receiptNo }, ip: await clientIp() });
    revalidatePath(`/billing/${p.invoiceId}`);
    return { ok: true, message: `Receipt ${p.receiptNo} saved.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function refundAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("billing.refund");
    const db = await getDb();
    const p = await refundPayment(db, formObject(fd) as never, user);
    await audit(db, { userId: user.id, userName: user.name, action: "payment.refund", entity: "invoice", entityId: p.invoiceId, details: { amount: p.amount, mode: p.mode }, ip: await clientIp() });
    revalidatePath(`/billing/${p.invoiceId}`);
    return { ok: true, message: `Refund ${p.receiptNo} recorded.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function cancelInvoiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("billing.refund");
    const db = await getDb();
    const v = z.object({ id: z.string().uuid(), reason: z.string().trim().min(3, "Reason required").max(200) }).parse(formObject(fd));
    const res = await db
      .update(invoices)
      .set({ status: "cancelled", notes: sql`${invoices.notes} || ${" [Cancelled: " + v.reason + "]"}` })
      .where(and(eq(invoices.id, v.id), sql`${invoices.paid} - ${invoices.refunded} <= 0`))
      .returning();
    if (!res.length) throw new UserError("Refund all payments before cancelling this invoice.");
    await audit(db, { userId: user.id, userName: user.name, action: "invoice.cancel", entity: "invoice", entityId: v.id });
    revalidatePath(`/billing/${v.id}`);
    return { ok: true, message: "Invoice cancelled." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function dayCloseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("billing.dayclose");
    const db = await getDb();
    const v = z.object({ countedCash: z.coerce.number().min(0).max(10_000_000), notes: z.string().trim().max(500).optional().default("") }).parse(formObject(fd));
    const date = todayIST();
    const t = await dayTotals(db, date, user.branchId);
    const existing = await db.select().from(cashCloses).where(and(eq(cashCloses.date, date), user.branchId ? eq(cashCloses.branchId, user.branchId) : sql`true`));
    if (existing.length) throw new UserError("Today is already closed.");
    const variance = r2(v.countedCash - t.expectedCash);
    if (variance !== 0 && v.notes.length < 3) throw new UserError(`Cash differs from system by ₹${variance}. Add a note explaining the difference.`);
    await db.insert(cashCloses).values({ date, branchId: user.branchId, expectedCash: t.expectedCash, countedCash: v.countedCash, upiTotal: t.upi, cardTotal: t.card, refundTotal: t.refunds, notes: v.notes, closedBy: user.id });
    await audit(db, { userId: user.id, userName: user.name, action: "dayclose", entity: "cash_close", entityId: date, details: { expected: t.expectedCash, counted: v.countedCash, variance } });
    revalidatePath("/billing/day-close");
    return { ok: true, message: `Day closed. Variance ₹${variance}.` };
  } catch (e) {
    return toActionError(e);
  }
}
