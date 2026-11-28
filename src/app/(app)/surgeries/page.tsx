import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { addDays, fmtDate, todayIST } from "@/lib/time";
import { listDoctors } from "@/server/queries";
import { surgeryAction, surgeryUpdateAction } from "@/actions/clinical";
import { POST_OP_PROTOCOLS } from "@/lib/clinical/references";
import { Badge, Card, CardBody, CardHeader, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { ActionForm, InlineAction, SubmitButton } from "@/components/form";
import { PatientPicker } from "@/components/patient-picker";

export const metadata = { title: "Surgery / OT" };

export default async function SurgeriesPage() {
  const user = await requirePage("clinical.view");
  const db = await getDb();
  const today = todayIST();
  const doctors = await listDoctors(db);
  const rows = await db.select({ x: s.surgeries, p: s.patients, surgeon: s.users.name }).from(s.surgeries).innerJoin(s.patients, eq(s.patients.id, s.surgeries.patientId)).leftJoin(s.users, eq(s.users.id, s.surgeries.surgeonId)).orderBy(desc(s.surgeries.date));
  const manage = can(user.role, "surgery.manage");
  return (
    <div className="space-y-4">
      <PageHeader title="Surgery / OT scheduling" subtitle="Post-op follow-up protocol steps are tracked per surgery" />
      {manage && (
        <Card>
          <CardHeader title="Schedule surgery" />
          <CardBody>
            <ActionForm action={surgeryAction} className="grid gap-2 md:grid-cols-4" resetOnSuccess>
              <Field label="Patient" className="md:col-span-2"><PatientPicker /></Field>
              <Field label="Procedure" className="md:col-span-2">
                <Input name="procedure" list="procs" required maxLength={160} />
                <datalist id="procs">{Object.keys(POST_OP_PROTOCOLS).map((k) => <option key={k} value={k} />)}</datalist>
              </Field>
              <Field label="Post-op protocol">
                <Select name="protocol"><option value="">None</option>{Object.keys(POST_OP_PROTOCOLS).map((k) => <option key={k}>{k}</option>)}</Select>
              </Field>
              <Field label="Side"><Select name="side"><option value="right">Right</option><option value="left">Left</option><option value="bilateral">Bilateral</option><option value="na">N/A</option></Select></Field>
              <Field label="Date"><Input name="date" type="date" min={addDays(today, -30)} defaultValue={addDays(today, 7)} required /></Field>
              <Field label="Time"><Input name="time" type="time" defaultValue="09:00" required /></Field>
              <Field label="Surgeon"><Select name="surgeonId">{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
              <Field label="Hospital / OT"><Input name="venue" maxLength={160} /></Field>
              <Field label="Anaesthesia"><Input name="anaesthesia" maxLength={80} placeholder="Spinal / GA / block" /></Field>
              <Field label="Implants"><Input name="implants" maxLength={500} /></Field>
              <div className="md:col-span-4"><SubmitButton>Schedule</SubmitButton></div>
            </ActionForm>
          </CardBody>
        </Card>
      )}
      {rows.length === 0 ? (
        <Card><EmptyState title="No surgeries scheduled" /></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map(({ x, p, surgeon }) => (
            <Card key={x.id}>
              <CardHeader
                title={<span>{x.procedure} <span className="font-normal text-slate-500">({x.side})</span></span>}
                subtitle={<span><Link prefetch={false} href={`/patients/${p.id}`} className="underline">{p.name}</Link> · {fmtDate(x.date)} {x.time} · {x.venue} · {surgeon}</span>}
                action={<Badge color={x.status === "done" ? "green" : x.status === "cancelled" ? "red" : "blue"}>{x.status}</Badge>}
              />
              <CardBody className="space-y-2 text-sm">
                {x.implants && <p className="text-xs text-slate-600">Implants: {x.implants} · Anaesthesia: {x.anaesthesia}</p>}
                {x.protocol.length > 0 && (
                  <ul className="space-y-1">
                    {x.protocol.map((st, i) => {
                      const due = addDays(x.date, st.day);
                      return (
                        <li key={i} className="flex items-center justify-between gap-2">
                          <span className={st.done ? "text-slate-400 line-through" : ""}>Day {st.day} ({fmtDate(due)}): {st.label}</span>
                          {manage && x.status === "done" && <InlineAction action={surgeryUpdateAction} fields={{ id: x.id, step: String(i) }} label={st.done ? "Undo" : "Done"} variant="ghost" />}
                          {!st.done && x.status === "done" && due < today && <Badge color="red">Overdue</Badge>}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {manage && x.status === "planned" && (
                  <div className="flex gap-2">
                    <InlineAction action={surgeryUpdateAction} fields={{ id: x.id, status: "done" }} label="Mark done" variant="success" />
                    <InlineAction action={surgeryUpdateAction} fields={{ id: x.id, status: "postponed" }} label="Postpone" />
                    <InlineAction action={surgeryUpdateAction} fields={{ id: x.id, status: "cancelled" }} label="Cancel" variant="ghost" confirm="Cancel this surgery?" />
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
