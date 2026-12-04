"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { requirePerm, clientIp, invalidateSessionCache } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formObject, toActionError, UserError, type ActionState } from "@/lib/action";
import { getSetting, putSetting, DEFAULT_SETTINGS } from "@/lib/settings";
import { ROLES } from "@/lib/permissions";
import { todayIST } from "@/lib/time";
import { resetRateLimit } from "@/lib/rate-limit";

const str = (max: number) => z.string().trim().max(max).default("");
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Colour must be like #0f766e");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:MM");

async function done(key: string, user: { id: string; name: string }, details: Record<string, unknown> = {}) {
  const db = await getDb();
  await audit(db, { userId: user.id, userName: user.name, action: `settings.${key}`, entity: "settings", entityId: key, details, ip: await clientIp() });
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." } as ActionState;
}

export async function saveClinicAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const v = z
      .object({ name: z.string().trim().min(2).max(120), nameHi: str(120), tagline: str(120), address: str(300), city: str(120), phone: str(20), phoneAlt: str(20), whatsapp: str(20), email: str(120), gstin: z.string().trim().toUpperCase().regex(/^$|^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Invalid GSTIN").default(""), hfrId: str(40), logoText: str(12), primaryColor: hex, accentColor: hex })
      .parse(formObject(fd));
    await putSetting(await getDb(), "clinic", v);
    return done("clinic", user, { fields: Object.keys(v) });
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveHoursAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const days = fd.getAll("days").map(Number).filter((d) => d >= 0 && d <= 6);
    const names = fd.getAll("sname").map(String);
    const starts = fd.getAll("sstart").map(String);
    const ends = fd.getAll("send").map(String);
    const maxes = fd.getAll("smax").map(String);
    const sessions = names
      .map((n, i) => ({ name: n.trim(), start: starts[i], end: ends[i], maxTokens: Number(maxes[i] || 40) }))
      .filter((x) => x.name);
    const v = z
      .object({
        days: z.array(z.number()).min(1, "Pick at least one working day"),
        slotMinutes: z.coerce.number().int().min(5).max(60),
        sessions: z.array(z.object({ name: z.string().max(30), start: time, end: time, maxTokens: z.number().int().min(1).max(300) })).min(1, "Add at least one OPD session").max(4),
      })
      .parse({ days, slotMinutes: fd.get("slotMinutes"), sessions });
    for (const x of v.sessions) if (x.end <= x.start) throw new UserError(`Session ${x.name}: end must be after start.`);
    await putSetting(await getDb(), "hours", v);
    return done("hours", user);
  } catch (e) {
    return toActionError(e);
  }
}

const pattern = z.string().trim().min(3).max(40).refine((p) => /\{SEQ(:\d+)?\}/.test(p), "Must contain {SEQ} or {SEQ:n}");

export async function saveNumberingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const v = z.object({ uhid: pattern, invoice: pattern, receipt: pattern, rx: pattern }).parse(formObject(fd));
    await putSetting(await getDb(), "numbering", v);
    return done("numbering", user);
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveRxHeaderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const o = formObject(fd);
    const v = z
      .object({ paper: z.enum(["A4", "A5"]), bilingual: z.boolean(), showLetterhead: z.boolean(), footer: str(300), footerHi: str(300), marginTopMm: z.coerce.number().int().min(0).max(80) })
      .parse({ ...o, showLetterhead: o.showLetterhead === "on", bilingual: o.bilingual === "on" });
    await putSetting(await getDb(), "rx", v);
    return done("rx", user);
  } catch (e) {
    return toActionError(e);
  }
}

export async function savePrivacyAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const o = formObject(fd);
    const v = z
      .object({ retentionYears: z.coerce.number().int().min(1).max(30), auditRetentionYears: z.coerce.number().int().min(1, "DPDP Rules: keep audit logs at least 1 year").max(30), grievanceOfficer: str(200), breachContact: str(200), receptionCanViewClinical: z.boolean() })
      .parse({ ...o, receptionCanViewClinical: o.receptionCanViewClinical === "on" });
    await putSetting(await getDb(), "privacy", v);
    return done("privacy", user, { receptionCanViewClinical: v.receptionCanViewClinical });
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveAiAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const keys = Object.keys(DEFAULT_SETTINGS.ai) as (keyof typeof DEFAULT_SETTINGS.ai)[];
    const v = Object.fromEntries(keys.map((k) => [k, fd.get(k) === "on"])) as typeof DEFAULT_SETTINGS.ai;
    await putSetting(await getDb(), "ai", v);
    return done("ai", user, v);
  } catch (e) {
    return toActionError(e);
  }
}

export async function savePromLicencesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const v = { WOMAC: fd.get("WOMAC") === "on", ODI: fd.get("ODI") === "on", QUICKDASH: fd.get("QUICKDASH") === "on" };
    await putSetting(await getDb(), "promLicences", v);
    return done("promLicences", user, v);
  } catch (e) {
    return toActionError(e);
  }
}

export async function signOffListsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const v = z.object({ signedOffBy: z.string().trim().min(3, "Enter the reviewing doctor's name").max(120) }).parse(formObject(fd));
    await putSetting(await getDb(), "clinicalLists", { signedOffBy: v.signedOffBy, signedOffOn: todayIST() });
    return done("clinicalLists", user);
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveWhatsappAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const db = await getDb();
    const cur = await getSetting(db, "whatsapp");
    const next = { ...cur };
    for (const k of Object.keys(cur) as (keyof typeof cur)[]) {
      const t = String(fd.get(`wa_${k}`) ?? "").trim();
      if (t.length > 600) throw new UserError("Templates must be under 600 characters.");
      if (t) next[k] = { ...cur[k], text: t };
    }
    await putSetting(db, "whatsapp", next);
    return done("whatsapp", user);
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveServiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const db = await getDb();
    const o = formObject(fd);
    const v = z
      .object({
        id: z.string().uuid().optional().or(z.literal("")),
        code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, "Code: 2-20 letters/digits/dashes"),
        name: z.string().trim().min(2).max(120),
        category: z.enum(["consultation", "procedure", "investigation", "physio", "pharmacy", "other"]),
        price: z.coerce.number().min(0).max(1_000_000),
        gstRate: z.coerce.number().refine((x) => [0, 5, 12, 18, 28].includes(x), "GST must be 0, 5, 12, 18 or 28"),
        hsnSac: str(10),
        active: z.boolean(),
      })
      .parse({ ...o, active: o.active === "on" || !o.id });
    const { id, ...vals } = v;
    if (id) await db.update(s.services).set(vals).where(eq(s.services.id, id));
    else {
      const dup = await db.query.services.findFirst({ where: eq(s.services.code, vals.code) });
      if (dup) throw new UserError("A service with this code already exists.");
      await db.insert(s.services).values(vals);
    }
    revalidatePath("/settings");
    return done("services", user, { code: vals.code, price: vals.price });
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveDrugAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const db = await getDb();
    const v = z
      .object({ brand: z.string().trim().min(2).max(80), generic: z.string().trim().min(2).max(200), strength: str(60), form: z.enum(["tab", "cap", "syrup", "gel", "inj", "sachet", "drops", "other"]), classes: z.string().trim().toLowerCase().max(120).default(""), defaultFrequency: str(20), defaultDuration: str(30), defaultTiming: str(20), instructionsEn: str(300), instructionsHi: str(300) })
      .parse(formObject(fd));
    await db.insert(s.drugs).values(v);
    return done("drugs", user, { generic: v.generic });
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const admin = await requirePerm("users.manage");
    const db = await getDb();
    const o = formObject(fd);
    const v = z
      .object({
        id: z.string().uuid().optional().or(z.literal("")),
        name: z.string().trim().min(2).max(100),
        email: z.string().trim().toLowerCase().email().max(120),
        role: z.enum(ROLES),
        password: z.string().max(200).optional().default(""),
        qualification: str(200),
        regNo: str(60),
        council: str(80),
        department: str(60),
        specialty: str(80),
        feeNew: z.coerce.number().min(0).max(100000).default(0),
        feeFollowUp: z.coerce.number().min(0).max(100000).default(0),
        active: z.boolean(),
      })
      .parse({ ...o, active: o.active === "on" || !o.id });
    const unlock = o.unlock === "on";
    const reset2fa = o.reset2fa === "on";
    if (v.password && (v.password.length < 10 || !/[A-Za-z]/.test(v.password) || !/\d/.test(v.password))) throw new UserError("Password must be at least 10 characters with letters and digits.");
    const { id, password, ...vals } = v;
    if (id) {
      if (id === admin.id && (vals.role !== "admin" || !vals.active)) throw new UserError("You cannot remove your own admin access.");
      const patch: Partial<typeof s.users.$inferInsert> = { ...vals };
      if (password) {
        patch.passwordHash = await bcrypt.hash(password, 10);
        patch.sessionVersion = sql`${s.users.sessionVersion} + 1` as unknown as number;
      }
      if (!vals.active) patch.sessionVersion = sql`${s.users.sessionVersion} + 1` as unknown as number;
      if (unlock) {
        Object.assign(patch, { failedLogins: 0, lockedUntil: null });
        await resetRateLimit(db, `login-fail-user:${vals.email}`);
      }
      if (reset2fa) Object.assign(patch, { totpEnabled: false, totpSecret: null, lastTotpStep: null });
      await db.update(s.users).set(patch).where(eq(s.users.id, id));
    } else {
      if (!password) throw new UserError("Set an initial password for the new user.");
      const dup = await db.query.users.findFirst({ where: eq(s.users.email, vals.email) });
      if (dup) throw new UserError("A user with this email already exists.");
      await db.insert(s.users).values({ ...vals, passwordHash: await bcrypt.hash(password, 10), branchId: admin.branchId });
    }
    invalidateSessionCache();
    revalidatePath("/settings");
    return done("users", admin, { email_domain: vals.email.split("@")[1], role: vals.role, active: vals.active, passwordChanged: Boolean(password), unlock, reset2fa });
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveBranchAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const db = await getDb();
    const v = z.object({ name: z.string().trim().min(2).max(80), code: z.string().trim().toUpperCase().regex(/^[A-Z]{2,5}$/, "Code: 2-5 letters"), address: str(300), phone: str(20) }).parse(formObject(fd));
    await db.insert(s.branches).values(v);
    return done("branches", user, { code: v.code });
  } catch (e) {
    return toActionError(e);
  }
}

export async function addLeaveAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const db = await getDb();
    const v = z
      .object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"), doctorId: z.union([z.literal("all"), z.string().uuid()]), reason: z.string().trim().max(120).default("") })
      .parse(formObject(fd));
    if (v.date < todayIST()) throw new UserError("Leave date cannot be in the past.");
    const cur = await getSetting(db, "leaves");
    if (cur.some((l) => l.date === v.date && l.doctorId === v.doctorId)) throw new UserError("Already marked.");
    const booked = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.appointments)
      .where(sql`${s.appointments.date} = ${v.date} and ${s.appointments.status} = 'scheduled' ${v.doctorId === "all" ? sql`` : sql`and ${s.appointments.doctorId} = ${v.doctorId}`}`);
    await putSetting(db, "leaves", [...cur.filter((l) => l.date >= todayIST()), v].sort((a, b) => a.date.localeCompare(b.date)));
    await done("leaves", user, { date: v.date });
    const n = booked[0]?.n ?? 0;
    return { ok: true, message: n ? `Saved. ${n} existing booking(s) on that day need rescheduling (Appointments → Remind/Cancel).` : "Saved." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function removeLeaveAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const db = await getDb();
    const date = String(fd.get("date"));
    const doctorId = String(fd.get("doctorId"));
    const cur = await getSetting(db, "leaves");
    await putSetting(db, "leaves", cur.filter((l) => !(l.date === date && l.doctorId === doctorId)));
    return done("leaves", user, { removed: date });
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveSecurityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("settings.manage");
    const o = formObject(fd);
    const v = z
      .object({ requireAdmin2fa: z.boolean(), lockoutThreshold: z.coerce.number().int().min(3).max(20), lockoutMinutes: z.coerce.number().int().min(1).max(1440) })
      .parse({ ...o, requireAdmin2fa: o.requireAdmin2fa === "on" });
    if (v.requireAdmin2fa) {
      const me = await (await getDb()).query.users.findFirst({ where: eq(s.users.id, user.id) });
      if (!me?.totpEnabled) throw new UserError("Turn on two-step verification for your own account first (Account page), so you are not locked out.");
    }
    await putSetting(await getDb(), "security", v);
    return done("security", user, v);
  } catch (e) {
    return toActionError(e);
  }
}
