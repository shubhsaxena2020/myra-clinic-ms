"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb, nextCounter } from "@/db";
import * as s from "@/db/schema";
import { requirePerm, clientIp } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formObject, toActionError, UserError, type ActionState } from "@/lib/action";
import { checkPrescription } from "@/lib/clinical/rx-safety";
import { counterScope, formatNumber } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { addDays, todayIST } from "@/lib/time";
import { transition } from "@/server/queue";
import { patientAge } from "@/server/queries";
import { POST_OP_PROTOCOLS } from "@/lib/clinical/references";

const str = (max: number) => z.string().trim().max(max).default("");

const ConsultPayload = z.object({
  template: str(40),
  chiefComplaint: str(1000),
  history: str(5000),
  examination: z.object({
    region: str(60).optional(),
    side: z.enum(["", "left", "right", "bilateral", "na"]).optional(),
    inspection: str(1000).optional(),
    palpation: str(1000).optional(),
    rom: z.array(z.object({ movement: str(60), active: str(20).optional(), passive: str(20).optional(), normal: str(20).optional() })).max(30).optional(),
    specialTests: str(2000).optional(),
    neuro: str(1000).optional(),
    gait: str(200).optional(),
    vitals: z.record(z.string(), z.string().max(20)).optional(),
  }),
  vas: z.number().int().min(0).max(10).nullable(),
  fracture: z.object({ bone: str(80).optional(), side: str(20).optional(), system: str(40).optional(), classification: str(40).optional(), displacement: str(80).optional(), open: z.boolean().optional() }).nullable(),
  diagnoses: z.array(z.object({ code: z.string().trim().max(10), name: z.string().trim().max(200) })).max(10),
  plan: str(5000),
  advice: str(3000),
  followUpDate: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/)
    .default(""),
  finalize: z.boolean().default(false),
});

async function loadConsultForDoctor(consultId: string, doctorId: string) {
  const db = await getDb();
  const c = await db.query.consultations.findFirst({ where: eq(s.consultations.id, consultId) });
  if (!c) throw new UserError("Consultation not found.");
  if (c.doctorId !== doctorId) throw new UserError("Only the treating doctor can edit this consultation.");
  return { db, c };
}

export async function saveConsultAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("clinical.edit");
    const id = z.string().uuid().parse(fd.get("id"));
    const v = ConsultPayload.parse({ ...JSON.parse(String(fd.get("payload") ?? "{}")), finalize: fd.get("finalize") === "1" });
    const { db, c } = await loadConsultForDoctor(id, user.id);
    if (c.status === "final") throw new UserError("This note is signed and locked. Start a new visit for changes.");
    if (v.followUpDate && v.followUpDate < todayIST()) throw new UserError("Follow-up date cannot be in the past.");
    if (v.finalize && v.diagnoses.length === 0 && !v.chiefComplaint) throw new UserError("Add a chief complaint or diagnosis before signing.");
    const { finalize, followUpDate, ...rest } = v;
    await db
      .update(s.consultations)
      .set({ ...rest, followUpDate: followUpDate || null, status: finalize ? "final" : "draft", finalizedAt: finalize ? new Date() : null, updatedAt: new Date() })
      .where(eq(s.consultations.id, id));
    // Follow-up = a booked appointment (so it appears on the calendar and reminder lists).
    if (finalize && followUpDate) {
      const exists = await db.query.appointments.findFirst({ where: and(eq(s.appointments.patientId, c.patientId), eq(s.appointments.date, followUpDate), eq(s.appointments.doctorId, user.id)) });
      if (!exists) await db.insert(s.appointments).values({ patientId: c.patientId, doctorId: user.id, branchId: user.branchId, date: followUpDate, visitType: "follow_up", source: "booked", reason: "Follow-up (auto from consultation)", createdBy: user.id });
    }
    if (finalize && c.appointmentId) {
      const a = await db.query.appointments.findFirst({ where: eq(s.appointments.id, c.appointmentId) });
      if (a?.status === "in_consult") await transition(db, a.id, "done");
    }
    await audit(db, { userId: user.id, userName: user.name, action: finalize ? "consultation.sign" : "consultation.save", entity: "consultation", entityId: id, details: { diagnoses: v.diagnoses.map((d) => d.code) }, ip: await clientIp() });
    revalidatePath(`/consult/${id}`);
    revalidatePath("/queue");
    return { ok: true, message: finalize ? "Signed and locked. Visit marked done." : "Draft saved." };
  } catch (e) {
    return toActionError(e);
  }
}

const RxPayload = z.object({
  items: z
    .array(
      z.object({
        drugId: z.string().uuid().optional(),
        name: z.string().trim().min(1).max(120),
        generic: z.string().trim().min(1).max(200),
        strength: z.string().trim().max(60).optional(),
        form: z.string().trim().max(20).optional(),
        classes: z.string().trim().max(120).optional(),
        frequency: z.string().trim().min(1).max(40),
        timing: z.string().trim().max(40),
        duration: z.string().trim().min(1, "Duration is required").max(40),
        instructionsEn: z.string().trim().max(300).optional(),
        instructionsHi: z.string().trim().max(300).optional(),
      }),
    )
    .min(1, "Add at least one medicine")
    .max(20),
  advice: str(3000),
  adviceHi: str(3000),
  acknowledged: z.array(z.string().max(200)).max(50),
});

export async function saveRxAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("rx.write");
    const consultId = z.string().uuid().parse(fd.get("consultationId"));
    const v = RxPayload.parse(JSON.parse(String(fd.get("payload") ?? "{}")));
    const { db, c } = await loadConsultForDoctor(consultId, user.id);
    const p = await db.query.patients.findFirst({ where: eq(s.patients.id, c.patientId) });
    if (!p) throw new UserError("Patient not found.");
    // Drug-master items are re-read from the DB so a client cannot spoof classes to dodge checks.
    const master = await db.select().from(s.drugs);
    const items = v.items.map((i) => {
      const d = i.drugId ? master.find((m) => m.id === i.drugId) : undefined;
      return d ? { ...i, generic: d.generic, classes: d.classes, strength: d.strength, form: d.form } : { ...i, classes: "" };
    });
    // Deterministic safety layer always runs server-side; warnings must be acknowledged.
    const warnings = checkPrescription(items, { allergies: p.allergies, ageYears: patientAge(p), history: p.medicalHistory, currentMeds: p.currentMedications });
    const unacked = warnings.filter((w) => !v.acknowledged.includes(w.id));
    if (unacked.length) return { error: `Please review and acknowledge ${unacked.length} safety warning(s) before saving.`, data: { warnings } };
    const numbering = await getSetting(db, "numbering");
    const today = todayIST();
    const seq = await nextCounter(db, `rx:${counterScope(numbering.rx, today)}`);
    const [rx] = await db
      .insert(s.prescriptions)
      .values({ rxNo: formatNumber(numbering.rx, seq, today), consultationId: c.id, patientId: c.patientId, doctorId: user.id, items, advice: v.advice, adviceHi: v.adviceHi, warningsAcknowledged: warnings.map((w) => `${w.id} | ${w.message}`) })
      .returning();
    await audit(db, { userId: user.id, userName: user.name, action: "rx.create", entity: "prescription", entityId: rx.id, details: { items: items.length, warningsOverridden: warnings.map((w) => w.id) }, ip: await clientIp() });
    revalidatePath(`/consult/${c.id}`);
    return { ok: true, message: `Prescription ${rx.rxNo} saved.`, data: { id: rx.id } };
  } catch (e) {
    return toActionError(e);
  }
}

export async function orderInvestigationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("investigations.manage");
    const db = await getDb();
    const v = z
      .object({ patientId: z.string().uuid(), consultationId: z.string().uuid().optional().or(z.literal("")), name: z.string().trim().min(2).max(160), category: z.enum(["xray", "mri", "ct", "lab", "bmd", "ncv", "usg"]) })
      .parse(formObject(fd));
    const [row] = await db.insert(s.investigations).values({ ...v, consultationId: v.consultationId || null, orderedBy: user.id }).returning();
    await audit(db, { userId: user.id, userName: user.name, action: "investigation.order", entity: "investigation", entityId: row.id });
    revalidatePath("/investigations");
    return { ok: true, message: `Ordered: ${v.name}` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function investigationResultAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("investigations.manage");
    const db = await getDb();
    const v = z.object({ id: z.string().uuid(), result: z.string().trim().min(1, "Enter the result").max(3000), status: z.enum(["done", "reviewed"]) }).parse(formObject(fd));
    if (v.status === "reviewed" && user.role !== "doctor") throw new UserError("Only a doctor can mark a result as reviewed.");
    await db.update(s.investigations).set({ result: v.result, status: v.status, resultAt: new Date() }).where(eq(s.investigations.id, v.id));
    await audit(db, { userId: user.id, userName: user.name, action: `investigation.${v.status}`, entity: "investigation", entityId: v.id });
    revalidatePath("/investigations");
    return { ok: true, message: "Result saved." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function castAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("casts.manage");
    const db = await getDb();
    const v = z
      .object({
        patientId: z.string().uuid("Select a patient"),
        site: z.string().trim().min(2, "Enter the site").max(80),
        castType: z.enum(["POP", "Fiberglass", "Slab", "Brace", "Splint"]),
        appliedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        weeks: z.coerce.number().int().min(1).max(20),
        notes: str(500),
      })
      .parse(formObject(fd));
    if (v.appliedOn > todayIST()) throw new UserError("Applied date cannot be in the future.");
    const [row] = await db.insert(s.casts).values({ patientId: v.patientId, site: v.site, castType: v.castType, appliedOn: v.appliedOn, removalDue: addDays(v.appliedOn, v.weeks * 7), notes: v.notes, createdBy: user.id }).returning();
    await audit(db, { userId: user.id, userName: user.name, action: "cast.apply", entity: "cast", entityId: row.id });
    revalidatePath("/casts");
    return { ok: true, message: `Cast recorded. Removal due ${row.removalDue}.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function castRemoveAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("casts.manage");
    const db = await getDb();
    const id = z.string().uuid().parse(fd.get("id"));
    await db.update(s.casts).set({ status: "removed", removedOn: todayIST() }).where(eq(s.casts.id, id));
    await audit(db, { userId: user.id, userName: user.name, action: "cast.remove", entity: "cast", entityId: id });
    revalidatePath("/casts");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function surgeryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("surgery.manage");
    const db = await getDb();
    const v = z
      .object({
        patientId: z.string().uuid("Select a patient"),
        procedure: z.string().trim().min(3).max(160),
        protocol: z.string().max(80).optional().default(""),
        side: z.enum(["left", "right", "bilateral", "na"]),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        venue: str(160),
        anaesthesia: str(80),
        implants: str(500),
        surgeonId: z.string().uuid(),
      })
      .parse(formObject(fd));
    const proto = POST_OP_PROTOCOLS[v.protocol] ?? [];
    const [row] = await db.insert(s.surgeries).values({ ...v, protocol: proto.map((p) => ({ ...p, done: false })) }).returning();
    await audit(db, { userId: user.id, userName: user.name, action: "surgery.schedule", entity: "surgery", entityId: row.id });
    revalidatePath("/surgeries");
    return { ok: true, message: "Surgery scheduled." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function surgeryUpdateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("surgery.manage");
    const db = await getDb();
    const v = z.object({ id: z.string().uuid(), status: z.enum(["planned", "done", "cancelled", "postponed"]).optional(), step: z.coerce.number().int().min(0).max(30).optional() }).parse(formObject(fd));
    const row = await db.query.surgeries.findFirst({ where: eq(s.surgeries.id, v.id) });
    if (!row) throw new UserError("Surgery not found.");
    const patch: Partial<typeof s.surgeries.$inferInsert> = {};
    if (v.status) patch.status = v.status;
    if (v.step !== undefined && row.protocol[v.step]) patch.protocol = row.protocol.map((p, i) => (i === v.step ? { ...p, done: !p.done } : p));
    await db.update(s.surgeries).set(patch).where(eq(s.surgeries.id, v.id));
    await audit(db, { userId: user.id, userName: user.name, action: "surgery.update", entity: "surgery", entityId: v.id, details: { status: v.status, step: v.step } });
    revalidatePath("/surgeries");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function physioPlanAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("physio.manage");
    const db = await getDb();
    const v = z
      .object({ patientId: z.string().uuid("Select a patient"), name: z.string().trim().min(3).max(120), totalSessions: z.coerce.number().int().min(1).max(60), price: z.coerce.number().min(0).max(500000), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), goals: str(500) })
      .parse(formObject(fd));
    const [row] = await db.insert(s.physioPlans).values(v).returning();
    await audit(db, { userId: user.id, userName: user.name, action: "physio.plan", entity: "physio_plan", entityId: row.id });
    revalidatePath("/physio");
    return { ok: true, message: "Package created." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function physioSessionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("physio.manage");
    const db = await getDb();
    const v = z
      .object({
        planId: z.string().uuid(),
        modalities: str(300),
        exercises: str(500),
        painBefore: z.coerce.number().int().min(0).max(10).optional(),
        painAfter: z.coerce.number().int().min(0).max(10).optional(),
        notes: str(500),
      })
      .parse(formObject(fd));
    const plan = await db.query.physioPlans.findFirst({ where: eq(s.physioPlans.id, v.planId) });
    if (!plan || plan.status !== "active") throw new UserError("Package is not active.");
    const done = await db.select().from(s.physioSessions).where(eq(s.physioSessions.planId, plan.id));
    if (done.length >= plan.totalSessions) throw new UserError("All sessions in this package are used. Create a new package.");
    await db.insert(s.physioSessions).values({ ...v, patientId: plan.patientId, date: todayIST(), therapistId: user.id });
    if (done.length + 1 >= plan.totalSessions) await db.update(s.physioPlans).set({ status: "completed" }).where(eq(s.physioPlans.id, plan.id));
    await audit(db, { userId: user.id, userName: user.name, action: "physio.session", entity: "physio_plan", entityId: plan.id });
    revalidatePath("/physio");
    return { ok: true, message: `Session ${done.length + 1}/${plan.totalSessions} recorded.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function addendumAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("clinical.edit");
    const id = z.string().uuid().parse(fd.get("id"));
    const text = z.string().trim().min(3, "Write the addendum").max(2000).parse(fd.get("text"));
    const { db, c } = await loadConsultForDoctor(id, user.id);
    if (c.status !== "final") throw new UserError("Edit the draft directly; addenda are for signed notes.");
    await db
      .update(s.consultations)
      .set({ addenda: [...c.addenda, { at: new Date().toISOString(), by: user.name, text }], updatedAt: new Date() })
      .where(eq(s.consultations.id, id));
    await audit(db, { userId: user.id, userName: user.name, action: "consultation.addendum", entity: "consultation", entityId: id });
    revalidatePath(`/consult/${id}`);
    return { ok: true, message: "Addendum added." };
  } catch (e) {
    return toActionError(e);
  }
}
