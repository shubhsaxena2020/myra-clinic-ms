"use client";

import { useActionState, useMemo, useState } from "react";
import { Sparkles, Trash2 } from "lucide-react";
import { saveRxAction } from "@/actions/clinical";
import { checkPrescription } from "@/lib/clinical/rx-safety";
import { ADVICE_LIBRARY, FREQUENCIES, TIMINGS } from "@/lib/clinical/references";
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input, LinkButton, Select, Textarea } from "./ui";
import type { ActionState } from "@/lib/action";
import type { Diagnosis, RxItem } from "@/db/schema";

type Drug = { id: string; brand: string; generic: string; strength: string; form: string; classes: string; frequency: string; timing: string; duration: string; instructionsEn: string; instructionsHi: string };

export function RxBuilder({
  consultationId,
  editable,
  drugs,
  templates,
  lastRx,
  patient,
  diagnoses,
  existing,
  aiEnabled,
  aiUnavailable,
  bilingual = false,
}: {
  consultationId: string;
  editable: boolean;
  drugs: Drug[];
  templates: { id: string; name: string; items: RxItem[]; advice: string; adviceHi: string }[];
  lastRx: { items: RxItem[]; advice: string; adviceHi: string } | null;
  patient: { allergies: string; ageYears: number | null; history: string; currentMeds: string };
  diagnoses: Diagnosis[];
  existing: { id: string; rxNo: string; items: string; at: string }[];
  aiEnabled: boolean;
  aiUnavailable?: string;
  bilingual?: boolean;
}) {
  const [items, setItems] = useState<RxItem[]>([]);
  const [advice, setAdvice] = useState("");
  const [adviceHi, setAdviceHi] = useState("");
  const [q, setQ] = useState("");
  const [ack, setAck] = useState<string[]>([]);
  const [state, action] = useActionState(saveRxAction, {} as ActionState);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return drugs.filter((d) => `${d.brand} ${d.generic} ${d.classes}`.toLowerCase().includes(s)).slice(0, 10);
  }, [q, drugs]);
  const warnings = useMemo(() => checkPrescription(items, { allergies: patient.allergies, ageYears: patient.ageYears, history: patient.history, currentMeds: patient.currentMeds }), [items, patient]);
  const savedId = state.ok ? (state.data as { id: string } | undefined)?.id : undefined;

  const ackValid = ack.filter((id) => warnings.some((w) => w.id === id));

  const add = (d: Drug) => {
    setItems((o) => [...o, { drugId: d.id, name: d.brand, generic: d.generic, strength: d.strength, form: d.form, classes: d.classes, frequency: d.frequency, timing: d.timing, duration: d.duration, instructionsEn: d.instructionsEn, instructionsHi: d.instructionsHi }]);
    setQ("");
  };
  const loadSet = (set: { items: RxItem[]; advice: string; adviceHi: string }) => {
    setItems(set.items.map((i) => ({ ...i })));
    setAdvice(set.advice);
    setAdviceHi(set.adviceHi);
  };
  const upd = (i: number, patch: Partial<RxItem>) => setItems((o) => o.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function aiDraft() {
    setAiBusy(true);
    setAiNote(null);
    try {
      const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ feature: "rx_draft", diagnoses: diagnoses.map((d) => d.name), templates: templates.map((t) => t.name) }) });
      const j = await r.json();
      if (!r.ok) setAiNote(j.error ?? "AI unavailable");
      else {
        const t = templates.find((x) => x.name === j.template);
        if (t) {
          loadSet(t);
          setAiNote(`AI suggested template "${t.name}" (${j.reason ?? ""}). Review every line - safety checks below still apply.`);
        } else setAiNote("AI could not match one of your templates. Build the prescription manually.");
      }
    } catch {
      setAiNote("Network error");
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Prescription"
        subtitle={bilingual ? "Generic names print in CAPITALS (NMC). Hindi + English instructions." : "Generic names print in CAPITALS (NMC)."}
        action={
          existing[0] ? (
            <LinkButton size="sm" variant="secondary" href={`/print/rx/${existing[0].id}`} target="_blank">
              Print latest
            </LinkButton>
          ) : undefined
        }
      />
      <CardBody className="space-y-3">
        {existing.length > 0 && (
          <ul className="text-xs text-slate-600">
            {existing.map((r) => (
              <li key={r.id}>
                <a className="underline" href={`/print/rx/${r.id}`} target="_blank" rel="noreferrer">{r.rxNo}</a> · {r.items}
              </li>
            ))}
          </ul>
        )}
        {!editable ? (
          <p className="text-sm text-slate-500">Only the treating doctor can write a prescription.</p>
        ) : (
          <form action={action} className="space-y-3">
            <input type="hidden" name="consultationId" value={consultationId} />
            <input type="hidden" name="payload" value={JSON.stringify({ items, advice, adviceHi, acknowledged: ackValid })} />
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Template" className="w-56">
                <Select
                  value=""
                  onChange={(e) => {
                    const t = templates.find((x) => x.id === e.target.value);
                    if (t) loadSet(t);
                  }}
                  aria-label="Apply Rx template"
                >
                  <option value="">Apply template…</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </Select>
              </Field>
              {lastRx && (
                <Button type="button" variant="secondary" onClick={() => loadSet(lastRx)}>
                  Repeat last Rx
                </Button>
              )}
              {aiEnabled && (
                <Button type="button" variant="secondary" onClick={aiDraft} disabled={aiBusy || diagnoses.length === 0 || Boolean(aiUnavailable)} title={aiUnavailable ?? (diagnoses.length ? "" : "Add a diagnosis and save the draft first")}>
                  <Sparkles className="h-4 w-4 text-violet-600" /> {aiBusy ? "Thinking…" : "AI draft from diagnosis"}
                </Button>
              )}
            </div>
            {aiEnabled && aiUnavailable && <p className="text-xs text-amber-700">{aiUnavailable}</p>}
            {aiNote && <Alert tone="info"><Badge color="violet">AI suggestion - doctor to confirm</Badge> {aiNote}</Alert>}
            <div className="relative max-w-xl">
              <Input placeholder="Add medicine: search brand, generic or class (e.g. pantoprazole, nsaid)…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search drug" data-testid="drug-search" />
              {hits.length > 0 && (
                <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
                  {hits.map((d) => (
                    <li key={d.id}>
                      <button type="button" className="w-full px-3 py-1.5 text-left text-sm hover:bg-teal-50" onClick={() => add(d)}>
                        <span className="font-semibold">{d.generic.toUpperCase()}</span> {d.strength} <span className="text-slate-500">({d.brand}, {d.form})</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {items.length === 0 ? (
              <p className="text-sm text-slate-400">No medicines added.</p>
            ) : (
              <ol className="space-y-2">
                {items.map((it, i) => (
                  <li key={i} className="rounded-md border border-slate-200 p-2" data-testid="rx-item">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm">
                        <span className="font-semibold">{i + 1}. {it.generic.toUpperCase()}</span> {it.strength} <span className="text-slate-500">({it.name})</span>
                      </p>
                      <button type="button" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label={`Remove ${it.generic}`} className="text-slate-400 hover:text-red-600">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-1 grid gap-2 sm:grid-cols-4">
                      <Select value={it.frequency} onChange={(e) => upd(i, { frequency: e.target.value })} aria-label="Frequency">
                        {FREQUENCIES.map((f) => (
                          <option key={f.code} value={f.code}>{f.code} · {f.en}</option>
                        ))}
                      </Select>
                      <Select value={it.timing} onChange={(e) => upd(i, { timing: e.target.value })} aria-label="Timing">
                        {TIMINGS.map((t) => (
                          <option key={t.code} value={t.code}>{t.en || "—"}</option>
                        ))}
                      </Select>
                      <Input value={it.duration} onChange={(e) => upd(i, { duration: e.target.value.slice(0, 40) })} aria-label="Duration" placeholder="5 days" />
                      <Input value={it.instructionsEn ?? ""} onChange={(e) => upd(i, { instructionsEn: e.target.value.slice(0, 300) })} aria-label="Extra instruction" placeholder="Extra instruction" />
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {warnings.length > 0 && (
              <div className="space-y-1.5 rounded-md border border-red-200 bg-red-50 p-3" role="alert" data-testid="rx-warnings">
                <p className="text-sm font-semibold text-red-900">Safety checks ({warnings.length}) - review and acknowledge to continue</p>
                {warnings.map((w) => (
                  <label key={w.id} className="flex items-start gap-2 text-sm text-red-900">
                    <input type="checkbox" className="mt-0.5" checked={ack.includes(w.id)} onChange={(e) => setAck((a) => (e.target.checked ? [...a, w.id] : a.filter((x) => x !== w.id)))} />
                    <span>
                      <Badge color={w.severity === "high" ? "red" : "amber"}>{w.severity}</Badge> {w.message} <span className="text-xs">I have reviewed this.</span>
                    </span>
                  </label>
                ))}
                <p className="text-[11px] text-red-800">Basic rule-based checks only (not a licensed interaction database). The prescribing doctor remains responsible.</p>
              </div>
            )}
            <div className={`grid gap-2 ${bilingual ? "md:grid-cols-2" : ""}`}>
              <Field label="Advice">
                <Textarea value={advice} onChange={(e) => setAdvice(e.target.value.slice(0, 3000))} />
              </Field>
              {bilingual && (
                <Field label="Advice (Hindi, printed on bilingual Rx)">
                  <Textarea value={adviceHi} onChange={(e) => setAdviceHi(e.target.value.slice(0, 3000))} lang="hi" />
                </Field>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {ADVICE_LIBRARY.map((a) => (
                <button
                  type="button"
                  key={a.en}
                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-200"
                  onClick={() => {
                    setAdvice((x) => (x ? x + "\n" : "") + a.en);
                    if (bilingual) setAdviceHi((x) => (x ? x + "\n" : "") + a.hi);
                  }}
                >
                  + {a.en.slice(0, 36)}
                </button>
              ))}
            </div>
            {state.error && <Alert tone="error">{state.error}</Alert>}
            {state.ok && (
              <Alert tone="success">
                {state.message}{" "}
                {savedId && (
                  <a className="font-semibold underline" href={`/print/rx/${savedId}`} target="_blank" rel="noreferrer">
                    Print now
                  </a>
                )}
              </Alert>
            )}
            <Button type="submit" disabled={items.length === 0 || warnings.some((w) => !ack.includes(w.id))} data-testid="save-rx">
              Save prescription
            </Button>
          </form>
        )}
      </CardBody>
    </Card>
  );
}
