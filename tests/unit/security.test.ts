import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, demoFallbackAllowed, type DB } from "@/db";
import * as s from "@/db/schema";
import { assertSeedAllowed, seed } from "@/db/seed";
import { hit, isLimited, rateLimit, resetRateLimit } from "@/lib/rate-limit";
import { ipFromHeaders } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { base32Encode, matchTotpStep, totp } from "@/lib/totp";
import { consumeTotp } from "@/server/totp-use";
import { setDecision } from "@/server/ai";
import { requireAiConsent } from "@/server/ai-consent";
import { canAccessDocKind, hasClinicalAccess, isClinicalDocKind } from "@/lib/document-gate";
import { putSetting, getSetting } from "@/lib/settings";
import { config } from "@/proxy";

let db: DB;
beforeAll(async () => {
  db = await createTestDb(true);
});
afterEach(() => vi.unstubAllEnvs());

describe("#1 seed guard / #5 demo fallback", () => {
  it("refuses to seed demo accounts in production unless ALLOW_DEMO_SEED=1", () => {
    expect(() => assertSeedAllowed({ NODE_ENV: "production" })).toThrow(/ALLOW_DEMO_SEED/);
    expect(() => assertSeedAllowed({ NODE_ENV: "production", ALLOW_DEMO_SEED: "0" })).toThrow();
    expect(() => assertSeedAllowed({ NODE_ENV: "production", ALLOW_DEMO_SEED: "1" })).not.toThrow();
    expect(() => assertSeedAllowed({ NODE_ENV: "development" })).not.toThrow();
    expect(() => assertSeedAllowed({})).not.toThrow();
  });
  it("seed() on a real DB handle is blocked in production, but the in-memory demo DB still seeds", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(seed(db)).rejects.toThrow(/Refusing to seed/);
    const demo = await createTestDb(true); // inMemory seed is exempt
    expect((await demo.select().from(s.users)).length).toBeGreaterThan(5);
  });
  it("demo fallback is closed in production unless ALLOW_DEMO_FALLBACK=1", () => {
    expect(demoFallbackAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(demoFallbackAllowed({ NODE_ENV: "production", ALLOW_DEMO_FALLBACK: "1" })).toBe(true);
    expect(demoFallbackAllowed({ NODE_ENV: "development" })).toBe(true);
  });
});

describe("#2 document clinical gate", () => {
  it("classifies kinds", () => {
    for (const k of ["xray", "mri", "ct", "report", "prescription", "discharge", "photo"]) expect(isClinicalDocKind(k)).toBe(true);
    for (const k of ["consent", "other"]) expect(isClinicalDocKind(k)).toBe(false);
  });
  it("receptionist gets clinical documents only when the privacy setting allows it; nurse/physio/doctor/admin always", async () => {
    const priv = await getSetting(db, "privacy");
    await putSetting(db, "privacy", { ...priv, receptionCanViewClinical: false });
    expect(await hasClinicalAccess(db, "receptionist")).toBe(false);
    expect(await canAccessDocKind(db, "receptionist", "mri")).toBe(false);
    expect(await canAccessDocKind(db, "receptionist", "consent")).toBe(true);
    for (const r of ["admin", "doctor", "nurse", "physio"] as const) expect(await canAccessDocKind(db, r, "mri")).toBe(true);
    expect(await canAccessDocKind(db, "billing", "mri")).toBe(false);
    await putSetting(db, "privacy", { ...priv, receptionCanViewClinical: true });
    expect(await canAccessDocKind(db, "receptionist", "mri")).toBe(true);
    await putSetting(db, "privacy", { ...priv, receptionCanViewClinical: false });
  });
});

describe("#3 database-backed rate limits", () => {
  it("counts atomically, blocks past the limit, and is shared through the DB", async () => {
    const r = [];
    for (let i = 0; i < 5; i++) r.push((await rateLimit(db, "t:a", 3, 60_000)).ok);
    expect(r).toEqual([true, true, true, false, false]);
    const blocked = await rateLimit(db, "t:a", 3, 60_000);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect(blocked.retryAfterSec).toBeLessThanOrEqual(60);
    expect((await db.select().from(s.rateLimits).where(eq(s.rateLimits.key, "t:a"))).length).toBe(1);
  });
  it("is correct under concurrency", async () => {
    const res = await Promise.all(Array.from({ length: 20 }, () => rateLimit(db, "t:conc", 7, 60_000)));
    expect(res.filter((x) => x.ok).length).toBe(7);
  });
  it("hit / isLimited / resetRateLimit behave like the old in-memory API", async () => {
    expect((await isLimited(db, "t:b", 2)).limited).toBe(false);
    await hit(db, "t:b", 60_000);
    expect((await isLimited(db, "t:b", 2)).limited).toBe(false);
    await hit(db, "t:b", 60_000);
    expect((await isLimited(db, "t:b", 2)).limited).toBe(true);
    await resetRateLimit(db, "t:b");
    expect((await isLimited(db, "t:b", 2)).limited).toBe(false);
  });
  it("starts a fresh window after expiry", async () => {
    await rateLimit(db, "t:c", 1, 1000);
    expect((await rateLimit(db, "t:c", 1, 1000)).ok).toBe(false);
    await new Promise((r) => setTimeout(r, 2100));
    expect((await rateLimit(db, "t:c", 1, 1000)).ok).toBe(true);
  });
  it("trusts x-forwarded-for only on Vercel (rightmost hop)", () => {
    const h = (m: Record<string, string>) => (n: string) => m[n] ?? null;
    const spoof = h({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" });
    expect(ipFromHeaders(spoof, {})).toBe("unknown");
    expect(ipFromHeaders(spoof, { VERCEL: "1" })).toBe("1.2.3.4");
    expect(ipFromHeaders(h({}), { VERCEL: "1" })).toBe("unknown");
  });
});

describe("#6 safeNext", () => {
  const F = "/dashboard";
  it("accepts same-origin paths", () => {
    expect(safeNext("/patients/123?tab=x", F)).toBe("/patients/123?tab=x");
    expect(safeNext("/queue", F)).toBe("/queue");
  });
  it("rejects open-redirect and malformed values", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "/\\\\evil.com", "/a\\b", "https://evil.com", "evil.com", "", "/\tevil.com", "/\n/evil.com", "/\r/evil.com", "/a\u0000b", "/a\u007fb", undefined, null, 5])
      expect(safeNext(bad as unknown, F), String(bad)).toBe(F);
  });
});

describe("#7 AI decision is scoped to the owner", () => {
  it("only the owning user can update, others cannot", async () => {
    const [{ id: doc }] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "doctor")).limit(1);
    const [{ id: other }] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "billing")).limit(1);
    const [row] = await db.insert(s.aiInteractions).values({ feature: "structure", model: "m", userId: doc }).returning({ id: s.aiInteractions.id });
    expect(await setDecision(db, row.id, other, "rejected")).toBe(false);
    expect((await db.query.aiInteractions.findFirst({ where: eq(s.aiInteractions.id, row.id) }))?.decision).toBe("pending");
    expect(await setDecision(db, row.id, doc, "accepted")).toBe(true);
    expect((await db.query.aiInteractions.findFirst({ where: eq(s.aiInteractions.id, row.id) }))?.decision).toBe("accepted");
  });
});

describe("#4 AI consent gate", () => {
  it("403-equivalent without a consultation id, with an unknown one, or without consent", async () => {
    const c = (await db.select().from(s.consultations).limit(1))[0];
    expect((await requireAiConsent(db, undefined)).ok).toBe(false);
    expect((await requireAiConsent(db, "00000000-0000-4000-8000-00000000dead")).ok).toBe(false);
    await db.delete(s.consentRecords).where(and(eq(s.consentRecords.patientId, c.patientId), eq(s.consentRecords.purpose, "ai")));
    const noConsent = await requireAiConsent(db, c.id);
    expect(noConsent.ok).toBe(false);
    await db.insert(s.consentRecords).values({ patientId: c.patientId, purpose: "ai", status: "given" });
    const ok = await requireAiConsent(db, c.id);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.names.length).toBe(1);
  });
});

describe("#8 TOTP replay protection", () => {
  const SECRET = base32Encode(Buffer.from("12345678901234567890"));
  const now = 1_800_000_000_000;
  it("matchTotpStep refuses a step at or before the last used one", () => {
    const step = Math.floor(now / 30_000);
    expect(matchTotpStep(SECRET, totp(SECRET, now), now)).toBe(step);
    expect(matchTotpStep(SECRET, totp(SECRET, now), now, step)).toBeNull();
    expect(matchTotpStep(SECRET, totp(SECRET, now - 30_000), now, step)).toBeNull();
    expect(matchTotpStep(SECRET, totp(SECRET, now), now, step - 1)).toBe(step);
    expect(matchTotpStep(SECRET, "000000x", now)).toBeNull();
  });
  it("consumeTotp accepts a code once; replay and concurrent double-use fail", async () => {
    const [u] = await db.select().from(s.users).where(eq(s.users.role, "nurse")).limit(1);
    await db.update(s.users).set({ totpSecret: SECRET, totpEnabled: true, lastTotpStep: null }).where(eq(s.users.id, u.id));
    const fresh = async () => (await db.query.users.findFirst({ where: eq(s.users.id, u.id) }))!;
    const code = totp(SECRET, now);
    expect(await consumeTotp(db, await fresh(), code, now)).toBe(true);
    expect(await consumeTotp(db, await fresh(), code, now)).toBe(false); // replay, fresh row
    expect(await consumeTotp(db, { ...(await fresh()), lastTotpStep: null }, code, now)).toBe(false); // stale row, atomic UPDATE still blocks
    expect(await consumeTotp(db, await fresh(), totp(SECRET, now + 30_000), now + 30_000)).toBe(true); // next step works
    // concurrent: two requests, same new code, both with a stale copy of the row
    const stale = await fresh();
    const code2 = totp(SECRET, now + 60_000);
    const res = await Promise.all([consumeTotp(db, stale, code2, now + 60_000), consumeTotp(db, stale, code2, now + 60_000)]);
    expect(res.filter(Boolean).length).toBe(1);
  });
});

describe("#11 proxy matcher", () => {
  const re = new RegExp("^" + config.matcher[0] + "$");
  it("exempts exactly the public paths", () => {
    for (const p of ["/login", "/login/2fa", "/book", "/book/", "/brand/logo.png", "/icon.png", "/apple-icon.png", "/api/public/booking", "/api/health", "/_next/static/chunks/a.js", "/_next/image", "/favicon.ico", "/robots.txt"])
      expect(re.test(p), p).toBe(false);
  });
  it("gates everything else, including look-alike prefixes", () => {
    for (const p of ["/bookings", "/bookmark", "/login-audit", "/loginx", "/book-keeping", "/api/healthz", "/api/publicx", "/brandx/a", "/dashboard", "/patients/1", "/api/documents/1", "/icon.png.bak", "/robots.txt2", "/"])
      expect(re.test(p), p).toBe(true);
  });
});
