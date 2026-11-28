import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import { searchPatients } from "@/server/patients";
import { ageSex } from "@/server/queries";
import { can } from "@/lib/permissions";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, Table, Td, Th, Button } from "@/components/ui";
import { fmtDate, istDate } from "@/lib/time";

export const metadata = { title: "Patients" };

export default async function PatientsPage(props: PageProps<"/patients">) {
  const user = await requirePage("patients.view");
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : "";
  const db = await getDb();
  const rows = await searchPatients(db, q, 50);
  return (
    <div>
      <PageHeader
        title="Patients"
        subtitle="Search by name, UHID, mobile or ABHA number"
        actions={can(user.role, "patients.edit") && <LinkButton href="/patients/new">+ New patient</LinkButton>}
      />
      <form className="mb-4 flex gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search…" aria-label="Search patients" className="max-w-md" />
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      <Card>
        {rows.length === 0 ? (
          <EmptyState title={q ? `No patients match "${q}"` : "No patients yet"} hint="Register the patient to create a UHID." action={can(user.role, "patients.edit") ? <LinkButton href="/patients/new" size="sm">Register patient</LinkButton> : undefined} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>UHID</Th>
                <Th>Name</Th>
                <Th>Age/Sex</Th>
                <Th>Mobile</Th>
                <Th className="hidden md:table-cell">Locality</Th>
                <Th className="hidden md:table-cell">Registered</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <Td className="font-mono text-xs">{p.uhid}</Td>
                  <Td>
                    <Link prefetch={false} href={`/patients/${p.id}`} className="font-medium text-slate-900 hover:underline">{p.name}</Link>
                    {p.isDemo && <Badge className="ml-1.5" color="amber">DEMO</Badge>}
                    {p.allergies && <Badge className="ml-1" color="red">Allergy</Badge>}
                  </Td>
                  <Td>{ageSex(p)}</Td>
                  <Td className="tabular">{p.phone}</Td>
                  <Td className="hidden md:table-cell">{p.address}</Td>
                  <Td className="hidden md:table-cell">{fmtDate(istDate(p.createdAt))}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
