import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, isNull, notInArray } from "drizzle-orm";
import { MessageCircle, Phone } from "lucide-react";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { CLINICAL_DOC_KINDS } from "@/lib/document-gate";
import { getAllSettings } from "@/lib/settings";
import { fmtDate, fmtDateTime, istDate } from "@/lib/time";
import { fillTemplate, fmtINR, waLink, invoiceDue } from "@/lib/format";
import { ageSex } from "@/server/queries";
import { PROMS } from "@/lib/clinical/proms";
import { consentAction, deletePatientAction, promAction } from "@/actions/patients";
import { mergeAction, undoMergeAction } from "@/actions/round2";
import { UNDO_HOURS } from "@/server/merge";
import { ActionForm, SubmitButton } from "@/components/form";
import { PatientPicker } from "@/components/patient-picker";
import { ne } from "drizzle-orm";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, LinkButton, PageHeader, StatusBadge, Table, Td, Th } from "@/components/ui";
import { InlineAction } from "@/components/form";
import { PromForm, UploadDocument } from "@/components/patient-widgets";
import { Sparkline } from "@/components/sparkline";

export const metadata = { title: "Patient" };

const PURPOSES: [string, string][] = [
  ["treatment", "Treatment & records"],
  ["reminders", "Reminders (WhatsApp/SMS)"],
  ["marketing", "Camps & updates"],
  ["abdm", "ABHA / ABDM linking"],
  ["ai", "AI-assisted documentation"],
  ["photo", "Clinical photographs"],
];

export default async function PatientPage(props: PageProps<"/patients/[id]">) {
  const user = await requirePage("patients.view");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const p = await db.query.patients.findFirst({ where: eq(s.patients.id, id) });
  if (!p || p.deletedAt) notFound();
  const settings = await getAllSettings(db);
  const clinical = can(user.role, "clinical.view") || (user.role === "receptionist" && settings.privacy.receptionCanViewClinical);

  const [appts, consults, rxs, invs, docs, casts, surgeries, plans, invx, proms, consents] = await Promise.all([
    db.select({ a: s.appointments, doctor: s.users.name }).from(s.appointments).leftJoin(s.users, eq(s.users.id, s.appointments.doctorId)).where(eq(s.appointments.patientId, id)).orderBy(desc(s.appointments.date)).limit(50),
    clinical ? db.select({ c: s.consultations, doctor: s.users.name }).from(s.consultations).leftJoin(s.users, eq(s.users.id, s.consultations.doctorId)).where(eq(s.consultations.patientId, id)).orderBy(desc(s.consultations.createdAt)).limit(50) : [],
    clinical ? db.select().from(s.prescriptions).where(eq(s.prescriptions.patientId, id)).orderBy(desc(s.prescriptions.createdAt)).limit(30) : [],
    can(user.role, "billing.view") ? db.select().from(s.invoices).where(eq(s.invoices.patientId, id)).orderBy(desc(s.invoices.createdAt)).limit(30) : [],
    db.select({ id: s.documents.id, kind: s.documents.kind, title: s.documents.title, mime: s.documents.mime, size: s.documents.size, createdAt: s.documents.createdAt }).from(s.documents).where(and(eq(s.documents.patientId, id), isNull(s.documents.deletedAt), clinical ? undefined : notInArray(s.documents.kind, [...CLINICAL_DOC_KINDS]))).orderBy(desc(s.documents.createdAt)),
    clinical ? db.select().from(s.casts).where(eq(s.casts.patientId, id)).orderBy(desc(s.casts.appliedOn)) : [],
    clinical ? db.select().from(s.surgeries).where(eq(s.surgeries.patientId, id)).orderBy(desc(s.surgeries.date)) : [],
    clinical ? db.select().from(s.physioPlans).where(eq(s.physioPlans.patientId, id)) : [],
    clinical ? db.select().from(s.investigations).where(eq(s.investigations.patientId, id)).orderBy(desc(s.investigations.orderedAt)) : [],
    db.select().from(s.promScores).where(eq(s.promScores.patientId, id)).orderBy(s.promScores.recordedOn),
    db.select().from(s.consentRecords).where(eq(s.consentRecords.patientId, id)).orderBy(desc(s.consentRecords.givenAt)),
  ]);

  const due = invs.reduce((sum, i) => sum + invoiceDue(i), 0);
  const activeConsent = (purpose: string) => consents.some((c) => c.purpose === purpose && c.status === "given");
  const vasPoints = consults
    .filter(({ c }) => c.vas !== null)
    .slice()
    .reverse()
    .map(({ c }) => ({ x: istDate(c.createdAt), y: c.vas ?? 0 }));
  const promGroups = Object.entries(
    proms.reduce<Record<string, typeof proms>>((acc, r) => {
      (acc[r.instrument] ??= []).push(r);
      return acc;
    }, {}),
  );
  const nextFollowUp = consults.find(({ c }) => c.followUpDate)?.c.followUpDate;
  const waMsg = fillTemplate(settings.whatsapp.followup.text, { name: p.name, doctor: consults[0]?.doctor ?? "the doctor", date: nextFollowUp ? fmtDate(nextFollowUp) : "", phone: settings.clinic.phone, clinic: settings.clinic.name });

  return (
    <div className="space-y-5">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.name}
            {p.isDemo && <Badge color="amber">DEMO</Badge>}
          </span>
        }
        subtitle={
          <span data-testid="patient-uhid">
            {p.uhid} · {ageSex(p)} · {p.phone}
            {p.abhaId && ` · ABHA ${p.abhaId}`}
          </span>
        }
        actions={
          <>
            <a href={`tel:${p.phone}`} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-sm"><Phone className="h-4 w-4" /> Call</a>
            {activeConsent("reminders") || consents.length === 0 ? (
              <a href={waLink(p.whatsapp || p.phone, waMsg)} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1 rounded-md border border-emerald-300 bg-white px-3 text-sm text-emerald-700"><MessageCircle className="h-4 w-4" /> WhatsApp</a>
            ) : null}
            {can(user.role, "appointments.manage") && <LinkButton variant="secondary" href={`/appointments?patient=${p.id}`}>Book</LinkButton>}
            {can(user.role, "appointments.manage") && <LinkButton variant="secondary" href={`/reception?walkin=${p.id}`}>Walk-in token</LinkButton>}
            {can(user.role, "billing.create") && <LinkButton variant="secondary" href={`/billing/new?patient=${p.id}`}>New bill</LinkButton>}
            {can(user.role, "patients.edit") && <LinkButton href={`/patients/${p.id}/edit`}>Edit</LinkButton>}
          </>
        }
      />
      {p.allergies && <Alert tone="error"><strong>ALLERGY:</strong> {p.allergies}</Alert>}
      {p.currentMedications && /warfarin|acitrom|apixaban|rivaroxaban|clopidogrel|predniso|steroid/i.test(p.currentMedications) && (
        <Alert tone="warn"><strong>Alert:</strong> on anticoagulant/steroid - {p.currentMedications}</Alert>
      )}
      {due > 0 && <Alert tone="warn">Outstanding dues: <strong>{fmtINR(due)}</strong></Alert>}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title="Profile" />
          <CardBody className="space-y-1.5 text-sm">
            {[
              ["Address", [p.address, p.city].filter(Boolean).join(", ")],
              ["WhatsApp", p.whatsapp],
              ["Blood group", p.bloodGroup],
              ["Occupation", p.occupation],
              ["Guardian", p.guardianName],
              ["Emergency", p.emergencyContact],
              ["ABHA address", p.abhaAddress],
              ["Referred by", p.referredBy],
              ["Language", p.preferredLanguage === "hi" ? "Hindi" : "English"],
              ["History", clinical ? p.medicalHistory : "Restricted"],
              ["Medications", clinical ? p.currentMedications : "Restricted"],
              ["Registered", fmtDateTime(p.createdAt)],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <p key={k}>
                  <span className="text-slate-500">{k}:</span> {v}
                </p>
              ))}
            {p.notes && <p className="rounded bg-slate-50 p-2 text-xs text-slate-600">{p.notes}</p>}
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Visits" subtitle={`${appts.length} appointments`} />
          {appts.length === 0 ? (
            <EmptyState title="No visits yet" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Doctor</Th>
                  <Th>Type</Th>
                  <Th>Token</Th>
                  <Th>Status</Th>
                  <Th>Reason</Th>
                </tr>
              </thead>
              <tbody>
                {appts.slice(0, 12).map(({ a, doctor }) => (
                  <tr key={a.id}>
                    <Td className="whitespace-nowrap">{fmtDate(a.date)} {a.time}</Td>
                    <Td>{doctor}</Td>
                    <Td>{a.visitType.replace("_", " ")}</Td>
                    <Td>{a.tokenNo ?? "—"}</Td>
                    <Td><StatusBadge status={a.status} /></Td>
                    <Td className="max-w-[220px] truncate text-xs text-slate-600">{a.reason}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      {clinical && (
        <Card>
          <CardHeader title="Consultations (EMR)" subtitle={vasPoints.length > 1 ? "Pain (VAS 0-10) trend shown" : undefined} action={vasPoints.length > 1 ? <Sparkline points={vasPoints} max={10} label="VAS pain trend" /> : undefined} />
          {consults.length === 0 ? (
            <EmptyState title="No consultations recorded" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {consults.slice(0, 15).map(({ c, doctor }) => (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {fmtDate(istDate(c.createdAt))} · {c.diagnoses.map((d) => `${d.name} (${d.code})`).join("; ") || c.chiefComplaint || "Consultation"}
                    </p>
                    <p className="text-xs text-slate-500">{doctor} · VAS {c.vas ?? "—"} · {c.plan.slice(0, 140)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.status === "final" ? <Badge color="green">Signed</Badge> : <Badge color="amber">Draft</Badge>}
                    <LinkButton size="sm" variant="secondary" href={`/consult/${c.id}`}>Open</LinkButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {clinical && (
          <Card>
            <CardHeader title="Prescriptions" />
            {rxs.length === 0 ? (
              <EmptyState title="No prescriptions" />
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {rxs.slice(0, 10).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <span className="min-w-0 truncate">
                      {fmtDate(istDate(r.createdAt))} · {r.items.map((i) => i.generic.toUpperCase()).join(", ")}
                    </span>
                    <LinkButton size="sm" variant="secondary" href={`/print/rx/${r.id}`} target="_blank">Print</LinkButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        {can(user.role, "billing.view") && (
          <Card>
            <CardHeader title="Bills" />
            {invs.length === 0 ? (
              <EmptyState title="No bills" />
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {invs.slice(0, 10).map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <Link prefetch={false} href={`/billing/${i.id}`} className="hover:underline">
                      {i.invoiceNo} · {fmtDate(i.date)}
                    </Link>
                    <span className="flex items-center gap-2 tabular">
                      {fmtINR(i.total)} <Badge color={i.status === "paid" ? "green" : i.status === "partial" ? "amber" : i.status === "refunded" ? "violet" : "red"}>{i.status}</Badge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      {can(user.role, "documents.upload") && (
        <Card>
          <CardHeader title="Documents & imaging" subtitle="X-rays, MRI/CT reports, old prescriptions, discharge summaries" />
          <CardBody className="space-y-4">
            <UploadDocument patientId={p.id} />
            {docs.length === 0 ? (
              <p className="text-sm text-slate-500">No documents uploaded.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {docs.map((d) => (
                  <li key={d.id} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">
                      <Badge color="blue" className="mr-1">{d.kind}</Badge> {d.title}
                    </span>
                    <a href={`/api/documents/${d.id}`} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-teal-700 underline">View</a>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      )}

      {clinical && (casts.length > 0 || surgeries.length > 0 || plans.length > 0 || invx.length > 0) && (
        <div className="grid gap-5 lg:grid-cols-2">
          {casts.length > 0 && (
            <Card>
              <CardHeader title="Plaster / casts" action={<LinkButton size="sm" variant="ghost" href="/casts">Tracker</LinkButton>} />
              <ul className="divide-y divide-slate-100 text-sm">
                {casts.map((c) => (
                  <li key={c.id} className="px-4 py-2">
                    {c.site} · {c.castType} · applied {fmtDate(c.appliedOn)} · removal {fmtDate(c.removalDue)} {c.status === "removed" ? <Badge color="green">Removed</Badge> : <Badge color="amber">On</Badge>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {surgeries.length > 0 && (
            <Card>
              <CardHeader title="Surgeries" action={<LinkButton size="sm" variant="ghost" href="/surgeries">OT list</LinkButton>} />
              <ul className="divide-y divide-slate-100 text-sm">
                {surgeries.map((x) => (
                  <li key={x.id} className="px-4 py-2">
                    {fmtDate(x.date)} · {x.procedure} ({x.side}) · {x.venue} <Badge>{x.status}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {plans.length > 0 && (
            <Card>
              <CardHeader title="Physiotherapy" action={<LinkButton size="sm" variant="ghost" href="/physio">Open</LinkButton>} />
              <ul className="divide-y divide-slate-100 text-sm">
                {plans.map((x) => (
                  <li key={x.id} className="px-4 py-2">
                    {x.name} · from {fmtDate(x.startDate)} <Badge>{x.status}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {invx.length > 0 && (
            <Card>
              <CardHeader title="Investigations" action={<LinkButton size="sm" variant="ghost" href="/investigations">Worklist</LinkButton>} />
              <ul className="divide-y divide-slate-100 text-sm">
                {invx.map((x) => (
                  <li key={x.id} className="px-4 py-2">
                    {x.name} <Badge color={x.status === "ordered" ? "amber" : "green"}>{x.status}</Badge>
                    {x.result && <p className="text-xs text-slate-600">{x.result}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Outcome scores (PROMs)" subtitle="KOOS enabled; WOMAC / ODI / QuickDASH need a licence toggle in Settings" />
          <CardBody className="space-y-4">
            {promGroups.length === 0 && <p className="text-sm text-slate-500">No scores recorded.</p>}
            {promGroups.map(([k, rows]) => (
              <div key={k} className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm">
                  <p className="font-medium">{PROMS[k]?.label ?? k}</p>
                  <p className="text-xs text-slate-500">{rows.map((r) => `${fmtDate(r.recordedOn)}: ${r.score}`).join(" → ")}</p>
                </div>
                <Sparkline points={rows.map((r) => ({ x: r.recordedOn, y: r.score }))} label={k} />
              </div>
            ))}
            {can(user.role, "proms.record") && (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-teal-700">Record a score</summary>
                <div className="mt-3">
                  <PromForm
                    action={promAction}
                    patientId={p.id}
                    instruments={Object.values(PROMS).map((i) => ({ key: i.key, label: i.label, items: i.items, min: i.min, max: i.max, hint: i.hint, enabled: !i.licensed || Boolean(settings.promLicences[i.key as keyof typeof settings.promLicences]) }))}
                  />
                </div>
              </details>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Consent ledger (DPDP)" subtitle="Purpose-wise consent with withdrawal" />
          <CardBody>
            <ul className="space-y-2 text-sm">
              {PURPOSES.map(([k, label]) => {
                const active = activeConsent(k);
                const last = consents.find((c) => c.purpose === k);
                return (
                  <li key={k} className="flex items-center justify-between gap-2">
                    <span>
                      {label} {active ? <Badge color="green">Given</Badge> : last ? <Badge color="red">Withdrawn</Badge> : <Badge>Not asked</Badge>}
                      {last && <span className="ml-1 text-xs text-slate-500">{fmtDateTime(last.withdrawnAt ?? last.givenAt)}</span>}
                    </span>
                    {can(user.role, "consent.manage") && (
                      <InlineAction action={consentAction} fields={{ patientId: p.id, purpose: k, op: active ? "withdraw" : "give" }} label={active ? "Withdraw" : "Record consent"} variant="ghost" />
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-slate-500">Procedure consent forms: <Link prefetch={false} className="underline" href={`/print/consent?patient=${p.id}`}>print a template</Link></p>
          </CardBody>
        </Card>
      </div>

      {can(user.role, "patients.delete") && <MergePanel patientId={p.id} phone={p.phone} />}

      {can(user.role, "patients.delete") && (
        <div className="flex justify-end">
          <InlineAction action={deletePatientAction} fields={{ id: p.id }} label="Archive patient (soft delete)" variant="danger" confirm="Archive this patient? Records are kept for the retention period." />
        </div>
      )}
    </div>
  );
}

async function MergePanel({ patientId, phone }: { patientId: string; phone: string }) {
  const db = await getDb();
  const same = await db.select().from(s.patients).where(and(eq(s.patients.phone, phone), ne(s.patients.id, patientId), isNull(s.patients.deletedAt)));
  const merges = await db.select().from(s.patientMerges).where(eq(s.patientMerges.primaryId, patientId)).orderBy(desc(s.patientMerges.createdAt));
  return (
    <Card>
      <CardHeader title="Duplicate records (merge)" subtitle={`Moves all visits, bills, Rx, documents and consents from the duplicate into this patient. Allergies and history are combined. Undo within ${UNDO_HOURS} hours.`} />
      <CardBody className="space-y-3">
        {same.length > 0 && (
          <p className="text-sm">
            Same mobile: {same.map((x) => `${x.name} (${x.uhid})`).join(", ")} <span className="text-xs text-slate-500">(families share numbers; merge only if it is the same person)</span>
          </p>
        )}
        <ActionForm action={mergeAction} className="grid gap-2 md:grid-cols-3">
          <input type="hidden" name="primaryId" value={patientId} />
          <div className="md:col-span-2"><PatientPicker name="duplicateId" /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" /> I checked this is the same person</label>
          <SubmitButton variant="warning" data-testid="merge-submit">Merge duplicate into this record</SubmitButton>
        </ActionForm>
        {merges.length > 0 && (
          <ul className="space-y-1 text-sm">
            {merges.map((m) => {
              const undoable = !m.undoneAt && new Date().getTime() - m.createdAt.getTime() < UNDO_HOURS * 3600_000;
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-2">
                  <span>Merged {fmtDateTime(m.createdAt)} · {Object.entries(m.moved).filter(([k]) => !k.startsWith("__")).map(([k, ids]) => `${ids.length} ${k}`).join(", ") || "no linked records"}</span>
                  {m.undoneAt ? <Badge>Undone</Badge> : undoable ? <InlineAction action={undoMergeAction} fields={{ id: m.id }} label="Undo merge" confirm="Undo this merge?" /> : <Badge>Final</Badge>}
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
