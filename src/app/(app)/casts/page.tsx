import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { getAllSettings } from "@/lib/settings";
import { daysBetween, fmtDate, todayIST } from "@/lib/time";
import { fillTemplate, waLink } from "@/lib/format";
import { castAction, castRemoveAction } from "@/actions/clinical";
import { CAST_DEFAULT_WEEKS } from "@/lib/clinical/references";
import { Badge, Card, CardBody, CardHeader, EmptyState, Field, Input, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { ActionForm, InlineAction, SubmitButton } from "@/components/form";
import { PatientPicker } from "@/components/patient-picker";

export const metadata = { title: "Plaster / casts" };

export default async function CastsPage() {
  const user = await requirePage("clinical.view");
  const db = await getDb();
  const st = await getAllSettings(db);
  const today = todayIST();
  const rows = await db
    .select({ c: s.casts, p: s.patients })
    .from(s.casts)
    .innerJoin(s.patients, eq(s.patients.id, s.casts.patientId))
    .orderBy(asc(s.casts.status), asc(s.casts.removalDue), desc(s.casts.appliedOn));
  return (
    <div className="space-y-4">
      <PageHeader title="Fracture / plaster tracker" subtitle="Removal reminders with WhatsApp click-to-chat" />
      {can(user.role, "casts.manage") && (
        <Card>
          <CardHeader title="Record a cast / splint" />
          <CardBody>
            <ActionForm action={castAction} className="grid gap-2 md:grid-cols-6" resetOnSuccess>
              <Field label="Patient" className="md:col-span-2"><PatientPicker /></Field>
              <Field label="Site">
                <Input name="site" list="cast-sites2" required maxLength={80} />
                <datalist id="cast-sites2">{Object.keys(CAST_DEFAULT_WEEKS).map((k) => <option key={k} value={k} />)}</datalist>
              </Field>
              <Field label="Type">
                <Select name="castType">{["POP", "Fiberglass", "Slab", "Brace", "Splint"].map((x) => <option key={x}>{x}</option>)}</Select>
              </Field>
              <Field label="Applied on"><Input name="appliedOn" type="date" max={today} defaultValue={today} required /></Field>
              <Field label="Weeks"><Input name="weeks" type="number" min={1} max={20} defaultValue={6} required /></Field>
              <Field label="Notes" className="md:col-span-5"><Input name="notes" maxLength={500} /></Field>
              <div className="flex items-end"><SubmitButton className="w-full">Save</SubmitButton></div>
            </ActionForm>
          </CardBody>
        </Card>
      )}
      <Card>
        {rows.length === 0 ? (
          <EmptyState title="No casts recorded" />
        ) : (
          <Table>
            <thead>
              <tr><Th>Patient</Th><Th>Site</Th><Th>Type</Th><Th>Applied</Th><Th>Removal due</Th><Th>Status</Th><Th /></tr>
            </thead>
            <tbody>
              {rows.map(({ c, p }) => {
                const d = daysBetween(today, c.removalDue);
                const msg = fillTemplate(st.whatsapp.cast.text, { name: p.name, site: c.site, date: fmtDate(c.removalDue), clinic: st.clinic.name });
                return (
                  <tr key={c.id}>
                    <Td><Link prefetch={false} href={`/patients/${p.id}`} className="font-medium hover:underline">{p.name}</Link> <span className="text-xs text-slate-500">{p.uhid}</span></Td>
                    <Td>{c.site}</Td>
                    <Td>{c.castType}</Td>
                    <Td>{fmtDate(c.appliedOn)} <span className="text-xs text-slate-500">({daysBetween(c.appliedOn, today)} d)</span></Td>
                    <Td>{fmtDate(c.removalDue)}</Td>
                    <Td>
                      {c.status === "removed" ? <Badge color="green">Removed {fmtDate(c.removedOn)}</Badge> : d < 0 ? <Badge color="red">Overdue {-d} d</Badge> : d <= 3 ? <Badge color="amber">Due in {d} d</Badge> : <Badge>On</Badge>}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {c.status === "on" && (
                        <>
                          <a className="mr-1 inline-flex h-8 items-center rounded-md border border-emerald-300 px-2 text-xs text-emerald-700" href={waLink(p.whatsapp || p.phone, msg)} target="_blank" rel="noopener noreferrer">Remind</a>
                          {can(user.role, "casts.manage") && <InlineAction action={castRemoveAction} fields={{ id: c.id }} label="Mark removed" confirm="Mark this cast as removed today?" />}
                        </>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
