import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import { fmtDate, minutesBetween, todayIST } from "@/lib/time";
import { ageSex, queueFor } from "@/server/queries";
import { startConsultAction, transitionAction } from "@/actions/queue";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { InlineAction } from "@/components/form";
import { AutoRefresh } from "@/components/nav";

export const metadata = { title: "My queue" };

export default async function QueuePage() {
  const user = await requirePage("queue.consult");
  const db = await getDb();
  const rows = await queueFor(db, todayIST(), user.id);
  const now = new Date();
  const current = rows.filter((r) => r.a.status === "in_consult");
  const waiting = rows.filter((r) => r.a.status === "checked_in");
  const booked = rows.filter((r) => r.a.status === "scheduled");
  const done = rows.filter((r) => r.a.status === "done");
  const next = waiting[0];
  return (
    <div className="mx-auto max-w-3xl">
      <AutoRefresh seconds={15} />
      <PageHeader title="My queue" subtitle={`${fmtDate(todayIST())} · ${waiting.length} waiting · ${done.length} seen`} />
      {current.map(({ a, p }) => (
        <Card key={a.id} className="mb-4 border-sky-300">
          <CardHeader title={<span>In consultation: #{a.tokenNo} {p.name}</span>} subtitle={`${p.uhid} · ${ageSex(p)}`} action={<StatusBadge status={a.status} />} />
          <CardBody className="flex flex-wrap gap-2">
            <InlineAction action={startConsultAction} fields={{ id: a.id }} label="Open consultation" variant="primary" size="md" />
            <InlineAction action={transitionAction} fields={{ id: a.id, to: "checked_in" }} label="Send back to waiting" />
          </CardBody>
        </Card>
      ))}
      {next ? (
        <Card className="mb-4 border-teal-300 bg-teal-50/40">
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Next patient</p>
              <p className="text-lg font-semibold">
                <span className="mr-2 rounded bg-slate-900 px-2 py-0.5 text-white tabular">#{next.a.tokenNo}</span>
                {next.p.name}
              </p>
              <p className="text-sm text-slate-600">{next.p.uhid} · {ageSex(next.p)} · {next.a.reason || "No complaint noted"}</p>
              {next.p.allergies && <p className="mt-1 text-sm font-medium text-red-700">Allergy: {next.p.allergies}</p>}
            </div>
            <InlineAction action={startConsultAction} fields={{ id: next.a.id }} label="Call next & start" variant="primary" size="md" />
          </CardBody>
        </Card>
      ) : (
        current.length === 0 && <Alert tone="info">No patients waiting. Reception will check patients in as they arrive.</Alert>
      )}
      <Card className="mb-4">
        <CardHeader title={`Waiting (${waiting.length})`} />
        {waiting.length === 0 ? (
          <EmptyState title="Nobody waiting" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {waiting.map(({ a, p }) => (
              <li key={a.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    <span className="mr-1.5 font-mono text-xs">#{a.tokenNo}</span>
                    <Link prefetch={false} href={`/patients/${p.id}`} className="hover:underline">{p.name}</Link>
                    {a.priority !== "normal" && <Badge className="ml-1" color={a.priority === "emergency" ? "red" : "violet"}>{a.priority.replace("_", " ")}</Badge>}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {ageSex(p)} · waiting {minutesBetween(a.checkedInAt, now)} min {a.vitals?.bp ? `· BP ${a.vitals.bp}` : ""} {a.vitals?.pain ? `· pain ${a.vitals.pain}/10` : ""}
                  </p>
                </div>
                <InlineAction action={startConsultAction} fields={{ id: a.id }} label="Start" variant="secondary" />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader title={`Booked, not arrived (${booked.length})`} />
          <ul className="divide-y divide-slate-100 text-sm">
            {booked.map(({ a, p }) => (
              <li key={a.id} className="px-4 py-2">{a.time ?? "—"} · {p.name}</li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title={`Seen today (${done.length})`} />
          <ul className="divide-y divide-slate-100 text-sm">
            {done.map(({ a, p }) => (
              <li key={a.id} className="px-4 py-2">#{a.tokenNo ?? "—"} · <Link prefetch={false} className="hover:underline" href={`/patients/${p.id}`}>{p.name}</Link></li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
