import { requirePage } from "@/lib/auth";
import { can, ROLE_LABEL, type Permission } from "@/lib/permissions";
import { getDb, isDemoMode } from "@/db";
import { getSetting } from "@/lib/settings";
import { ConnectionKeepAlive, SideNav, type NavItem } from "@/components/nav";
import { logoutAction } from "@/actions/session";
import { initials } from "@/lib/format";
import { fmtDate, todayIST } from "@/lib/time";
import { CommandPalette, type PaletteGroup } from "@/components/command-palette";
import { quickActionsFor } from "@/lib/quick-actions";

const NAV: { href: string; label: string; icon: NavItem["icon"]; perm: Permission; group: string; secondary?: boolean; pinned?: boolean }[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", perm: "dashboard.view", group: "Daily" },
  { href: "/reception", label: "Reception desk", icon: "reception", perm: "appointments.manage", group: "Daily" },
  { href: "/queue", label: "My queue", icon: "queue", perm: "queue.consult", group: "Daily" },
  { href: "/appointments", label: "Appointments", icon: "appointments", perm: "appointments.view", group: "Daily" },
  { href: "/bookings", label: "Booking requests", icon: "bookings", perm: "appointments.manage", group: "Daily" },
  { href: "/patients", label: "Patients", icon: "patients", perm: "patients.view", group: "Daily" },
  { href: "/billing", label: "Billing", icon: "billing", perm: "billing.view", group: "Daily" },
  { href: "/casts", label: "Plaster / casts", icon: "casts", perm: "clinical.view", group: "Clinical" },
  { href: "/surgeries", label: "Surgery / OT", icon: "surgeries", perm: "clinical.view", group: "Clinical" },
  { href: "/physio", label: "Physiotherapy", icon: "physio", perm: "clinical.view", group: "Clinical" },
  { href: "/investigations", label: "Investigations", icon: "investigations", perm: "clinical.view", group: "Clinical" },
  { href: "/inventory", label: "Inventory", icon: "inventory", perm: "inventory.view", group: "Operations" },
  { href: "/messages", label: "WhatsApp messages", icon: "messages", perm: "ai.messages", group: "Operations", secondary: true },
  { href: "/camps", label: "Health camps", icon: "camps", perm: "patients.edit", group: "Operations", secondary: true },
  { href: "/reports", label: "Reports", icon: "reports", perm: "reports.view", group: "Operations" },
  { href: "/ai", label: "AI assistant", icon: "ai", perm: "ai.analytics", group: "Operations", secondary: true },
  { href: "/settings", label: "Settings", icon: "settings", perm: "settings.manage", group: "Admin", pinned: true },
  { href: "/audit", label: "Audit log", icon: "audit", perm: "audit.view", group: "Admin", secondary: true },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePage();
  const db = await getDb();
  const clinic = await getSetting(db, "clinic");
  const items: NavItem[] = NAV.filter((n) => can(user.role, n.perm)).map((n) => ({ href: n.href, label: n.label, icon: n.icon, group: n.group, secondary: n.secondary, pinned: n.pinned }));
  const palette: PaletteGroup[] = [
    { heading: "Quick actions", items: quickActionsFor(user.role).map((a) => ({ id: a.id, label: a.label, href: a.href, key: a.key })) },
    { heading: "Go to", items: items.map((i) => ({ id: i.href, label: i.label, href: i.href })) },
  ];
  return (
    <div style={{ ["--brand" as string]: clinic.primaryColor, ["--accent" as string]: clinic.accentColor }}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-slate-900 focus:shadow">
        Skip to main content
      </a>
      <ConnectionKeepAlive />
      <SideNav items={items} clinicName={clinic.name} />
      <div className="lg:pl-60">
        {isDemoMode() ? (
          <div className="no-print bg-amber-400 px-4 py-1 text-center text-xs font-medium text-amber-950">
            DEMO MODE · fictional patients only · in-memory data resets on server restart
          </div>
        ) : (
          process.env.SHOW_DEMO_BANNER === "1" && (
            <div className="no-print bg-amber-300 px-4 py-1 text-center text-xs font-medium text-amber-950">
              DEMO DATA · all patients are fictional · do not enter real patient information
            </div>
          )
        )}
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 pl-16 lg:pl-8">
          <p className="hidden text-sm text-slate-500 sm:block">
            <span className="font-medium text-slate-900">{fmtDate(todayIST())}</span> <span className="text-xs text-slate-500">IST</span>
          </p>
          <div className="flex items-center gap-1">
            <CommandPalette groups={palette} />
            <a href="/account" className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white" aria-hidden>
                {initials(user.name)}
              </span>
              <span className="sr-only">My account:</span>
              <span className="hidden leading-tight sm:block">
                <span className="block max-w-[200px] truncate text-sm font-medium text-slate-800" data-testid="current-user">{user.name}</span>
                <span className="block text-xs text-slate-500" data-testid="current-role">{ROLE_LABEL[user.role]}</span>
              </span>
            </a>
            <form action={logoutAction}>
              <button className="rounded-md px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100">Sign out</button>
            </form>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto outline-none max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
