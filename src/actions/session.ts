"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { clearSessionCookie, clientIp, createSessionCookie, getUser } from "@/lib/auth";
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
  // Only failed attempts count: 20 per IP per 10 min, 5 per account per 5 min.
  const ipKey = `login-fail-ip:${ip}`;
  const userKey = `login-fail-user:${email}`;
  const rlIp = isLimited(ipKey, 20);
  const rlUser = isLimited(userKey, 5);
  if (rlIp.limited || rlUser.limited) {
    return { error: `Too many failed sign-in attempts. Try again in ${Math.max(rlIp.retryAfterSec, rlUser.retryAfterSec)} seconds.` };
  }
  const db = await getDb();
  const u = await db.query.users.findFirst({ where: eq(users.email, email) });
  const ok = await bcrypt.compare(password, u?.passwordHash ?? getDummyHash());
  if (!u || !ok || !u.active) {
    hit(ipKey, 10 * 60_000);
    hit(userKey, 5 * 60_000);
    await audit(db, { action: "auth.login_failed", entity: "user", entityId: u?.id ?? "", ip });
    return { error: "Incorrect email or password." };
  }
  resetRateLimit(userKey);
  await createSessionCookie(u);
  await audit(db, { userId: u.id, userName: u.name, action: "auth.login", entity: "user", entityId: u.id, ip });
  const next = String(fd.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : u.role === "doctor" ? "/queue" : u.role === "receptionist" ? "/reception" : "/dashboard");
}

export async function logoutAction() {
  const u = await getUser();
  if (u) {
    const db = await getDb();
    await audit(db, { userId: u.id, userName: u.name, action: "auth.logout", entity: "user", entityId: u.id });
  }
  await clearSessionCookie();
  redirect("/login");
}

export async function setLangAction(fd: FormData) {
  const lang = fd.get("lang") === "hi" ? "hi" : "en";
  const jar = await cookies();
  jar.set("lang", lang, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
}
