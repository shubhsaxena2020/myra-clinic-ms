import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, ne } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { getAllSettings } from "@/lib/settings";
import { fmtDate, fmtDateTime, istDate } from "@/lib/time";
import { ageSex, patientAge } from "@/server/queries";
import { INVESTIGATIONS, CAST_DEFAULT_WEEKS } from "@/lib/clinical/references";
import { addendumAction, castAction, orderInvestigationAction } from "@/actions/clinical";
import { Alert, Badge, Card, CardBody, CardHeader, Field, Input, LinkButton, Select, Textarea } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";
import { ConsultEditor } from "@/components/consult-editor";
import { aiStatus } from "@/server/ai";
import { RxBuilder } from "@/components/rx-builder";

export const metadata = { title: "Consultation" };

export default async function ConsultPage(props: PageProps<"/consult/[id]">) {
  const user = await requirePage("clinical.view");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const c = await db.query.consultations.findFirst({ where: eq(s.consultations.id, id) });
  if (!c) notFound();
  const p = await db.query.patients.findFirst({ where: eq(s.patients.id, c.patientId) });
  if (!p) notFound();
  const settings = await getAllSettings(db);
  const [drugs, templates, rxs, prev, appt] = await Promise.all([
    db.select().from(s.drugs).where(eq(s.drugs.active, true)),
    db.select().from(s.rxTemplates),
    db.select().from(s.prescriptions).where(eq(s.prescriptions.consultationId, id)).orderBy(desc(s.prescriptions.createdAt)),
    db.select().from(s.consultations).where(and(eq(s.consultations.patientId, p.id), ne(s.consultations.id, id))).orderBy(desc(s.consultations.createdAt)).limit(1),
    c.appointmentId ? db.query.appointments.findFirst({ where: eq(s.appointments.id, c.appointmentId) }) : Promise.resolve(undefined),
  ]);
  const lastRx = prev[0] ? await db.query.prescriptions.findFirst({ where: eq(s.prescriptions.consultationId, prev[0].id) }) : undefined;
  const editable = c.status !== "final" && can(user.role, "clinical.edit") && c.doctorId === user.id;
  const aiOn = settings.ai.enabled;
  const aiState = aiOn ? await aiStatus() : { ok: false, reason: "" };
  const aiUnavailable = aiState.ok ? undefined : aiState.reason || undefined;
  const editableAddendum = c.status === "final" && can(user.role, "clinical.edit") && c.doctorId === user.id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            {p.name} {p.isDemo && <Badge color="amber">DEMO</Badge>} {c.status === "final" ? <Badge color="green">Signed</Badge> : <Badge color="amber">Draft</Badge>}
          </h1>
          <p className="text-sm text-slate-500">
            <Link prefetch={false} href={`/patients/${p.id}`} className="underline">{p.uhid}</Link> · {ageSex(p)} · {fmtDate(istDate(c.createdAt))}
            {appt?.tokenNo ? ` · Token #${appt.tokenNo}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {rxs[0] && <LinkButton href={`/print/rx/${rxs[0].id}`} target="_blank" variant="secondary">Print Rx</LinkButton>}
          {can(user.role, "billing.create") && c.appointmentId && <LinkButton href={`/billing/new?appointment=${c.appointmentId}`} variant="secondary">Bill</LinkButton>}
        </div>
      </div>
      {p.allergies && <Alert tone="error"><strong>ALLERGY:</strong> {p.allergies}</Alert>}
      {(p.medicalHistory || p.currentMedications) && (
        <Alert tone="info">
          {p.medicalHistory && <span><strong>History:</strong> {p.medicalHistory}. </span>}
          {p.currentMedications && <span><strong>Current meds:</strong> {p.currentMedications}</span>}
        </Alert>
      )}
      {prev[0] && (
        <p className="text-xs text-slate-500">
          Last visit {fmtDate(istDate(prev[0].createdAt))}: {prev[0].diagnoses.map((d) => d.name).join("; ") || prev[0].chiefComplaint} · VAS {prev[0].vas ?? "—"}
        </p>
      )}
      <ConsultEditor
        consult={{ ...c, followUpDate: c.followUpDate ?? "" }}
        previous={prev[0] ? { ...prev[0], followUpDate: prev[0].followUpDate ?? "" } : null}
        vitals={appt?.vitals ?? null}
        editable={editable}
        ai={{ enabled: aiOn && settings.ai.dictation, explain: aiOn && settings.ai.explain, consented: true, unavailable: aiUnavailable }}
        patientLang={p.preferredLanguage}
      />
      {c.status === "final" && (
        <Card>
          <CardHeader title="Addenda" subtitle="Signed notes are locked; corrections are appended with time and author" />
          <CardBody className="space-y-2">
            {c.addenda.length === 0 && <p className="text-sm text-slate-500">No addenda.</p>}
            {c.addenda.map((a, i) => (
              <p key={i} className="rounded bg-slate-50 p-2 text-sm">
                <span className="text-xs text-slate-500">{fmtDateTime(new Date(a.at))} · {a.by}:</span> {a.text}
              </p>
            ))}
            {editableAddendum && (
              <ActionForm action={addendumAction} className="space-y-2" resetOnSuccess>
                <input type="hidden" name="id" value={c.id} />
                <Textarea name="text" maxLength={2000} placeholder="Addendum (e.g. X-ray reviewed: no fracture)" aria-label="Addendum" />
                <SubmitButton size="sm">Add addendum</SubmitButton>
              </ActionForm>
            )}
          </CardBody>
        </Card>
      )}
      <RxBuilder
        consultationId={c.id}
        editable={can(user.role, "rx.write") && c.doctorId === user.id}
        drugs={drugs.map((d) => ({ id: d.id, brand: d.brand, generic: d.generic, strength: d.strength, form: d.form, classes: d.classes, frequency: d.defaultFrequency, timing: d.defaultTiming, duration: d.defaultDuration, instructionsEn: d.instructionsEn, instructionsHi: d.instructionsHi }))}
        templates={templates.map((t) => ({ id: t.id, name: t.name, items: t.items, advice: t.advice, adviceHi: t.adviceHi }))}
        lastRx={lastRx ? { items: lastRx.items, advice: lastRx.advice, adviceHi: lastRx.adviceHi } : null}
        patient={{ allergies: p.allergies, ageYears: patientAge(p), history: p.medicalHistory, currentMeds: p.currentMedications }}
        diagnoses={c.diagnoses}
        existing={rxs.map((r) => ({ id: r.id, rxNo: r.rxNo, items: r.items.map((i) => i.generic.toUpperCase()).join(", "), at: istDate(r.createdAt) }))}
        aiEnabled={aiOn && settings.ai.rxDraft}
        aiUnavailable={aiUnavailable}
        bilingual={settings.rx.bilingual}
      />
      {can(user.role, "investigations.manage") && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader title="Order investigation" />
            <CardBody>
              <ActionForm action={orderInvestigationAction} className="grid grid-cols-3 gap-2" resetOnSuccess>
                <input type="hidden" name="patientId" value={p.id} />
                <input type="hidden" name="consultationId" value={c.id} />
                <Field label="Test" className="col-span-2">
                  <Input name="name" list="inv-list" required maxLength={160} placeholder="X-ray Knee AP/Lat…" />
                  <datalist id="inv-list">
                    {INVESTIGATIONS.map((i) => (
                      <option key={i.name} value={i.name} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Type">
                  <Select name="category" defaultValue="xray">
                    {["xray", "mri", "ct", "lab", "bmd", "ncv", "usg"].map((x) => (
                      <option key={x} value={x}>{x.toUpperCase()}</option>
                    ))}
                  </Select>
                </Field>
                <SubmitButton size="sm" className="col-span-3">Order</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
          {can(user.role, "casts.manage") && (
            <Card>
              <CardHeader title="Plaster / cast applied" subtitle="Creates a removal reminder" />
              <CardBody>
                <ActionForm action={castAction} className="grid grid-cols-2 gap-2" resetOnSuccess>
                  <input type="hidden" name="patientId" value={p.id} />
                  <input type="hidden" name="appliedOn" value={istDate(new Date())} />
                  <Field label="Site">
                    <Input name="site" list="cast-sites" required maxLength={80} />
                    <datalist id="cast-sites">
                      {Object.keys(CAST_DEFAULT_WEEKS).map((k) => (
                        <option key={k} value={k} />
                      ))}
                    </datalist>
                  </Field>
                  <Field label="Type">
                    <Select name="castType">
                      {["POP", "Fiberglass", "Slab", "Brace", "Splint"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Weeks until removal">
                    <Input name="weeks" type="number" min={1} max={20} defaultValue={6} required />
                  </Field>
                  <Field label="Notes">
                    <Input name="notes" maxLength={500} />
                  </Field>
                  <SubmitButton size="sm" className="col-span-2">Record cast</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
