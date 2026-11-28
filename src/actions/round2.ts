"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { camps } from "@/db/schema";
import { requirePerm, clientIp } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formObject, toActionError, UserError, type ActionState } from "@/lib/action";
import { mergePatients, undoMerge } from "@/server/merge";
import { registerCampRows } from "@/server/camps";

export async function mergeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("patients.delete");
    const v = z.object({ primaryId: z.string().uuid(), duplicateId: z.string().uuid("Pick the duplicate record"), confirm: z.literal("on", { message: "Tick the confirmation box" }) }).parse(formObject(fd));
    const db = await getDb();
    const m = await mergePatients(db, v.primaryId, v.duplicateId, user.id);
    await audit(db, { userId: user.id, userName: user.name, action: "patient.merge", entity: "patient", entityId: v.primaryId, details: { duplicateId: v.duplicateId, mergeId: m.id, moved: Object.fromEntries(Object.entries(m.moved).filter(([k]) => !k.startsWith("__")).map(([k, ids]) => [k, ids.length])) }, ip: await clientIp() });
    revalidatePath(`/patients/${v.primaryId}`);
    return { ok: true, message: "Records merged. You can undo this for 24 hours." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function undoMergeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("patients.delete");
    const id = z.string().uuid().parse(fd.get("id"));
    const db = await getDb();
    const m = await undoMerge(db, id);
    await audit(db, { userId: user.id, userName: user.name, action: "patient.merge_undo", entity: "patient", entityId: m.primaryId, details: { duplicateId: m.duplicateId, mergeId: id } });
    revalidatePath(`/patients/${m.primaryId}`);
    return { ok: true, message: "Merge undone." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function createCampAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const user = await requirePerm("patients.edit");
    const v = z.object({ name: z.string().trim().min(3).max(100), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), location: z.string().trim().max(200).default("") }).parse(formObject(fd));
    const db = await getDb();
    const [c] = await db.insert(camps).values({ ...v, createdBy: user.id }).returning();
    await audit(db, { userId: user.id, userName: user.name, action: "camp.create", entity: "camp", entityId: c.id });
    id = c.id;
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/camps/${id}`);
}

export async function campRegisterAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("patients.edit");
    const campId = z.string().uuid().parse(fd.get("campId"));
    if (fd.get("consent") !== "on") throw new UserError("Confirm that screening consent was taken (paper form).");
    const fields = ["name", "phone", "ageYears", "gender", "tScore", "uricAcid", "bp", "notes"] as const;
    const cols = Object.fromEntries(fields.map((f) => [f, fd.getAll(f).map(String)]));
    const rows = cols.name.map((_, i) => Object.fromEntries(fields.map((f) => [f, cols[f][i] ?? ""])));
    const db = await getDb();
    const r = await registerCampRows(db, campId, rows, user.id, user.branchId);
    await audit(db, { userId: user.id, userName: user.name, action: "camp.register", entity: "camp", entityId: campId, details: r });
    revalidatePath(`/camps/${campId}`);
    return { ok: true, message: `Saved: ${r.created} new, ${r.reused} existing patients.` };
  } catch (e) {
    return toActionError(e);
  }
}
