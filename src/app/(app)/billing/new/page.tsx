import { asc, eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { DISCOUNT_LIMIT } from "@/lib/permissions";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { InvoiceForm } from "@/components/invoice-form";

export const metadata = { title: "New invoice" };

export default async function NewInvoicePage(props: PageProps<"/billing/new">) {
  const user = await requirePage("billing.create");
  const sp = await props.searchParams;
  const db = await getDb();
  const services = await db.select().from(s.services).where(eq(s.services.active, true)).orderBy(asc(s.services.category), asc(s.services.name));
  const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
  const appt = isUuid(sp.appointment) ? await db.query.appointments.findFirst({ where: eq(s.appointments.id, sp.appointment) }) : undefined;
  const patientId = appt?.patientId ?? (isUuid(sp.patient) ? sp.patient : undefined);
  const p = patientId ? await db.query.patients.findFirst({ where: eq(s.patients.id, patientId) }) : undefined;
  const doctor = appt?.doctorId ? await db.query.users.findFirst({ where: eq(s.users.id, appt.doctorId) }) : undefined;
  // Quick bill from queue: consult fee by visit type (+ eye consult for Eye Care doctors).
  const pick = (code: string) => services.find((x) => x.code === code);
  const fee = appt ? (doctor?.department === "Eye Care" ? pick("EYE-CONS") : appt.visitType === "new" ? pick("CONS-NEW") : appt.visitType === "review" ? pick("CONS-REV") : pick("CONS-FU")) : undefined;
  return (
    <div className="max-w-3xl">
      <PageHeader title="New invoice" subtitle={appt ? `From today's visit${doctor ? ` with ${doctor.name}` : ""}` : "Select patient and services"} />
      <Card>
        <CardBody>
          <InvoiceForm
            services={services.map((x) => ({ id: x.id, name: x.name, price: x.price, gstRate: x.gstRate, category: x.category }))}
            initialLines={fee ? [{ serviceId: fee.id, qty: 1 }] : []}
            patient={p ? { id: p.id, label: `${p.name} · ${p.uhid}` } : null}
            appointmentId={appt?.id}
            doctorId={appt?.doctorId ?? undefined}
            canOverridePrice={user.role === "admin" || user.role === "billing"}
            maxDiscountPct={DISCOUNT_LIMIT[user.role]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
