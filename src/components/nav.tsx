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
  return (
    <>
      <button
        type="button"
        className="no-print fixed left-3 top-2.5 z-40 rounded-md border border-slate-200 bg-white p-2 text-slate-700 shadow-sm lg:hidden"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>
      {open && <div className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        className={cn(
          "no-print fixed inset-y-0 left-0 z-30 flex w-60 flex-col border-r border-slate-200 bg-white transition-transform lg:translate-x-0",
          open ? "translate-x-0 shadow-xl" : "-translate-x-full",
        )}
      >
        <Link href="/dashboard" className="flex h-16 shrink-0 items-center border-b border-slate-100 px-4 pl-14 lg:pl-4" aria-label={`${clinicName} - home`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-full.webp" alt={clinicName} width={170} height={60} className="h-11 w-auto" />
        </Link>
        <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {groups.map((g) => (
            <div key={g}>
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g}</p>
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
                            "relative flex h-9 items-center gap-3 rounded-md px-2.5 text-sm text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900",
                            active && "bg-brand/[0.07] font-semibold text-brand before:absolute before:inset-y-1.5 before:-left-3 before:w-1 before:rounded-r before:bg-accent",
                          )}
                        >
                          <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-brand" : "text-slate-500")} aria-hidden />
                          {i.label}
                        </Link>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </nav>
        <p className="shrink-0 border-t border-slate-100 px-4 py-3 text-[11px] text-slate-500">Myra Clinic MS</p>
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

/**
 * Keeps the browser's connection to the site warm. Some networks (NAT/middleboxes) silently
 * drop an idle HTTP/2 connection after ~15-20 s; the browser then reuses the dead connection
 * and a navigation stalls ~10 s before retrying (measured, see docs/PERF.md). A tiny HEAD for a
 * static asset every 8 s while the tab is visible prevents that; it is served by the CDN edge
 * (no function, no database).
 */
export function ConnectionKeepAlive({ everyMs = 8000 }: { everyMs?: number }) {
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === "visible") fetch("/brand/logo-mark.webp", { method: "HEAD", cache: "no-store" }).catch(() => {});
    };
    const t = setInterval(ping, everyMs);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [everyMs]);
  return null;
}
