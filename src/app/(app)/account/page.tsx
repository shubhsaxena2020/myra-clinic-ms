import { redirect } from "next/navigation";
import { and, desc, eq, isNull } from "drizzle-orm";
import QRCode from "qrcode";
import { getUser, mustEnrol2fa } from "@/lib/auth";
import { getDb } from "@/db";
import { userSessions, users } from "@/db/schema";
import { otpauthUri } from "@/lib/totp";
import { openSecret } from "@/lib/secret-box";
import { fmtDateTime } from "@/lib/time";
import { revokeSessionsAction } from "@/actions/session";
import { confirmTotpAction, disableTotpAction, startTotpAction } from "@/actions/account";
import { Alert, Badge, Card, CardBody, CardHeader, Field, Input, PageHeader } from "@/components/ui";
import { ActionForm, InlineAction, SubmitButton } from "@/components/form";

export const metadata = { title: "My account & security" };

export default async function AccountPage() {
  const u = await getUser();
  if (!u) redirect("/login");
  const db = await getDb();
  const row = await db.query.users.findFirst({ where: eq(users.id, u.id) });
  const sessions = await db
    .select()
    .from(userSessions)
    .where(and(eq(userSessions.userId, u.id), isNull(userSessions.revokedAt)))
    .orderBy(desc(userSessions.lastSeenAt))
    .limit(20);
  const enrol = await mustEnrol2fa(u);
  const pending = row?.totpSecret && !row.totpEnabled ? openSecret(row.totpSecret) : null;
  const qr = pending ? await QRCode.toDataURL(otpauthUri(pending, u.email), { margin: 1, width: 180 }) : null;
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="My account & security" subtitle={u.email} />
      {enrol && <Alert tone="warn">Clinic policy: admins must turn on two-step verification before continuing.</Alert>}
      <Card>
        <CardHeader
          title="Two-step verification (authenticator app)"
          action={u.totpEnabled ? <Badge color="green">On</Badge> : <Badge>Off</Badge>}
          subtitle="Free: Google Authenticator, Microsoft Authenticator or any TOTP app. No SMS needed."
        />
        <CardBody className="space-y-3">
          {!u.totpEnabled && !pending && <InlineAction action={startTotpAction} fields={{}} label="Set up two-step verification" variant="primary" size="md" />}
          {pending && qr && (
            <div className="flex flex-wrap items-start gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded border" />
              <div className="space-y-2 text-sm">
                <p>1. Scan the QR code in your authenticator app, or enter this key:</p>
                <p className="break-all font-mono text-xs" data-testid="totp-secret">
                  {pending}
                </p>
                <p>2. Enter the 6-digit code it shows:</p>
                <ActionForm action={confirmTotpAction} className="flex gap-2">
                  <Input name="code" inputMode="numeric" maxLength={6} className="w-32" aria-label="Code" />
                  <SubmitButton>Turn on</SubmitButton>
                </ActionForm>
              </div>
            </div>
          )}
          {u.totpEnabled && (
            <ActionForm action={disableTotpAction} className="flex flex-wrap items-end gap-2">
              <Field label="Current code to turn off">
                <Input name="code" inputMode="numeric" maxLength={6} className="w-32" />
              </Field>
              <SubmitButton variant="secondary">Turn off</SubmitButton>
            </ActionForm>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Signed-in devices" subtitle="Sessions expire after 12 hours" />
        <ul className="divide-y divide-slate-100 text-sm">
          {sessions.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
              <span className="min-w-0">
                <span className="block truncate">{x.userAgent.replace(/\(.*?\)/g, "").slice(0, 80) || "Unknown device"}</span>
                <span className="text-xs text-slate-500">
                  {x.ip} · signed in {fmtDateTime(x.createdAt)} · active {fmtDateTime(x.lastSeenAt)}
                </span>
              </span>
              {x.id === u.sessionId ? <Badge color="teal">This device</Badge> : <InlineAction action={revokeSessionsAction} fields={{ scope: x.id }} label="Sign out" variant="ghost" />}
            </li>
          ))}
        </ul>
        <CardBody className="flex flex-wrap gap-2">
          <InlineAction action={revokeSessionsAction} fields={{ scope: "others" }} label="Sign out all other devices" size="md" />
          <InlineAction action={revokeSessionsAction} fields={{ scope: "all" }} label="Sign out everywhere" variant="danger" size="md" confirm="Sign out of every device, including this one?" />
        </CardBody>
      </Card>
    </div>
  );
}
