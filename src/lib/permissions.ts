export const ROLES = ["admin", "doctor", "receptionist", "billing", "nurse", "physio"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  doctor: "Doctor",
  receptionist: "Receptionist",
  billing: "Billing",
  nurse: "Nurse",
  physio: "Physiotherapist",
};

const ALL: Role[] = [...ROLES];

/** Permission matrix (module x action). Enforced server-side in every page, route and action. */
export const PERMISSIONS = {
  "dashboard.view": ALL,
  "patients.view": ALL,
  "patients.edit": ["admin", "receptionist", "doctor", "nurse"],
  "patients.delete": ["admin"],
  "documents.upload": ["admin", "receptionist", "doctor", "nurse", "physio"],
  "clinical.view": ["admin", "doctor", "nurse", "physio"],
  "clinical.edit": ["doctor"],
  "rx.write": ["doctor"],
  "appointments.view": ALL,
  "appointments.manage": ["admin", "receptionist", "doctor", "nurse"],
  "vitals.record": ["nurse", "doctor", "receptionist"],
  "queue.consult": ["doctor"],
  "billing.view": ["admin", "billing", "receptionist", "doctor"],
  "billing.create": ["admin", "billing", "receptionist"],
  "billing.refund": ["admin", "billing"],
  "billing.dayclose": ["admin", "billing"],
  "casts.manage": ["doctor", "nurse"],
  "surgery.manage": ["doctor", "admin", "nurse"],
  "physio.manage": ["physio", "doctor", "admin"],
  "investigations.manage": ["doctor", "nurse"],
  "inventory.view": ["admin", "nurse", "billing", "doctor"],
  "inventory.manage": ["admin", "nurse", "billing"],
  "proms.record": ["doctor", "nurse", "physio", "receptionist"],
  "consent.manage": ["doctor", "nurse", "receptionist", "admin"],
  "reports.view": ["admin", "doctor", "billing"],
  "ai.clinical": ["doctor"],
  "ai.analytics": ["admin", "doctor"],
  "ai.messages": ["doctor", "receptionist", "admin", "nurse"],
  "settings.manage": ["admin"],
  "users.manage": ["admin"],
  "audit.view": ["admin"],
  "export.data": ["admin"],
} as const satisfies Record<string, Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | undefined | null, perm: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[perm] as readonly Role[]).includes(role);
}

/** Max discount % a role may give without admin approval. */
export const DISCOUNT_LIMIT: Record<Role, number> = {
  admin: 100,
  billing: 25,
  receptionist: 10,
  doctor: 100,
  nurse: 0,
  physio: 0,
};
