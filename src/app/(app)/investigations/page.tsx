import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { fmtDateTime } from "@/lib/time";
import { investigationResultAction, orderInvestigationAction } from "@/actions/clinical";
import { INVESTIGATIONS } from "@/lib/clinical/references";
import { Badge, Card, CardBody, CardHeader, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";
import { PatientPicker } from "@/components/patient-picker";

export const metadata = { title: "Investigations" };

export default async function InvestigationsPage() {
  const user = await requirePage("clinical.view");
  const db = await getDb();
  const rows = await db.select({ x: s.investigations, p: s.patients }).from(s.investigations).innerJoin(s.patients, eq(s.patients.id, s.investigations.patientId)).orderBy(asc(s.investigations.status), desc(s.investigations.orderedAt));
  const manage = can(user.role, "investigations.manage");
  return (
    <div className="space-y-4">
      <PageHeader title="Investigations & imaging" subtitle="Worklist for in-house X-ray / BMD / uric acid and pending external results" />
      {manage && (
        <Card>
          <CardHeader title="New order" />
          <CardBody>
            <ActionForm action={orderInvestigationAction} className="grid gap-2 md:grid-cols-5" resetOnSuccess>
              <Field label="Patient" className="md:col-span-2"><PatientPicker /></Field>
              <Field label="Test" className="md:col-span-2">
                <Input name="name" list="inv-all" required maxLength={160} />
                <datalist id="inv-all">{INVESTIGATIONS.map((i) => <option key={i.name} value={i.name} />)}</datalist>
              </Field>
              <Field label="Type"><Select name="category">{["xray", "mri", "ct", "lab", "bmd", "ncv", "usg"].map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}</Select></Field>
              <div className="md:col-span-5"><SubmitButton>Order</SubmitButton></div>
            </ActionForm>
          </CardBody>
        </Card>
      )}
      <Card>
        {rows.length === 0 ? (
          <EmptyState title="No investigations" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map(({ x, p }) => (
              <li key={x.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p>
                    <Badge color={x.status === "ordered" ? "amber" : x.status === "done" ? "blue" : "green"}>{x.status}</Badge> <strong>{x.name}</strong> <span className="text-xs uppercase text-slate-400">{x.category}</span> · <Link prefetch={false} href={`/patients/${p.id}`} className="underline">{p.name}</Link>
                  </p>
                  <p className="text-xs text-slate-500">Ordered {fmtDateTime(x.orderedAt)}{x.resultAt ? ` · result ${fmtDateTime(x.resultAt)}` : ""}</p>
                </div>
                {x.result && <p className="mt-1 whitespace-pre-wrap text-slate-700">{x.result}</p>}
                {manage && x.status !== "reviewed" && (
                  <ActionForm action={investigationResultAction} className="mt-2 flex flex-wrap gap-2">
                    <input type="hidden" name="id" value={x.id} />
                    <Input name="result" defaultValue={x.result} placeholder="Result / key values (e.g. T-score -2.6; uric acid 7.8)" className="min-w-64 flex-1" aria-label="Result" />
                    <Select name="status" className="w-36" defaultValue={user.role === "doctor" ? "reviewed" : "done"} aria-label="Status">
                      <option value="done">Result in</option>
                      {user.role === "doctor" && <option value="reviewed">Reviewed</option>}
                    </Select>
                    <SubmitButton size="md" variant="secondary">Save</SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
