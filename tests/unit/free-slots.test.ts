import { describe, expect, it } from "vitest";
import { freeSlotsLeft } from "@/lib/free-slots";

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
});
