import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import { patients } from "@/db/schema";
import { updatePatientAction } from "@/actions/patients";
import { PatientForm } from "@/components/patient-form";
import { Card, CardBody, PageHeader } from "@/components/ui";

export const metadata = { title: "Edit patient" };

export default async function EditPatientPage(props: PageProps<"/patients/[id]/edit">) {
  await requirePage("patients.edit");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const p = await db.query.patients.findFirst({ where: eq(patients.id, id) });
  if (!p || p.deletedAt) notFound();
  return (
    <div className="max-w-4xl">
      <PageHeader title={`Edit ${p.name}`} subtitle={p.uhid} />
      <Card>
        <CardBody>
          <PatientForm action={updatePatientAction} patient={{ ...p, ageYears: p.ageYears ?? "" } as never} mode="edit" />
        </CardBody>
      </Card>
    </div>
  );
}
