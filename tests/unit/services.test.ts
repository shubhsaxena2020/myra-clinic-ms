import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type DB } from "@/db";
import * as s from "@/db/schema";
import { DEMO_IDS } from "@/db/seed";
import { createPatient } from "@/server/patients";
import { bookAppointment, transition, walkIn } from "@/server/queue";
import { createInvoice, recordPayment, refundPayment } from "@/server/billing";
import { addDays, todayIST } from "@/lib/time";
import { putSetting } from "@/lib/settings";

let db: DB;
const reception = { id: DEMO_IDS.reception, role: "receptionist" as const, branchId: DEMO_IDS.branchMain };
const billing = { id: DEMO_IDS.billing, role: "billing" as const, branchId: DEMO_IDS.branchMain };

beforeAll(async () => {
  db = await createTestDb(true);
});

describe("patients", () => {
  it("creates sequential UHIDs and validates input", async () => {
    const a = await createPatient(db, { name: "Unit Test One", gender: "M", ageYears: "40", phone: "9000012345" }, null, null);
    const b = await createPatient(db, { name: "Unit Test Two", gender: "F", ageYears: "30", phone: "+91 90000 12346" }, null, null);
    expect(a.uhid).toMatch(/^MYR-\d{4}-\d{6}$/);
    expect(Number(b.uhid.slice(-6))).toBe(Number(a.uhid.slice(-6)) + 1);
    expect(b.phone).toBe("9000012346");
    await expect(createPatient(db, { name: "X", gender: "M", ageYears: "40", phone: "123" }, null, null)).rejects.toThrow();
    await expect(createPatient(db, { name: "No Age", gender: "M", phone: "9000012347" }, null, null)).rejects.toThrow();
    await expect(createPatient(db, { name: "Future", gender: "M", dob: addDays(todayIST(), 3), phone: "9000012348" }, null, null)).rejects.toThrow();
  });
});

describe("queue", () => {
  it("issues unique sequential tokens per doctor under concurrent walk-ins", async () => {
    const pts = await Promise.all(Array.from({ length: 12 }, (_, i) => createPatient(db, { name: `Concurrent ${i}`, gender: "M", ageYears: "50", phone: `90000234${String(i).padStart(2, "0")}` }, null, null)));
    const rows = await Promise.all(pts.map((p) => walkIn(db, { patientId: p.id, doctorId: DEMO_IDS.drEye, visitType: "new", priority: "normal" }, null, null)));
    const tokens = rows.map((r) => r.tokenNo!).sort((x, y) => x - y);
    expect(new Set(tokens).size).toBe(12);
    expect(tokens[11] - tokens[0]).toBe(11);
  });

  it("walk-in is idempotent per patient/doctor/day and checks in an existing booking", async () => {
    const p = await createPatient(db, { name: "Repeat Walkin", gender: "F", ageYears: "41", phone: "9000012360" }, null, null);
    const first = await walkIn(db, { patientId: p.id, doctorId: DEMO_IDS.drRaj, visitType: "new", priority: "normal" }, null, null);
    await expect(walkIn(db, { patientId: p.id, doctorId: DEMO_IDS.drRaj, visitType: "new", priority: "normal" }, null, null)).rejects.toThrow(/already has token/);
    expect(first.tokenNo).toBeGreaterThan(0);
    const q = await createPatient(db, { name: "Booked Then Walkin", gender: "M", ageYears: "52", phone: "9000012361" }, null, null);
    const booked = await bookAppointment(db, { patientId: q.id, doctorId: DEMO_IDS.drRaj, date: todayIST(), time: "19:15", visitType: "follow_up", source: "phone", priority: "normal" }, null, null);
    const arrived = await walkIn(db, { patientId: q.id, doctorId: DEMO_IDS.drRaj, visitType: "follow_up", priority: "normal" }, null, null);
    expect(arrived.id).toBe(booked.id);
    expect(arrived.status).toBe("checked_in");
  });

  it("enforces the status lifecycle and optimistic concurrency", async () => {
    const p = await createPatient(db, { name: "Lifecycle", gender: "F", ageYears: "60", phone: "9000012350" }, null, null);
    const a = await bookAppointment(db, { patientId: p.id, doctorId: DEMO_IDS.drRaj, date: todayIST(), time: "19:45", visitType: "new", source: "phone", priority: "normal" }, null, null);
    await expect(transition(db, a.id, "done")).rejects.toThrow(/Cannot change status/);
    const checked = await transition(db, a.id, "checked_in");
    expect(checked.tokenNo).toBeGreaterThan(0);
    const results = await Promise.allSettled([transition(db, a.id, "in_consult"), transition(db, a.id, "in_consult")]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
  });

  it("rejects double-booking a slot and past dates", async () => {
    const p = await createPatient(db, { name: "Slot", gender: "M", ageYears: "33", phone: "9000012351" }, null, null);
    const date = addDays(todayIST(), 2);
    await bookAppointment(db, { patientId: p.id, doctorId: DEMO_IDS.drRaj, date, time: "12:15", visitType: "new", source: "phone", priority: "normal" }, null, null);
    await expect(bookAppointment(db, { patientId: p.id, doctorId: DEMO_IDS.drRaj, date, time: "12:15", visitType: "new", source: "phone", priority: "normal" }, null, null)).rejects.toThrow(/already booked/);
    await expect(bookAppointment(db, { patientId: p.id, doctorId: DEMO_IDS.drRaj, date: addDays(todayIST(), -1), visitType: "new", source: "phone", priority: "normal" }, null, null)).rejects.toThrow(/past/);
    await expect(bookAppointment(db, { patientId: p.id, doctorId: DEMO_IDS.nurse, date, visitType: "new", source: "phone", priority: "normal" }, null, null)).rejects.toThrow(/doctor/);
  });
});

describe("leave / holidays", () => {
  it("blocks booking on a doctor's leave day and on clinic holidays", async () => {
    const p = await createPatient(db, { name: "Leave Test", gender: "M", ageYears: "36", phone: "9000012370" }, null, null);
    const d1 = addDays(todayIST(), 4);
    const d2 = addDays(todayIST(), 5);
    await putSetting(db, "leaves", [
      { date: d1, doctorId: DEMO_IDS.drRaj, reason: "Conference" },
      { date: d2, doctorId: "all", reason: "Holiday" },
    ]);
    await expect(bookAppointment(db, { patientId: p.id, doctorId: DEMO_IDS.drRaj, date: d1, visitType: "new", source: "phone", priority: "normal" }, null, null)).rejects.toThrow(/on leave/);
    await expect(bookAppointment(db, { patientId: p.id, doctorId: DEMO_IDS.drEye, date: d2, visitType: "new", source: "phone", priority: "normal" }, null, null)).rejects.toThrow(/Clinic is closed/);
    const ok = await bookAppointment(db, { patientId: p.id, doctorId: DEMO_IDS.drEye, date: d1, visitType: "new", source: "phone", priority: "normal" }, null, null);
    expect(ok.date).toBe(d1);
    await putSetting(db, "leaves", []);
  });
});

describe("billing", () => {
  it("prevents over-payment even with concurrent payments, then refunds within limits", async () => {
    const p = await createPatient(db, { name: "Billing Test", gender: "M", ageYears: "45", phone: "9000012352" }, null, null);
    const svc = (await db.select().from(s.services)).find((x) => x.code === "CONS-NEW")!;
    const inv = await createInvoice(db, { patientId: p.id, lines: [{ serviceId: svc.id, qty: 1 }], discount: 0, payNow: 0, payMode: "cash" }, reception);
    expect(inv.total).toBe(500);
    const res = await Promise.allSettled([300, 300, 300].map((amount) => recordPayment(db, { invoiceId: inv.id, amount, mode: "cash" }, reception)));
    expect(res.filter((r) => r.status === "fulfilled").length).toBe(1);
    await recordPayment(db, { invoiceId: inv.id, amount: 200, mode: "upi" }, reception);
    const paid = await db.query.invoices.findFirst({ where: eq(s.invoices.id, inv.id) });
    expect(paid?.status).toBe("paid");
    await expect(recordPayment(db, { invoiceId: inv.id, amount: 1, mode: "cash" }, reception)).rejects.toThrow();
    await expect(refundPayment(db, { invoiceId: inv.id, amount: 600, mode: "cash", reason: "test" }, billing)).rejects.toThrow();
    await refundPayment(db, { invoiceId: inv.id, amount: 500, mode: "cash", reason: "Duplicate visit" }, billing);
    const ref = await db.query.invoices.findFirst({ where: eq(s.invoices.id, inv.id) });
    expect(ref?.status).toBe("refunded");
  });

  it("enforces role discount limits and mandatory reason", async () => {
    const p = await createPatient(db, { name: "Discount Test", gender: "F", ageYears: "70", phone: "9000012353" }, null, null);
    const svc = (await db.select().from(s.services)).find((x) => x.code === "CONS-NEW")!;
    await expect(createInvoice(db, { patientId: p.id, lines: [{ serviceId: svc.id, qty: 1 }], discount: 100, discountReason: "Senior", payNow: 0, payMode: "cash" }, reception)).rejects.toThrow(/at most 10%/);
    await expect(createInvoice(db, { patientId: p.id, lines: [{ serviceId: svc.id, qty: 1 }], discount: 50, payNow: 0, payMode: "cash" }, reception)).rejects.toThrow(/reason/);
    const ok = await createInvoice(db, { patientId: p.id, lines: [{ serviceId: svc.id, qty: 1 }], discount: 50, discountReason: "Senior citizen", payNow: 450, payMode: "upi" }, reception);
    expect(ok.total).toBe(450);
    // Receptionist cannot override the fee-master price.
    const inv2 = await createInvoice(db, { patientId: p.id, lines: [{ serviceId: svc.id, qty: 1, unitPrice: 1 }], discount: 0, payNow: 0, payMode: "cash" }, reception);
    expect(inv2.total).toBe(500);
  });
});

import { searchPatients } from "@/server/patients";
describe("patient search ranking", () => {
  it("exact UHID first; letters in the query do not match phone digits", async () => {
    const r = await searchPatients(db, "DEMO-0005");
    expect(r[0].uhid).toBe("DEMO-0005");
    expect(r.every((p) => p.uhid.includes("0005") || p.name.includes("0005"))).toBe(true);
    const byPhone = await searchPatients(db, r[0].phone);
    expect(byPhone[0].phone).toBe(r[0].phone);
  });
});
