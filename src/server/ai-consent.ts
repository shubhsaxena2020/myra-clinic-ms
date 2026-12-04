import { and, eq } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";

export type AiConsent = { ok: true; names: string[] } | { ok: false; error: string };

/**
 * Gate for AI features that send patient-derived text to an external processor: the consultation
 * must exist and its patient must have a "given" AI consent. Returns the patient's name(s) so the
 * caller can pseudonymise the text.
 */
export async function requireAiConsent(db: DB, consultationId: string | undefined): Promise<AiConsent> {
  if (!consultationId) return { ok: false, error: "AI features need an open consultation. Open the consultation and try again." };
  const c = await db.query.consultations.findFirst({ where: eq(s.consultations.id, consultationId) });
  if (!c) return { ok: false, error: "Consultation not found. AI features need an open consultation." };
  const consent = await db.query.consentRecords.findFirst({ where: and(eq(s.consentRecords.patientId, c.patientId), eq(s.consentRecords.purpose, "ai"), eq(s.consentRecords.status, "given")) });
  if (!consent) return { ok: false, error: "This patient has not consented to AI-assisted documentation. Record the consent on the patient page, or type the note manually." };
  const p = await db.query.patients.findFirst({ where: eq(s.patients.id, c.patientId) });
  return { ok: true, names: p ? [p.name] : [] };
}
