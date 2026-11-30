import Link from "next/link";
import { asc } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getAllSettings } from "@/lib/settings";
import { ROLE_LABEL, ROLES, PERMISSIONS, DISCOUNT_LIMIT } from "@/lib/permissions";
import { fmtDate } from "@/lib/time";
import * as A from "@/actions/settings";
import { Alert, Badge, Card, CardBody, CardHeader, Field, Input, PageHeader, Select, Table, Td, Textarea, Th } from "@/components/ui";
import { ActionForm, InlineAction, SubmitButton } from "@/components/form";

export const metadata = { title: "Settings" };

const TABS = [
  ["clinic", "Clinic & branding"],
  ["hours", "OPD sessions"],
  ["services", "Fees & services"],
  ["drugs", "Drug master"],
  ["users", "Staff & roles"],
  ["rx", "Rx & numbering"],
  ["whatsapp", "WhatsApp templates"],
  ["ai", "AI & PROMs"],
  ["privacy", "Privacy (DPDP)"],
  ["security", "Login security"],
  ["branches", "Branches"],
] as const;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function SettingsPage(props: PageProps<"/settings">) {
  await requirePage("settings.manage");
  const sp = await props.searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as string) : "clinic";
  const db = await getDb();
  const st = await getAllSettings(db);
  return (
    <div>
      <PageHeader title="Settings" subtitle="Everything is configurable per clinic. Changes are audit-logged." />
      <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Settings sections">
        {TABS.map(([k, label]) => (
          <Link prefetch={false} key={k} href={`/settings?tab=${k}`} className={`rounded-md px-3 py-1.5 text-sm ${tab === k ? "bg-brand text-white" : "border border-slate-300 bg-white text-slate-700"}`} aria-current={tab === k ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>

      {tab === "clinic" && (
        <Card>
          <CardHeader title="Clinic profile & branding" />
          <CardBody>
            <ActionForm action={A.saveClinicAction} className="grid gap-3 md:grid-cols-3">
              {(
                [
                  ["name", "Clinic name"],
                  ["nameHi", "Name (Hindi)"],
                  ["tagline", "Tagline"],
                  ["address", "Address"],
                  ["city", "City / PIN"],
                  ["phone", "Phone"],
                  ["phoneAlt", "Alternate phone"],
                  ["whatsapp", "WhatsApp"],
                  ["email", "Email"],
                  ["gstin", "GSTIN (optional)"],
                  ["hfrId", "ABDM HFR ID"],
                  ["logoText", "Logo text"],
                ] as const
              ).map(([k, label]) => (
                <Field key={k} label={label}>
                  <Input name={k} defaultValue={st.clinic[k]} />
                </Field>
              ))}
              <Field label="Primary colour">
                <Input name="primaryColor" type="color" defaultValue={st.clinic.primaryColor} className="h-9 p-1" />
              </Field>
              <Field label="Accent colour">
                <Input name="accentColor" type="color" defaultValue={st.clinic.accentColor} className="h-9 p-1" />
              </Field>
              <div className="flex items-end">
                <SubmitButton>Save profile</SubmitButton>
              </div>
            </ActionForm>
          </CardBody>
        </Card>
      )}

      {tab === "hours" && (
        <Card>
          <CardHeader title="Working days & OPD sessions" subtitle="Morning + evening OPD; token limit per session" />
          <CardBody>
            <ActionForm action={A.saveHoursAction} className="space-y-3">
              <div className="flex flex-wrap gap-3">
                {DAYS.map((d, i) => (
                  <label key={d} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" name="days" value={i} defaultChecked={st.hours.days.includes(i)} /> {d}
                  </label>
                ))}
              </div>
              {[0, 1, 2, 3].map((i) => {
                const x = st.hours.sessions[i];
                return (
                  <div key={i} className="grid grid-cols-4 gap-2">
                    <Input name="sname" placeholder="Session name" defaultValue={x?.name ?? ""} aria-label={`Session ${i + 1} name`} />
                    <Input name="sstart" type="time" defaultValue={x?.start ?? "09:00"} aria-label="Start" />
                    <Input name="send" type="time" defaultValue={x?.end ?? "12:00"} aria-label="End" />
                    <Input name="smax" type="number" min={1} max={300} defaultValue={x?.maxTokens ?? 40} aria-label="Max tokens" />
                  </div>
                );
              })}
              <p className="text-xs text-slate-500">Leave a session name empty to remove it.</p>
              <Field label="Slot length (minutes)" className="w-40">
                <Input name="slotMinutes" type="number" min={5} max={60} defaultValue={st.hours.slotMinutes} />
              </Field>
              <SubmitButton>Save hours</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      )}
      {tab === "hours" && <LeavesCard />}

      {tab === "services" && <ServicesTab />}
      {tab === "drugs" && <DrugsTab />}
      {tab === "users" && <UsersTab />}

      {tab === "rx" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader title="Prescription print" />
            <CardBody>
              <ActionForm action={A.saveRxHeaderAction} className="space-y-3">
                <Field label="Default paper">
                  <Select name="paper" defaultValue={st.rx.paper}>
                    <option>A5</option>
                    <option>A4</option>
                  </Select>
                </Field>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="showLetterhead" defaultChecked={st.rx.showLetterhead} /> Print full letterhead (untick for pre-printed pads)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="bilingual" defaultChecked={st.rx.bilingual} /> Bilingual prescriptions: add Hindi dosing and advice lines for patients (off by default)
                </label>
                <Field label="Top margin for pre-printed pads (mm)">
                  <Input name="marginTopMm" type="number" min={0} max={80} defaultValue={st.rx.marginTopMm} />
                </Field>
                <Field label="Footer (English)">
                  <Input name="footer" defaultValue={st.rx.footer} maxLength={300} />
                </Field>
                <Field label="Footer (Hindi, bilingual Rx only)">
                  <Input name="footerHi" defaultValue={st.rx.footerHi} maxLength={300} />
                </Field>
                <SubmitButton>Save</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Numbering formats" subtitle="Tokens: {YYYY} {YY} {MM} {DD} {FY} {SEQ:n}" />
            <CardBody>
              <ActionForm action={A.saveNumberingAction} className="space-y-3">
                {(["uhid", "invoice", "receipt", "rx"] as const).map((k) => (
                  <Field key={k} label={k.toUpperCase()}>
                    <Input name={k} defaultValue={st.numbering[k]} maxLength={40} />
                  </Field>
                ))}
                <p className="text-xs text-slate-500">Changing a format starts a new sequence for its period (year / FY / month).</p>
                <SubmitButton>Save formats</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        </div>
      )}

      {tab === "whatsapp" && (
        <Card>
          <CardHeader title="WhatsApp click-to-chat templates" subtitle="Free wa.me links (no paid API). Placeholders: {name} {doctor} {clinic} {date} {time} {token} {phone} {site} {amount} {invoice}" />
          <CardBody>
            <ActionForm action={A.saveWhatsappAction} className="space-y-3">
              {Object.entries(st.whatsapp).map(([k, v]) => (
                <Field key={k} label={v.label}>
                  <Textarea name={`wa_${k}`} defaultValue={v.text} maxLength={600} />
                </Field>
              ))}
              <SubmitButton>Save templates</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      )}

      {tab === "ai" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader title="AI features (kill switch)" subtitle="All AI output is a draft for staff/doctor confirmation" />
            <CardBody>
              <ActionForm action={A.saveAiAction} className="space-y-2 text-sm">
                {(
                  [
                    ["enabled", "AI enabled (master switch)"],
                    ["dictation", "Voice dictation → structured note"],
                    ["rxDraft", "Rx template suggestion"],
                    ["explain", "Patient-friendly explanation"],
                    ["messages", "Follow-up message drafts"],
                    ["analytics", "Ask your clinic data (aggregates only)"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" name={k} defaultChecked={st.ai[k]} /> {label}
                  </label>
                ))}
                <p className="text-xs text-slate-500">Model: {process.env.AI_MODEL || "openai/gpt-5-mini"} via Vercel AI Gateway. Identifiers are pseudonymised; every call is logged with the human decision.</p>
                <SubmitButton>Save</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="PROM licences" subtitle="KOOS is free for clinical use and always on" />
            <CardBody>
              <ActionForm action={A.savePromLicencesAction} className="space-y-2 text-sm">
                {(["WOMAC", "ODI", "QUICKDASH"] as const).map((k) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" name={k} defaultChecked={st.promLicences[k]} /> Clinic holds a valid licence for {k}
                  </label>
                ))}
                <SubmitButton>Save</SubmitButton>
              </ActionForm>
              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="text-sm font-medium">Clinical pick-lists sign-off</p>
                {st.clinicalLists.signedOffBy ? (
                  <Alert tone="success" className="mt-1">Reviewed by {st.clinicalLists.signedOffBy} on {fmtDate(st.clinicalLists.signedOffOn)}.</Alert>
                ) : (
                  <Alert tone="warn" className="mt-1">Fracture classifications, exam templates, ICD-10 list, drug master and advice library are standard references that NEED DOCTOR SIGN-OFF before go-live.</Alert>
                )}
                <ActionForm action={A.signOffListsAction} className="mt-2 flex gap-2">
                  <Input name="signedOffBy" placeholder="Reviewing doctor" aria-label="Reviewing doctor" />
                  <SubmitButton size="sm">Record sign-off</SubmitButton>
                </ActionForm>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {tab === "privacy" && (
        <Card>
          <CardHeader title="Privacy & DPDP" />
          <CardBody>
            <ActionForm action={A.savePrivacyAction} className="grid gap-3 md:grid-cols-2">
              <Field label="Clinical record retention (years)">
                <Input name="retentionYears" type="number" min={1} max={30} defaultValue={st.privacy.retentionYears} />
              </Field>
              <Field label="Audit log retention (years, min 1)">
                <Input name="auditRetentionYears" type="number" min={1} max={30} defaultValue={st.privacy.auditRetentionYears} />
              </Field>
              <Field label="Grievance officer (name, phone/email)">
                <Input name="grievanceOfficer" defaultValue={st.privacy.grievanceOfficer} maxLength={200} />
              </Field>
              <Field label="Breach contact (for 72-hour reporting)">
                <Input name="breachContact" defaultValue={st.privacy.breachContact} maxLength={200} />
              </Field>
              <label className="flex items-center gap-2 text-sm md:col-span-2">
                <input type="checkbox" name="receptionCanViewClinical" defaultChecked={st.privacy.receptionCanViewClinical} /> Allow receptionists to view clinical notes (off by default)
              </label>
              <SubmitButton>Save</SubmitButton>
            </ActionForm>
            <p className="mt-4 text-xs text-slate-500">
              Data export: <a className="underline" href="/api/export?table=patients">patients CSV</a> · <a className="underline" href="/api/export?table=invoices">invoices CSV</a> · <a className="underline" href="/api/export?table=appointments">appointments CSV</a> · <a className="underline" href="/api/export?table=backup">full JSON backup</a>
            </p>
          </CardBody>
        </Card>
      )}

      {tab === "branches" && <BranchesTab />}

      {tab === "security" && (
        <Card>
          <CardHeader title="Login security" subtitle="Account lockout after repeated failed sign-ins; optional authenticator-app 2FA (free, no SMS)" />
          <CardBody>
            <ActionForm action={A.saveSecurityAction} className="grid gap-3 md:grid-cols-3">
              <label className="flex items-center gap-2 text-sm md:col-span-3">
                <input type="checkbox" name="requireAdmin2fa" defaultChecked={st.security.requireAdmin2fa} /> Require two-step verification for all admin accounts
              </label>
              <Field label="Lock account after N failed sign-ins">
                <Input name="lockoutThreshold" type="number" min={3} max={20} defaultValue={st.security.lockoutThreshold} />
              </Field>
              <Field label="Lock for (minutes)">
                <Input name="lockoutMinutes" type="number" min={1} max={1440} defaultValue={st.security.lockoutMinutes} />
              </Field>
              <div className="flex items-end"><SubmitButton>Save</SubmitButton></div>
            </ActionForm>
            <p className="mt-3 text-xs text-slate-500">Unlock a locked account or reset a lost authenticator under Staff &amp; roles. Each user manages their own devices and 2FA on the Account page.</p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

async function ServicesTab() {
  const db = await getDb();
  const rows = await db.select().from(s.services).orderBy(asc(s.services.category), asc(s.services.name));
  return (
    <Card>
      <CardHeader title="Fee schedule & services" subtitle="Clinical services are GST-exempt (0%). Pharmacy items: set GST % and HSN per item." />
      <Table>
        <thead>
          <tr>
            <Th>Code</Th>
            <Th>Name</Th>
            <Th>Category</Th>
            <Th>Price ₹</Th>
            <Th>GST %</Th>
            <Th>HSN/SAC</Th>
            <Th>Active</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.id}>
              <Td colSpan={8} className="p-1">
                <ActionForm action={A.saveServiceAction} className="grid grid-cols-8 items-center gap-1.5">
                  <input type="hidden" name="id" value={x.id} />
                  <Input name="code" defaultValue={x.code} aria-label="Code" />
                  <Input name="name" defaultValue={x.name} aria-label="Name" />
                  <Select name="category" defaultValue={x.category} aria-label="Category">
                    {["consultation", "procedure", "investigation", "physio", "pharmacy", "other"].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Select>
                  <Input name="price" type="number" min={0} step="0.01" defaultValue={x.price} aria-label="Price" />
                  <Select name="gstRate" defaultValue={String(x.gstRate)} aria-label="GST">
                    {[0, 5, 12, 18, 28].map((g) => (
                      <option key={g} value={g}>{g}%</option>
                    ))}
                  </Select>
                  <Input name="hsnSac" defaultValue={x.hsnSac} aria-label="HSN/SAC" />
                  <label className="text-center"><input type="checkbox" name="active" defaultChecked={x.active} aria-label="Active" /></label>
                  <SubmitButton size="sm" variant="secondary">Save</SubmitButton>
                </ActionForm>
              </Td>
            </tr>
          ))}
          <tr>
            <Td colSpan={8} className="bg-teal-50/50 p-1">
              <ActionForm action={A.saveServiceAction} className="grid grid-cols-8 items-center gap-1.5" resetOnSuccess>
                <Input name="code" placeholder="NEW-CODE" aria-label="New code" />
                <Input name="name" placeholder="New service" aria-label="New name" />
                <Select name="category" aria-label="New category">
                  {["consultation", "procedure", "investigation", "physio", "pharmacy", "other"].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
                <Input name="price" type="number" min={0} step="0.01" placeholder="0" aria-label="New price" />
                <Select name="gstRate" defaultValue="0" aria-label="New GST">
                  {[0, 5, 12, 18, 28].map((g) => (
                    <option key={g} value={g}>{g}%</option>
                  ))}
                </Select>
                <Input name="hsnSac" placeholder="HSN" aria-label="New HSN" />
                <span />
                <SubmitButton size="sm">Add</SubmitButton>
              </ActionForm>
            </Td>
          </tr>
        </tbody>
      </Table>
    </Card>
  );
}

async function DrugsTab() {
  const db = await getDb();
  const rows = await db.select().from(s.drugs).orderBy(asc(s.drugs.generic));
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Add drug" subtitle="Generic name is primary (printed in CAPITALS). Classes drive allergy/duplicate checks, e.g. nsaid, cox2, ppi, opioid, steroid, penicillin" />
        <CardBody>
          <ActionForm action={A.saveDrugAction} className="grid gap-2 md:grid-cols-5" resetOnSuccess>
            <Input name="generic" placeholder="Generic *" aria-label="Generic" required />
            <Input name="brand" placeholder="Brand *" aria-label="Brand" required />
            <Input name="strength" placeholder="Strength" aria-label="Strength" />
            <Select name="form" aria-label="Form">
              {["tab", "cap", "syrup", "gel", "inj", "sachet", "drops", "other"].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </Select>
            <Input name="classes" placeholder="classes (comma)" aria-label="Classes" />
            <Input name="defaultFrequency" placeholder="1-0-1" aria-label="Default frequency" />
            <Input name="defaultDuration" placeholder="5 days" aria-label="Default duration" />
            <Select name="defaultTiming" aria-label="Default timing">
              <option value="after_food">after food</option>
              <option value="before_food">before food</option>
              <option value="with_food">with food</option>
              <option value="bedtime">bedtime</option>
              <option value="na">—</option>
            </Select>
            <Input name="instructionsEn" placeholder="Instruction (English)" aria-label="Instruction English" />
            <Input name="instructionsHi" placeholder="निर्देश (Hindi)" aria-label="Instruction Hindi" />
            <SubmitButton size="sm">Add drug</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={`Drug master (${rows.length})`} />
        <Table>
          <thead>
            <tr><Th>Generic</Th><Th>Brand</Th><Th>Strength</Th><Th>Form</Th><Th>Classes</Th><Th>Default</Th></tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id}>
                <Td className="font-semibold">{d.generic.toUpperCase()}</Td>
                <Td>{d.brand}</Td>
                <Td>{d.strength}</Td>
                <Td>{d.form}</Td>
                <Td className="text-xs">{d.classes}</Td>
                <Td className="text-xs">{d.defaultFrequency} · {d.defaultDuration}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

async function UsersTab() {
  const db = await getDb();
  const rows = await db.select().from(s.users).orderBy(asc(s.users.role), asc(s.users.name));
  const perms = Object.entries(PERMISSIONS);
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Staff" subtitle="Doctor profile: degrees, registration no. + council (printed on Rx and receipts), department, fees" />
        <CardBody className="space-y-3">
          {[...rows, null].map((u) => (
            <details key={u?.id ?? "new"} className="rounded-md border border-slate-200 p-2" open={!u}>
              <summary className="cursor-pointer text-sm">
                {u ? (
                  <>
                    <strong>{u.name}</strong> · {u.email} · <Badge color="teal">{ROLE_LABEL[u.role]}</Badge> {!u.active && <Badge color="red">Inactive</Badge>} {u.department && <span className="text-xs text-slate-500">{u.department}</span>}
                  </>
                ) : (
                  <strong>+ Add staff member</strong>
                )}
              </summary>
              <ActionForm action={A.saveUserAction} className="mt-2 grid gap-2 md:grid-cols-4" resetOnSuccess={!u}>
                {u && <input type="hidden" name="id" value={u.id} />}
                <Field label="Name"><Input name="name" defaultValue={u?.name} required /></Field>
                <Field label="Email"><Input name="email" type="email" defaultValue={u?.email} required /></Field>
                <Field label="Role">
                  <Select name="role" defaultValue={u?.role ?? "receptionist"}>
                    {ROLES.map((r) => (
                      <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={u ? "New password (optional)" : "Password"}><Input name="password" type="password" autoComplete="new-password" /></Field>
                <Field label="Qualification"><Input name="qualification" defaultValue={u?.qualification} /></Field>
                <Field label="Registration no."><Input name="regNo" defaultValue={u?.regNo} /></Field>
                <Field label="Council"><Input name="council" defaultValue={u?.council} /></Field>
                <Field label="Department"><Input name="department" defaultValue={u?.department} placeholder="Orthopaedics / Eye Care" /></Field>
                <Field label="Specialty"><Input name="specialty" defaultValue={u?.specialty} /></Field>
                <Field label="Fee new (₹)"><Input name="feeNew" type="number" min={0} defaultValue={u?.feeNew ?? 0} /></Field>
                <Field label="Fee follow-up (₹)"><Input name="feeFollowUp" type="number" min={0} defaultValue={u?.feeFollowUp ?? 0} /></Field>
                <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={u?.active ?? true} /> Active</label>
                {u && (
                  <div className="flex flex-wrap items-end gap-3 pb-2 text-sm md:col-span-4">
                    {u.lockedUntil && u.lockedUntil > new Date() && <Badge color="red">Locked</Badge>}
                    {u.totpEnabled && <Badge color="green">2FA on</Badge>}
                    <label className="flex items-center gap-1"><input type="checkbox" name="unlock" /> Unlock account</label>
                    <label className="flex items-center gap-1"><input type="checkbox" name="reset2fa" /> Reset 2FA (lost phone)</label>
                  </div>
                )}
                <div className="md:col-span-4"><SubmitButton size="sm">{u ? "Save" : "Create user"}</SubmitButton></div>
              </ActionForm>
            </details>
          ))}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Role permission matrix" subtitle={`Enforced on the server. Discount limits: ${ROLES.map((r) => `${ROLE_LABEL[r]} ${DISCOUNT_LIMIT[r]}%`).join(", ")}`} />
        <Table>
          <thead>
            <tr>
              <Th>Permission</Th>
              {ROLES.map((r) => (
                <Th key={r} className="text-center">{ROLE_LABEL[r]}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {perms.map(([p, roles]) => (
              <tr key={p}>
                <Td className="font-mono text-xs">{p}</Td>
                {ROLES.map((r) => (
                  <Td key={r} className="text-center">{(roles as readonly string[]).includes(r) ? "✓" : ""}</Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

async function BranchesTab() {
  const db = await getDb();
  const rows = await db.select().from(s.branches);
  return (
    <Card>
      <CardHeader title="Branches" subtitle="Multi-branch: users, appointments and bills carry a branch" />
      <ul className="divide-y divide-slate-100 text-sm">
        {rows.map((b) => (
          <li key={b.id} className="px-4 py-2">
            <strong>{b.name}</strong> ({b.code}) {b.isDefault && <Badge color="teal">Default</Badge>} <span className="text-xs text-slate-500">{b.address} · {b.phone}</span>
          </li>
        ))}
      </ul>
      <CardBody>
        <ActionForm action={A.saveBranchAction} className="grid gap-2 md:grid-cols-5" resetOnSuccess>
          <Input name="name" placeholder="Branch name" aria-label="Branch name" required />
          <Input name="code" placeholder="Code (e.g. KLP)" aria-label="Branch code" required />
          <Input name="address" placeholder="Address" aria-label="Branch address" />
          <Input name="phone" placeholder="Phone" aria-label="Branch phone" />
          <SubmitButton size="sm">Add branch</SubmitButton>
        </ActionForm>
        <p className="mt-2 text-xs text-slate-500">Staff are assigned a branch; per-branch report filters are a planned follow-up.</p>
      </CardBody>
    </Card>
  );
}

async function LeavesCard() {
  const db = await getDb();
  const st = await getAllSettings(db);
  const doctors = await db.select().from(s.users);
  const name = (id: string) => (id === "all" ? "Whole clinic" : (doctors.find((d) => d.id === id)?.name ?? "Unknown"));
  return (
    <Card className="mt-4">
      <CardHeader title="Doctor leave & clinic holidays" subtitle="Blocks booking and walk-in tokens on that date; existing bookings are flagged for rescheduling" />
      <CardBody className="space-y-3">
        <ul className="space-y-1 text-sm">
          {st.leaves.length === 0 && <li className="text-slate-500">No upcoming leave.</li>}
          {st.leaves.map((l) => (
            <li key={l.date + l.doctorId} className="flex items-center justify-between gap-2">
              <span>{fmtDate(l.date)} · {name(l.doctorId)} {l.reason && <span className="text-slate-500">({l.reason})</span>}</span>
              <InlineAction action={A.removeLeaveAction} fields={{ date: l.date, doctorId: l.doctorId }} label="Remove" variant="ghost" />
            </li>
          ))}
        </ul>
        <ActionForm action={A.addLeaveAction} className="grid gap-2 md:grid-cols-4" resetOnSuccess>
          <Input name="date" type="date" required aria-label="Leave date" />
          <Select name="doctorId" aria-label="Doctor">
            <option value="all">Whole clinic (holiday)</option>
            {doctors.filter((d) => d.role === "doctor").map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </Select>
          <Input name="reason" placeholder="Reason (e.g. Diwali, conference)" maxLength={120} aria-label="Reason" />
          <SubmitButton size="sm">Add leave</SubmitButton>
        </ActionForm>
      </CardBody>
    </Card>
  );
}
