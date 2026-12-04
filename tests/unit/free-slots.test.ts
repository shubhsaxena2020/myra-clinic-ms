import { describe, expect, it } from "vitest";
import { freeSlotsLeft, slotTimes } from "@/lib/free-slots";

const hours = { days: [0, 1, 2, 3, 4, 5, 6], sessions: [{ name: "Morning", start: "10:00", end: "11:00", maxTokens: 20 }], slotMinutes: 15 };
const base = { date: "2026-12-07", now: "09:00", hours, leaves: [], doctorIds: ["d1", "d2"], booked: [] };

describe("freeSlotsLeft", () => {
  it("counts every slot for every working doctor", () => expect(freeSlotsLeft(base)).toBe(8));
  it("ignores slots already past", () => expect(freeSlotsLeft({ ...base, now: "10:30" })).toBe(2));
  it("takes booked slots but frees cancelled and no-show ones", () => {
    const booked = [
      { doctorId: "d1", time: "10:00", status: "scheduled" },
      { doctorId: "d1", time: "10:15", status: "cancelled" },
      { doctorId: "d2", time: "10:30", status: "no_show" },
      { doctorId: "d2", time: null, status: "checked_in" },
    ];
    expect(freeSlotsLeft({ ...base, booked })).toBe(7);
  });
  it("is zero on a closed day, clinic leave or when the doctor is on leave", () => {
    expect(freeSlotsLeft({ ...base, hours: { ...hours, days: [] } })).toBe(0);
    expect(freeSlotsLeft({ ...base, leaves: [{ date: base.date, doctorId: "all" }] })).toBe(0);
    expect(freeSlotsLeft({ ...base, leaves: [{ date: base.date, doctorId: "d1" }] })).toBe(4);
  });
  it("drops a slot only after its minute: now exactly on a slot excludes it, one minute before keeps it", () => {
    expect(freeSlotsLeft({ ...base, now: "10:15" })).toBe(4); // 10:30, 10:45 for 2 doctors
    expect(freeSlotsLeft({ ...base, now: "10:14" })).toBe(6); // 10:15, 10:30, 10:45
  });
  it("matches a Postgres time string like 10:00:00 to its slot", () => {
    const booked = [{ doctorId: "d1", time: "10:00:00", status: "scheduled" }];
    expect(freeSlotsLeft({ ...base, booked })).toBe(7);
  });
  it("sums two sessions and does not double count overlapping ones", () => {
    const two = { ...hours, sessions: [{ name: "AM", start: "10:00", end: "11:00", maxTokens: 20 }, { name: "PM", start: "16:00", end: "17:00", maxTokens: 20 }] };
    expect(freeSlotsLeft({ ...base, hours: two })).toBe(16);
    const overlap = { ...hours, sessions: [{ name: "A", start: "10:00", end: "11:00", maxTokens: 20 }, { name: "B", start: "10:30", end: "11:30", maxTokens: 20 }] };
    expect(slotTimes(overlap.sessions, 15)).toEqual(["10:00", "10:15", "10:30", "10:45", "11:00", "11:15"]);
    expect(freeSlotsLeft({ ...base, hours: overlap })).toBe(12);
  });
  it("is zero on a non-working weekday even with a leave elsewhere, and a leave on another date changes nothing", () => {
    const wd = new Date(base.date + "T00:00:00Z").getUTCDay();
    const off = { ...hours, days: [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== wd) };
    expect(freeSlotsLeft({ ...base, hours: off, leaves: [{ date: base.date, doctorId: "d1" }] })).toBe(0);
    expect(freeSlotsLeft({ ...base, hours: off, leaves: [{ date: "2026-12-08", doctorId: "all" }] })).toBe(0);
    expect(freeSlotsLeft({ ...base, leaves: [{ date: "2026-12-08", doctorId: "all" }] })).toBe(8);
  });
});
