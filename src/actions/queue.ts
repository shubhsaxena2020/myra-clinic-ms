"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appointments, consultations } from "@/db/schema";
import { requirePerm, clientIp } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formObject, toActionError, UserError, type ActionState } from "@/lib/action";
import { bookAppointment, transition, walkIn, type ApptStatus } from "@/server/queue";

function refresh() {
  revalidatePath("/reception");
  revalidatePath("/queue");
  revalidatePath("/appointments");
  revalidatePath("/dashboard");
}

export async function bookAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("appointments.manage");
    const db = await getDb();
    const a = await bookAppointment(db, formObject(fd), user.id, user.branchId);
    await audit(db, { userId: user.id, userName: user.name, action: "appointment.book", entity: "appointment", entityId: a.id, details: { date: a.date, time: a.time }, ip: await clientIp() });
    refresh();
    return { ok: true, message: `Booked for ${a.date}${a.time ? " at " + a.time : ""}.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function walkInAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("appointments.manage");
    const db = await getDb();
    const a = await walkIn(db, formObject(fd) as never, user.id, user.branchId);
    await audit(db, { userId: user.id, userName: user.name, action: "appointment.walk_in", entity: "appointment", entityId: a.id, details: { token: a.tokenNo }, ip: await clientIp() });
    refresh();
    return { ok: true, message: `Token ${a.tokenNo} issued.`, data: { token: a.tokenNo } };
  } catch (e) {
    return toActionError(e);
  }
}

const TransitionSchema = z.object({
  id: z.string().uuid(),
  to: z.enum(["scheduled", "checked_in", "in_consult", "done", "cancelled", "no_show"]),
  reason: z.string().max(200).optional(),
});

export async function transitionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const v = TransitionSchema.parse(formObject(fd));
    const user = await requirePerm(v.to === "in_consult" ? "queue.consult" : "appointments.manage");
    const db = await getDb();
    const a = await transition(db, v.id, v.to as ApptStatus, { reason: v.reason, actingDoctorId: user.role === "doctor" ? user.id : undefined });
    await audit(db, { userId: user.id, userName: user.name, action: `appointment.${v.to}`, entity: "appointment", entityId: a.id });
    refresh();
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

/** Doctor starts (or resumes) the consultation for a queued appointment. */
export async function startConsultAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let consultId: string;
  try {
    const user = await requirePerm("queue.consult");
    const db = await getDb();
    const id = z.string().uuid().parse(fd.get("id"));
    const a = await db.query.appointments.findFirst({ where: eq(appointments.id, id) });
    if (!a) throw new UserError("Appointment not found.");
    if (a.status === "checked_in") await transition(db, id, "in_consult", { actingDoctorId: user.id });
    else if (a.status !== "in_consult" && a.status !== "done") throw new UserError("Check the patient in first.");
    const existing = await db.query.consultations.findFirst({ where: eq(consultations.appointmentId, id) });
    if (existing) consultId = existing.id;
    else {
      const [c] = await db.insert(consultations).values({ appointmentId: id, patientId: a.patientId, doctorId: a.doctorId ?? user.id, chiefComplaint: a.reason, examination: a.vitals ? { vitals: a.vitals } : {} }).returning();
      consultId = c.id;
      await audit(db, { userId: user.id, userName: user.name, action: "consultation.start", entity: "consultation", entityId: c.id });
    }
    refresh();
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/consult/${consultId}`);
}

const VitalsSchema = z.object({
  id: z.string().uuid(),
  bp: z.string().trim().max(10).regex(/^$|^\d{2,3}\/\d{2,3}$/, "BP like 120/80").optional().default(""),
  pulse: z.string().trim().max(3).regex(/^$|^\d{2,3}$/, "Pulse 2-3 digits").optional().default(""),
  spo2: z.string().trim().max(3).regex(/^$|^\d{2,3}$/, "SpO2 %").optional().default(""),
  weight: z.string().trim().max(5).regex(/^$|^\d{1,3}(\.\d)?$/, "Weight in kg").optional().default(""),
  height: z.string().trim().max(5).regex(/^$|^\d{2,3}$/, "Height in cm").optional().default(""),
  temp: z.string().trim().max(5).regex(/^$|^\d{2,3}(\.\d)?$/, "Temp").optional().default(""),
  pain: z.string().trim().max(2).regex(/^$|^(10|\d)$/, "Pain 0-10").optional().default(""),
});

export async function vitalsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("vitals.record");
    const db = await getDb();
    const { id, ...vitals } = VitalsSchema.parse(formObject(fd));
    await db.update(appointments).set({ vitals }).where(eq(appointments.id, id));
    await audit(db, { userId: user.id, userName: user.name, action: "appointment.vitals", entity: "appointment", entityId: id });
    refresh();
    return { ok: true, message: "Vitals saved." };
  } catch (e) {
    return toActionError(e);
  }
}
