import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { userSessions, users } from "@/db/schema";
import { and, isNull } from "drizzle-orm";
import { getSetting } from "./settings";
import { timed } from "./perf";
import { can, type Permission, type Role } from "./permissions";

export const SESSION_COOKIE = "mcms_session";
const SESSION_HOURS = 12;

export function authSecretBytes(env: Record<string, string | undefined> = process.env) {
  const s = env.AUTH_SECRET;
  if (!s || s.length < 32) {
    // Any production host (not only Vercel) must have a real secret; the dev fallback is never used there.
    if (env.NODE_ENV === "production") throw new Error("AUTH_SECRET must be set (>= 32 chars) in production");
    return new TextEncoder().encode("dev-only-insecure-secret-change-me-0123456789");
  }
  return new TextEncoder().encode(s);
}

const secret = () => authSecretBytes();

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  regNo: string;
  qualification: string;
  department: string;
  branchId: string | null;
  totpEnabled: boolean;
  sessionId: string;
};

export async function createSessionCookie(u: { id: string; role: Role; sessionVersion: number }, meta: { ip?: string; userAgent?: string } = {}) {
  const db = await getDb();
  const [row] = await db
    .insert(userSessions)
    .values({ userId: u.id, ip: (meta.ip ?? "").slice(0, 64), userAgent: (meta.userAgent ?? "").slice(0, 200) })
    .returning({ id: userSessions.id });
  const token = await new SignJWT({ role: u.role, v: u.sessionVersion, sid: row.id })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(u.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret());
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  return row.id;
}

const PENDING_COOKIE = "mcms_2fa";

/** Short-lived marker that the password step passed and a TOTP code is still required. */
export async function setPending2fa(userId: string) {
  const token = await new SignJWT({ purpose: "2fa" }).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime("5m").sign(secret());
  const jar = await cookies();
  jar.set(PENDING_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 300 });
}

export async function readPending2fa(): Promise<string | null> {
  const jar = await cookies();
  const t = jar.get(PENDING_COOKIE)?.value;
  if (!t) return null;
  try {
    const { payload } = await jwtVerify(t, secret(), { algorithms: ["HS256"] });
    return payload.purpose === "2fa" && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function clearPending2fa() {
  const jar = await cookies();
  jar.delete(PENDING_COOKIE);
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** Current user (validated against the DB on every request: active + session version). */
/**
 * Per-instance cache of validated sessions (sid -> user) so most requests need no DB round
 * trip for auth. Logout/revocation on this instance invalidates immediately; other instances
 * pick up revocations, deactivations and password changes within SESSION_CACHE_MS.
 */
const SESSION_CACHE_MS = 30_000;
const sessionCache = new Map<string, { user: SessionUser; v: number; until: number }>();

export function invalidateSessionCache(filter?: { sid?: string; userId?: string }) {
  if (!filter) return sessionCache.clear();
  for (const [k, e] of sessionCache) if (k === filter.sid || e.user.id === filter.userId) sessionCache.delete(k);
}

export const getUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    const sid = typeof payload.sid === "string" ? payload.sid : "";
    if (!payload.sub || !sid) return null;
    const hit = sessionCache.get(sid);
    if (hit && hit.until > Date.now() && hit.user.id === payload.sub && hit.v === payload.v) return hit.user;
    const db = await getDb();
    const [row] = await db
      .select({ u: users, lastSeenAt: userSessions.lastSeenAt })
      .from(userSessions)
      .innerJoin(users, eq(users.id, userSessions.userId))
      .where(and(eq(userSessions.id, sid), eq(userSessions.userId, payload.sub), isNull(userSessions.revokedAt)))
      .limit(1);
    const u = row?.u;
    if (!u || !u.active || u.sessionVersion !== payload.v) {
      sessionCache.delete(sid);
      return null;
    }
    if (Date.now() - row.lastSeenAt.getTime() > 5 * 60_000) {
      // Fire-and-forget: the "last active" stamp must not slow the request down.
      db.update(userSessions).set({ lastSeenAt: new Date() }).where(eq(userSessions.id, sid)).catch(() => {});
    }
    const user: SessionUser = {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      regNo: u.regNo,
      qualification: u.qualification,
      department: u.department,
      branchId: u.branchId,
      totpEnabled: u.totpEnabled,
      sessionId: sid,
    };
    if (sessionCache.size > 2000) sessionCache.clear();
    sessionCache.set(sid, { user, v: u.sessionVersion, until: Date.now() + SESSION_CACHE_MS });
    return user;
  } catch {
    return null;
  }
});

export class AuthzError extends Error {
  constructor(message = "You do not have permission to do this.") {
    super(message);
    this.name = "AuthzError";
  }
}

/** For pages: redirect to login when signed out, to /forbidden when the role lacks the permission. */
export async function requirePage(perm?: Permission): Promise<SessionUser> {
  const u = await timed("auth.getUser", getUser());
  if (!u) redirect("/login");
  if (await mustEnrol2fa(u)) redirect("/account?enrol=1");
  if (perm && !can(u.role, perm)) redirect("/forbidden");
  return u;
}

/** Admins must set up 2FA when Settings → Security requires it. */
export const mustEnrol2fa = cache(async (u: SessionUser) => {
  if (u.role !== "admin" || u.totpEnabled) return false;
  const sec = await getSetting(await getDb(), "security");
  return sec.requireAdmin2fa;
});

/** For server actions and route handlers: throws AuthzError instead of redirecting. */
export async function requirePerm(perm: Permission): Promise<SessionUser> {
  const u = await getUser();
  if (!u) throw new AuthzError("Your session has expired. Please sign in again.");
  if (!can(u.role, perm)) throw new AuthzError();
  return u;
}

/**
 * Client IP for rate limiting and audit. `x-forwarded-for` is attacker-controlled everywhere except
 * behind Vercel's edge, which overwrites it, so it is trusted only when VERCEL is set (and then the
 * rightmost hop is used). Elsewhere every caller shares the "unknown" bucket (strict, not spoofable).
 */
export function ipFromHeaders(get: (name: string) => string | null, env: Record<string, string | undefined> = process.env): string {
  if (!env.VERCEL) return "unknown";
  const hops = (get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return hops[hops.length - 1] ?? get("x-real-ip")?.trim() ?? "unknown";
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return ipFromHeaders((n) => h.get(n));
}
