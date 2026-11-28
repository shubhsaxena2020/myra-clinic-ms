import Link from "next/link";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { addDays, fmtDate, todayIST, weekday } from "@/lib/time";
import { fillTemplate, waLink } from "@/lib/format";
import { listDoctors } from "@/server/queries";
import { noShowRisk } from "@/lib/clinical/no-show";
import { bookAction, transitionAction } from "@/actions/queue";
import { Badge, Card, CardBody, CardHeader, Field, Input, LinkButton, PageHeader, Select, StatusBadge } from "@/components/ui";
import { ActionForm, InlineAction, SubmitButton } from "@/components/form";
import { PatientPicker } from "@/components/patient-picker";

export const metadata = { title: "Appointments" };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function slots(sessions: { start: string; end: string }[], step: number) {
  const out: string[] = [];
  for (const ss of sessions) {
    const [sh, sm] = ss.start.split(":").map(Number);
    const [eh, em] = ss.end.split(":").map(Number);
    for (let m = sh * 60 + sm; m < eh * 60 + em; m += step) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  }
  return out;
}

export default async function AppointmentsPage(props: PageProps<"/appointments">) {
  const user = await requirePage("appointments.view");
  const sp = await props.searchParams;
  const db = await getDb();
  const doctors = await listDoctors(db);
  const hours = await getSetting(db, "hours");
  const clinic = await getSetting(db, "clinic");
  const wa = await getSetting(db, "whatsapp");
  const leaves = await getSetting(db, "leaves");
  const today = todayIST();
  const start = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const doctorId = typeof sp.doctor === "string" && doctors.some((d) => d.id === sp.doctor) ? sp.doctor : undefined;
  const end = addDays(start, 6);
  const prePatient = typeof sp.patient === "string" && /^[0-9a-f-]{36}$/i.test(sp.patient) ? await db.query.patients.findFirst({ where: eq(s.patients.id, sp.patient) }) : null;

  const rows = await db
    .select({ a: s.appointments, p: s.patients, doctor: s.users.name })
    .from(s.appointments)
    .innerJoin(s.patients, eq(s.patients.id, s.appointments.patientId))
    .leftJoin(s.users, eq(s.users.id, s.appointments.doctorId))
    .where(and(gte(s.appointments.date, start), lte(s.appointments.date, end), doctorId ? eq(s.appointments.doctorId, doctorId) : sql`true`))
    .orderBy(asc(s.appointments.date), asc(s.appointments.time), asc(s.appointments.tokenNo));

  // No-show history per patient (transparent heuristic inputs).
  const hist = await db
    .select({ patientId: s.appointments.patientId, total: sql<number>`count(*)::int`, noShows: sql<number>`sum(case when ${s.appointments.status} = 'no_show' then 1 else 0 end)::int` })
    .from(s.appointments)
    .where(sql`${s.appointments.date} < ${today}`)
    .groupBy(s.appointments.patientId);
  const histMap = new Map(hist.map((h) => [h.patientId, h]));

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const slotList = slots(hours.sessions, hours.slotMinutes);
  const manage = can(user.role, "appointments.manage");
  const q = (extra: Record<string, string>) => {
    const u = new URLSearchParams({ ...(doctorId ? { doctor: doctorId } : {}), date: start, ...extra });
    return `/appointments?${u}`;
  };

  return (
    <div>
      <PageHeader
        title="Appointments"
        subtitle={`${fmtDate(start)} – ${fmtDate(end)} · ${rows.length} appointments`}
        actions={
          <>
            <LinkButton variant="secondary" href={q({ date: addDays(start, -7) })}>← Prev week</LinkButton>
            <LinkButton variant="secondary" href={q({ date: today })}>Today</LinkButton>
            <LinkButton variant="secondary" href={q({ date: addDays(start, 7) })}>Next week →</LinkButton>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <Link prefetch={false} href={`/appointments?date=${start}`} className={`rounded-full px-3 py-1 ${!doctorId ? "bg-brand text-white" : "border border-slate-300 bg-white"}`}>All doctors</Link>
        {doctors.map((d) => (
          <Link prefetch={false} key={d.id} href={`/appointments?date=${start}&doctor=${d.id}`} className={`rounded-full px-3 py-1 ${doctorId === d.id ? "bg-brand text-white" : "border border-slate-300 bg-white"}`}>
            {d.name}
          </Link>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-4">
        {manage && (
          <Card className="xl:col-span-1 xl:sticky xl:top-20 xl:self-start">
            <CardHeader title="Book appointment" subtitle="Slot booking, or leave time empty for a session token" />
            <CardBody>
              <ActionForm action={bookAction} className="space-y-3" resetOnSuccess>
                <Field label="Patient">
                  <PatientPicker initial={prePatient ? { id: prePatient.id, label: `${prePatient.name} · ${prePatient.uhid}` } : null} />
                </Field>
                <p className="text-xs"><Link prefetch={false} href="/patients/new?next=book" className="text-teal-700 underline">Register a new patient</Link></p>
                <Field label="Doctor">
                  <Select name="doctorId" defaultValue={doctorId ?? doctors[0]?.id}>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Date">
                    <Input type="date" name="date" defaultValue={start < today ? today : start} min={today} required />
                  </Field>
                  <Field label="Time">
                    <Select name="time" defaultValue="">
                      <option value="">Session token</option>
                      {slotList.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Session">
                    <Select name="session">
                      {hours.sessions.map((ss) => (
                        <option key={ss.name} value={ss.name}>{ss.name} ({ss.start}-{ss.end})</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Visit">
                    <Select name="visitType" defaultValue="follow_up">
                      <option value="new">New</option>
                      <option value="follow_up">Follow-up</option>
                      <option value="review">Review</option>
                      <option value="procedure">Procedure</option>
                      <option value="physio">Physio</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Source">
                  <Select name="source" defaultValue="phone">
                    <option value="phone">Phone</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="booked">At desk</option>
                    <option value="website">Website</option>
                  </Select>
                </Field>
                <Field label="Reason">
                  <Input name="reason" maxLength={300} />
                </Field>
                <SubmitButton className="w-full" data-testid="book-submit">Book</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        )}
        <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${manage ? "xl:col-span-3" : "xl:col-span-4"}`}>
          {days.map((d) => {
            const list = rows.filter((r) => r.a.date === d);
            const leave = leaves.find((l) => l.date === d && (l.doctorId === "all" || l.doctorId === doctorId));
            const closed = !hours.days.includes(weekday(d)) || leave?.doctorId === "all";
            return (
              <Card key={d} className={d === today ? "ring-2 ring-brand/40" : ""}>
                <CardHeader title={`${DAYS[weekday(d)]} ${fmtDate(d)}`} action={closed ? <Badge>{leave?.reason || "Closed"}</Badge> : leave ? <Badge color="amber">On leave</Badge> : <Badge color="teal">{list.length}</Badge>} />
                <ul className="divide-y divide-slate-100">
                  {list.length === 0 && <li className="px-4 py-3 text-xs text-slate-400">No appointments</li>}
                  {list.map(({ a, p, doctor }) => {
                    const h = histMap.get(p.id);
                    const risk = a.status === "scheduled" && d >= today ? noShowRisk({ pastAppointments: h?.total ?? 0, pastNoShows: h?.noShows ?? 0, leadDays: Math.max(0, Math.round((new Date(d).getTime() - a.createdAt.getTime()) / 86_400_000)), visitType: a.visitType, source: a.source, hasWhatsapp: Boolean(p.whatsapp) }) : null;
                    const msg = fillTemplate(wa.reminder.text, { name: p.name, doctor: doctor ?? "", clinic: clinic.name, date: fmtDate(a.date), time: a.time ?? "(token)", token: a.tokenNo ?? "on arrival", phone: clinic.phone });
                    return (
                      <li key={a.id} className="px-4 py-2 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              <span className="mr-1 font-mono text-xs text-slate-500">{a.time ?? (a.tokenNo ? `#${a.tokenNo}` : "token")}</span>
                              <Link prefetch={false} href={`/patients/${p.id}`} className="hover:underline">{p.name}</Link>
                            </p>
                            <p className="truncate text-xs text-slate-500">{doctor} · {a.visitType.replace("_", " ")}</p>
                          </div>
                          <StatusBadge status={a.status} />
                        </div>
                        {risk && (
                          <p className="mt-1 text-xs" title={risk.factors.join("\n")}>
                            <Badge color={risk.level === "high" ? "red" : risk.level === "medium" ? "amber" : "slate"}>No-show risk {risk.score}%</Badge>
                            <span className="ml-1 text-slate-400">{risk.factors.slice(1, 3).join("; ")}</span>
                          </p>
                        )}
                        {manage && a.status === "scheduled" && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {d === today && <InlineAction action={transitionAction} fields={{ id: a.id, to: "checked_in" }} label="Check in" variant="primary" />}
                            <a className="inline-flex h-8 items-center rounded-md border border-emerald-300 px-2 text-xs text-emerald-700" target="_blank" rel="noopener noreferrer" href={waLink(p.whatsapp || p.phone, msg)}>Remind</a>
                            <InlineAction action={transitionAction} fields={{ id: a.id, to: "cancelled", reason: "Cancelled by patient" }} label="Cancel" variant="ghost" confirm="Cancel this appointment?" />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}
        </div>
      </div>
      <p className="mt-4 text-xs text-slate-400">No-show risk is a transparent heuristic for prioritising reminders only. It must never be used to refuse or delay care.</p>
    </div>
  );
}
