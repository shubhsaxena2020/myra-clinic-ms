import type { Hours } from "@/lib/settings";
import { weekday } from "@/lib/time";

export function slotTimes(sessions: { start: string; end: string }[], step: number) {
  const out: string[] = [];
  for (const ss of sessions) {
    const [sh, sm] = ss.start.split(":").map(Number);
    const [eh, em] = ss.end.split(":").map(Number);
    for (let m = sh * 60 + sm; m < eh * 60 + em; m += step) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  }
  return [...new Set(out)].sort();
}

/** Bookable timed slots still ahead of `now` today, summed over the doctors who are working. Cancelled and no-show bookings free their slot, as in bookAppointment. */
export function freeSlotsLeft(opts: {
  date: string;
  now: string;
  hours: Hours;
  leaves: { date: string; doctorId: string }[];
  doctorIds: string[];
  booked: { doctorId: string | null; time: string | null; status: string }[];
}) {
  const { date, now, hours, leaves, doctorIds, booked } = opts;
  if (!hours.days.includes(weekday(date))) return 0;
  if (leaves.some((l) => l.date === date && l.doctorId === "all")) return 0;
  const ahead = slotTimes(hours.sessions, hours.slotMinutes).filter((t) => t > now);
  let free = 0;
  for (const id of doctorIds) {
    if (leaves.some((l) => l.date === date && l.doctorId === id)) continue;
    const taken = new Set(booked.filter((b) => b.doctorId === id && b.time && b.status !== "cancelled" && b.status !== "no_show").map((b) => b.time!.slice(0, 5)));
    free += ahead.filter((t) => !taken.has(t)).length;
  }
  return free;
}
