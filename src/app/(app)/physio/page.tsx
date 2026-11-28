import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { fmtDate, todayIST } from "@/lib/time";
import { fmtINR } from "@/lib/format";
import { physioPlanAction, physioSessionAction } from "@/actions/clinical";
import { Badge, Card, CardBody, CardHeader, EmptyState, Field, Input, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";
import { PatientPicker } from "@/components/patient-picker";
import { Sparkline } from "@/components/sparkline";

export const metadata = { title: "Physiotherapy" };

export default async function PhysioPage() {
  const user = await requirePage("clinical.view");
  const db = await getDb();
  const plans = await db.select({ pl: s.physioPlans, p: s.patients }).from(s.physioPlans).innerJoin(s.patients, eq(s.patients.id, s.physioPlans.patientId)).orderBy(asc(s.physioPlans.status), desc(s.physioPlans.startDate));
  const sessions = await db.select().from(s.physioSessions).orderBy(asc(s.physioSessions.date));
  const manage = can(user.role, "physio.manage");
  return (
    <div className="space-y-4">
      <PageHeader title="Physiotherapy" subtitle="Packages, session log and pain trend" />
      {manage && (
        <Card>
          <CardHeader title="New package" />
          <CardBody>
            <ActionForm action={physioPlanAction} className="grid gap-2 md:grid-cols-6" resetOnSuccess>
              <Field label="Patient" className="md:col-span-2"><PatientPicker /></Field>
              <Field label="Package" className="md:col-span-2"><Input name="name" required maxLength={120} placeholder="Knee rehab (10 sessions)" /></Field>
              <Field label="Sessions"><Input name="totalSessions" type="number" min={1} max={60} defaultValue={10} required /></Field>
              <Field label="Price ₹"><Input name="price" type="number" min={0} defaultValue={3500} /></Field>
              <Field label="Start"><Input name="startDate" type="date" defaultValue={todayIST()} required /></Field>
              <Field label="Goals" className="md:col-span-4"><Input name="goals" maxLength={500} /></Field>
              <div className="flex items-end"><SubmitButton className="w-full">Create</SubmitButton></div>
            </ActionForm>
          </CardBody>
        </Card>
      )}
      {plans.length === 0 && <Card><EmptyState title="No physiotherapy packages" /></Card>}
      <div className="grid gap-3 md:grid-cols-2">
        {plans.map(({ pl, p }) => {
          const list = sessions.filter((x) => x.planId === pl.id);
          return (
            <Card key={pl.id}>
              <CardHeader
                title={pl.name}
                subtitle={<span><Link prefetch={false} href={`/patients/${p.id}`} className="underline">{p.name}</Link> · from {fmtDate(pl.startDate)} · {fmtINR(pl.price)}</span>}
                action={<Badge color={pl.status === "active" ? "teal" : "slate"}>{list.length}/{pl.totalSessions} · {pl.status}</Badge>}
              />
              <CardBody className="space-y-2 text-sm">
                <div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-brand" style={{ width: `${Math.min(100, (list.length / pl.totalSessions) * 100)}%` }} /></div>
                {pl.goals && <p className="text-xs text-slate-600">Goals: {pl.goals}</p>}
                <Sparkline points={list.filter((x) => x.painAfter !== null).map((x) => ({ x: x.date, y: x.painAfter ?? 0 }))} max={10} label="Pain after session" />
                <ul className="text-xs text-slate-600">
                  {list.slice(-4).map((x) => (
                    <li key={x.id}>{fmtDate(x.date)} · {x.modalities} · {x.exercises} · pain {x.painBefore ?? "?"}→{x.painAfter ?? "?"}</li>
                  ))}
                </ul>
                {manage && pl.status === "active" && (
                  <details>
                    <summary className="cursor-pointer text-xs font-medium text-teal-700">Log today&apos;s session</summary>
                    <ActionForm action={physioSessionAction} className="mt-2 grid grid-cols-2 gap-2" resetOnSuccess>
                      <input type="hidden" name="planId" value={pl.id} />
                      <Input name="modalities" placeholder="IFT, US, hot pack" aria-label="Modalities" />
                      <Input name="exercises" placeholder="Exercises" aria-label="Exercises" />
                      <Input name="painBefore" type="number" min={0} max={10} placeholder="Pain before" aria-label="Pain before" />
                      <Input name="painAfter" type="number" min={0} max={10} placeholder="Pain after" aria-label="Pain after" />
                      <Input name="notes" placeholder="Notes" className="col-span-2" aria-label="Notes" />
                      <SubmitButton size="sm" className="col-span-2">Save session</SubmitButton>
                    </ActionForm>
                  </details>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
