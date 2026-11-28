"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formObject, toActionError, UserError, type ActionState } from "@/lib/action";
import { todayIST } from "@/lib/time";

export async function addItemAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("inventory.manage");
    const db = await getDb();
    const v = z.object({ name: z.string().trim().min(2).max(120), kind: z.enum(["drug", "implant", "consumable"]), sku: z.string().trim().max(40).default(""), unit: z.string().trim().max(20).default("unit"), reorderLevel: z.coerce.number().int().min(0).max(10000), mrp: z.coerce.number().min(0).max(1_000_000) }).parse(formObject(fd));
    const [row] = await db.insert(s.inventoryItems).values(v).returning();
    await audit(db, { userId: user.id, userName: user.name, action: "inventory.item_add", entity: "inventory_item", entityId: row.id });
    revalidatePath("/inventory");
    return { ok: true, message: "Item added." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function addBatchAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("inventory.manage");
    const db = await getDb();
    const v = z
      .object({ itemId: z.string().uuid(), batchNo: z.string().trim().min(1).max(40), expiry: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(""), qty: z.coerce.number().int().min(1).max(100000), costPrice: z.coerce.number().min(0).max(1_000_000).default(0) })
      .parse(formObject(fd));
    if (v.expiry && v.expiry <= todayIST()) throw new UserError("This batch is already expired. Do not receive expired stock.");
    const [row] = await db.insert(s.inventoryBatches).values({ ...v, expiry: v.expiry || null }).returning();
    await audit(db, { userId: user.id, userName: user.name, action: "inventory.grn", entity: "inventory_batch", entityId: row.id, details: { qty: v.qty } });
    revalidatePath("/inventory");
    return { ok: true, message: "Stock received." };
  } catch (e) {
    return toActionError(e);
  }
}

/** Dispense/consume using FEFO (first expiry, first out); never from expired batches. */
export async function dispenseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("inventory.manage");
    const db = await getDb();
    const v = z.object({ itemId: z.string().uuid(), qty: z.coerce.number().int().min(1).max(10000) }).parse(formObject(fd));
    const today = todayIST();
    const batches = await db
      .select()
      .from(s.inventoryBatches)
      .where(and(eq(s.inventoryBatches.itemId, v.itemId), gt(s.inventoryBatches.qty, 0), sql`(${s.inventoryBatches.expiry} is null or ${s.inventoryBatches.expiry} > ${today})`))
      .orderBy(sql`${s.inventoryBatches.expiry} asc nulls last`, asc(s.inventoryBatches.createdAt));
    const available = batches.reduce((a, b) => a + b.qty, 0);
    if (available < v.qty) throw new UserError(`Only ${available} in stock (non-expired).`);
    let left = v.qty;
    for (const b of batches) {
      if (left <= 0) break;
      const take = Math.min(left, b.qty);
      const res = await db.update(s.inventoryBatches).set({ qty: sql`${s.inventoryBatches.qty} - ${take}` }).where(and(eq(s.inventoryBatches.id, b.id), sql`${s.inventoryBatches.qty} >= ${take}`)).returning();
      if (!res.length) throw new UserError("Stock changed while dispensing. Try again.");
      left -= take;
    }
    await audit(db, { userId: user.id, userName: user.name, action: "inventory.dispense", entity: "inventory_item", entityId: v.itemId, details: { qty: v.qty } });
    revalidatePath("/inventory");
    return { ok: true, message: `Dispensed ${v.qty}.` };
  } catch (e) {
    return toActionError(e);
  }
}
