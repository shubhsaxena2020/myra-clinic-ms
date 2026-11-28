import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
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
