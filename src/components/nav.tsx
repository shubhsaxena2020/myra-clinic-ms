"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  ClipboardList,
  Stethoscope,
  CalendarDays,
  Users,
  Receipt,
  Bone,
  Scissors,
  Activity,
  FlaskConical,
  Package,
  BarChart3,
  Sparkles,
  MessageCircle,
  Settings,
  ScrollText,
  Menu,
  X,
  Inbox,
  Tent,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS = {
  dashboard: LayoutDashboard,
  reception: ClipboardList,
  queue: Stethoscope,
  appointments: CalendarDays,
  patients: Users,
  billing: Receipt,
  casts: Bone,
  surgeries: Scissors,
  physio: Activity,
  investigations: FlaskConical,
  inventory: Package,
  reports: BarChart3,
  ai: Sparkles,
  messages: MessageCircle,
  settings: Settings,
  audit: ScrollText,
  bookings: Inbox,
  camps: Tent,
};
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; group: string };

export function SideNav({ items, clinicName }: { items: NavItem[]; clinicName: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const groups = [...new Set(items.map((i) => i.group))];
  const list = (
    <nav aria-label="Main" className="space-y-4 px-2 py-3">
      {groups.map((g) => (
        <div key={g}>
          <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-teal-200/70">{g}</p>
          <ul className="space-y-0.5">
            {items
              .filter((i) => i.group === g)
              .map((i) => {
                const Icon = ICONS[i.icon];
                const active = path === i.href || path.startsWith(i.href + "/");
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-teal-50/90 hover:bg-white/10",
                        active && "bg-white/15 font-medium text-white",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden />
                      {i.label}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
  return (
    <>
      <button
        type="button"
        className="no-print fixed left-3 top-3 z-40 rounded-md bg-brand p-2 text-white shadow lg:hidden"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>
      {open && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        className={cn(
          "no-print fixed inset-y-0 left-0 z-30 w-60 overflow-y-auto bg-brand text-white transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-4 pl-14 lg:pl-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-sm font-bold text-brand">M</div>
          <div className="leading-tight">
            <p className="text-sm font-semibold">Myra Clinic MS</p>
            <p className="max-w-[150px] truncate text-[11px] text-teal-100/80">{clinicName}</p>
          </div>
        </div>
        {list}
      </aside>
    </>
  );
}

/** Refreshes server data on an interval (reception/queue screens). Pauses when the tab is hidden. */
export function AutoRefresh({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="no-print inline-flex h-9 items-center rounded-md bg-brand px-3.5 text-sm font-medium text-white">
      {label}
    </button>
  );
}
