"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { consentRecords, patients, promScores } from "@/db/schema";
import { requirePerm, clientIp } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formObject, toActionError, UserError, type ActionState } from "@/lib/action";
import { createPatient, findByPhone, PatientSchema } from "@/server/patients";
import { scoreProm, PROMS } from "@/lib/clinical/proms";
import { getSetting } from "@/lib/settings";
import { todayIST } from "@/lib/time";

export async function createPatientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const user = await requirePerm("patients.edit");
    const db = await getDb();
    const input = formObject(fd);
    if (input.confirmDuplicate !== "1") {
      const dups = await findByPhone(db, input.phone ?? "");
      const sameName = dups.filter((d) => d.name.toLowerCase() === (input.name ?? "").trim().toLowerCase());
      if (sameName.length) {
        return { error: `A patient with the same name and mobile already exists (${sameName.map((d) => d.uhid).join(", ")}). Tick "This is a different person" to save anyway.`, data: { duplicate: true } };
      }
    }
    const p = await createPatient(db, input, user.id, user.branchId);
    // DPDP consent captured at registration (purpose-wise).
    const purposes = ["treatment", "reminders", "marketing", "abdm", "ai"].filter((pp) => fd.get(`consent_${pp}`) === "on");
    if (purposes.length) await db.insert(consentRecords).values(purposes.map((purpose) => ({ patientId: p.id, purpose, channel: "in_person", recordedBy: user.id })));
    await audit(db, { userId: user.id, userName: user.name, action: "patient.create", entity: "patient", entityId: p.id, details: { consents: purposes }, ip: await clientIp() });
    id = p.id;
    revalidatePath("/patients");
  } catch (e) {
    return toActionError(e);
  }
  const next = fd.get("next");
  if (next === "walkin") redirect(`/reception?walkin=${id}`);
  if (next === "book") redirect(`/appointments?patient=${id}`);
  redirect(`/patients/${id}`);
}

export async function updatePatientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("patients.edit");
    const db = await getDb();
    const id = z.string().uuid().parse(fd.get("id"));
    const v = PatientSchema.parse(formObject(fd));
    const before = await db.query.patients.findFirst({ where: eq(patients.id, id) });
    if (!before || before.deletedAt) throw new UserError("Patient not found.");
    const values = { ...v, dob: v.dob || null, ageYears: v.ageYears ? Number(v.ageYears) : null, whatsapp: v.whatsapp || v.phone };
    await db.update(patients).set(values).where(eq(patients.id, id));
    const changed = Object.keys(values).filter((k) => String((before as Record<string, unknown>)[k] ?? "") !== String((values as Record<string, unknown>)[k] ?? ""));
    await audit(db, { userId: user.id, userName: user.name, action: "patient.update", entity: "patient", entityId: id, details: { fields: changed }, ip: await clientIp() });
    revalidatePath(`/patients/${id}`);
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/patients/${fd.get("id")}`);
}

export async function deletePatientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("patients.delete");
    const db = await getDb();
    const id = z.string().uuid().parse(fd.get("id"));
    await db.update(patients).set({ deletedAt: new Date() }).where(eq(patients.id, id));
    await audit(db, { userId: user.id, userName: user.name, action: "patient.soft_delete", entity: "patient", entityId: id, ip: await clientIp() });
  } catch (e) {
    return toActionError(e);
  }
  redirect("/patients");
}

export async function consentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("consent.manage");
    const db = await getDb();
    const v = z
      .object({ patientId: z.string().uuid(), purpose: z.enum(["treatment", "reminders", "marketing", "abdm", "ai", "photo"]), op: z.enum(["give", "withdraw"]), channel: z.enum(["in_person", "paper", "whatsapp", "phone"]).default("in_person") })
      .parse(formObject(fd));
    if (v.op === "give") {
      await db.insert(consentRecords).values({ patientId: v.patientId, purpose: v.purpose, channel: v.channel, recordedBy: user.id });
    } else {
      await db
        .update(consentRecords)
        .set({ status: "withdrawn", withdrawnAt: new Date() })
        .where(and(eq(consentRecords.patientId, v.patientId), eq(consentRecords.purpose, v.purpose), eq(consentRecords.status, "given")));
    }
    await audit(db, { userId: user.id, userName: user.name, action: `consent.${v.op}`, entity: "patient", entityId: v.patientId, details: { purpose: v.purpose } });
    revalidatePath(`/patients/${v.patientId}`);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function promAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("proms.record");
    const db = await getDb();
    const patientId = z.string().uuid().parse(fd.get("patientId"));
    const instrument = z.enum(Object.keys(PROMS) as [string, ...string[]]).parse(fd.get("instrument"));
    const inst = PROMS[instrument];
    if (inst.licensed) {
      const lic = await getSetting(db, "promLicences");
      const key = instrument as keyof typeof lic;
      if (!lic[key]) throw new UserError(`${inst.label} is a licensed instrument. Enable it in Settings once the clinic holds a licence.`);
    }
    const answers = Array.from({ length: inst.items }, (_, i) => {
      const raw = String(fd.get(`q${i}`) ?? "").trim();
      return raw === "" ? null : Number(raw);
    });
    const res = scoreProm(instrument, answers);
    if ("error" in res) throw new UserError(res.error);
    await db.insert(promScores).values({ patientId, instrument, score: res.score, answers: answers.map((a) => a ?? -1), recordedOn: todayIST(), recordedBy: user.id });
    await audit(db, { userId: user.id, userName: user.name, action: "prom.record", entity: "patient", entityId: patientId, details: { instrument } });
    revalidatePath(`/patients/${patientId}`);
    return { ok: true, message: `${inst.label}: score ${res.score} (${res.answered} items)` };
  } catch (e) {
    return toActionError(e);
  }
}
