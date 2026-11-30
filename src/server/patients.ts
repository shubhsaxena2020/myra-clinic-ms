import { z } from "zod";
import { and, eq, ilike, isNull, or, sql, desc } from "drizzle-orm";
import { nextCounter, type DB } from "@/db";
import { patients } from "@/db/schema";
import { counterScope, formatNumber, isAbhaAddress, normalizeAbha, normalizeMobile } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { todayIST } from "@/lib/time";

const opt = (max = 500) => z.string().trim().max(max).optional().default("");

export const PatientSchema = z
  .object({
    name: z.string().trim().min(2, "Name is required").max(100),
    gender: z.enum(["M", "F", "O"], { message: "Select sex" }),
    dob: z
      .string()
      .trim()
      .optional()
      .default("")
      .refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= todayIST() && v >= "1900-01-01"), "Enter a valid date of birth (not in the future)"),
    ageYears: z
      .string()
      .trim()
      .optional()
      .default("")
      .refine((v) => v === "" || (/^\d{1,3}$/.test(v) && Number(v) <= 120), "Age must be 0-120"),
    phone: z
      .string()
      .trim()
      .transform((v, ctx) => {
        const m = normalizeMobile(v);
        if (!m) ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit Indian mobile number" });
        return m ?? "";
      }),
    whatsapp: z
      .string()
      .trim()
      .optional()
      .default("")
      .transform((v, ctx) => {
        if (!v) return "";
        const m = normalizeMobile(v);
        if (!m) ctx.addIssue({ code: "custom", message: "Enter a valid WhatsApp number" });
        return m ?? "";
      }),
    email: z.union([z.literal(""), z.string().trim().email("Invalid email").max(120)]).optional().default(""),
    address: opt(300),
    city: opt(80),
    abhaId: z
      .string()
      .trim()
      .optional()
      .default("")
      .transform((v, ctx) => {
        const n = normalizeAbha(v);
        if (n === null) ctx.addIssue({ code: "custom", message: "ABHA number must have 14 digits" });
        return n ?? "";
      }),
    abhaAddress: z.string().trim().max(60).optional().default("").refine(isAbhaAddress, "ABHA address looks like name@abdm"),
    bloodGroup: z.enum(["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]).optional().default(""),
    allergies: opt(500),
    medicalHistory: opt(2000),
    currentMedications: opt(1000),
    emergencyContact: opt(120),
    guardianName: opt(100),
    occupation: opt(80),
    referredBy: opt(80),
    preferredLanguage: z.enum(["hi", "en"]).optional().default("hi"),
    notes: opt(2000),
  })
  // `when` makes this cross-field rule run even if other fields failed, so all errors show at once.
  .refine((v) => Boolean(v.dob || v.ageYears), { path: ["ageYears"], message: "Enter age or date of birth", when: () => true });

export type PatientInput = z.input<typeof PatientSchema>;

export async function generateUhid(db: DB): Promise<string> {
  const numbering = await getSetting(db, "numbering");
  const today = todayIST();
  const seq = await nextCounter(db, `uhid:${counterScope(numbering.uhid, today)}`);
  return formatNumber(numbering.uhid, seq, today);
}

export async function createPatient(db: DB, raw: PatientInput | Record<string, string>, userId: string | null, branchId: string | null) {
  const v = PatientSchema.parse(raw as unknown);
  const uhid = await generateUhid(db);
  const [row] = await db
    .insert(patients)
    .values({
      ...v,
      dob: v.dob || null,
      ageYears: v.ageYears ? Number(v.ageYears) : null,
      whatsapp: v.whatsapp || v.phone,
      uhid,
      createdBy: userId,
      branchId,
    })
    .returning();
  return row;
}

/** Possible duplicates: same mobile (families share one) - the caller shows them before saving. */
export async function findByPhone(db: DB, phone: string) {
  const m = normalizeMobile(phone);
  if (!m) return [];
  return db.select().from(patients).where(and(eq(patients.phone, m), isNull(patients.deletedAt)));
}

export async function searchPatients(db: DB, q: string, limit = 30) {
  const s = q.trim();
  const base = isNull(patients.deletedAt);
  if (!s) return db.select().from(patients).where(base).orderBy(desc(patients.createdAt)).limit(limit);
  const digits = s.replace(/\D/g, "");
  const numeric = /^[\d\s+()-]+$/.test(s);
  const escaped = s.replace(/[%_\\]/g, (c) => "\\" + c);
  const like = `%${escaped}%`;
  const prefix = `${escaped}%`;
  const conds = [ilike(patients.name, like), ilike(patients.uhid, like)];
  // Mobile / ABHA digit matching only for numeric queries (so "DEMO-0005" does not match phone numbers).
  if (numeric && digits.length >= 4) {
    conds.push(sql`${patients.phone} LIKE ${"%" + digits + "%"}`);
    conds.push(sql`replace(${patients.abhaId}, '-', '') LIKE ${"%" + digits + "%"}`);
  }
  const rank = sql`CASE WHEN lower(${patients.uhid}) = lower(${s}) THEN 0 WHEN ${patients.phone} = ${digits} THEN 0 WHEN ${patients.uhid} ILIKE ${prefix} THEN 1 WHEN ${patients.name} ILIKE ${prefix} THEN 2 ELSE 3 END`;
  return db
    .select()
    .from(patients)
    .where(and(base, or(...conds)))
    .orderBy(rank, desc(patients.createdAt))
    .limit(limit);
}
