import Link from "next/link";
import { eq } from "drizzle-orm";
import { Phone, MessageCircle, Receipt } from "lucide-react";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import { timed } from "@/lib/perf";
import { patients } from "@/db/schema";
import { getAllSettings } from "@/lib/settings";
import { fmtDate, istTime, minutesBetween, todayIST } from "@/lib/time";
import { fillTemplate, waLink } from "@/lib/format";
import { ageSex, listDoctors, queueFor } from "@/server/queries";
import { transitionAction, vitalsAction, walkInAction } from "@/actions/queue";
import { Badge, Card, CardBody, CardHeader, Field, Input, LinkButton, PageHeader, Select, StatusBadge } from "@/components/ui";
import { ActionForm, InlineAction, SubmitButton } from "@/components/form";
import { PatientPicker } from "@/components/patient-picker";
import { AutoRefresh } from "@/components/nav";
import { can } from "@/lib/permissions";

export const metadata = { title: "Reception desk" };

const PRIORITY: Record<string, { label: string; color: "red" | "violet" | "blue" | "slate" }> = {
  emergency: { label: "Emergency", color: "red" },
  elderly: { label: "Elderly", color: "violet" },
  follow_up: { label: "Follow-up", color: "blue" },
  normal: { label: "", color: "slate" },
};

export default async function ReceptionPage(props: PageProps<"/reception">) {
  const user = await requirePage("appointments.manage");
  const sp = await props.searchParams;
  const db = await getDb();
  const walkinId = typeof sp.walkin === "string" && /^[0-9a-f-]{36}$/i.test(sp.walkin) ? sp.walkin : null;
  const reqDoctor = typeof sp.doctor === "string" && /^[0-9a-f-]{36}$/i.test(sp.doctor) ? sp.doctor : undefined;
  const [doctors, rows, settings, pre] = await timed("reception.data", Promise.all([
    listDoctors(db),
    queueFor(db, todayIST(), reqDoctor),
    getAllSettings(db),
    walkinId ? db.query.patients.findFirst({ where: eq(patients.id, walkinId) }) : Promise.resolve(undefined),
  ]));
  const doctorFilter = reqDoctor && doctors.some((d) => d.id === reqDoctor) ? reqDoctor : undefined;
  const now = new Date();

  const cols = [
    { key: "scheduled", title: "Booked (not arrived)", rows: rows.filter((r) => r.a.status === "scheduled") },
    { key: "checked_in", title: "Waiting", rows: rows.filter((r) => r.a.status === "checked_in") },
    { key: "in_consult", title: "With doctor", rows: rows.filter((r) => r.a.status === "in_consult") },
    { key: "done", title: "Done", rows: rows.filter((r) => r.a.status === "done") },
  ];
  const other = rows.filter((r) => r.a.status === "cancelled" || r.a.status === "no_show");

  return (
    <div>
      <AutoRefresh seconds={20} />
      <PageHeader
        title="Reception desk"
        subtitle={`${fmtDate(todayIST())} · ${rows.filter((r) => r.a.tokenNo).length} tokens issued · auto-refreshes every 20 s`}
        actions={
          <>
            <LinkButton href="/patients/new?next=walkin" variant="secondary">+ New patient</LinkButton>
            <LinkButton href="/appointments" variant="secondary">Book appointment</LinkButton>
            <LinkButton href="/display" variant="secondary" target="_blank">TV display</LinkButton>
          </>
        }
      />
      <Card className="mb-5">
        <CardHeader title="Walk-in: issue token" subtitle="Tokens are per doctor per day and assigned automatically." />
        <CardBody>
          <ActionForm action={walkInAction} className="grid gap-3 md:grid-cols-12" resetOnSuccess>
            <Field label="Patient" className="md:col-span-4">
              <PatientPicker initial={pre ? { id: pre.id, label: `${pre.name} · ${pre.uhid} · ${ageSex(pre)}` } : null} autoFocus />
            </Field>
            <Field label="Doctor" className="md:col-span-3">
              <Select name="doctorId" defaultValue={doctorFilter ?? doctors[0]?.id} required>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.department ? `(${d.department})` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Visit" className="md:col-span-2">
              <Select name="visitType" defaultValue="new">
                <option value="new">New</option>
                <option value="follow_up">Follow-up</option>
                <option value="review">Review</option>
                <option value="procedure">Procedure</option>
              </Select>
            </Field>
            <Field label="Priority" className="md:col-span-2">
              <Select name="priority" defaultValue="normal">
                <option value="normal">Normal</option>
                <option value="follow_up">Follow-up lane</option>
                <option value="elderly">Elderly</option>
                <option value="emergency">Emergency / trauma</option>
              </Select>
            </Field>
            <div className="flex items-end md:col-span-1">
              <SubmitButton className="w-full" data-testid="issue-token">Token</SubmitButton>
            </div>
            <Field label="Complaint (optional)" className="md:col-span-12">
              <Input name="reason" placeholder="e.g. knee pain since 2 weeks" maxLength={300} />
            </Field>
          </ActionForm>
        </CardBody>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">Doctor:</span>
        <Link prefetch={false} href="/reception" className={`rounded-full px-3 py-1 ${!doctorFilter ? "bg-brand text-white" : "bg-white border border-slate-300"}`}>All</Link>
        {doctors.map((d) => (
          <Link prefetch={false} key={d.id} href={`/reception?doctor=${d.id}`} className={`rounded-full px-3 py-1 ${doctorFilter === d.id ? "bg-brand text-white" : "bg-white border border-slate-300"}`}>
            {d.name}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        {cols.map((c) => (
          <section key={c.key} aria-label={c.title} data-testid={`col-${c.key}`}>
            <h2 className="mb-2 flex items-center justify-between text-sm font-semibold text-slate-700">
              {c.title} <Badge>{c.rows.length}</Badge>
            </h2>
            <div className="space-y-2">
              {c.rows.length === 0 && <p className="rounded-md border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">No patients</p>}
              {c.rows.map(({ a, p, doctorName }) => {
                const wait = a.status === "checked_in" ? minutesBetween(a.checkedInAt, now) : a.status === "in_consult" ? minutesBetween(a.checkedInAt, a.consultStartedAt) : null;
                const pr = PRIORITY[a.priority] ?? PRIORITY.normal;
                const msg = fillTemplate(settings.whatsapp.token.text, { name: p.name, token: a.tokenNo ?? "-", doctor: doctorName ?? "", clinic: settings.clinic.name, phone: settings.clinic.phone });
                return (
                  <Card key={a.id} className="p-3" data-testid="queue-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {a.tokenNo ? <span className="mr-1.5 rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white tabular" data-testid="token">#{a.tokenNo}</span> : null}
                          <Link prefetch={false} href={`/patients/${p.id}`} className="hover:underline">{p.name}</Link>
                        </p>
                        <p className="text-xs text-slate-500">{p.uhid} · {ageSex(p)}{a.time ? ` · ${a.time}` : ""}</p>
                        <p className="text-xs text-slate-500">{doctorName}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <StatusBadge status={a.status} />
                        {pr.label && <Badge color={pr.color}>{pr.label}</Badge>}
                      </div>
                    </div>
                    {p.allergies && <p className="mt-1 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-700">Allergy: {p.allergies}</p>}
                    {wait !== null && <p className={`mt-1 text-xs ${wait > 45 ? "font-semibold text-red-600" : "text-slate-500"}`}>Waited {wait} min</p>}
                    {a.vitals && Object.values(a.vitals).some(Boolean) && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        {a.vitals.bp && `BP ${a.vitals.bp} `}{a.vitals.pulse && `P ${a.vitals.pulse} `}{a.vitals.spo2 && `SpO2 ${a.vitals.spo2}% `}{a.vitals.weight && `${a.vitals.weight} kg`}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {a.status === "scheduled" && <InlineAction action={transitionAction} fields={{ id: a.id, to: "checked_in" }} label="Check in" variant="primary" />}
                      {a.status === "checked_in" && user.role === "doctor" && <LinkButton size="sm" href="/queue">Open queue</LinkButton>}
                      {(a.status === "scheduled" || a.status === "checked_in") && (
                        <InlineAction action={transitionAction} fields={{ id: a.id, to: "no_show" }} label="No-show" confirm="Mark as no-show?" />
                      )}
                      {(a.status === "scheduled" || a.status === "checked_in") && (
                        <InlineAction action={transitionAction} fields={{ id: a.id, to: "cancelled", reason: "Cancelled at desk" }} label="Cancel" variant="ghost" confirm="Cancel this visit?" />
                      )}
                      {(a.status === "done" || a.status === "in_consult" || a.status === "checked_in") && can(user.role, "billing.create") && (
                        <LinkButton size="sm" variant="secondary" href={`/billing/new?appointment=${a.id}`}>
                          <Receipt className="h-3.5 w-3.5" /> Bill
                        </LinkButton>
                      )}
                      <a className="inline-flex h-8 items-center rounded-md border border-slate-300 px-2 text-xs" href={`tel:${p.phone}`} aria-label={`Call ${p.name}`}>
                        <Phone className="h-3.5 w-3.5" />
                      </a>
                      {(p.whatsapp || p.phone) && (
                        <a className="inline-flex h-8 items-center rounded-md border border-emerald-300 px-2 text-xs text-emerald-700" href={waLink(p.whatsapp || p.phone, msg)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${p.name}`}>
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                    {(a.status === "checked_in" || a.status === "scheduled") && can(user.role, "vitals.record") && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs font-medium text-teal-700">Vitals</summary>
                        <ActionForm action={vitalsAction} className="mt-2 grid grid-cols-3 gap-1.5">
                          <input type="hidden" name="id" value={a.id} />
                          <Input name="bp" placeholder="BP 120/80" defaultValue={a.vitals?.bp} aria-label="Blood pressure" />
                          <Input name="pulse" placeholder="Pulse" defaultValue={a.vitals?.pulse} aria-label="Pulse" inputMode="numeric" />
                          <Input name="spo2" placeholder="SpO2" defaultValue={a.vitals?.spo2} aria-label="SpO2" inputMode="numeric" />
                          <Input name="weight" placeholder="Wt kg" defaultValue={a.vitals?.weight} aria-label="Weight" inputMode="decimal" />
                          <Input name="height" placeholder="Ht cm" defaultValue={a.vitals?.height} aria-label="Height" inputMode="numeric" />
                          <Input name="pain" placeholder="Pain 0-10" defaultValue={a.vitals?.pain} aria-label="Pain score" inputMode="numeric" />
                          <SubmitButton size="sm" className="col-span-3">Save vitals</SubmitButton>
                        </ActionForm>
                      </details>
                    )}
                  </Card>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {other.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-medium text-slate-600">Cancelled / no-show today ({other.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {other.map(({ a, p }) => (
              <li key={a.id} className="flex items-center gap-2">
                <StatusBadge status={a.status} /> {p.name} ({p.uhid}) {a.cancelReason && <span className="text-xs text-slate-500">- {a.cancelReason}</span>}
                <InlineAction action={transitionAction} fields={{ id: a.id, to: "scheduled" }} label="Restore" variant="ghost" />
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="mt-6 text-xs text-slate-500">Last refreshed {istTime(now)} IST</p>
    </div>
  );
}
