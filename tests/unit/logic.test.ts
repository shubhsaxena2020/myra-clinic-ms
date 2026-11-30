import { describe, it, expect } from "vitest";
import { checkPrescription } from "@/lib/clinical/rx-safety";
import { scoreProm } from "@/lib/clinical/proms";
import { noShowRisk } from "@/lib/clinical/no-show";
import { searchIcd10 } from "@/lib/clinical/icd10";
import { counterScope, csvCell, fillTemplate, formatNumber, normalizeAbha, normalizeMobile, waLink } from "@/lib/format";
import { addDays, ageFromDob, financialYear, istDate, istTime } from "@/lib/time";
import { computeInvoice, statusFor } from "@/server/billing";
import { pseudonymise } from "@/server/ai";
import { can, PERMISSIONS } from "@/lib/permissions";

const nsaid = { name: "Zerodol-P", generic: "Aceclofenac + Paracetamol", classes: "nsaid" };
const etori = { name: "Etoshine", generic: "Etoricoxib", classes: "nsaid,cox2" };
const ppi = { name: "Pan 40", generic: "Pantoprazole", classes: "ppi" };
const tramadol = { name: "Ultracet", generic: "Tramadol + Paracetamol", classes: "opioid" };
const gel = { name: "Volini", generic: "Diclofenac diethylamine (topical)", classes: "nsaid,topical" };

describe("Rx safety checks", () => {
  it("flags allergy by class alias", () => {
    const w = checkPrescription([nsaid], { allergies: "NSAIDs (rash)" });
    expect(w.some((x) => x.id.startsWith("allergy") && x.severity === "high")).toBe(true);
  });
  it("flags allergy by generic component", () => {
    expect(checkPrescription([nsaid], { allergies: "paracetamol" }).some((x) => x.id.startsWith("allergy"))).toBe(true);
  });
  it("ignores 'nil'/'NKDA' allergy text", () => {
    expect(checkPrescription([nsaid, ppi], { allergies: "NKDA" })).toEqual([]);
  });
  it("flags duplicate NSAIDs (incl. COX-2)", () => {
    expect(checkPrescription([nsaid, etori, ppi]).some((x) => x.id === "dup:nsaid")).toBe(true);
  });
  it("flags NSAID with anticoagulant and renal disease", () => {
    const w = checkPrescription([nsaid, ppi], { currentMeds: "Warfarin 2 mg", history: "CKD stage 3" });
    expect(w.map((x) => x.id)).toEqual(expect.arrayContaining(["int:nsaid-anticoag", "caution:nsaid-renal"]));
  });
  it("topical NSAID alone does not trigger systemic NSAID cautions", () => {
    expect(checkPrescription([gel], { currentMeds: "warfarin", history: "ckd" })).toEqual([]);
  });
  it("tramadol + SSRI interaction", () => {
    expect(checkPrescription([tramadol], { currentMeds: "Escitalopram 10mg" }).some((x) => x.id === "int:tramadol-ssri")).toBe(true);
  });
  it("elderly NSAID without PPI", () => {
    expect(checkPrescription([nsaid], { ageYears: 70 }).some((x) => x.id === "caution:nsaid-elderly")).toBe(true);
    expect(checkPrescription([nsaid, ppi], { ageYears: 70 }).some((x) => x.id === "caution:nsaid-elderly")).toBe(false);
  });
});

describe("PROM scoring", () => {
  it("KOOS pain: all zeros = 100, all fours = 0", () => {
    expect(scoreProm("KOOS_PAIN", Array(9).fill(0))).toEqual({ score: 100, answered: 9 });
    expect(scoreProm("KOOS_PAIN", Array(9).fill(4))).toEqual({ score: 0, answered: 9 });
  });
  it("ODI percentage", () => {
    expect(scoreProm("ODI", [5, 5, 5, 5, 5, 0, 0, 0, 0, 0])).toEqual({ score: 50, answered: 10 });
  });
  it("QuickDASH formula and minimum answers", () => {
    expect(scoreProm("QUICKDASH", Array(11).fill(3))).toEqual({ score: 50, answered: 11 });
    expect(scoreProm("QUICKDASH", [3, 3, 3, null, null, null, null, null, null, null, null])).toHaveProperty("error");
  });
  it("rejects out-of-range answers", () => {
    expect(scoreProm("KOOS_PAIN", [5, 0, 0, 0, 0, 0, 0, 0, 0])).toHaveProperty("error");
  });
});

describe("no-show heuristic", () => {
  it("is transparent and bounded", () => {
    const r = noShowRisk({ pastAppointments: 4, pastNoShows: 4, leadDays: 20, visitType: "follow_up", source: "phone", hasWhatsapp: false, distanceKnownFar: true });
    expect(r.score).toBeLessThanOrEqual(95);
    expect(r.level).toBe("high");
    expect(r.factors.length).toBeGreaterThan(3);
    expect(noShowRisk({ pastAppointments: 10, pastNoShows: 0, leadDays: 1, visitType: "new", source: "booked", hasWhatsapp: true }).level).toBe("low");
  });
});

describe("formatting & numbering", () => {
  it("formats UHID / invoice numbers", () => {
    expect(formatNumber("MYR-{YYYY}-{SEQ:6}", 123, "2026-11-29")).toBe("MYR-2026-000123");
    expect(formatNumber("INV/{FY}/{SEQ:5}", 42, "2027-02-01")).toBe("INV/2026-27/00042");
    expect(formatNumber("RX-{YYYY}{MM}-{SEQ:5}", 7, "2026-11-29")).toBe("RX-202611-00007");
  });
  it("counter scope resets with the pattern period", () => {
    expect(counterScope("INV/{FY}/{SEQ:5}", "2026-11-29")).toBe("2026-27");
    expect(counterScope("MYR-{YYYY}-{SEQ:6}", "2026-11-29")).toBe("2026");
    expect(counterScope("RX-{YYYY}{MM}-{SEQ}", "2026-11-29")).toBe("2026-11");
  });
  it("normalises Indian mobiles", () => {
    expect(normalizeMobile("+91 93699 41228")).toBe("9369941228");
    expect(normalizeMobile("09369941228")).toBe("9369941228");
    expect(normalizeMobile("12345")).toBeNull();
    expect(normalizeMobile("5369941228")).toBeNull();
  });
  it("ABHA number", () => {
    expect(normalizeAbha("91 1234 5678 9012")).toBe("91-1234-5678-9012");
    expect(normalizeAbha("123")).toBeNull();
    expect(normalizeAbha("")).toBe("");
  });
  it("wa.me links are encoded", () => {
    expect(waLink("9369941228", "Hi & bye")).toBe("https://wa.me/919369941228?text=Hi%20%26%20bye");
  });
  it("templates and CSV injection guard", () => {
    expect(fillTemplate("Hi {name}, token {token}{x}", { name: "A", token: 3 })).toBe("Hi A, token 3");
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
  });
});

describe("IST time", () => {
  it("uses Asia/Kolkata for day boundaries", () => {
    // 2026-11-28T19:00Z is 00:30 IST on 29 Nov.
    expect(istDate(new Date("2026-11-28T19:00:00Z"))).toBe("2026-11-29");
    expect(istTime(new Date("2026-11-28T19:00:00Z"))).toBe("00:30");
    expect(istDate(new Date("2026-11-28T18:29:00Z"))).toBe("2026-11-28");
  });
  it("date math and FY", () => {
    expect(addDays("2026-02-27", 2)).toBe("2026-03-01");
    expect(financialYear("2026-03-31")).toBe("2025-26");
    expect(financialYear("2026-04-01")).toBe("2026-27");
    expect(ageFromDob("2000-11-30", "2026-11-29")).toBe(25);
    expect(ageFromDob("2000-11-29", "2026-11-29")).toBe(26);
  });
});

describe("invoice math", () => {
  it("exempt services + 5% GST pharmacy item, discount pro-rated", () => {
    const r = computeInvoice(
      [
        { description: "Consult", qty: 1, unitPrice: 500, gstRate: 0 },
        { description: "Lumbar belt", qty: 1, unitPrice: 500, gstRate: 5 },
      ],
      100,
    );
    expect(r.subtotal).toBe(1000);
    expect(r.discount).toBe(100);
    expect(r.taxTotal).toBe(22.5);
    expect(r.total).toBe(922.5);
  });
  it("discount cannot exceed subtotal", () => {
    expect(computeInvoice([{ description: "x", qty: 2, unitPrice: 100, gstRate: 0 }], 999).total).toBe(0);
  });
  it("status", () => {
    expect(statusFor(500, 500, 0)).toBe("paid");
    expect(statusFor(500, 200, 0)).toBe("partial");
    expect(statusFor(500, 500, 500)).toBe("refunded");
    expect(statusFor(500, 0, 0)).toBe("unpaid");
  });
});

describe("privacy & permissions", () => {
  it("pseudonymises identifiers before AI calls", () => {
    const t = pseudonymise("Ramesh Gupta 9369941228 ramesh@x.com ABHA 91-1234-5678-9012 has knee pain", ["Ramesh Gupta"]);
    expect(t).not.toMatch(/Ramesh|Gupta|9369941228|ramesh@x\.com|1234-5678/);
    expect(t).toContain("knee pain");
  });
  it("only doctors write clinical notes and Rx; only admin manages settings", () => {
    expect(PERMISSIONS["clinical.edit"]).toEqual(["doctor"]);
    expect(can("receptionist", "rx.write")).toBe(false);
    expect(can("billing", "clinical.view")).toBe(false);
    expect(can("admin", "settings.manage")).toBe(true);
    expect(can("doctor", "settings.manage")).toBe(false);
    expect(can("physio", "billing.refund")).toBe(false);
  });
  it("ICD-10 search", () => {
    expect(searchIcd10("knee oa").map((x) => x.code)).toEqual(expect.arrayContaining(["M17.1"]));
    expect(searchIcd10("S52")[0].code.startsWith("S52")).toBe(true);
  });
});

import { hit, isLimited, rateLimit } from "@/lib/rate-limit";
describe("rate limiting", () => {
  it("blocks after the limit and only counts recorded failures", () => {
    const k = "t:" + Math.random();
    for (let i = 0; i < 5; i++) {
      expect(isLimited(k, 5).limited).toBe(false);
      hit(k, 60_000);
    }
    expect(isLimited(k, 5).limited).toBe(true);
    const k2 = "t2:" + Math.random();
    expect(rateLimit(k2, 2, 60_000).ok).toBe(true);
    expect(rateLimit(k2, 2, 60_000).ok).toBe(true);
    expect(rateLimit(k2, 2, 60_000).ok).toBe(false);
  });
});

import { cleanDbUrl } from "@/db/url";
describe("database URL cleaning", () => {
  it("strips provider params, keeps/adds sslmode", () => {
    expect(cleanDbUrl("postgres://u:p@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x")).toBe("postgres://u:p@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require");
    expect(cleanDbUrl("postgres://u:p@db.example.com:5432/postgres?pgbouncer=true")).toBe("postgres://u:p@db.example.com:5432/postgres?sslmode=require");
    expect(cleanDbUrl("postgres://u:p@localhost:5432/myra")).toBe("postgres://u:p@localhost:5432/myra");
  });
});

import { invoiceDue } from "@/lib/format";
describe("invoice due", () => {
  it("refunded and cancelled invoices owe nothing", () => {
    expect(invoiceDue({ total: 300, paid: 300, refunded: 300, status: "refunded" })).toBe(0);
    expect(invoiceDue({ total: 300, paid: 0, refunded: 0, status: "cancelled" })).toBe(0);
    expect(invoiceDue({ total: 300, paid: 100, refunded: 0, status: "partial" })).toBe(200);
  });
});
