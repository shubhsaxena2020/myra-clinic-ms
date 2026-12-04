import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type DB } from "@/db";
import * as s from "@/db/schema";
import { DEMO_IDS } from "@/db/seed";
import { isSealed, openSecret, sealSecret } from "@/lib/secret-box";
import { newTotpSecret, totp } from "@/lib/totp";
import { consumeTotp } from "@/server/totp-use";
import { authSecretBytes } from "@/lib/auth";
import { readLimited } from "@/lib/read-limited";
import { createBookingRequest, MAX_PENDING_REQUESTS } from "@/server/bookings";

const KEY_A = Buffer.alloc(32, 1).toString("base64");
const KEY_B = Buffer.alloc(32, 2).toString("hex");
const envA = { TOTP_ENC_KEY: KEY_A, NODE_ENV: "production" };

describe("TOTP secret encryption at rest (#8)", () => {
  it("round-trips with a versioned prefix and a fresh IV each time", () => {
    const plain = newTotpSecret();
    const a = sealSecret(plain, envA);
    const b = sealSecret(plain, envA);
    expect(a.startsWith("enc:v1:")).toBe(true);
    expect(isSealed(a)).toBe(true);
    expect(a).not.toContain(plain);
    expect(a).not.toBe(b);
    expect(openSecret(a, envA)).toBe(plain);
  });
  it("reads legacy plaintext rows unchanged, with or without a key", () => {
    const plain = newTotpSecret();
    expect(openSecret(plain, envA)).toBe(plain);
    expect(openSecret(plain, { NODE_ENV: "production" })).toBe(plain);
  });
  it("fails with the wrong key, a tampered value, a missing key (prod) and a bad key length", () => {
    const sealed = sealSecret(newTotpSecret(), envA);
    expect(() => openSecret(sealed, { TOTP_ENC_KEY: KEY_B, NODE_ENV: "production" })).toThrow();
    const [iv, ct, tag] = sealed.slice(7).split(".");
    const flipped = (ct[0] === "A" ? "B" : "A") + ct.slice(1);
    expect(() => openSecret(`enc:v1:${iv}.${flipped}.${tag}`, envA)).toThrow();
    expect(() => openSecret(sealed, { NODE_ENV: "production" })).toThrow(/TOTP_ENC_KEY/);
    expect(() => sealSecret("x", { NODE_ENV: "production" })).toThrow(/TOTP_ENC_KEY/);
    expect(() => sealSecret("x", { TOTP_ENC_KEY: "c2hvcnQ=", NODE_ENV: "production" })).toThrow(/32 bytes/);
    expect(() => openSecret("enc:v1:garbage", envA)).toThrow();
  });
  it("accepts a 64-char hex key and uses a dev key only outside production", () => {
    const hex = { TOTP_ENC_KEY: KEY_B, NODE_ENV: "production" };
    expect(openSecret(sealSecret("ABC", hex), hex)).toBe("ABC");
    expect(openSecret(sealSecret("ABC", { NODE_ENV: "test" }), { NODE_ENV: "test" })).toBe("ABC");
  });
});

describe("consumeTotp with stored secrets", () => {
  let db: DB;
  beforeAll(async () => {
    db = await createTestDb(true);
  });
  it("verifies both an encrypted and a legacy plaintext stored secret, and still blocks replay", async () => {
    const at = Date.now();
    for (const stored of [undefined, "plain"] as const) {
      const plain = newTotpSecret();
      const val = stored === "plain" ? plain : sealSecret(plain);
      await db.update(s.users).set({ totpSecret: val, lastTotpStep: null }).where(eq(s.users.id, DEMO_IDS.drRaj));
      const row = (await db.query.users.findFirst({ where: eq(s.users.id, DEMO_IDS.drRaj) }))!;
      expect(stored === "plain" ? row.totpSecret === plain : isSealed(row.totpSecret!)).toBe(true);
      expect(await consumeTotp(db, row, "000000", at)).toBe(false);
      expect(await consumeTotp(db, row, totp(plain, at), at)).toBe(true);
      const again = (await db.query.users.findFirst({ where: eq(s.users.id, DEMO_IDS.drRaj) }))!;
      expect(await consumeTotp(db, again, totp(plain, at), at)).toBe(false);
    }
  });
});

describe("AUTH_SECRET handling (#10)", () => {
  it("throws on any production host without a real secret, not only Vercel", () => {
    expect(() => authSecretBytes({ NODE_ENV: "production" })).toThrow(/AUTH_SECRET/);
    expect(() => authSecretBytes({ NODE_ENV: "production", AUTH_SECRET: "short" })).toThrow(/AUTH_SECRET/);
    expect(() => authSecretBytes({ NODE_ENV: "production", VERCEL: "1" })).toThrow(/AUTH_SECRET/);
  });
  it("accepts a >=32 char secret in production and keeps the dev fallback outside it", () => {
    const sec = "x".repeat(32);
    expect(new TextDecoder().decode(authSecretBytes({ NODE_ENV: "production", AUTH_SECRET: sec }))).toBe(sec);
    expect(authSecretBytes({ NODE_ENV: "development" }).length).toBeGreaterThan(32);
  });
});

describe("public booking hardening (#13)", () => {
  let db: DB;
  beforeAll(async () => {
    db = await createTestDb(true);
  });
  it("drops a request that omits the time-trap timestamp", async () => {
    expect(await createBookingRequest(db, { name: "No Ts", phone: "9000066601" })).toBe("dropped");
    expect(await createBookingRequest(db, { name: "Has Ts", phone: "9000066602", ts: Date.now() - 10_000 })).toBe("created");
  });
  it("stops creating rows once the pending ceiling is reached", async () => {
    const [{ n }] = await db.select({ n: (await import("drizzle-orm")).sql<number>`count(*)::int` }).from(s.bookingRequests).where(eq(s.bookingRequests.status, "pending"));
    const rows = Array.from({ length: MAX_PENDING_REQUESTS - n }, (_, i) => ({ name: "Fill", phone: `91000${String(i).padStart(5, "0")}` }));
    if (rows.length) await db.insert(s.bookingRequests).values(rows);
    expect(await createBookingRequest(db, { name: "Over Cap", phone: "9000066699", ts: Date.now() - 10_000 })).toBe("dropped");
  });
  it("readLimited caps a chunked body that has no Content-Length", async () => {
    const mk = (n: number) =>
      new Request("http://x/", {
        method: "POST",
        duplex: "half",
        body: new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array(n));
            c.close();
          },
        }),
      } as RequestInit);
    expect(mk(100).headers.get("content-length")).toBeNull();
    expect((await readLimited(mk(100), 4096))?.length).toBe(100);
    expect(await readLimited(mk(5000), 4096)).toBeNull();
    expect(await readLimited(new Request("http://x/", { method: "POST", headers: { "content-length": "9999" }, body: "a" }), 4096)).toBeNull();
  });
});
