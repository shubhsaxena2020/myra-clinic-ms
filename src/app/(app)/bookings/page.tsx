import Link from "next/link";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getAllSettings } from "@/lib/settings";
import { fmtDate, fmtDateTime, todayIST } from "@/lib/time";
import { fillTemplate, waLink } from "@/lib/format";
import { listDoctors } from "@/server/queries";
import { acceptBookingAction, declineBookingAction } from "@/actions/bookings";
import { Badge, Card, CardBody, CardHeader, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";

export const metadata = { title: "Website booking requests" };

export default async function BookingsPage() {
  await requirePage("appointments.manage");
  const db = await getDb();
  const st = await getAllSettings(db);
  const doctors = await listDoctors(db);
  const pending = await db.select().from(s.bookingRequests).where(eq(s.bookingRequests.status, "pending")).orderBy(s.bookingRequests.createdAt);
  const handled = await db.select().from(s.bookingRequests).where(ne(s.bookingRequests.status, "pending")).orderBy(desc(s.bookingRequests.handledAt)).limit(20);
  const phones = [...new Set(pending.map((p) => p.phone))];
  const matches = phones.length ? await db.select().from(s.patients).where(and(inArray(s.patients.phone, phones), isNull(s.patients.deletedAt))) : [];
  const today = todayIST();
  return (
    <div className="space-y-4">
      <PageHeader title="Website booking requests" subtitle={`${pending.length} pending · public form: /book (embeddable on the clinic website)`} />
      {pending.length === 0 && <Card><EmptyState title="No pending requests" hint="Requests from the website form appear here for confirmation." /></Card>}
      {pending.map((r) => {
        const fam = matches.filter((m) => m.phone === r.phone);
        const msg = fillTemplate("Namaste {name}, thank you for contacting {clinic}. We have received your appointment request. Please call {phone} if you need to change it.", { name: r.name, clinic: st.clinic.name, phone: st.clinic.phone });
        return (
          <Card key={r.id} data-testid="booking-request">
            <CardHeader
              title={<span>{r.name} <span className="font-normal text-slate-500">· {r.phone}</span></span>}
              subtitle={`Received ${fmtDateTime(r.createdAt)} · prefers ${r.preferredDate ? fmtDate(r.preferredDate) : "any day"} ${r.preferredSession || ""}${r.reason ? ` · "${r.reason}"` : ""}`}
              action={<a className="inline-flex h-8 items-center rounded-md border border-emerald-300 px-2 text-xs text-emerald-700" target="_blank" rel="noopener noreferrer" href={waLink(r.phone, msg)}>WhatsApp</a>}
            />
            <CardBody className="space-y-3">
              <ActionForm action={acceptBookingAction} className="grid gap-2 md:grid-cols-6">
                <input type="hidden" name="id" value={r.id} />
                <Field label="Patient" className="md:col-span-2">
                  <Select name="patientId" defaultValue={fam.find((f) => f.name.toLowerCase() === r.name.toLowerCase())?.id ?? ""}>
                    <option value="">New patient: {r.name}</option>
                    {fam.map((f) => (
                      <option key={f.id} value={f.id}>Existing: {f.name} ({f.uhid})</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Sex (new)">
                  <Select name="gender" defaultValue=""><option value="">—</option><option value="M">Male</option><option value="F">Female</option><option value="O">Other</option></Select>
                </Field>
                <Field label="Age (new)"><Input name="ageYears" inputMode="numeric" maxLength={3} /></Field>
                <Field label="Doctor">
                  <Select name="doctorId">{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
                </Field>
                <Field label="Date"><Input name="date" type="date" min={today} defaultValue={r.preferredDate && r.preferredDate >= today ? r.preferredDate : today} required /></Field>
                <Field label="Time (blank = token)"><Input name="time" type="time" /></Field>
                <Field label="Session">
                  <Select name="session" defaultValue={r.preferredSession}>{st.hours.sessions.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}</Select>
                </Field>
                <div className="flex items-end md:col-span-4"><SubmitButton data-testid="accept-booking">Accept &amp; book</SubmitButton></div>
              </ActionForm>
              <ActionForm action={declineBookingAction} className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={r.id} />
                <Input name="reason" placeholder="Decline reason (spam, duplicate, unreachable…)" className="max-w-sm" maxLength={200} aria-label="Decline reason" />
                <SubmitButton variant="ghost">Decline</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        );
      })}
      <Card>
        <CardHeader title="Recently handled" />
        <ul className="divide-y divide-slate-100 text-sm">
          {handled.map((r) => (
            <li key={r.id} className="px-4 py-2">
              <Badge color={r.status === "accepted" ? "green" : "slate"}>{r.status}</Badge> {r.name} · {fmtDateTime(r.handledAt)}
              {r.patientId && <> · <Link prefetch={false} href={`/patients/${r.patientId}`} className="underline">patient</Link></>}
              {r.declineReason && <span className="text-xs text-slate-500"> · {r.declineReason}</span>}
            </li>
          ))}
          {handled.length === 0 && <li className="px-4 py-2 text-slate-500">None yet.</li>}
        </ul>
      </Card>
    </div>
  );
}
