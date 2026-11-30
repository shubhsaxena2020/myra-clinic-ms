import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import { timed } from "@/lib/perf";
import { can } from "@/lib/permissions";
import { fmtINR } from "@/lib/format";
import { fmtDate } from "@/lib/time";
import { clinicStats, defaultRange } from "@/server/stats";
import { Card, CardBody, CardHeader, LinkButton, PageHeader, Stat, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Reports" };

function Bars({ data, fmt, label }: { data: { k: string; v: number }[]; fmt: (n: number) => string; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.v));
  return (
    <div className="flex h-40 items-end gap-[2px] overflow-x-auto" role="img" aria-label={label}>
      {data.map((d) => (
        <div key={d.k} className="group relative flex min-w-[6px] flex-1 flex-col items-center justify-end">
          <div className="w-full rounded-t bg-brand/80 group-hover:bg-brand" style={{ height: `${(d.v / max) * 100}%` }} title={`${fmtDate(d.k)}: ${fmt(d.v)}`} />
        </div>
      ))}
    </div>
  );
}

export default async function ReportsPage(props: PageProps<"/reports">) {
  const user = await requirePage("reports.view");
  const sp = await props.searchParams;
  const days = [7, 30, 90, 365].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const range = defaultRange(days);
  const db = await getDb();
  const st = await timed("reports.clinicStats", clinicStats(db, range.from, range.to));
  const money = can(user.role, "billing.view");
  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports & analytics"
        subtitle={`${fmtDate(range.from)} – ${fmtDate(range.to)}`}
        actions={
          <>
            {[7, 30, 90, 365].map((d) => (
              <LinkButton key={d} href={`/reports?days=${d}`} variant={d === days ? "primary" : "secondary"} size="sm">{d === 365 ? "1 year" : `${d} days`}</LinkButton>
            ))}
            <LinkButton href={`/api/reports/csv?days=${days}`} variant="secondary" size="sm">Export CSV</LinkButton>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Appointments" value={st.appointments.total} />
        <Stat label="Patients seen" value={st.appointments.byStatus.done ?? 0} tone="green" />
        <Stat label="No-show rate" value={`${st.appointments.noShowRatePct}%`} tone={st.appointments.noShowRatePct > 10 ? "red" : "slate"} />
        <Stat label="Avg wait" value={st.avgWaitMinutes === null ? "—" : `${st.avgWaitMinutes} min`} />
        {money && <Stat label="Net collection" value={fmtINR(st.revenue.net)} tone="teal" sub={`Refunds ${fmtINR(st.revenue.refunds)} · discounts ${fmtINR(st.discounts.total)}`} />}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Daily footfall (patients seen)" />
          <CardBody><Bars data={st.dailyFootfall.map((d) => ({ k: d.date, v: d.seen }))} fmt={(n) => `${n} patients`} label="Daily footfall chart" /></CardBody>
        </Card>
        {money && (
          <Card>
            <CardHeader title="Daily collection" subtitle={st.revenue.byMode.map((m) => `${m.mode.toUpperCase()} ${fmtINR(m.total)}`).join(" · ")} />
            <CardBody><Bars data={st.revenue.daily.map((d) => ({ k: d.date, v: d.total }))} fmt={fmtINR} label="Daily revenue chart" /></CardBody>
          </Card>
        )}
        <Card>
          <CardHeader title="Top diagnoses (ICD-10)" />
          <Table>
            <thead><tr><Th>Diagnosis</Th><Th className="text-right">Visits</Th></tr></thead>
            <tbody>{st.topDiagnoses.map((d) => <tr key={d.diagnosis}><Td>{d.diagnosis}</Td><Td className="text-right">{d.count}</Td></tr>)}</tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="By doctor" />
          <Table>
            <thead><tr><Th>Doctor</Th><Th className="text-right">Appointments</Th><Th className="text-right">Seen</Th></tr></thead>
            <tbody>{st.byDoctor.map((d) => <tr key={d.doctor}><Td>{d.doctor}</Td><Td className="text-right">{d.appointments}</Td><Td className="text-right">{d.seen}</Td></tr>)}</tbody>
          </Table>
        </Card>
        {money && (
          <Card>
            <CardHeader title="Service-wise revenue" />
            <Table>
              <thead><tr><Th>Service</Th><Th className="text-right">Qty</Th><Th className="text-right">Amount</Th></tr></thead>
              <tbody>{st.topServices.map((x) => <tr key={x.service}><Td>{x.service}</Td><Td className="text-right">{x.count}</Td><Td className="text-right tabular">{fmtINR(x.total)}</Td></tr>)}</tbody>
            </Table>
          </Card>
        )}
        <Card>
          <CardHeader title="Visit mix & referral sources" />
          <CardBody className="grid grid-cols-2 gap-4 text-sm">
            <ul>{Object.entries(st.visitsByType).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k.replace("_", " ")}</span><span>{v}</span></li>)}</ul>
            <ul>{st.referralSources.map((r) => <li key={r.source} className="flex justify-between"><span>{r.source}</span><span>{r.patients}</span></li>)}</ul>
          </CardBody>
        </Card>
      </div>
      {can(user.role, "ai.analytics") && <p className="text-sm">Have a question about these numbers? <Link prefetch={false} href="/ai" className="font-medium text-teal-700 underline">Ask the AI assistant</Link> (uses only these aggregates).</p>}
    </div>
  );
}
