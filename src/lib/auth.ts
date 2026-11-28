import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { can, type Permission, type Role } from "./permissions";

export const SESSION_COOKIE = "mcms_session";
const SESSION_HOURS = 12;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) {
    if (process.env.NODE_ENV === "production" && process.env.VERCEL) {
      throw new Error("AUTH_SECRET must be set (>= 32 chars) in production");
    }
    return new TextEncoder().encode("dev-only-insecure-secret-change-me-0123456789");
  }
  return new TextEncoder().encode(s);
}

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  regNo: string;
  qualification: string;
  department: string;
  branchId: string | null;
};

export async function createSessionCookie(u: { id: string; role: Role; sessionVersion: number }) {
  const token = await new SignJWT({ role: u.role, v: u.sessionVersion })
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
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** Current user (validated against the DB on every request: active + session version). */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub) return null;
    const db = await getDb();
    const u = await db.query.users.findFirst({ where: eq(users.id, payload.sub) });
    if (!u || !u.active || u.sessionVersion !== payload.v) return null;
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      regNo: u.regNo,
      qualification: u.qualification,
      department: u.department,
      branchId: u.branchId,
    };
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
  const u = await getUser();
  if (!u) redirect("/login");
  if (perm && !can(u.role, perm)) redirect("/forbidden");
  return u;
}

/** For server actions and route handlers: throws AuthzError instead of redirecting. */
export async function requirePerm(perm: Permission): Promise<SessionUser> {
  const u = await getUser();
  if (!u) throw new AuthzError("Your session has expired. Please sign in again.");
  if (!can(u.role, perm)) throw new AuthzError();
  return u;
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
}
