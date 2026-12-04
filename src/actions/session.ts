"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { userSessions, users } from "@/db/schema";
import { and, isNull, ne } from "drizzle-orm";
import { getSetting } from "@/lib/settings";
import { consumeTotp } from "@/server/totp-use";
import { safeNext } from "@/lib/safe-next";
import { audit } from "@/lib/audit";
import { clearPending2fa, clearSessionCookie, clientIp, createSessionCookie, getUser, invalidateSessionCache, readPending2fa, setPending2fa } from "@/lib/auth";
import { hit, isLimited, resetRateLimit } from "@/lib/rate-limit";
import type { ActionState } from "@/lib/action";

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(120),
  password: z.string().min(1, "Enter your password").max(200),
});

// Constant-time-ish dummy hash so unknown emails take as long as wrong passwords.
let dummyHash: string | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hashSync("not-a-real-password", 10));

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = LoginSchema.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;
  const ip = await clientIp();
  // Only failed attempts count: 20 per IP per 10 min, 10 per account per 15 min (the DB lockout below is the primary per-account control).
  const ipKey = `login-fail-ip:${ip}`;
  const userKey = `login-fail-user:${email}`;
  const db = await getDb();
  const rlIp = await isLimited(db, ipKey, 20);
  const rlUser = await isLimited(db, userKey, 10);
  if (rlIp.limited || rlUser.limited) {
    return { error: `Too many failed sign-in attempts. Try again in ${Math.max(rlIp.retryAfterSec, rlUser.retryAfterSec)} seconds.` };
  }
  const u = await db.query.users.findFirst({ where: eq(users.email, email) });
  const ok = await bcrypt.compare(password, u?.passwordHash ?? getDummyHash());
  if (u?.lockedUntil && u.lockedUntil.getTime() > Date.now()) {
    // Same message as a wrong password, so lockout status does not reveal that the email exists.
    await hit(db, ipKey, 10 * 60_000);
    await audit(db, { action: "auth.login_locked", entity: "user", entityId: u.id, ip });
    return { error: "Incorrect email or password." };
  }
  if (!u || !ok || !u.active) {
    await hit(db, ipKey, 10 * 60_000);
    await hit(db, userKey, 15 * 60_000);
    if (u) {
      const sec = await getSetting(db, "security");
      const fails = u.failedLogins + 1;
      const lock = fails >= sec.lockoutThreshold;
      await db.update(users).set(lock ? { failedLogins: 0, lockedUntil: new Date(Date.now() + sec.lockoutMinutes * 60_000) } : { failedLogins: fails }).where(eq(users.id, u.id));
      if (lock) await audit(db, { action: "auth.account_locked", entity: "user", entityId: u.id, ip, details: { minutes: sec.lockoutMinutes } });
    }
    await audit(db, { action: "auth.login_failed", entity: "user", entityId: u?.id ?? "", ip });
    return { error: "Incorrect email or password." };
  }
  await resetRateLimit(db, userKey);
  if (u.failedLogins || u.lockedUntil) await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, u.id));
  const dest = safeNext(fd.get("next"), u.role === "doctor" ? "/queue" : u.role === "receptionist" ? "/reception" : "/dashboard");
  if (u.totpEnabled && u.totpSecret) {
    await setPending2fa(u.id);
    redirect(`/login/2fa?next=${encodeURIComponent(dest)}`);
  }
  const h = await headers();
  await createSessionCookie(u, { ip, userAgent: h.get("user-agent") ?? "" });
  await audit(db, { userId: u.id, userName: u.name, action: "auth.login", entity: "user", entityId: u.id, ip });
  redirect(dest);
}

export async function verify2faAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const uid = await readPending2fa();
  if (!uid) return { error: "Your sign-in expired. Please enter your password again." };
  const ip = await clientIp();
  const key = `2fa-fail:${uid}`;
  const db = await getDb();
  if ((await isLimited(db, key, 5)).limited) return { error: "Too many wrong codes. Sign in again in a few minutes." };
  const u = await db.query.users.findFirst({ where: eq(users.id, uid) });
  if (!u || !u.active || !(await consumeTotp(db, u, String(fd.get("code") ?? "")))) {
    await hit(db, key, 10 * 60_000);
    await audit(db, { action: "auth.2fa_failed", entity: "user", entityId: uid, ip });
    return { error: "That code is not valid. Check the time on your phone and try again." };
  }
  await clearPending2fa();
  const h = await headers();
  await createSessionCookie(u, { ip, userAgent: h.get("user-agent") ?? "" });
  await audit(db, { userId: u.id, userName: u.name, action: "auth.login", entity: "user", entityId: u.id, ip, details: { mfa: true } });
  redirect(safeNext(fd.get("next"), "/dashboard"));
}

export async function logoutAction() {
  const u = await getUser();
  if (u) {
    const db = await getDb();
    await db.update(userSessions).set({ revokedAt: new Date() }).where(eq(userSessions.id, u.sessionId));
    invalidateSessionCache({ sid: u.sessionId });
    await audit(db, { userId: u.id, userName: u.name, action: "auth.logout", entity: "user", entityId: u.id });
  }
  await clearSessionCookie();
  redirect("/login");
}

/** Revoke one session, all other sessions, or every session (scope = id | "others" | "all"). */
export async function revokeSessionsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await getUser();
  if (!u) return { error: "Sign in again." };
  const db = await getDb();
  const scope = String(fd.get("scope") ?? "");
  const now = new Date();
  invalidateSessionCache({ userId: u.id });
  if (scope === "all") {
    await db.update(userSessions).set({ revokedAt: now }).where(and(eq(userSessions.userId, u.id), isNull(userSessions.revokedAt)));
    await audit(db, { userId: u.id, userName: u.name, action: "auth.signout_all", entity: "user", entityId: u.id });
    await clearSessionCookie();
    redirect("/login");
  }
  if (scope === "others") {
    await db.update(userSessions).set({ revokedAt: now }).where(and(eq(userSessions.userId, u.id), ne(userSessions.id, u.sessionId), isNull(userSessions.revokedAt)));
  } else if (/^[0-9a-f-]{36}$/i.test(scope)) {
    await db.update(userSessions).set({ revokedAt: now }).where(and(eq(userSessions.userId, u.id), eq(userSessions.id, scope)));
  } else return { error: "Invalid request." };
  await audit(db, { userId: u.id, userName: u.name, action: "auth.signout_sessions", entity: "user", entityId: u.id, details: { scope: scope === "others" ? "others" : "one" } });
  revalidatePath("/account");
  return { ok: true, message: "Signed out." };
}
