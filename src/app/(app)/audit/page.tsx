import { and, desc, ilike, sql } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { fmtDateTime } from "@/lib/time";
import { Button, Card, Input, PageHeader, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Audit log" };

export default async function AuditPage(props: PageProps<"/audit">) {
  await requirePage("audit.view");
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : "";
  const user = typeof sp.user === "string" ? sp.user.slice(0, 60) : "";
  const db = await getDb();
  const rows = await db
    .select()
    .from(s.auditLog)
    .where(and(q ? ilike(s.auditLog.action, `%${q}%`) : sql`true`, user ? ilike(s.auditLog.userName, `%${user}%`) : sql`true`))
    .orderBy(desc(s.auditLog.id))
    .limit(300);
  const ai = await db.select().from(s.aiInteractions).orderBy(desc(s.aiInteractions.createdAt)).limit(50);
  return (
    <div className="space-y-4">
      <PageHeader title="Audit log" subtitle="Append-only trail of logins, clinical, financial and settings changes, prints and document views. No PHI is stored in details." />
      <form className="flex flex-wrap gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Action (e.g. invoice, rx, auth.login_failed)" className="max-w-xs" aria-label="Filter by action" />
        <Input name="user" defaultValue={user} placeholder="User name" className="max-w-xs" aria-label="Filter by user" />
        <Button type="submit" variant="secondary">Filter</Button>
      </form>
      <Card>
        <Table>
          <thead>
            <tr>
              <Th>When (IST)</Th>
              <Th>User</Th>
              <Th>Action</Th>
              <Th>Entity</Th>
              <Th>Details</Th>
              <Th>IP</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap text-xs">{fmtDateTime(r.at)}</Td>
                <Td className="text-xs">{r.userName || "—"}</Td>
                <Td className="font-mono text-xs">{r.action}</Td>
                <Td className="text-xs">{r.entity} <span className="text-slate-400">{r.entityId.slice(0, 8)}</span></Td>
                <Td className="max-w-xs truncate font-mono text-[11px] text-slate-600">{Object.keys(r.details).length ? JSON.stringify(r.details) : ""}</Td>
                <Td className="text-xs text-slate-500">{r.ip}</Td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <Td colSpan={6} className="text-slate-500">No entries.</Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
      <Card>
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold">AI interactions</h2>
          <p className="text-xs text-slate-500">Model, prompt version, input reference and the human decision for every AI call.</p>
        </div>
        <Table>
          <thead>
            <tr><Th>When</Th><Th>Feature</Th><Th>Model</Th><Th>Decision</Th><Th>Latency</Th><Th>Output (truncated)</Th></tr>
          </thead>
          <tbody>
            {ai.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap text-xs">{fmtDateTime(r.createdAt)}</Td>
                <Td className="text-xs">{r.feature}</Td>
                <Td className="text-xs">{r.model}</Td>
                <Td className="text-xs">{r.decision}</Td>
                <Td className="text-xs">{r.latencyMs ?? "—"} ms</Td>
                <Td className="max-w-sm truncate text-xs">{r.output.slice(0, 160)}</Td>
              </tr>
            ))}
            {ai.length === 0 && (
              <tr>
                <Td colSpan={6} className="text-slate-500">No AI calls yet.</Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
