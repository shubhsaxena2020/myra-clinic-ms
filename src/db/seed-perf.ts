/**
 * Performance fixture (DEMO data only): 300 fictional "PERF" patients and a busy month
 * starting PERF_OFFSET_DAYS ahead: 250 appointments on the first day, 2,000+ in the month.
 * It lives in a future window so it never clutters today's queue. Idempotent.
 */
import { sql } from "drizzle-orm";
import type { DB } from "./index";
import * as s from "./schema";
import { DEMO_IDS } from "./seed";
import { addDays, todayIST, weekday } from "@/lib/time";

export const PERF_OFFSET_DAYS = 21;
export const PERF_BUSY_DAY_COUNT = 250;

const pid = (n: number) => `00000000-0000-4000-8090-${String(n).padStart(12, "0")}`;

export function perfBusyDay(today = todayIST()) {
  let d = addDays(today, PERF_OFFSET_DAYS);
  while (weekday(d) === 0) d = addDays(d, 1); // not a Sunday
  return d;
}

export async function seedPerf(db: DB): Promise<string> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.patients).where(sql`${s.patients.uhid} like 'PERF-%'`);
  if (n > 0) return "perf fixture already present";
  const first = ["Aman", "Bhavna", "Chetan", "Divya", "Ekta", "Farhan", "Gaurav", "Hema", "Irfan", "Jyoti", "Karan", "Lata"];
  const last = ["Agarwal", "Bajpai", "Chauhan", "Dixit", "Gupta", "Jaiswal", "Katiyar", "Mishra", "Nigam", "Pathak"];
  const pts = Array.from({ length: 300 }, (_, i) => ({
    id: pid(i + 1),
    uhid: `PERF-${String(i + 1).padStart(4, "0")}`,
    name: `${first[i % first.length]} ${last[(i * 7) % last.length]} (PERF)`,
    gender: i % 2 ? "F" : "M",
    ageYears: 20 + (i % 60),
    phone: `90009${String(i).padStart(5, "0")}`,
    whatsapp: `90009${String(i).padStart(5, "0")}`,
    notes: "DEMO performance-test patient (fictional).",
    isDemo: true,
    branchId: DEMO_IDS.branchMain,
  }));
  for (let i = 0; i < pts.length; i += 100) await db.insert(s.patients).values(pts.slice(i, i + 100));
  const busy = perfBusyDay();
  const times: string[] = [];
  for (let m = 10 * 60; m < 20 * 60; m += 5) times.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  const appts: (typeof s.appointments.$inferInsert)[] = [];
  for (let d = 0; d < 30; d++) {
    const date = addDays(busy, d);
    if (weekday(date) === 0) continue;
    const count = d === 0 ? PERF_BUSY_DAY_COUNT : 80;
    for (let k = 0; k < count; k++) {
      appts.push({
        patientId: pid(((d * 37 + k) % 300) + 1),
        doctorId: k % 5 === 4 ? DEMO_IDS.drEye : DEMO_IDS.drRaj,
        branchId: DEMO_IDS.branchMain,
        date,
        time: times[k % times.length],
        session: times[k % times.length] >= "16:00" ? "Evening" : "Morning",
        visitType: k % 3 ? "follow_up" : "new",
        source: k % 4 ? "phone" : "website",
        status: "scheduled",
        reason: "PERF fixture booking (DEMO)",
        createdBy: DEMO_IDS.reception,
      });
    }
  }
  for (let i = 0; i < appts.length; i += 250) await db.insert(s.appointments).values(appts.slice(i, i + 250));
  return `perf fixture: 300 patients, ${appts.length} appointments from ${busy}`;
}
