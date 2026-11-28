import { describe, it, expect, beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDb, nextCounter, type DB } from "@/db";
import * as s from "@/db/schema";

let db: DB;
beforeAll(async () => {
  db = await createTestDb(true);
});

describe("database + seed", () => {
  it("migrates and seeds DEMO data", async () => {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.patients);
    expect(n).toBeGreaterThan(20);
    const users = await db.select().from(s.users);
    expect(users.map((u) => u.role).sort()).toEqual(["admin", "billing", "doctor", "doctor", "nurse", "physio", "receptionist"]);
    const pts = await db.select().from(s.patients);
    expect(pts.every((p) => p.isDemo && p.uhid.startsWith("DEMO-"))).toBe(true);
  });

  it("counters are atomic under concurrency (no duplicate tokens)", async () => {
    const results = await Promise.all(Array.from({ length: 25 }, () => nextCounter(db, "token:test")));
    expect(new Set(results).size).toBe(25);
    expect(Math.max(...results)).toBe(25);
  });
});
