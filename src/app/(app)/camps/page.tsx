import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { fmtDate, todayIST } from "@/lib/time";
import { createCampAction } from "@/actions/round2";
import { Card, CardBody, CardHeader, EmptyState, Field, Input, PageHeader, Table, Td, Th } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";

export const metadata = { title: "Health camps" };

export default async function CampsPage() {
  await requirePage("patients.edit");
  const db = await getDb();
  const rows = await db
    .select({ c: s.camps, n: sql<number>`count(${s.campScreenings.id})::int`, referred: sql<number>`coalesce(sum(case when ${s.campScreenings.referred} then 1 else 0 end),0)::int` })
    .from(s.camps)
    .leftJoin(s.campScreenings, eq(s.campScreenings.campId, s.camps.id))
    .groupBy(s.camps.id)
    .orderBy(desc(s.camps.date));
  return (
    <div className="space-y-4">
      <PageHeader title="Bone-health camps" subtitle="Bulk quick registration, BMD/uric-acid screening sheet and OPD conversion tracking" />
      <Card>
        <CardHeader title="New camp" />
        <CardBody>
          <ActionForm action={createCampAction} className="grid gap-2 md:grid-cols-4">
            <Field label="Camp name"><Input name="name" required maxLength={100} placeholder="Bone health camp, Kalyanpur" /></Field>
            <Field label="Date"><Input name="date" type="date" defaultValue={todayIST()} required /></Field>
            <Field label="Location"><Input name="location" maxLength={200} /></Field>
            <div className="flex items-end"><SubmitButton data-testid="create-camp">Create camp</SubmitButton></div>
          </ActionForm>
        </CardBody>
      </Card>
      <Card>
        {rows.length === 0 ? (
          <EmptyState title="No camps yet" />
        ) : (
          <Table>
            <thead><tr><Th>Camp</Th><Th>Date</Th><Th>Location</Th><Th className="text-right">Screened</Th><Th className="text-right">Referred to OPD</Th></tr></thead>
            <tbody>
              {rows.map(({ c, n, referred }) => (
                <tr key={c.id}>
                  <Td><Link prefetch={false} href={`/camps/${c.id}`} className="font-medium underline">{c.name}</Link></Td>
                  <Td>{fmtDate(c.date)}</Td>
                  <Td>{c.location}</Td>
                  <Td className="text-right">{n}</Td>
                  <Td className="text-right">{referred}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
