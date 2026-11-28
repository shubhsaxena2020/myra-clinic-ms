import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import { UserError } from "@/lib/action";

export const UNDO_HOURS = 24;

/** Every table that references a patient; rows are re-pointed on merge and restored on undo. */
const TABLES = {
  appointments: s.appointments,
  consultations: s.consultations,
  prescriptions: s.prescriptions,
  invoices: s.invoices,
  documents: s.documents,
  casts: s.casts,
  surgeries: s.surgeries,
  physioPlans: s.physioPlans,
  physioSessions: s.physioSessions,
  investigations: s.investigations,
  promScores: s.promScores,
  consentRecords: s.consentRecords,
  consentForms: s.consentForms,
  campScreenings: s.campScreenings,
  bookingRequests: s.bookingRequests,
} as const;

function joinText(a: string, b: string) {
  if (!b || a.toLowerCase().includes(b.toLowerCase())) return a;
  return a ? `${a}; ${b}` : b;
}

export async function mergePatients(db: DB, primaryId: string, duplicateId: string, userId: string) {
  if (primaryId === duplicateId) throw new UserError("Pick two different patients.");
  return db.transaction(async (tx) => {
    const [p, d] = await Promise.all([tx.query.patients.findFirst({ where: eq(s.patients.id, primaryId) }), tx.query.patients.findFirst({ where: eq(s.patients.id, duplicateId) })]);
    if (!p || p.deletedAt) throw new UserError("Primary patient not found.");
    if (!d || d.deletedAt) throw new UserError("Duplicate patient not found or already merged.");
    const moved: Record<string, string[]> = {};
    for (const [name, t] of Object.entries(TABLES)) {
      const rows = await tx.update(t).set({ patientId: primaryId } as never).where(eq(t.patientId, duplicateId)).returning({ id: t.id });
      if (rows.length) moved[name] = rows.map((r) => r.id);
    }
    // Clinical alerts are never lost: allergies/history/meds are unioned onto the primary record.
    moved.__primaryBefore = [JSON.stringify({ allergies: p.allergies, medicalHistory: p.medicalHistory, currentMedications: p.currentMedications, abhaId: p.abhaId })];
    await tx
      .update(s.patients)
      .set({ allergies: joinText(p.allergies, d.allergies), medicalHistory: joinText(p.medicalHistory, d.medicalHistory), currentMedications: joinText(p.currentMedications, d.currentMedications), abhaId: p.abhaId || d.abhaId })
      .where(eq(s.patients.id, primaryId));
    await tx.update(s.patients).set({ deletedAt: new Date(), mergedInto: primaryId }).where(eq(s.patients.id, duplicateId));
    const [m] = await tx.insert(s.patientMerges).values({ primaryId, duplicateId, moved, mergedBy: userId }).returning();
    return m;
  });
}

export async function undoMerge(db: DB, mergeId: string, now = Date.now()) {
  return db.transaction(async (tx) => {
    const m = await tx.query.patientMerges.findFirst({ where: eq(s.patientMerges.id, mergeId) });
    if (!m) throw new UserError("Merge not found.");
    if (m.undoneAt) throw new UserError("This merge was already undone.");
    if (now - m.createdAt.getTime() > UNDO_HOURS * 3600_000) throw new UserError(`Merges can only be undone within ${UNDO_HOURS} hours.`);
    for (const [name, ids] of Object.entries(m.moved)) {
      const t = TABLES[name as keyof typeof TABLES];
      if (!t || !ids.length) continue;
      await tx.update(t).set({ patientId: m.duplicateId } as never).where(and(inArray(t.id, ids), eq(t.patientId, m.primaryId)));
    }
    const before = m.moved.__primaryBefore?.[0];
    if (before) await tx.update(s.patients).set(JSON.parse(before)).where(eq(s.patients.id, m.primaryId));
    await tx.update(s.patients).set({ deletedAt: null, mergedInto: null }).where(eq(s.patients.id, m.duplicateId));
    await tx.update(s.patientMerges).set({ undoneAt: new Date() }).where(eq(s.patientMerges.id, mergeId));
    return m;
  });
}
