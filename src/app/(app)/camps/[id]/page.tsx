import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { fmtDate } from "@/lib/time";
import { tScoreCategory, uricHigh } from "@/server/camps";
import { ageSex } from "@/server/queries";
import { campRegisterAction } from "@/actions/round2";
import { Badge, Card, CardBody, CardHeader, Input, LinkButton, PageHeader, Select, Stat, Table, Td, Th } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";

export const metadata = { title: "Camp" };

export default async function CampPage(props: PageProps<"/camps/[id]">) {
  await requirePage("patients.edit");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const camp = await db.query.camps.findFirst({ where: eq(s.camps.id, id) });
  if (!camp) notFound();
  const rows = await db.select({ x: s.campScreenings, p: s.patients }).from(s.campScreenings).innerJoin(s.patients, eq(s.patients.id, s.campScreenings.patientId)).where(eq(s.campScreenings.campId, id)).orderBy(s.campScreenings.createdAt);
  const ids = rows.map((r) => r.p.id);
  const converted = ids.length
    ? await db.select({ pid: s.appointments.patientId }).from(s.appointments).where(and(inArray(s.appointments.patientId, ids), gt(s.appointments.date, sql`${camp.date}::date - 1`))).groupBy(s.appointments.patientId)
    : [];
  const referred = rows.filter((r) => r.x.referred).length;
  return (
    <div className="space-y-4">
      <PageHeader
        title={camp.name}
        subtitle={`${fmtDate(camp.date)} · ${camp.location}`}
        actions={<LinkButton href={`/print/camp/${camp.id}`} target="_blank" variant="secondary">Print screening sheet</LinkButton>}
      />
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Screened" value={rows.length} />
        <Stat label="Referred to OPD" value={referred} tone="amber" />
        <Stat label="Visited OPD since" value={converted.length} tone="green" sub={rows.length ? `${Math.round((converted.length / rows.length) * 100)}% conversion` : undefined} />
      </div>
      <Card>
        <CardHeader title="Quick registration (up to 10 rows at a time)" subtitle="Existing patients (same name + mobile) are reused. T-score from heel/DEXA screening; uric acid in mg/dL." />
        <CardBody>
          <ActionForm action={campRegisterAction} resetOnSuccess>
            <input type="hidden" name="campId" value={camp.id} />
            <div className="overflow-x-auto" tabIndex={0}>
              <table className="min-w-[900px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="pr-1">#</th><th>Name</th><th>Mobile</th><th>Age</th><th>Sex</th><th>T-score</th><th>Uric acid</th><th>BP</th><th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 10 }, (_, i) => (
                    <tr key={i}>
                      <td className="pr-1 text-xs text-slate-500">{i + 1}</td>
                      <td className="p-0.5"><Input name="name" aria-label={`Row ${i + 1} name`} className="h-8" /></td>
                      <td className="p-0.5"><Input name="phone" inputMode="tel" aria-label={`Row ${i + 1} mobile`} className="h-8 w-32" /></td>
                      <td className="p-0.5"><Input name="ageYears" inputMode="numeric" aria-label={`Row ${i + 1} age`} className="h-8 w-16" /></td>
                      <td className="p-0.5"><Select name="gender" aria-label={`Row ${i + 1} sex`} className="h-8 w-20"><option value="F">F</option><option value="M">M</option><option value="O">O</option></Select></td>
                      <td className="p-0.5"><Input name="tScore" inputMode="decimal" aria-label={`Row ${i + 1} T-score`} className="h-8 w-20" /></td>
                      <td className="p-0.5"><Input name="uricAcid" inputMode="decimal" aria-label={`Row ${i + 1} uric acid`} className="h-8 w-20" /></td>
                      <td className="p-0.5"><Input name="bp" aria-label={`Row ${i + 1} BP`} className="h-8 w-24" /></td>
                      <td className="p-0.5"><Input name="notes" aria-label={`Row ${i + 1} notes`} className="h-8" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="consent" /> Screening consent taken on the paper camp form</label>
            <div className="mt-2"><SubmitButton data-testid="camp-save">Save rows</SubmitButton></div>
          </ActionForm>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={`Screened (${rows.length})`} subtitle="Screening flags only; not a diagnosis. Refer flagged people to OPD." />
        <Table>
          <thead><tr><Th>Patient</Th><Th>Age/Sex</Th><Th>T-score</Th><Th>Uric acid</Th><Th>BP</Th><Th>Flag</Th></tr></thead>
          <tbody>
            {rows.map(({ x, p }) => (
              <tr key={x.id}>
                <Td><Link prefetch={false} href={`/patients/${p.id}`} className="underline">{p.name}</Link> <span className="text-xs text-slate-500">{p.uhid}</span></Td>
                <Td>{ageSex(p)}</Td>
                <Td>{x.tScore ?? "—"} {tScoreCategory(x.tScore) && <span className="text-xs text-slate-500">({tScoreCategory(x.tScore)})</span>}</Td>
                <Td>{x.uricAcid ?? "—"} {uricHigh(x.uricAcid, p.gender) && <Badge color="amber">High</Badge>}</Td>
                <Td>{x.bp}</Td>
                <Td>{x.referred ? <Badge color="amber">Refer to OPD</Badge> : <Badge>OK</Badge>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
