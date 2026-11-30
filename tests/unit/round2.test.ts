import { describe, it, expect, beforeAll } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createTestDb, type DB } from "@/db";
import * as s from "@/db/schema";
import { DEMO_IDS } from "@/db/seed";
import { acceptBooking, createBookingRequest } from "@/server/bookings";
import { addDays, todayIST } from "@/lib/time";

let db: DB;
const user = { id: DEMO_IDS.reception, branchId: DEMO_IDS.branchMain };
const old = Date.now() - 10_000;

beforeAll(async () => {
  db = await createTestDb(true);
});

describe("public booking requests", () => {
  it("drops honeypot, too-fast and flooding submissions silently", async () => {
    expect(await createBookingRequest(db, { name: "Bot", phone: "9000055501", company: "spam inc", ts: old })).toBe("dropped");
    expect(await createBookingRequest(db, { name: "Fast", phone: "9000055502", ts: Date.now() })).toBe("dropped");
    for (let i = 0; i < 3; i++) expect(await createBookingRequest(db, { name: "Flood", phone: "9000055503", ts: old })).toBe("created");
    expect(await createBookingRequest(db, { name: "Flood", phone: "9000055503", ts: old })).toBe("dropped");
    await expect(createBookingRequest(db, { name: "X", phone: "123", ts: old })).rejects.toThrow();
    await expect(createBookingRequest(db, { name: "Past Date", phone: "9000055504", preferredDate: addDays(todayIST(), -1), ts: old })).rejects.toThrow();
  });

  it("accepts into a new patient + appointment exactly once, even concurrently", async () => {
    await createBookingRequest(db, { name: "Website Person", phone: "9000055510", reason: "knee pain", ts: old });
    const req = (await db.select().from(s.bookingRequests).where(eq(s.bookingRequests.phone, "9000055510")))[0];
    const input = { id: req.id, gender: "F", ageYears: "48", doctorId: DEMO_IDS.drRaj, date: addDays(todayIST(), 1) };
    const res = await Promise.allSettled([acceptBooking(db, input, user), acceptBooking(db, input, user)]);
    expect(res.filter((r) => r.status === "fulfilled").length).toBe(1);
    const after = await db.query.bookingRequests.findFirst({ where: eq(s.bookingRequests.id, req.id) });
    expect(after?.status).toBe("accepted");
    expect(after?.appointmentId).toBeTruthy();
    const p = await db.query.patients.findFirst({ where: eq(s.patients.id, after!.patientId!) });
    expect(p?.referredBy).toBe("Website");
  });

  it("reverts to pending if booking fails (e.g. missing age for a new patient)", async () => {
    await createBookingRequest(db, { name: "Incomplete", phone: "9000055520", ts: old });
    const req = (await db.select().from(s.bookingRequests).where(eq(s.bookingRequests.phone, "9000055520")))[0];
    await expect(acceptBooking(db, { id: req.id, doctorId: DEMO_IDS.drRaj, date: todayIST() }, user)).rejects.toThrow(/sex and age/);
    expect((await db.query.bookingRequests.findFirst({ where: eq(s.bookingRequests.id, req.id) }))?.status).toBe("pending");
  });
});

import { tallyRows } from "@/server/tally";
import { createInvoice } from "@/server/billing";
import { createPatient } from "@/server/patients";
describe("Tally export", () => {
  it("splits GST into CGST/SGST, pro-rates discount and adds receipts", async () => {
    const p = await createPatient(db, { name: "Tally Test", gender: "M", ageYears: "50", phone: "9000055530" }, null, null);
    const svcs = await db.select().from(s.services);
    const cons = svcs.find((x) => x.code === "CONS-NEW")!;
    const belt = svcs.find((x) => x.code === "BRACE-LS")!;
    const inv = await createInvoice(db, { patientId: p.id, lines: [{ serviceId: cons.id, qty: 1 }, { serviceId: belt.id, qty: 1 }], discount: 135, discountReason: "Camp", payNow: 0, payMode: "cash" }, { id: DEMO_IDS.billing, role: "billing", branchId: DEMO_IDS.branchMain });
    const rows = (await tallyRows(db, todayIST(), todayIST())).filter((r) => r["Voucher No"] === inv.invoiceNo);
    expect(rows.map((r) => r.Ledger).sort()).toEqual(["Consultation Fees", "Pharmacy Sales"]);
    const beltRow = rows.find((r) => r.Ledger === "Pharmacy Sales")!;
    expect(beltRow["Taxable Value"]).toBe(765); // 850 - 10% pro-rated discount
    expect(beltRow.CGST + beltRow.SGST).toBeCloseTo(38.25, 2);
    expect(rows.reduce((a, r) => a + r.Amount, 0)).toBeCloseTo(inv.total, 2);
    expect(rows[0].Date).toMatch(/^\d{2}-\d{2}-\d{4}$/);
  });
});

import { mergePatients, undoMerge } from "@/server/merge";
import { registerCampRows, tScoreCategory, uricHigh } from "@/server/camps";
import { walkIn } from "@/server/queue";
describe("patient merge", () => {
  it("moves linked records, unions allergies, and undo restores both records", async () => {
    const a = await createPatient(db, { name: "Merge Primary", gender: "F", ageYears: "60", phone: "9000055540", allergies: "Penicillin" }, null, null);
    const b = await createPatient(db, { name: "Merge Primry", gender: "F", ageYears: "60", phone: "9000055540", allergies: "NSAIDs" }, null, null);
    const appt = await walkIn(db, { patientId: b.id, doctorId: DEMO_IDS.drRaj, visitType: "new", priority: "normal" }, null, null);
    const m = await mergePatients(db, a.id, b.id, DEMO_IDS.admin);
    expect(m.moved.appointments).toEqual([appt.id]);
    expect((await db.query.appointments.findFirst({ where: eq(s.appointments.id, appt.id) }))?.patientId).toBe(a.id);
    expect((await db.query.patients.findFirst({ where: eq(s.patients.id, a.id) }))?.allergies).toBe("Penicillin; NSAIDs");
    const dup = await db.query.patients.findFirst({ where: eq(s.patients.id, b.id) });
    expect(dup?.deletedAt).toBeTruthy();
    expect(dup?.mergedInto).toBe(a.id);
    await expect(mergePatients(db, a.id, b.id, DEMO_IDS.admin)).rejects.toThrow(/already merged/);
    await undoMerge(db, m.id);
    expect((await db.query.appointments.findFirst({ where: eq(s.appointments.id, appt.id) }))?.patientId).toBe(b.id);
    expect((await db.query.patients.findFirst({ where: eq(s.patients.id, a.id) }))?.allergies).toBe("Penicillin");
    expect((await db.query.patients.findFirst({ where: eq(s.patients.id, b.id) }))?.deletedAt).toBeNull();
    await expect(undoMerge(db, m.id)).rejects.toThrow(/already undone/);
  });
  it("refuses undo after the window", async () => {
    const a = await createPatient(db, { name: "Window A", gender: "M", ageYears: "30", phone: "9000055541" }, null, null);
    const b = await createPatient(db, { name: "Window B", gender: "M", ageYears: "30", phone: "9000055541" }, null, null);
    const m = await mergePatients(db, a.id, b.id, DEMO_IDS.admin);
    await expect(undoMerge(db, m.id, Date.now() + 25 * 3600_000)).rejects.toThrow(/24 hours/);
  });
});

describe("camp mode", () => {
  it("bulk-registers, reuses existing patients, flags screening results, all-or-nothing validation", async () => {
    const [camp] = await db.insert(s.camps).values({ name: "Test camp", date: todayIST() }).returning();
    const row = (o: Record<string, string>) => ({ name: "", phone: "", ageYears: "", gender: "F", tScore: "", uricAcid: "", bp: "", notes: "", ...o });
    await expect(registerCampRows(db, camp.id, [row({ name: "Good Row", phone: "9000055550", ageYears: "62" }), row({ name: "Bad Row", phone: "123", ageYears: "50" })], DEMO_IDS.reception, null)).rejects.toThrow(/Row 2/);
    expect((await db.select().from(s.campScreenings).where(eq(s.campScreenings.campId, camp.id))).length).toBe(0);
    const r = await registerCampRows(db, camp.id, [row({ name: "Camp One", phone: "9000055551", ageYears: "66", tScore: "-2.8" }), row({ name: "Camp Two", phone: "9000055552", ageYears: "45", gender: "M", uricAcid: "8.1" }), row({})], DEMO_IDS.reception, null);
    expect(r).toEqual({ created: 2, reused: 0 });
    const again = await registerCampRows(db, camp.id, [row({ name: "Camp One", phone: "9000055551", ageYears: "66", tScore: "-2.6" })], DEMO_IDS.reception, null);
    expect(again).toEqual({ created: 0, reused: 1 });
    const sc = await db.select().from(s.campScreenings).where(eq(s.campScreenings.campId, camp.id));
    expect(sc.filter((x) => x.referred).length).toBe(3);
    expect(tScoreCategory(-2.5)).toBe("Osteoporosis range");
    expect(tScoreCategory(-1.5)).toBe("Osteopenia range");
    expect(tScoreCategory(0)).toBe("Normal");
    expect(uricHigh(6.5, "F")).toBe(true);
    expect(uricHigh(6.5, "M")).toBe(false);
  });
});

import { seedPerf, perfBusyDay, PERF_BUSY_DAY_COUNT } from "@/db/seed-perf";
describe("perf fixture", () => {
  it("seeds 250 appointments on the busy day and 2,000+ in the month, idempotently", async () => {
    await seedPerf(db);
    expect(await seedPerf(db)).toMatch(/already/);
    const busy = perfBusyDay();
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.appointments).where(eq(s.appointments.date, busy));
    expect(n).toBeGreaterThanOrEqual(PERF_BUSY_DAY_COUNT);
    const [{ m }] = await db.select({ m: sql<number>`count(*)::int` }).from(s.appointments).where(sql`${s.appointments.reason} like 'PERF fixture%'`);
    expect(m).toBeGreaterThan(2000);
  });
});
