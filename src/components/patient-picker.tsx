"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "./ui";

type Hit = { id: string; name: string; uhid: string; phone: string; ageSex: string; allergies: string; isDemo: boolean };

/** Search by name / UHID / mobile / ABHA; writes the chosen id into a hidden input. */
export function PatientPicker({ name = "patientId", initial, autoFocus }: { name?: string; initial?: { id: string; label: string } | null; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState<{ id: string; label: string } | null>(initial ?? null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/patients/search?q=${encodeURIComponent(q)}`);
        if (r.ok) {
          setHits(await r.json());
          setActive(0);
          setOpen(true);
        }
      } catch {
        /* offline: keep previous results */
      }
    }, 200);
  }, [q]);

  function choose(h: Hit) {
    setSel({ id: h.id, label: `${h.name} · ${h.uhid} · ${h.ageSex}` });
    setOpen(false);
    setQ("");
  }

  return (
    <div className="relative">
      <input type="hidden" name={name} value={sel?.id ?? ""} />
      {sel ? (
        <div className="flex h-9 items-center justify-between rounded-md border border-teal-300 bg-teal-50 px-3 text-sm">
          <span className="truncate" data-testid="picked-patient">{sel.label}</span>
          <button type="button" className="ml-2 text-xs font-medium text-teal-800 underline" onClick={() => setSel(null)}>
            Change
          </button>
        </div>
      ) : (
        <Input
          autoFocus={autoFocus}
          placeholder="Search name, UHID, mobile or ABHA…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => hits.length && setOpen(true)}
          onKeyDown={(e) => {
            if (!open || !hits.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, hits.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(hits[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          aria-label="Search patient"
          role="combobox"
          aria-expanded={open}
          aria-controls="patient-hits"
        />
      )}
      {open && !sel && (
        <ul id="patient-hits" role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
          {hits.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No match. Register a new patient.</li>}
          {hits.map((h, i) => (
            <li
              key={h.id}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer px-3 py-2 text-sm ${i === active ? "bg-teal-50" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(h);
              }}
            >
              <span className="font-medium">{h.name}</span> <span className="text-slate-500">· {h.uhid} · {h.ageSex} · {h.phone}</span>
              {h.allergies && <span className="ml-1 rounded bg-red-100 px-1 text-[10px] font-semibold text-red-700">ALLERGY</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
