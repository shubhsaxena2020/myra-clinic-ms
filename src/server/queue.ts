import { z } from "zod";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { nextCounter, type DB } from "@/db";
import { appointments, patients, users } from "@/db/schema";
import { UserError } from "@/lib/action";
import { todayIST } from "@/lib/time";
import { getSetting } from "@/lib/settings";

export type ApptStatus = (typeof appointments.$inferSelect)["status"];

/** Allowed queue transitions. Cancel is not delete; no-show only before the consult starts. */
export const TRANSITIONS: Record<ApptStatus, ApptStatus[]> = {
  scheduled: ["checked_in", "cancelled", "no_show"],
  checked_in: ["in_consult", "scheduled", "cancelled", "no_show"],
  in_consult: ["done", "checked_in"],
  done: [],
  cancelled: ["scheduled"],
  no_show: ["scheduled", "checked_in"],
};

export const BookingSchema = z.object({
  patientId: z.string().uuid("Select a patient"),
  doctorId: z.string().uuid("Select a doctor"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Select a date"),
  time: z
    .string()
    .optional()
    .default("")
    .refine((v) => v === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), "Time must be HH:MM"),
  session: z.string().max(40).optional().default(""),
  visitType: z.enum(["new", "follow_up", "review", "procedure", "physio"]).default("new"),
  source: z.enum(["booked", "walk_in", "phone", "whatsapp", "website"]).default("booked"),
  priority: z.enum(["normal", "follow_up", "elderly", "emergency"]).default("normal"),
  reason: z.string().trim().max(300).optional().default(""),
});

async function assertDoctor(db: DB, doctorId: string, date?: string) {
  const d = await db.query.users.findFirst({ where: eq(users.id, doctorId) });
  if (!d || d.role !== "doctor" || !d.active) throw new UserError("Selected doctor is not available.");
  if (date) {
    const leaves = await getSetting(db, "leaves");
    const l = leaves.find((x) => x.date === date && (x.doctorId === "all" || x.doctorId === doctorId));
    if (l) throw new UserError(`${l.doctorId === "all" ? "Clinic is closed" : `${d.name} is on leave`} on ${date}${l.reason ? ` (${l.reason})` : ""}.`);
  }
  return d;
}

/** One predicate for "this doctor's time slot is taken": doctor, date, and a status that still holds the slot. No patient join, so a soft-deleted patient's booking still blocks it. Used by bookAppointment and the dashboard's free-slot count. */
function slotHeld(date: string, doctorId?: string) {
  return and(eq(appointments.date, date), doctorId ? eq(appointments.doctorId, doctorId) : undefined, sql`${appointments.status} NOT IN ('cancelled','no_show')`);
}

/** Timed bookings that hold a slot on `date` (all doctors), by the same rule bookAppointment enforces. */
export async function heldSlots(db: DB, date: string) {
  return db.select({ doctorId: appointments.doctorId, time: appointments.time, status: appointments.status }).from(appointments).where(and(slotHeld(date), isNotNull(appointments.time)));
}

export async function bookAppointment(db: DB, raw: z.input<typeof BookingSchema> | Record<string, string>, userId: string | null, branchId: string | null) {
  const v = BookingSchema.parse(raw);
  if (v.date < todayIST()) throw new UserError("Cannot book an appointment in the past.");
  await assertDoctor(db, v.doctorId, v.date);
  const p = await db.query.patients.findFirst({ where: eq(patients.id, v.patientId) });
  if (!p || p.deletedAt) throw new UserError("Patient not found.");
  if (v.time) {
    const clash = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(and(slotHeld(v.date, v.doctorId), eq(appointments.time, v.time)));
    if (clash.length) throw new UserError(`The ${v.time} slot is already booked for this doctor. Pick another time or use a token.`);
  }
  const [row] = await db
    .insert(appointments)
    .values({ ...v, time: v.time || null, branchId, createdBy: userId, status: "scheduled" })
    .returning();
  return row;
}

/** Token numbers are per doctor per IST day and assigned atomically on arrival. */
export async function assignToken(db: DB, doctorId: string, date: string) {
  return nextCounter(db, `token:${date}:${doctorId}`);
}

export async function walkIn(db: DB, raw: Omit<z.input<typeof BookingSchema>, "date" | "source">, userId: string | null, branchId: string | null) {
  const date = todayIST();
  const v = BookingSchema.parse({ ...raw, date, source: "walk_in" });
  await assertDoctor(db, v.doctorId, date);
  // Idempotent per patient/doctor/day: no duplicate tokens from double clicks or two desks.
  const existing = await db.query.appointments.findFirst({
    where: and(eq(appointments.patientId, v.patientId), eq(appointments.doctorId, v.doctorId), eq(appointments.date, date), sql`${appointments.status} IN ('scheduled','checked_in','in_consult')`),
  });
  if (existing?.status === "scheduled") return transition(db, existing.id, "checked_in");
  if (existing) throw new UserError(`This patient already has token ${existing.tokenNo ?? ""} for this doctor today.`);
  const tokenNo = await assignToken(db, v.doctorId, date);
  const [row] = await db
    .insert(appointments)
    .values({ ...v, time: null, tokenNo, status: "checked_in", checkedInAt: new Date(), branchId, createdBy: userId })
    .returning();
  return row;
}

export async function transition(db: DB, apptId: string, to: ApptStatus, opts: { reason?: string; actingDoctorId?: string } = {}) {
  const a = await db.query.appointments.findFirst({ where: eq(appointments.id, apptId) });
  if (!a) throw new UserError("Appointment not found.");
  if (!TRANSITIONS[a.status].includes(to)) throw new UserError(`Cannot change status from ${a.status.replace("_", " ")} to ${to.replace("_", " ")}.`);
  const patch: Partial<typeof appointments.$inferInsert> = { status: to };
  if (to === "checked_in") {
    if (a.date !== todayIST()) throw new UserError("Only today's appointments can be checked in.");
    if (!a.tokenNo && a.doctorId) patch.tokenNo = await assignToken(db, a.doctorId, a.date);
    if (!a.checkedInAt) patch.checkedInAt = new Date();
  }
  if (to === "in_consult") {
    patch.consultStartedAt = new Date();
    if (opts.actingDoctorId && !a.doctorId) patch.doctorId = opts.actingDoctorId;
  }
  if (to === "done") patch.completedAt = new Date();
  if (to === "cancelled") patch.cancelReason = opts.reason?.slice(0, 200) ?? "";
  // Optimistic concurrency: only update if nobody changed the status meanwhile.
  const res = await db
    .update(appointments)
    .set(patch)
    .where(and(eq(appointments.id, apptId), eq(appointments.status, a.status)))
    .returning();
  if (!res.length) throw new UserError("This appointment was just updated by someone else. Refresh and try again.");
  return res[0];
}
