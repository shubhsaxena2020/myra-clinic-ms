import { drizzle as drizzlePg, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import { appDbUrl } from "./url";

export type DB = PostgresJsDatabase<typeof schema>;

/**
 * Demo mode: no DATABASE_URL configured. The app then runs on an in-memory PGlite
 * Postgres that migrates and seeds itself with clearly-labelled DEMO data on cold start.
 * Data is per server instance and resets on redeploy/cold start.
 */
type Pg = ReturnType<typeof postgres>;
const g = globalThis as unknown as {
  __mcmsDb?: Promise<DB>;
  __mcmsMode?: "postgres" | "demo" | "demo-fallback";
  __mcmsPg?: { client: Pg; lastUsed: number };
  __mcmsEverConnected?: boolean;
};

/** After this much idleness the pool is replaced rather than trusted (see getDb). */
const IDLE_RECYCLE_MS = 5_000;

export const isDemoMode = () => (g.__mcmsMode ? g.__mcmsMode !== "postgres" : !appDbUrl());
export const dbMode = () => g.__mcmsMode ?? (appDbUrl() ? "postgres" : "demo");

/** Falling back to the in-memory demo DB is allowed outside production, or when explicitly opted in. */
export function demoFallbackAllowed(env: Record<string, string | undefined> = process.env) {
  return env.NODE_ENV !== "production" || env.ALLOW_DEMO_FALLBACK === "1";
}

async function createPglite(): Promise<DB> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrations } = await import("./migrations.generated");
  const client = new PGlite();
  for (const m of migrations) {
    for (const stmt of m.statements) await client.exec(stmt);
  }
  const db = drizzle(client, { schema }) as unknown as DB;
  const { seed } = await import("./seed");
  await seed(db, { inMemory: true });
  if (process.env.SEED_PERF === "1") {
    const { seedPerf } = await import("./seed-perf");
    await seedPerf(db);
  }
  return db;
}

async function create(): Promise<DB> {
  const url = appDbUrl();
  if (url) {
    // max_pipeline 1: Supabase's transaction pooler (Supavisor, :6543) hangs when two queries are
    // pipelined on one connection (found on Gaurav Classes, 2 Dec 2026).
    const client = postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 5), prepare: false, idle_timeout: 60, max_lifetime: 600, connect_timeout: 8, max_pipeline: 1 });
    try {
      const t = performance.now();
      await client`select 1`;
      console.log(`perf db.connect ${Math.round(performance.now() - t)}ms`);
      g.__mcmsMode = "postgres";
      g.__mcmsEverConnected = true;
      g.__mcmsPg = { client, lastUsed: Date.now() };
      return drizzlePg(client, { schema });
    } catch (e) {
      // After a successful connection, never silently switch a live instance to demo data.
      if (g.__mcmsEverConnected) {
        await client.end({ timeout: 1 }).catch(() => {});
        throw e;
      }
      // Production fails closed: a demo DB has known passwords. Opt in with ALLOW_DEMO_FALLBACK=1.
      if (!demoFallbackAllowed()) {
        await client.end({ timeout: 1 }).catch(() => {});
        throw e;
      }
      // Keep the app usable (clearly labelled) if the database is unreachable or was deleted.
      console.error("DATABASE_URL unreachable, falling back to demo mode:", (e as Error).name);
      await client.end({ timeout: 1 }).catch(() => {});
      g.__mcmsMode = "demo-fallback";
      return createPglite();
    }
  }
  g.__mcmsMode = "demo";
  return createPglite();
}

function connect(): Promise<DB> {
  if (!g.__mcmsDb) {
    g.__mcmsDb = create().catch((e) => {
      g.__mcmsDb = undefined;
      throw e;
    });
  }
  return g.__mcmsDb;
}

/**
 * Serverless instances are frozen between requests and pooled sockets can die while frozen;
 * a query on such a socket hangs until a TCP timeout (we measured ~10 s navigations, and a
 * single ping is not enough because parallel queries fan out to other dead sockets). So
 * after IDLE_RECYCLE_MS without use we replace the whole pool. A fresh connection costs
 * ~25 ms when the function runs in the same region as the database.
 */
export async function getDb(): Promise<DB> {
  const pg = g.__mcmsPg;
  if (pg && Date.now() - pg.lastUsed > IDLE_RECYCLE_MS) {
    console.log(`perf db.recycle idle=${Date.now() - pg.lastUsed}ms`);
    pg.client.end({ timeout: 0 }).catch(() => {});
    g.__mcmsPg = undefined;
    g.__mcmsDb = undefined;
  }
  const db = await connect();
  if (g.__mcmsPg) g.__mcmsPg.lastUsed = Date.now();
  return db;
}

/** For tests: a fresh isolated in-memory database. */
export async function createTestDb(withSeed = true): Promise<DB> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrations } = await import("./migrations.generated");
  const client = new PGlite();
  for (const m of migrations) for (const stmt of m.statements) await client.exec(stmt);
  const db = drizzle(client, { schema }) as unknown as DB;
  if (withSeed) {
    const { seed } = await import("./seed");
    await seed(db, { inMemory: true });
  }
  return db;
}

/** Atomic, concurrency-safe counter (UHID, tokens, invoice/receipt/Rx numbers). */
export async function nextCounter(db: DB, key: string): Promise<number> {
  const rows = await db.execute<{ value: number }>(
    sql`INSERT INTO counters (key, value) VALUES (${key}, 1)
        ON CONFLICT (key) DO UPDATE SET value = counters.value + 1
        RETURNING value`,
  );
  const list = Array.isArray(rows) ? rows : (rows as unknown as { rows: { value: number }[] }).rows;
  return Number(list[0].value);
}

export { schema };
