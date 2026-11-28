import { requirePage } from "@/lib/auth";
import { createPatientAction } from "@/actions/patients";
import { PatientForm } from "@/components/patient-form";
import { Card, CardBody, PageHeader } from "@/components/ui";

export const metadata = { title: "New patient" };

export default async function NewPatientPage(props: PageProps<"/patients/new">) {
  await requirePage("patients.edit");
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" && ["walkin", "book"].includes(sp.next) ? sp.next : undefined;
  return (
    <div className="max-w-4xl">
      <PageHeader title="Register patient" subtitle="Only name, mobile, sex and age are required. UHID is generated automatically." />
      <Card>
        <CardBody>
          <PatientForm action={createPatientAction} next={next} mode="create" />
        </CardBody>
      </Card>
    </div>
  );
}
