import Link from "next/link";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getAllSettings } from "@/lib/settings";
import { addDays, fmtDate, todayIST } from "@/lib/time";
import { fillTemplate, fmtINR, waLink } from "@/lib/format";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { MessageDraft } from "@/components/ai-widgets";
import { aiStatus } from "@/server/ai";

export const metadata = { title: "WhatsApp messages" };

export default async function MessagesPage() {
  await requirePage("ai.messages");
  const db = await getDb();
  const [st, aiState] = await Promise.all([getAllSettings(db), aiStatus()]);
  const today = todayIST();
  // Only patients who have not withdrawn reminder consent.
  const withdrawn = await db.select({ pid: s.consentRecords.patientId }).from(s.consentRecords).where(and(eq(s.consentRecords.purpose, "reminders"), eq(s.consentRecords.status, "withdrawn")));
  const blocked = new Set(withdrawn.map((w) => w.pid));
  const upcoming = await db
    .select({ a: s.appointments, p: s.patients, doctor: s.users.name })
    .from(s.appointments)
    .innerJoin(s.patients, eq(s.patients.id, s.appointments.patientId))
    .leftJoin(s.users, eq(s.users.id, s.appointments.doctorId))
    .where(and(eq(s.appointments.status, "scheduled"), gte(s.appointments.date, today), lte(s.appointments.date, addDays(today, 2))))
    .orderBy(asc(s.appointments.date), asc(s.appointments.time));
  const casts = await db.select({ c: s.casts, p: s.patients }).from(s.casts).innerJoin(s.patients, eq(s.patients.id, s.casts.patientId)).where(and(eq(s.casts.status, "on"), lte(s.casts.removalDue, addDays(today, 3))));
  const dues = await db
    .select({ i: s.invoices, p: s.patients })
    .from(s.invoices)
    .innerJoin(s.patients, eq(s.patients.id, s.invoices.patientId))
    .where(sql`${s.invoices.status} IN ('unpaid','partial') and ${s.invoices.total} > 0`)
    .limit(30);
  const Row = ({ name, phone, text, meta }: { name: string; phone: string; text: string; meta: React.ReactNode }) => (
    <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
      <span>{name} <span className="text-xs text-slate-500">{meta}</span></span>
      <a className="inline-flex h-8 items-center rounded-md bg-emerald-600 px-3 text-xs font-medium text-white" href={waLink(phone, text)} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>
    </li>
  );
  return (
    <div className="space-y-4">
      <PageHeader title="WhatsApp reminders" subtitle="Free click-to-chat (wa.me): opens WhatsApp with the message pre-filled; staff press send. Patients who withdrew reminder consent are hidden." />
      <Card>
        <CardHeader title={`Appointment reminders - next 3 days (${upcoming.length})`} />
        {upcoming.length === 0 ? <EmptyState title="No upcoming bookings" /> : (
          <ul className="divide-y divide-slate-100">
            {upcoming.filter((r) => !blocked.has(r.p.id)).map(({ a, p, doctor }) => (
              <Row key={a.id} name={p.name} phone={p.whatsapp || p.phone} meta={`${fmtDate(a.date)} ${a.time ?? "(token)"} · ${doctor}`} text={fillTemplate(st.whatsapp.reminder.text, { name: p.name, doctor: doctor ?? "", clinic: st.clinic.name, date: fmtDate(a.date), time: a.time ?? "", token: a.tokenNo ?? "on arrival", phone: st.clinic.phone })} />
            ))}
          </ul>
        )}
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title={`Plaster removal due (${casts.length})`} />
          {casts.length === 0 ? <EmptyState title="None" /> : (
            <ul className="divide-y divide-slate-100">
              {casts.filter((r) => !blocked.has(r.p.id)).map(({ c, p }) => (
                <Row key={c.id} name={p.name} phone={p.whatsapp || p.phone} meta={<>{c.site} · <Badge color={c.removalDue < today ? "red" : "amber"}>{fmtDate(c.removalDue)}</Badge></>} text={fillTemplate(st.whatsapp.cast.text, { name: p.name, site: c.site, date: fmtDate(c.removalDue), clinic: st.clinic.name })} />
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title={`Payment dues (${dues.length})`} />
          {dues.length === 0 ? <EmptyState title="No dues" /> : (
            <ul className="divide-y divide-slate-100">
              {dues.filter((r) => !blocked.has(r.p.id)).map(({ i, p }) => {
                const due = i.total - (i.paid - i.refunded);
                return <Row key={i.id} name={p.name} phone={p.whatsapp || p.phone} meta={<><Link prefetch={false} className="underline" href={`/billing/${i.id}`}>{i.invoiceNo}</Link> · {fmtINR(due)}</>} text={fillTemplate(st.whatsapp.dues.text, { name: p.name, amount: fmtINR(due), clinic: st.clinic.name, invoice: i.invoiceNo })} />;
              })}
            </ul>
          )}
        </Card>
      </div>
      {st.ai.enabled && st.ai.messages && (
        <Card>
          <CardHeader title="AI: draft a new message template" />
          <CardBody><MessageDraft unavailable={aiState.ok ? undefined : aiState.reason} /></CardBody>
        </Card>
      )}
    </div>
  );
}
