import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { appointments, patients, users } from "@/db/schema";
import { ageFromDob, todayIST } from "@/lib/time";

export async function listDoctors(db: DB) {
  return db.select().from(users).where(and(eq(users.role, "doctor"), eq(users.active, true))).orderBy(sql`case when ${users.department} = 'Orthopaedics' then 0 else 1 end`, asc(users.name));
}

export function patientAge(p: { dob: string | null; ageYears: number | null }) {
  if (p.dob) return ageFromDob(p.dob);
  return p.ageYears;
}

export function ageSex(p: { dob: string | null; ageYears: number | null; gender: string }) {
  const a = patientAge(p);
  return `${a ?? "?"}y / ${p.gender}`;
}

const PRIORITY_ORDER = sql`CASE ${appointments.priority} WHEN 'emergency' THEN 0 WHEN 'elderly' THEN 1 WHEN 'follow_up' THEN 2 ELSE 3 END`;

/** Today's queue rows joined with patient + doctor, ordered for the desk. */
export async function queueFor(db: DB, date: string = todayIST(), doctorId?: string) {
  const rows = await db
    .select({ a: appointments, p: patients, doctorName: users.name })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .leftJoin(users, eq(users.id, appointments.doctorId))
    .where(and(eq(appointments.date, date), doctorId ? eq(appointments.doctorId, doctorId) : sql`true`, isNull(patients.deletedAt)))
    .orderBy(PRIORITY_ORDER, asc(appointments.tokenNo), asc(appointments.time), asc(appointments.createdAt));
  return rows;
}

export async function patientsByIds(db: DB, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(patients).where(inArray(patients.id, ids));
}

export async function recentPatients(db: DB, limit = 10) {
  return db.select().from(patients).where(isNull(patients.deletedAt)).orderBy(desc(patients.createdAt)).limit(limit);
}
