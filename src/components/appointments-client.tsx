"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, MessageCircle } from "lucide-react";
import { Badge, StatusBadge, buttonClass } from "./ui";
import { InlineAction } from "./form";
import type { ActionState } from "@/lib/action";

export type ApptRow = {
  id: string;
  time: string | null;
  token: number | null;
  status: string;
  patientId: string;
  patientName: string;
  uhid: string;
  ageSex: string;
  doctor: string;
  visitType: string;
  session: string;
  risk: { score: number; level: string; factors: string[] } | null;
  waLink: string;
};

/** Date / view / doctor controls. Navigation runs in a transition so the current view stays visible (no flicker). */
export function ApptControls({
  date,
  today,
  view,
  label,
  doctors,
  doctorId,
}: {
  date: string;
  today: string;
  view: "day" | "week";
  label: string;
  doctors: { id: string; name: string }[];
  doctorId?: string;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const go = (patch: Record<string, string | undefined>) => {
    const u = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) u.set(k, v);
      else u.delete(k);
    }
    start(() => router.push(`/appointments?${u.toString()}`, { scroll: false }));
  };
  const shift = (n: number) => {
    const d = new Date(date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n * (view === "week" ? 7 : 1));
    go({ date: d.toISOString().slice(0, 10) });
  };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2" aria-busy={pending}>
      <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
        {(["day", "week"] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => go({ view: v })}
            aria-pressed={view === v}
            className={`h-8 rounded-md px-3 text-sm font-medium capitalize ${view === v ? "bg-brand text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            {v}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className={buttonClass("secondary", "md", "w-9 px-0")} onClick={() => shift(-1)} aria-label={view === "week" ? "Previous week" : "Previous day"}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button type="button" className={buttonClass("secondary", "md")} onClick={() => go({ date: today })} disabled={date === today}>
          Today
        </button>
        <button type="button" className={buttonClass("secondary", "md", "w-9 px-0")} onClick={() => shift(1)} aria-label={view === "week" ? "Next week" : "Next day"}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <input
        type="date"
        value={date}
        onChange={(e) => e.target.value && go({ date: e.target.value })}
        className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
        aria-label="Go to date"
      />
      <h2 className="min-w-[16rem] text-base font-semibold text-slate-900 tabular" data-testid="appt-date-label">
        {label}
      </h2>
      <select
        value={doctorId ?? ""}
        onChange={(e) => go({ doctor: e.target.value || undefined })}
        className="ml-auto h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
        aria-label="Filter by doctor"
      >
        <option value="">All doctors</option>
        {doctors.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      <span className={`h-2 w-2 rounded-full ${pending ? "animate-pulse bg-accent" : "bg-transparent"}`} aria-hidden />
    </div>
  );
}

const ROW_H = 60;

/** Windowed list: only the visible rows (+ overscan) are in the DOM, so 200+ bookings/day stay smooth. */
export function ApptList({
  rows,
  canManage,
  isToday,
  transitionAction,
}: {
  rows: ApptRow[];
  canManage: boolean;
  isToday: boolean;
  transitionAction: (s: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => (filter === "all" || r.status === filter) && (!s || r.patientName.toLowerCase().includes(s) || r.uhid.toLowerCase().includes(s)));
  }, [rows, filter, q]);
  const overscan = 6;
  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - overscan);
  const end = Math.min(shown.length, Math.ceil((scrollTop + height) / ROW_H) + overscan);
  const counts = useMemo(() => rows.reduce<Record<string, number>>((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {}), [rows]);
  const chips: [string, string][] = [
    ["all", `All ${rows.length}`],
    ["scheduled", `Booked ${counts.scheduled ?? 0}`],
    ["checked_in", `Waiting ${counts.checked_in ?? 0}`],
    ["in_consult", `With doctor ${counts.in_consult ?? 0}`],
    ["done", `Done ${counts.done ?? 0}`],
    ["no_show", `No-show ${counts.no_show ?? 0}`],
    ["cancelled", `Cancelled ${counts.cancelled ?? 0}`],
  ];
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 px-3 py-2">
        {chips.map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setFilter(k);
              ref.current?.scrollTo({ top: 0 });
            }}
            aria-pressed={filter === k}
            className={`h-7 rounded-full px-2.5 text-xs font-medium tabular ${filter === k ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
          >
            {l}
          </button>
        ))}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter by name or UHID"
          aria-label="Filter appointments"
          className="ml-auto h-8 w-48 rounded-md border border-slate-300 px-2 text-sm"
        />
      </div>
      <div className="grid grid-cols-[84px_minmax(0,1fr)_120px] gap-3 border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 md:grid-cols-[84px_minmax(0,1.4fr)_minmax(0,1fr)_110px_minmax(0,1.3fr)]">
        <span>Time</span>
        <span>Patient</span>
        <span className="hidden md:block">Doctor · visit</span>
        <span>Status</span>
        <span className="hidden md:block">Actions</span>
      </div>
      <div
        ref={ref}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="relative h-[calc(100vh-330px)] min-h-[360px] overflow-y-auto"
        role="list"
        aria-label="Appointments"
        data-testid="appt-list"
      >
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">No appointments{filter !== "all" || q ? " match this filter" : " for this day"}.</p>
        ) : (
          <div style={{ height: shown.length * ROW_H, position: "relative" }}>
            {shown.slice(start, end).map((r, i) => (
              <div
                key={r.id}
                role="listitem"
                data-testid="appt-row"
                style={{ position: "absolute", top: (start + i) * ROW_H, height: ROW_H, left: 0, right: 0 }}
                className="grid grid-cols-[84px_minmax(0,1fr)_120px] items-center gap-3 border-b border-slate-100 px-3 text-sm md:grid-cols-[84px_minmax(0,1.4fr)_minmax(0,1fr)_110px_minmax(0,1.3fr)]"
              >
                <span className="font-mono text-xs tabular text-slate-600">{r.time ?? (r.token ? `#${r.token}` : "token")}</span>
                <span className="min-w-0">
                  <Link prefetch={false} href={`/patients/${r.patientId}`} className="block truncate font-medium text-slate-900 hover:underline">
                    {r.patientName}
                  </Link>
                  <span className="block truncate text-xs text-slate-500">
                    {r.uhid} · {r.ageSex}
                    {r.risk && r.risk.level !== "low" && (
                      <Badge className="ml-1.5" color={r.risk.level === "high" ? "red" : "amber"} title={r.risk.factors.join("\n")}>
                        No-show risk {r.risk.score}%
                      </Badge>
                    )}
                  </span>
                </span>
                <span className="hidden min-w-0 truncate text-xs text-slate-600 md:block">
                  {r.doctor} · {r.visitType.replace("_", " ")}
                  {r.session ? ` · ${r.session}` : ""}
                </span>
                <span>
                  <StatusBadge status={r.status} />
                </span>
                <span className="hidden items-center gap-1 md:flex">
                  {canManage && r.status === "scheduled" && isToday && <InlineAction action={transitionAction} fields={{ id: r.id, to: "checked_in" }} label="Check in" variant="primary" />}
                  {r.status === "scheduled" && (
                    <a className={buttonClass("secondary", "sm", "text-emerald-700")} href={r.waLink} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp reminder to ${r.patientName}`}>
                      <MessageCircle className="h-3.5 w-3.5" /> Remind
                    </a>
                  )}
                  {canManage && r.status === "scheduled" && (
                    <InlineAction action={transitionAction} fields={{ id: r.id, to: "cancelled", reason: "Cancelled by patient" }} label="Cancel" variant="ghost" confirm="Cancel this appointment?" />
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">
        Showing {shown.length} of {rows.length}. No-show risk is a transparent heuristic for prioritising reminders only; never use it to refuse or delay care.
      </p>
    </div>
  );
}
