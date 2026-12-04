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
  ChevronRight,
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
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; group: string; secondary?: boolean; pinned?: boolean };

export function SideNav({ items, clinicName }: { items: NavItem[]; clinicName: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const pinned = items.filter((i) => i.pinned);
  const more = items.filter((i) => i.secondary && !i.pinned);
  const main = items.filter((i) => !i.secondary && !i.pinned);
  const groups = [...new Set(main.map((i) => i.group))];
  const isActive = (href: string) => path === href || path.startsWith(href + "/");
  const moreActive = more.some((i) => isActive(i.href));
  const renderItem = (i: NavItem) => {
    const Icon = ICONS[i.icon];
    const active = isActive(i.href);
    return (
      <li key={i.href}>
        <Link
          href={i.href}
          aria-current={active ? "page" : undefined}
          onClick={() => setOpen(false)}
          className={cn("flex h-9 items-center gap-3 rounded-md px-2.5 text-[13px] text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900", active && "bg-slate-100 font-medium text-slate-900")}
        >
          <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
          {i.label}
        </Link>
      </li>
    );
  };
  return (
    <>
      <button
        type="button"
        className="no-print fixed left-3 top-2.5 z-40 rounded-md border border-slate-200 bg-white p-2 text-slate-700 shadow-sm lg:hidden"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
      >
        {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
      </button>
      {open && <div className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        className={cn(
          "no-print fixed inset-y-0 left-0 z-30 flex w-60 flex-col border-r border-slate-200 bg-white transition-[transform,visibility] lg:translate-x-0",
          open ? "translate-x-0 shadow-xl" : "-translate-x-full max-lg:invisible",
        )}
      >
        <Link href="/dashboard" className="flex h-16 shrink-0 items-center border-b border-slate-100 px-4 pl-14 lg:pl-4" aria-label={`${clinicName} - home`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-full.webp" alt={clinicName} width={170} height={60} className="h-11 w-auto" />
        </Link>
        <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col px-3 py-4">
          <div className="flex-1 space-y-5 overflow-y-auto">
            {groups.map((g) => (
              <div key={g}>
                <p className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-slate-600">{g}</p>
                <ul className="space-y-0.5">{main.filter((i) => i.group === g).map(renderItem)}</ul>
              </div>
            ))}
            {more.length > 0 && (
              <details open={moreActive} className="group">
                <summary className="-mt-1.5 flex cursor-pointer list-none items-center gap-1 px-2 pb-1.5 pt-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-slate-600 [&::-webkit-details-marker]:hidden">
                  More ({more.length})
                  <ChevronRight className="h-3 w-3 transition-transform group-open:rotate-90" aria-hidden />
                </summary>
                <ul className="space-y-0.5">{more.map(renderItem)}</ul>
              </details>
            )}
          </div>
          {pinned.length > 0 && <ul className="shrink-0 space-y-0.5 border-t border-slate-100 pt-3">{pinned.map(renderItem)}</ul>}
        </nav>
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
