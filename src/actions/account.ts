"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getUser, invalidateSessionCache } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getSetting } from "@/lib/settings";
import { newTotpSecret } from "@/lib/totp";
import { sealSecret } from "@/lib/secret-box";
import { consumeTotp } from "@/server/totp-use";
import { hit, isLimited, resetRateLimit } from "@/lib/rate-limit";
import type { ActionState } from "@/lib/action";

export async function startTotpAction(): Promise<ActionState> {
  const u = await getUser();
  if (!u) return { error: "Sign in again." };
  if (u.totpEnabled) return { error: "Two-step verification is already on." };
  const db = await getDb();
  await db.update(users).set({ totpSecret: sealSecret(newTotpSecret()), lastTotpStep: null }).where(eq(users.id, u.id));
  revalidatePath("/account");
  return { ok: true };
}

export async function confirmTotpAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await getUser();
  if (!u) return { error: "Sign in again." };
  const db = await getDb();
  const row = await db.query.users.findFirst({ where: eq(users.id, u.id) });
  if (!row?.totpSecret) return { error: "Start the setup first." };
  const key = `2fa-manage:${u.id}`;
  if ((await isLimited(db, key, 5)).limited) return { error: "Too many wrong codes. Try again in a few minutes." };
  if (!(await consumeTotp(db, row, String(fd.get("code") ?? "")))) {
    await hit(db, key, 10 * 60_000);
    return { error: "That code is not valid. Make sure the phone clock is set automatically and try again." };
  }
  await resetRateLimit(db, key);
  await db.update(users).set({ totpEnabled: true }).where(eq(users.id, u.id));
  invalidateSessionCache({ userId: u.id });
  await audit(db, { userId: u.id, userName: u.name, action: "auth.2fa_enabled", entity: "user", entityId: u.id });
  revalidatePath("/account");
  return { ok: true, message: "Two-step verification is on." };
}

export async function disableTotpAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await getUser();
  if (!u) return { error: "Sign in again." };
  const db = await getDb();
  const sec = await getSetting(db, "security");
  if (u.role === "admin" && sec.requireAdmin2fa) return { error: "Clinic policy requires two-step verification for admins." };
  const row = await db.query.users.findFirst({ where: eq(users.id, u.id) });
  const key = `2fa-manage:${u.id}`;
  if ((await isLimited(db, key, 5)).limited) return { error: "Too many wrong codes. Try again in a few minutes." };
  if (!row?.totpSecret || !(await consumeTotp(db, row, String(fd.get("code") ?? "")))) {
    await hit(db, key, 10 * 60_000);
    return { error: "Enter a valid current code to turn it off." };
  }
  await resetRateLimit(db, key);
  await db.update(users).set({ totpEnabled: false, totpSecret: null, lastTotpStep: null }).where(eq(users.id, u.id));
  invalidateSessionCache({ userId: u.id });
  await audit(db, { userId: u.id, userName: u.name, action: "auth.2fa_disabled", entity: "user", entityId: u.id });
  revalidatePath("/account");
  return { ok: true, message: "Two-step verification is off." };
}
