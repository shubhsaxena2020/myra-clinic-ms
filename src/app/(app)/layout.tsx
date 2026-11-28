import { requirePage } from "@/lib/auth";
import { can, ROLE_LABEL, type Permission } from "@/lib/permissions";
import { getDb, isDemoMode } from "@/db";
import { getSetting } from "@/lib/settings";
import { getLang, t, type DictKey } from "@/lib/i18n";
import { SideNav, type NavItem } from "@/components/nav";
import { logoutAction, setLangAction } from "@/actions/session";
import { initials } from "@/lib/format";
import { fmtDate, todayIST } from "@/lib/time";

const NAV: { href: string; key: DictKey; icon: NavItem["icon"]; perm: Permission; group: string }[] = [
  { href: "/dashboard", key: "dashboard", icon: "dashboard", perm: "dashboard.view", group: "Daily" },
  { href: "/reception", key: "reception", icon: "reception", perm: "appointments.manage", group: "Daily" },
  { href: "/queue", key: "queue", icon: "queue", perm: "queue.consult", group: "Daily" },
  { href: "/appointments", key: "appointments", icon: "appointments", perm: "appointments.view", group: "Daily" },
  { href: "/bookings", key: "bookings", icon: "bookings", perm: "appointments.manage", group: "Daily" },
  { href: "/patients", key: "patients", icon: "patients", perm: "patients.view", group: "Daily" },
  { href: "/billing", key: "billing", icon: "billing", perm: "billing.view", group: "Daily" },
  { href: "/casts", key: "casts", icon: "casts", perm: "clinical.view", group: "Clinical" },
  { href: "/surgeries", key: "surgeries", icon: "surgeries", perm: "clinical.view", group: "Clinical" },
  { href: "/physio", key: "physio", icon: "physio", perm: "clinical.view", group: "Clinical" },
  { href: "/investigations", key: "investigations", icon: "investigations", perm: "clinical.view", group: "Clinical" },
  { href: "/inventory", key: "inventory", icon: "inventory", perm: "inventory.view", group: "Operations" },
  { href: "/messages", key: "messages", icon: "messages", perm: "ai.messages", group: "Operations" },
  { href: "/camps", key: "camps", icon: "camps", perm: "patients.edit", group: "Operations" },
  { href: "/reports", key: "reports", icon: "reports", perm: "reports.view", group: "Operations" },
  { href: "/ai", key: "ai", icon: "ai", perm: "ai.analytics", group: "Operations" },
  { href: "/settings", key: "settings", icon: "settings", perm: "settings.manage", group: "Admin" },
  { href: "/audit", key: "audit", icon: "audit", perm: "audit.view", group: "Admin" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePage();
  const db = await getDb();
  const clinic = await getSetting(db, "clinic");
  const lang = await getLang();
  const items: NavItem[] = NAV.filter((n) => can(user.role, n.perm)).map((n) => ({ href: n.href, label: t(lang, n.key), icon: n.icon, group: n.group }));
  return (
    <div style={{ ["--brand" as string]: clinic.primaryColor, ["--accent" as string]: clinic.accentColor }}>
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
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 pl-16 backdrop-blur lg:pl-6">
          <p className="hidden text-sm text-slate-500 sm:block">
            {t(lang, "today")}: <span className="font-medium text-slate-800">{fmtDate(todayIST())}</span> <span className="text-xs">(IST)</span>
          </p>
          <div className="flex items-center gap-2">
            <form action={setLangAction}>
              <input type="hidden" name="lang" value={lang === "hi" ? "en" : "hi"} />
              <button className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50" aria-label="Switch language">
                {lang === "hi" ? "English" : "हिन्दी"}
              </button>
            </form>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-100 text-xs font-semibold text-teal-800" aria-hidden>
                {initials(user.name)}
              </div>
              <div className="hidden leading-tight sm:block">
                <p className="max-w-[180px] truncate text-sm font-medium text-slate-800" data-testid="current-user">{user.name}</p>
                <p className="text-[11px] text-slate-500" data-testid="current-role">{ROLE_LABEL[user.role]}</p>
              </div>
            </div>
            <a href="/account" className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100">Account</a>
            <form action={logoutAction}>
              <button className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100">{t(lang, "signOut")}</button>
            </form>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
