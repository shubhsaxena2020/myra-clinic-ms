import Link from "next/link";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { getAllSettings } from "@/lib/settings";
import { addDays, todayIST, weekday } from "@/lib/time";
import { fillTemplate, waLink } from "@/lib/format";
import { listDoctors, ageSex } from "@/server/queries";
import { noShowRisk } from "@/lib/clinical/no-show";
import { bookAction, transitionAction } from "@/actions/queue";
import { Card, CardBody, CardHeader, Field, Input, PageHeader, Select } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";
import { PatientPicker } from "@/components/patient-picker";
import { ApptControls, ApptList, type ApptRow } from "@/components/appointments-client";

export const metadata = { title: "Appointments" };

const longDate = (d: string) => new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
const shortDate = (d: string) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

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
  const today = todayIST();
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const view = sp.view === "week" ? "week" : "day";
  const doctorId = isUuid(sp.doctor) ? sp.doctor : undefined;
  const manage = can(user.role, "appointments.manage");
  // Week starts on Monday.
  const weekStart = addDays(date, -((weekday(date) + 6) % 7));
  const weekEnd = addDays(weekStart, 6);
  const docFilter = doctorId ? eq(s.appointments.doctorId, doctorId) : sql`true`;

  const [doctors, st, prePatient, dayRows, weekAgg] = await Promise.all([
    listDoctors(db),
    getAllSettings(db),
    isUuid(sp.patient) ? db.query.patients.findFirst({ where: eq(s.patients.id, sp.patient) }) : Promise.resolve(undefined),
    view === "day"
      ? db
          .select({ a: s.appointments, p: s.patients, doctor: s.users.name })
          .from(s.appointments)
          .innerJoin(s.patients, eq(s.patients.id, s.appointments.patientId))
          .leftJoin(s.users, eq(s.users.id, s.appointments.doctorId))
          .where(and(eq(s.appointments.date, date), docFilter))
          .orderBy(asc(s.appointments.time), asc(s.appointments.tokenNo), asc(s.appointments.createdAt))
      : Promise.resolve([]),
    view === "week"
      ? db
          .select({ date: s.appointments.date, status: s.appointments.status, session: s.appointments.session, n: sql<number>`count(*)::int` })
          .from(s.appointments)
          .where(and(gte(s.appointments.date, weekStart), lte(s.appointments.date, weekEnd), docFilter))
          .groupBy(s.appointments.date, s.appointments.status, s.appointments.session)
      : Promise.resolve([]),
  ]);

  // Transparent no-show heuristic inputs, only for patients booked (not yet arrived) on this day.
  const bookedIds = [...new Set(dayRows.filter((r) => r.a.status === "scheduled").map((r) => r.p.id))];
  const hist = bookedIds.length
    ? await db
        .select({ patientId: s.appointments.patientId, total: sql<number>`count(*)::int`, noShows: sql<number>`sum(case when ${s.appointments.status} = 'no_show' then 1 else 0 end)::int` })
        .from(s.appointments)
        .where(and(inArray(s.appointments.patientId, bookedIds), sql`${s.appointments.date} < ${today}`))
        .groupBy(s.appointments.patientId)
    : [];
  const histMap = new Map(hist.map((h) => [h.patientId, h]));
  const rows: ApptRow[] = dayRows.map(({ a, p, doctor }) => {
    const h = histMap.get(p.id);
    const risk =
      a.status === "scheduled" && date >= today
        ? noShowRisk({ pastAppointments: h?.total ?? 0, pastNoShows: h?.noShows ?? 0, leadDays: Math.max(0, Math.round((new Date(date + "T00:00:00Z").getTime() - a.createdAt.getTime()) / 86_400_000)), visitType: a.visitType, source: a.source, hasWhatsapp: Boolean(p.whatsapp) })
        : null;
    return {
      id: a.id,
      time: a.time,
      token: a.tokenNo,
      status: a.status,
      patientId: p.id,
      patientName: p.name,
      uhid: p.uhid,
      ageSex: ageSex(p),
      doctor: doctor ?? "",
      visitType: a.visitType,
      session: a.session,
      risk,
      waLink: waLink(p.whatsapp || p.phone, fillTemplate(st.whatsapp.reminder.text, { name: p.name, doctor: doctor ?? "", clinic: st.clinic.name, date: longDate(a.date), time: a.time ?? "", token: a.tokenNo ?? "on arrival", phone: st.clinic.phone })),
    };
  });
  const slotList = slots(st.hours.sessions, st.hours.slotMinutes);
  const leaveFor = (d: string) => st.leaves.find((l) => l.date === d && (l.doctorId === "all" || l.doctorId === doctorId));
  const closed = (d: string) => !st.hours.days.includes(weekday(d)) || leaveFor(d)?.doctorId === "all";
  const label = view === "day" ? longDate(date) : `${shortDate(weekStart)} – ${shortDate(weekEnd)} ${weekEnd.slice(0, 4)}`;
  const qs = (extra: Record<string, string>) => new URLSearchParams({ ...(doctorId ? { doctor: doctorId } : {}), ...extra }).toString();

  return (
    <div>
      <PageHeader title="Appointments" subtitle={view === "day" ? `${rows.length} appointments${closed(date) ? " · clinic closed" : leaveFor(date) ? " · doctor on leave" : ""}` : "Week overview: open a day to manage bookings"} />
      <ApptControls date={date} today={today} view={view} label={label} doctors={doctors.map((d) => ({ id: d.id, name: d.name }))} doctorId={doctorId} />
      <div className={`grid gap-5 ${manage && view === "day" ? "xl:grid-cols-[minmax(0,1fr)_320px]" : ""}`}>
        {view === "day" ? (
          <ApptList rows={rows} canManage={manage} isToday={date === today} transitionAction={transitionAction} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7" data-testid="week-grid">
            {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => {
              const list = weekAgg.filter((r) => r.date === d);
              const total = list.reduce((a, b) => a + b.n, 0);
              const by = (k: string) => list.filter((r) => r.status === k).reduce((a, b) => a + b.n, 0);
              const sessions = [...new Set(list.map((r) => r.session || "Token"))];
              return (
                <Link
                  key={d}
                  prefetch={false}
                  href={`/appointments?${qs({ view: "day", date: d })}`}
                  className={`flex h-44 flex-col rounded-lg border bg-white p-3 shadow-sm transition-shadow hover:shadow-md ${d === today ? "border-brand ring-1 ring-brand/30" : "border-slate-200"}`}
                >
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{shortDate(d)}</span>
                  {closed(d) ? (
                    <span className="mt-auto text-sm text-slate-500">{leaveFor(d)?.reason || "Closed"}</span>
                  ) : (
                    <>
                      <span className="mt-1 text-3xl font-semibold tabular text-slate-900">{total}</span>
                      <span className="text-xs text-slate-500">appointments{leaveFor(d) ? " · doctor on leave" : ""}</span>
                      <span className="mt-auto space-y-1 text-xs text-slate-600">
                        <span className="flex h-1.5 overflow-hidden rounded bg-slate-100" aria-hidden>
                          <span className="bg-emerald-500" style={{ width: `${total ? (by("done") / total) * 100 : 0}%` }} />
                          <span className="bg-amber-400" style={{ width: `${total ? ((by("checked_in") + by("in_consult")) / total) * 100 : 0}%` }} />
                          <span className="bg-slate-300" style={{ width: `${total ? (by("scheduled") / total) * 100 : 0}%` }} />
                          <span className="bg-red-400" style={{ width: `${total ? ((by("no_show") + by("cancelled")) / total) * 100 : 0}%` }} />
                        </span>
                        <span className="block truncate tabular">
                          {by("scheduled")} booked · {by("done")} done · {by("no_show")} no-show
                        </span>
                        <span className="block truncate text-slate-500">{sessions.join(" · ") || "—"}</span>
                      </span>
                    </>
                  )}
                </Link>
              );
            })}
          </div>
        )}
        {manage && view === "day" && (
          <Card className="xl:sticky xl:top-20 xl:self-start">
            <CardHeader title="Book appointment" subtitle="Pick a slot, or leave time empty for a session token" />
            <CardBody>
              <ActionForm action={bookAction} className="space-y-3" resetOnSuccess>
                <Field label="Patient">
                  <PatientPicker initial={prePatient ? { id: prePatient.id, label: `${prePatient.name} · ${prePatient.uhid}` } : null} />
                </Field>
                <p className="text-xs">
                  <Link prefetch={false} href="/patients/new?next=book" className="font-medium text-brand underline">
                    Register a new patient
                  </Link>
                </p>
                <Field label="Doctor">
                  <Select name="doctorId" defaultValue={doctorId ?? doctors[0]?.id}>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Date">
                    <Input type="date" name="date" defaultValue={date < today ? today : date} min={today} required key={date} />
                  </Field>
                  <Field label="Time">
                    <Select name="time" defaultValue="">
                      <option value="">Session token</option>
                      {slotList.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Session">
                    <Select name="session">
                      {st.hours.sessions.map((ss) => (
                        <option key={ss.name} value={ss.name}>
                          {ss.name} ({ss.start}-{ss.end})
                        </option>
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
                <SubmitButton className="w-full" data-testid="book-submit">
                  Book
                </SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
