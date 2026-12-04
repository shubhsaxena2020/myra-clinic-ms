"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { Mic, MicOff, Sparkles } from "lucide-react";
import { saveConsultAction } from "@/actions/clinical";
import { searchIcd10 } from "@/lib/clinical/icd10";
import { ADVICE_LIBRARY, EXAM_TEMPLATES, FRACTURE_SYSTEMS } from "@/lib/clinical/references";
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input, Select, Textarea } from "./ui";
import type { ActionState } from "@/lib/action";
import type { Diagnosis, Examination, Fracture, Vitals } from "@/db/schema";

type Consult = {
  id: string;
  template: string;
  chiefComplaint: string;
  history: string;
  examination: Examination;
  vas: number | null;
  fracture: Fracture | null;
  diagnoses: Diagnosis[];
  plan: string;
  advice: string;
  followUpDate: string;
  status: string;
};

type Draft = Partial<{ chiefComplaint: string; history: string; inspection: string; palpation: string; specialTests: string; neuro: string; plan: string; advice: string; diagnosisText: string; vas: number }>;

function addDaysLocal(n: number) {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  ist.setUTCDate(ist.getUTCDate() + n);
  return ist.toISOString().slice(0, 10);
}

function parseTests(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of s.split(";")) {
    const [k, v] = part.split(":").map((x) => x?.trim());
    if (k && v) out[k] = v;
  }
  return out;
}

export function ConsultEditor({
  consult,
  previous,
  vitals,
  editable,
  ai,
  patientLang,
}: {
  consult: Consult;
  previous: Consult | null;
  vitals: Vitals | null;
  editable: boolean;
  ai: { enabled: boolean; explain: boolean; consented: boolean; unavailable?: string };
  patientLang: string;
}) {
  const [f, setF] = useState<Consult>(consult);
  const ex = f.examination ?? {};
  const tpl = EXAM_TEMPLATES.find((t) => t.key === f.template) ?? EXAM_TEMPLATES[EXAM_TEMPLATES.length - 1];
  const [tests, setTests] = useState<Record<string, string>>(() => parseTests(ex.specialTests ?? ""));
  const [icdQ, setIcdQ] = useState("");
  const hits = useMemo(() => searchIcd10(icdQ), [icdQ]);
  const [state, action] = useActionState(saveConsultAction, {} as ActionState);
  const disabled = !editable;

  const setEx = (patch: Partial<Examination>) => setF((o) => ({ ...o, examination: { ...o.examination, ...patch } }));
  const testsStr = Object.entries(tests)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join("; ");

  function applyTemplate(key: string) {
    const t = EXAM_TEMPLATES.find((x) => x.key === key);
    if (!t) return;
    setF((o) => ({
      ...o,
      template: key,
      examination: { ...o.examination, region: t.region || o.examination.region, rom: t.rom.length ? t.rom.map((r) => ({ movement: r.movement, normal: r.normal, active: "", passive: "" })) : o.examination.rom },
    }));
    setTests({});
  }

  function copyLast() {
    if (!previous) return;
    setF((o) => ({ ...o, template: previous.template, chiefComplaint: previous.chiefComplaint, examination: { ...previous.examination, vitals: o.examination.vitals }, diagnoses: previous.diagnoses, plan: previous.plan, advice: previous.advice }));
    setTests(parseTests(previous.examination?.specialTests ?? ""));
  }

  const payload = JSON.stringify({
    template: f.template,
    chiefComplaint: f.chiefComplaint,
    history: f.history,
    examination: { ...ex, side: ex.side ?? "", specialTests: testsStr, vitals: vitals ? Object.fromEntries(Object.entries(vitals).filter(([, v]) => v)) : ex.vitals },
    vas: f.vas,
    fracture: f.fracture && (f.fracture.system || f.fracture.bone) ? f.fracture : null,
    diagnoses: f.diagnoses,
    plan: f.plan,
    advice: f.advice,
    followUpDate: f.followUpDate,
  });

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={f.id} />
      <input type="hidden" name="payload" value={payload} />
      {!editable && consult.status === "final" && <Alert tone="info">This note is signed and locked.</Alert>}
      {ai.enabled && editable && <Dictation consultationId={f.id} unavailable={ai.unavailable} onDraft={(d) => applyDraft(d)} />}

      <Card>
        <CardHeader
          title="History & complaints"
          action={
            editable && previous ? (
              <Button type="button" size="sm" variant="ghost" onClick={copyLast}>
                Copy last visit
              </Button>
            ) : undefined
          }
        />
        <CardBody className="grid gap-3 md:grid-cols-2">
          <Field label="Chief complaint (with duration & side)">
            <Textarea disabled={disabled} value={f.chiefComplaint} onChange={(e) => setF({ ...f, chiefComplaint: e.target.value })} maxLength={1000} />
          </Field>
          <Field label="History / mechanism of injury">
            <Textarea disabled={disabled} value={f.history} onChange={(e) => setF({ ...f, history: e.target.value })} maxLength={5000} />
          </Field>
          {vitals && Object.values(vitals).some(Boolean) && (
            <p className="text-xs text-slate-600 md:col-span-2">
              Vitals (desk): {Object.entries(vitals).filter(([, v]) => v).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(" · ")}
            </p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Examination" subtitle="Ortho templates: special tests +/−, ROM (degrees), VAS" />
        <CardBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Template">
              <Select disabled={disabled} value={f.template} onChange={(e) => applyTemplate(e.target.value)} data-testid="exam-template">
                {EXAM_TEMPLATES.map((t) => (
                  <option key={t.key} value={t.key}>{t.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Region">
              <Input disabled={disabled} value={ex.region ?? ""} onChange={(e) => setEx({ region: e.target.value })} maxLength={60} />
            </Field>
            <Field label="Side">
              <Select disabled={disabled} value={ex.side ?? ""} onChange={(e) => setEx({ side: e.target.value })}>
                <option value="">—</option>
                <option value="right">Right</option>
                <option value="left">Left</option>
                <option value="bilateral">Bilateral</option>
                <option value="na">N/A</option>
              </Select>
            </Field>
            <Field label={`Pain VAS: ${f.vas ?? "—"}/10`}>
              <input type="range" min={0} max={10} step={1} disabled={disabled} value={f.vas ?? 0} onChange={(e) => setF({ ...f, vas: Number(e.target.value) })} className="w-full accent-teal-700" aria-label="VAS pain score" />
            </Field>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Inspection">
              <Textarea disabled={disabled} value={ex.inspection ?? ""} onChange={(e) => setEx({ inspection: e.target.value })} maxLength={1000} />
            </Field>
            <Field label="Palpation / tenderness">
              <Textarea disabled={disabled} value={ex.palpation ?? ""} onChange={(e) => setEx({ palpation: e.target.value })} maxLength={1000} />
            </Field>
          </div>
          {tpl.tests.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-slate-600">Special tests</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {tpl.tests.map((t) => (
                  <div key={t} className="flex items-center justify-between gap-2 rounded border border-slate-200 px-2 py-1 text-sm">
                    <span>{t}</span>
                    <div className="flex gap-1" role="radiogroup" aria-label={t}>
                      {["+", "−", "NA"].map((v) => (
                        <button
                          type="button"
                          key={v}
                          disabled={disabled}
                          role="radio"
                          aria-checked={tests[t] === v}
                          onClick={() => setTests((o) => ({ ...o, [t]: o[t] === v ? "" : v }))}
                          className={`h-7 min-w-7 rounded px-1.5 text-xs font-semibold ${tests[t] === v ? (v === "+" ? "bg-red-600 text-white" : v === "−" ? "bg-emerald-700 text-white" : "bg-slate-600 text-white") : "bg-slate-100 text-slate-700"}`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {(ex.rom?.length ?? 0) > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-slate-600">Range of motion (degrees)</p>
              <div className="overflow-x-auto" tabIndex={0}>
                <table className="text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      <th className="pr-3">Movement</th>
                      <th className="pr-3">Active</th>
                      <th className="pr-3">Passive</th>
                      <th>Normal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ex.rom!.map((r, i) => (
                      <tr key={i}>
                        <td className="pr-3">{r.movement}</td>
                        {(["active", "passive"] as const).map((k) => (
                          <td key={k} className="pr-3 py-0.5">
                            <Input
                              disabled={disabled}
                              className="h-8 w-24"
                              value={r[k] ?? ""}
                              aria-label={`${r.movement} ${k}`}
                              onChange={(e) => setEx({ rom: ex.rom!.map((x, j) => (j === i ? { ...x, [k]: e.target.value.slice(0, 20) } : x)) })}
                            />
                          </td>
                        ))}
                        <td className="text-xs text-slate-500">{r.normal}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Neuro (myotomes / dermatomes / reflexes)">
              <Input disabled={disabled} value={ex.neuro ?? ""} onChange={(e) => setEx({ neuro: e.target.value })} maxLength={1000} />
            </Field>
            <Field label="Gait">
              <Input disabled={disabled} value={ex.gait ?? ""} onChange={(e) => setEx({ gait: e.target.value })} maxLength={200} />
            </Field>
          </div>
          <details open={Boolean(f.fracture?.system || f.template === "fracture")}>
            <summary className="cursor-pointer text-sm font-medium text-slate-700">Fracture classification</summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-5">
              <Field label="Bone / site">
                <Input disabled={disabled} value={f.fracture?.bone ?? ""} onChange={(e) => setF({ ...f, fracture: { ...f.fracture, bone: e.target.value } })} maxLength={80} />
              </Field>
              <Field label="System">
                <Select disabled={disabled} value={f.fracture?.system ?? ""} onChange={(e) => setF({ ...f, fracture: { ...f.fracture, system: e.target.value, classification: "" } })}>
                  <option value="">—</option>
                  {Object.entries(FRACTURE_SYSTEMS).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Class">
                <Select disabled={disabled || !f.fracture?.system} value={f.fracture?.classification ?? ""} onChange={(e) => setF({ ...f, fracture: { ...f.fracture, classification: e.target.value } })}>
                  <option value="">—</option>
                  {(FRACTURE_SYSTEMS[f.fracture?.system ?? ""]?.classes ?? []).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Displacement">
                <Input disabled={disabled} value={f.fracture?.displacement ?? ""} onChange={(e) => setF({ ...f, fracture: { ...f.fracture, displacement: e.target.value } })} maxLength={80} />
              </Field>
              <label className="flex items-end gap-2 pb-2 text-sm">
                <input type="checkbox" disabled={disabled} checked={Boolean(f.fracture?.open)} onChange={(e) => setF({ ...f, fracture: { ...f.fracture, open: e.target.checked } })} /> Open fracture
              </label>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Classification pick-lists are standard references pending doctor sign-off (Settings → Clinical lists).</p>
          </details>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Diagnosis (ICD-10)" />
        <CardBody className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {f.diagnoses.map((d) => (
              <span key={d.code + d.name} className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-sm text-teal-900">
                <span className="font-mono text-xs">{d.code}</span> {d.name}
                {editable && (
                  <button type="button" className="ml-1 text-teal-700" aria-label={`Remove ${d.name}`} onClick={() => setF({ ...f, diagnoses: f.diagnoses.filter((x) => x !== d) })}>
                    ×
                  </button>
                )}
              </span>
            ))}
            {f.diagnoses.length === 0 && <span className="text-sm text-slate-500">No diagnosis yet</span>}
          </div>
          {editable && (
            <div className="relative max-w-xl">
              <Input placeholder="Search ICD-10: e.g. knee OA, M17, PIVD, colles…" value={icdQ} onChange={(e) => setIcdQ(e.target.value)} aria-label="Search ICD-10" data-testid="icd-search" />
              {hits.length > 0 && (
                <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
                  {hits.map((h) => (
                    <li key={h.code}>
                      <button
                        type="button"
                        className="w-full px-3 py-1.5 text-left text-sm hover:bg-teal-50"
                        onClick={() => {
                          if (!f.diagnoses.some((d) => d.code === h.code)) setF({ ...f, diagnoses: [...f.diagnoses, h] });
                          setIcdQ("");
                        }}
                      >
                        <span className="font-mono text-xs text-slate-500">{h.code}</span> {h.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Plan, advice & follow-up" />
        <CardBody className="grid gap-3 md:grid-cols-2">
          <Field label="Plan">
            <Textarea disabled={disabled} value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} maxLength={5000} />
          </Field>
          <Field label="Advice">
            <Textarea disabled={disabled} value={f.advice} onChange={(e) => setF({ ...f, advice: e.target.value })} maxLength={3000} />
            {editable && (
              <div className="mt-1 flex flex-wrap gap-1">
                {ADVICE_LIBRARY.slice(0, 8).map((a) => (
                  <button type="button" key={a.en} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-200" onClick={() => setF({ ...f, advice: (f.advice ? f.advice + "\n" : "") + a.en })}>
                    + {a.en.slice(0, 32)}
                  </button>
                ))}
              </div>
            )}
          </Field>
          <Field label="Follow-up date">
            <div className="flex flex-wrap items-center gap-2">
              <Input type="date" disabled={disabled} value={f.followUpDate} onChange={(e) => setF({ ...f, followUpDate: e.target.value })} className="w-44" />
              {editable &&
                [7, 14, 28, 42].map((d) => (
                  <Button type="button" key={d} size="sm" variant="secondary" onClick={() => setF({ ...f, followUpDate: addDaysLocal(d) })}>
                    +{d}d
                  </Button>
                ))}
            </div>
          </Field>
          {ai.explain && <ExplainForPatient consultationId={f.id} diagnoses={f.diagnoses} plan={f.plan} advice={f.advice} lang={patientLang} unavailable={ai.unavailable} />}
        </CardBody>
      </Card>

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      {editable && (
        <div className="sticky bottom-2 z-10 flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white/95 p-2 shadow">
          <Button type="submit" variant="secondary" data-testid="save-draft">
            Save draft
          </Button>
          <Button type="submit" name="finalize" value="1" onClick={(e) => { if (!confirm("Sign and lock this note? It cannot be edited afterwards.")) e.preventDefault(); }} data-testid="sign-note">
            Sign &amp; complete visit
          </Button>
        </div>
      )}
    </form>
  );

  function applyDraft(d: Draft) {
    setF((o) => ({
      ...o,
      chiefComplaint: d.chiefComplaint ?? o.chiefComplaint,
      history: d.history ?? o.history,
      plan: d.plan ?? o.plan,
      advice: d.advice ?? o.advice,
      vas: typeof d.vas === "number" ? Math.max(0, Math.min(10, Math.round(d.vas))) : o.vas,
      examination: { ...o.examination, inspection: d.inspection ?? o.examination.inspection, palpation: d.palpation ?? o.examination.palpation, neuro: d.neuro ?? o.examination.neuro },
    }));
    if (d.diagnosisText) setIcdQ(d.diagnosisText.split(/[,;]/)[0].slice(0, 40));
  }
}

type SR = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

/** Browser speech recognition -> transcript -> AI-structured DRAFT that the doctor reviews field by field. */
function Dictation({ onDraft, consultationId, unavailable }: { onDraft: (d: Draft) => void; consultationId: string; unavailable?: string }) {
  const [on, setOn] = useState(false);
  const [lang, setLang] = useState("en-IN");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; fields: Draft } | null>(null);
  const rec = useRef<SR | null>(null);
  const supported = typeof window !== "undefined" && ("webkitSpeechRecognition" in window || "SpeechRecognition" in window);

  useEffect(() => () => rec.current?.stop(), []);

  function toggle() {
    if (on) {
      rec.current?.stop();
      return;
    }
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let add = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) add += e.results[i][0].transcript + " ";
      if (add) setText((t) => (t + " " + add).trim());
    };
    r.onend = () => setOn(false);
    r.onerror = (e) => {
      setErr(e.error === "not-allowed" ? "Microphone permission denied." : `Speech error: ${e.error}`);
      setOn(false);
    };
    rec.current = r;
    r.start();
    setOn(true);
    setErr(null);
  }

  async function structure() {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ feature: "structure", text, consultationId }) });
      const j = await r.json();
      if (!r.ok) setErr(j.error ?? "AI unavailable");
      else setDraft({ id: j.interactionId, fields: j.draft });
    } catch {
      setErr("Network error");
    } finally {
      setBusy(false);
    }
  }

  async function decide(decision: "accepted" | "rejected") {
    if (!draft) return;
    if (decision === "accepted") onDraft(draft.fields);
    fetch("/api/ai/decision", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: draft.id, decision }) }).catch(() => {});
    setDraft(null);
  }

  return (
    <Card className="border-violet-200">
      <CardHeader title={<span className="flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-violet-600" /> Voice dictation → draft note</span>} subtitle="AI suggestion only - doctor reviews and confirms every field. Patient identifiers are not sent." />
      <CardBody className="space-y-2">
        {unavailable && <Alert tone="warn">{unavailable} You can still dictate; the transcript can be pasted into the note.</Alert>}
        {!supported && <Alert tone="warn">Speech recognition is not supported in this browser (use Chrome/Edge). You can type or paste dictation below.</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant={on ? "danger" : "secondary"} onClick={toggle} disabled={!supported}>
            {on ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />} {on ? "Stop" : "Dictate"}
          </Button>
          <Select value={lang} onChange={(e) => setLang(e.target.value)} className="w-40" aria-label="Dictation language">
            <option value="en-IN">English (India)</option>
            <option value="hi-IN">Hindi</option>
          </Select>
          <Button type="button" onClick={structure} disabled={busy || text.trim().length < 10 || Boolean(unavailable)} title={unavailable ?? (text.trim().length < 10 ? "Dictate or type at least 10 characters first" : "")}>
            {busy ? "Structuring…" : "Structure into draft"}
          </Button>
        </div>
        <Textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 6000))} placeholder="Dictation transcript appears here (you can edit it)…" aria-label="Dictation transcript" />
        {err && <Alert tone="error">{err}</Alert>}
        {draft && (
          <div className="rounded-md border border-violet-200 bg-violet-50 p-3 text-sm">
            <p className="mb-2 font-medium text-violet-900">
              <Badge color="violet">AI suggestion - doctor to confirm</Badge> Review before applying:
            </p>
            <dl className="grid gap-1 sm:grid-cols-2">
              {Object.entries(draft.fields)
                .filter(([, v]) => v !== undefined && v !== "")
                .map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs font-semibold text-slate-500">{k}</dt>
                    <dd className="whitespace-pre-wrap">{String(v)}</dd>
                  </div>
                ))}
            </dl>
            <div className="mt-2 flex gap-2">
              <Button type="button" size="sm" onClick={() => decide("accepted")}>Apply to note (I will review)</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => decide("rejected")}>Discard</Button>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function ExplainForPatient({ consultationId, diagnoses, plan, advice, lang, unavailable }: { consultationId: string; diagnoses: Diagnosis[]; plan: string; advice: string; lang: string; unavailable?: string }) {
  const [out, setOut] = useState<string | null>(null);
  const [l, setL] = useState(lang === "en" ? "en" : "hi");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="rounded-md border border-violet-200 p-3 md:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">Patient-friendly explanation</p>
        <Select value={l} onChange={(e) => setL(e.target.value)} className="w-28" aria-label="Explanation language">
          <option value="hi">Hindi</option>
          <option value="en">English</option>
        </Select>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || (!diagnoses.length && !plan) || Boolean(unavailable)}
          title={unavailable ?? (!diagnoses.length && !plan ? "Add a diagnosis or plan first" : "")}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ feature: "explain", consultationId, lang: l, diagnoses: diagnoses.map((d) => d.name), plan, advice }) });
              const j = await r.json();
              if (!r.ok) setErr(j.error);
              else setOut(j.text);
            } catch {
              setErr("Network error");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Sparkles className="h-3.5 w-3.5" /> {busy ? "Writing…" : "Draft explanation"}
        </Button>
      </div>
      {err && <Alert tone="error" className="mt-2">{err}</Alert>}
      {out && (
        <div className="mt-2 space-y-1">
          <Badge color="violet">AI draft - preview and edit before giving to the patient</Badge>
          <Textarea value={out} onChange={(e) => setOut(e.target.value)} className="min-h-32" aria-label="Explanation draft" />
          <p className="text-[11px] text-slate-500">Drawn only from the diagnosis, plan and advice on this note. Not a substitute for the doctor&apos;s advice.</p>
        </div>
      )}
    </div>
  );
}
