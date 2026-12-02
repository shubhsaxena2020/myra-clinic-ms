/** Creates today's DEMO queue in a persistent demo database (idempotent). */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { seedTodayQueue } from "../src/db/seed-today";
import { migrateDbUrl } from "../src/db/url";

async function main() {
  const url = migrateDbUrl();
  if (!url) throw new Error("Set MIGRATE_DATABASE_URL, POSTGRES_URL_NON_POOLING or DATABASE_URL");
  const client = postgres(url, { max: 1, max_pipeline: 1, prepare: false });
  console.log(await seedTodayQueue(drizzle(client, { schema })));
  await client.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
