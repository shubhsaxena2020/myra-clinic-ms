import { drizzle as drizzlePg, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;

/**
 * Demo mode: no DATABASE_URL configured. The app then runs on an in-memory PGlite
 * Postgres that migrates and seeds itself with clearly-labelled DEMO data on cold start.
 * Data is per server instance and resets on redeploy/cold start.
 */
const g = globalThis as unknown as { __mcmsDb?: Promise<DB>; __mcmsMode?: "postgres" | "demo" | "demo-fallback" };

export const isDemoMode = () => (g.__mcmsMode ? g.__mcmsMode !== "postgres" : !process.env.DATABASE_URL);
export const dbMode = () => g.__mcmsMode ?? (process.env.DATABASE_URL ? "postgres" : "demo");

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
  await seed(db);
  return db;
}

async function create(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const client = postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 3), prepare: false, idle_timeout: 10, connect_timeout: 10 });
    try {
      await client`select 1`;
      g.__mcmsMode = "postgres";
      return drizzlePg(client, { schema });
    } catch (e) {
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

export function getDb(): Promise<DB> {
  if (!g.__mcmsDb) {
    g.__mcmsDb = create().catch((e) => {
      g.__mcmsDb = undefined;
      throw e;
    });
  }
  return g.__mcmsDb;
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
    await seed(db);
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
