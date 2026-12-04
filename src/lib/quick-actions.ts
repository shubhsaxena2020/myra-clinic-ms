import { can, type Role } from "@/lib/permissions";

export type QuickAction = { id: string; label: string; href: string; key?: string };

/** Role-permitted quick actions, most valuable first. The first one is the dashboard's primary CTA. */
export function quickActionsFor(role: Role): QuickAction[] {
  const all: (QuickAction & { show: boolean })[] = [
    { id: "new-appointment", label: "New appointment", href: "/appointments", key: "a", show: can(role, "appointments.manage") },
    { id: "new-invoice", label: "New invoice", href: "/billing/new", key: "i", show: can(role, "billing.create") },
    { id: "new-patient", label: "New patient", href: "/patients/new", key: "n", show: can(role, "patients.edit") },
    { id: "reception", label: "Reception desk", href: "/reception", key: "r", show: can(role, "appointments.manage") },
    { id: "my-queue", label: "My queue", href: "/queue", key: "q", show: can(role, "queue.consult") },
    { id: "physio", label: "Physiotherapy sessions", href: "/physio", key: "p", show: can(role, "physio.manage") },
  ];
  return all.filter((a) => a.show).map((a) => ({ id: a.id, label: a.label, href: a.href, key: a.key }));
}
