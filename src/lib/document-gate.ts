import type { DB } from "@/db";
import { can } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";

/** Document kinds that are clinical records. "consent" and "other" are administrative. */
export const CLINICAL_DOC_KINDS = ["xray", "mri", "ct", "report", "prescription", "discharge", "photo"] as const;
export const isClinicalDocKind = (kind: string) => (CLINICAL_DOC_KINDS as readonly string[]).includes(kind);

/** Same rule as the patient page: clinical.view, or a receptionist when the privacy setting allows it. */
export async function hasClinicalAccess(db: DB, role: Parameters<typeof can>[0]): Promise<boolean> {
  if (can(role, "clinical.view")) return true;
  if (role !== "receptionist") return false;
  return (await getSetting(db, "privacy")).receptionCanViewClinical;
}

/** May this role see/upload a document of this kind? Non-clinical kinds need no clinical access. */
export async function canAccessDocKind(db: DB, role: Parameters<typeof can>[0], kind: string): Promise<boolean> {
  return !isClinicalDocKind(kind) || (await hasClinicalAccess(db, role));
}
