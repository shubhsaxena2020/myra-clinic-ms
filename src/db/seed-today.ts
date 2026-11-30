/**
 * Refreshes "today" for a persistent DEMO database: if the demo doctor has no appointments
 * today (IST), creates a realistic fictional queue (done, with doctor, waiting, booked).
 * DEMO patients only; idempotent.
 */
import { and, eq, sql } from "drizzle-orm";
import { nextCounter, type DB } from "./index";
import * as s from "./schema";
import { DEMO_IDS } from "./seed";
import { todayIST } from "@/lib/time";

export async function seedTodayQueue(db: DB, today = todayIST()): Promise<string> {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(s.appointments)
    .where(and(eq(s.appointments.date, today), eq(s.appointments.doctorId, DEMO_IDS.drRaj)));
  if (n > 0) return `today already has ${n} appointments`;
  const now = Date.now();
  const plan: { status: (typeof s.apptStatusEnum.enumValues)[number]; minsAgo: number; time: string | null; priority?: string; pid: number }[] = [
    { status: "done", minsAgo: 150, time: null, pid: 3 },
    { status: "done", minsAgo: 120, time: "10:30", pid: 8 },
    { status: "in_consult", minsAgo: 60, time: null, pid: 13 },
    { status: "checked_in", minsAgo: 40, time: "11:30", priority: "follow_up", pid: 18 },
    { status: "checked_in", minsAgo: 25, time: null, priority: "elderly", pid: 23 },
    { status: "checked_in", minsAgo: 10, time: null, pid: 2 },
    { status: "scheduled", minsAgo: 0, time: "17:00", pid: 5 },
    { status: "scheduled", minsAgo: 0, time: "17:15", pid: 10 },
    { status: "scheduled", minsAgo: 0, time: "17:30", pid: 15 },
    { status: "scheduled", minsAgo: 0, time: "18:00", pid: 20 },
  ];
  for (const t of plan) {
    const arrived = t.status !== "scheduled";
    const token = arrived ? await nextCounter(db, `token:${today}:${DEMO_IDS.drRaj}`) : null;
    await db.insert(s.appointments).values({
      patientId: `00000000-0000-4000-8010-${String(t.pid).padStart(12, "0")}`,
      doctorId: DEMO_IDS.drRaj,
      branchId: DEMO_IDS.branchMain,
      date: today,
      time: t.time,
      session: t.time && t.time >= "17:00" ? "Evening" : "Morning",
      visitType: t.pid % 3 === 0 ? "new" : "follow_up",
      source: t.time ? "phone" : "walk_in",
      priority: t.priority ?? "normal",
      tokenNo: token,
      status: t.status,
      reason: "DEMO visit",
      vitals: arrived ? { bp: "128/82", pulse: "76", spo2: "98", weight: "66" } : null,
      checkedInAt: arrived ? new Date(now - t.minsAgo * 60000) : null,
      consultStartedAt: t.status === "in_consult" || t.status === "done" ? new Date(now - (t.minsAgo - 15) * 60000) : null,
      completedAt: t.status === "done" ? new Date(now - (t.minsAgo - 30) * 60000) : null,
      createdBy: DEMO_IDS.reception,
    });
  }
  return `created ${plan.length} DEMO appointments for ${today}`;
}
