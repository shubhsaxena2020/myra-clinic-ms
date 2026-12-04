import { z } from "zod";
import { and, eq, gte, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { bookingRequests, patients } from "@/db/schema";
import { UserError } from "@/lib/action";
import { normalizeMobile } from "@/lib/format";
import { addDays, todayIST } from "@/lib/time";
import { bookAppointment } from "./queue";
import { createPatient } from "./patients";

export const PublicBookingSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const m = normalizeMobile(v);
      if (!m) ctx.addIssue({ code: "custom", message: "phone" });
      return m ?? "";
    }),
  preferredDate: z
    .string()
    .trim()
    .optional()
    .default("")
    .refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= todayIST() && v <= addDays(todayIST(), 60)), "date"),
  preferredSession: z.enum(["", "Morning", "Evening"]).optional().default(""),
  reason: z.string().trim().max(300).optional().default(""),
  /** Honeypot: real users never fill this hidden field. */
  company: z.string().optional().default(""),
  /** Time-trap: ms timestamp when the form was rendered. */
  ts: z.coerce.number().optional().default(0),
});

export const MAX_PENDING_REQUESTS = 300;

export type PublicBookingResult = "created" | "dropped";

/** Creates a pending request. Spam is silently dropped so bots learn nothing. */
export async function createBookingRequest(db: DB, raw: unknown, now = Date.now()): Promise<PublicBookingResult> {
  const v = PublicBookingSchema.parse(raw);
  if (v.company) return "dropped";
  // The time-trap is mandatory: the /book form always sends `ts`, a client that omits it is not the form.
  if (!v.ts || now - v.ts < 3000 || now - v.ts > 86_400_000) return "dropped";
  const since = new Date(now - 86_400_000);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(bookingRequests)
    .where(and(eq(bookingRequests.phone, v.phone), gte(bookingRequests.createdAt, since)));
  if (n >= 3) return "dropped";
  // Global ceiling on unhandled rows so rotating phone numbers/IPs cannot grow the table without bound.
  const [{ pending }] = await db.select({ pending: sql<number>`count(*)::int` }).from(bookingRequests).where(eq(bookingRequests.status, "pending"));
  if (pending >= MAX_PENDING_REQUESTS) return "dropped";
  await db.insert(bookingRequests).values({ name: v.name, phone: v.phone, preferredDate: v.preferredDate || null, preferredSession: v.preferredSession, reason: v.reason });
  return "created";
}

export const AcceptSchema = z.object({
  id: z.string().uuid(),
  patientId: z.string().uuid().optional().or(z.literal("")).default(""),
  gender: z.enum(["", "M", "F", "O"]).optional().default(""),
  ageYears: z.string().optional().default(""),
  doctorId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().optional().default(""),
  session: z.string().max(40).optional().default(""),
});

export async function acceptBooking(db: DB, raw: unknown, user: { id: string; branchId: string | null }) {
  const v = AcceptSchema.parse(raw);
  const req = await db.query.bookingRequests.findFirst({ where: eq(bookingRequests.id, v.id) });
  if (!req) throw new UserError("Request not found.");
  // Claim first (compare-and-set) so two receptionists cannot accept the same request twice.
  const claimed = await db
    .update(bookingRequests)
    .set({ status: "accepted", handledBy: user.id, handledAt: new Date() })
    .where(and(eq(bookingRequests.id, v.id), eq(bookingRequests.status, "pending")))
    .returning();
  if (!claimed.length) throw new UserError("This request was already handled.");
  try {
    let patientId = v.patientId;
    if (patientId) {
      const p = await db.query.patients.findFirst({ where: eq(patients.id, patientId) });
      if (!p || p.deletedAt) throw new UserError("Selected patient not found.");
    } else {
      if (!v.gender || !v.ageYears) throw new UserError("New patient: enter sex and age, or pick an existing patient.");
      const p = await createPatient(db, { name: req.name, phone: req.phone, gender: v.gender, ageYears: v.ageYears, referredBy: "Website" }, user.id, user.branchId);
      patientId = p.id;
    }
    const appt = await bookAppointment(db, { patientId, doctorId: v.doctorId, date: v.date, time: v.time, session: v.session, visitType: "new", source: "website", priority: "normal", reason: req.reason }, user.id, user.branchId);
    await db.update(bookingRequests).set({ patientId, appointmentId: appt.id }).where(eq(bookingRequests.id, v.id));
    return { appt, patientId };
  } catch (e) {
    await db.update(bookingRequests).set({ status: "pending", handledBy: null, handledAt: null }).where(eq(bookingRequests.id, v.id));
    throw e;
  }
}
