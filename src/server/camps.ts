import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import { UserError } from "@/lib/action";
import { normalizeMobile } from "@/lib/format";
import { createPatient } from "./patients";

/** WHO BMD category from T-score; uric acid flag by sex. Screening only, not a diagnosis. */
export function tScoreCategory(t: number | null | undefined) {
  if (t === null || t === undefined || Number.isNaN(t)) return null;
  if (t <= -2.5) return "Osteoporosis range";
  if (t < -1) return "Osteopenia range";
  return "Normal";
}
export function uricHigh(u: number | null | undefined, sex: string) {
  if (u === null || u === undefined || Number.isNaN(u)) return false;
  return u > (sex === "F" ? 6 : 7);
}

const num = (min: number, max: number) =>
  z
    .string()
    .trim()
    .optional()
    .default("")
    .refine((v) => v === "" || (!Number.isNaN(Number(v)) && Number(v) >= min && Number(v) <= max), `Must be between ${min} and ${max}`)
    .transform((v) => (v === "" ? null : Number(v)));

export const CampRowSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().refine((v) => normalizeMobile(v) !== null, "valid 10-digit mobile needed"),
  ageYears: z.string().trim().regex(/^\d{1,3}$/, "Age"),
  gender: z.enum(["M", "F", "O"]),
  tScore: num(-6, 4),
  uricAcid: num(1, 20),
  bp: z.string().trim().regex(/^$|^\d{2,3}\/\d{2,3}$/, "BP like 130/80").optional().default(""),
  notes: z.string().trim().max(200).optional().default(""),
});

/**
 * Bulk quick-registration at a camp. Rows are validated first (all-or-nothing); an existing
 * patient with the same mobile + name is reused instead of creating a duplicate.
 */
export async function registerCampRows(db: DB, campId: string, raw: Record<string, string>[], userId: string, branchId: string | null) {
  const camp = await db.query.camps.findFirst({ where: eq(s.camps.id, campId) });
  if (!camp) throw new UserError("Camp not found.");
  const rows = raw.filter((r) => (r.name ?? "").trim() || (r.phone ?? "").trim());
  if (!rows.length) throw new UserError("Fill at least one row.");
  const parsed = rows.map((r, i) => {
    const res = CampRowSchema.safeParse(r);
    if (!res.success) throw new UserError(`Row ${i + 1}: ${String(res.error.issues[0].path[0])} - ${res.error.issues[0].message}`);
    return res.data;
  });
  let created = 0;
  let reused = 0;
  for (const r of parsed) {
    const existing = (await db.select().from(s.patients).where(and(eq(s.patients.name, r.name), isNull(s.patients.deletedAt)))).find((p) => p.phone === normalizeMobile(r.phone));
    const p = existing ?? (await createPatient(db, { name: r.name, phone: r.phone, ageYears: r.ageYears, gender: r.gender, referredBy: `Camp: ${camp.name}`.slice(0, 80) }, userId, branchId));
    if (existing) reused++;
    else created++;
    const refer = tScoreCategory(r.tScore) !== null && tScoreCategory(r.tScore) !== "Normal" ? true : uricHigh(r.uricAcid, r.gender);
    await db.insert(s.campScreenings).values({ campId, patientId: p.id, tScore: r.tScore, uricAcid: r.uricAcid, bp: r.bp, notes: r.notes, referred: refer });
    await db.insert(s.consentRecords).values({ patientId: p.id, purpose: "treatment", channel: "paper", recordedBy: userId });
  }
  return { created, reused };
}
