/** Seeds the DEMO performance fixture (busy future month) into the configured Postgres. */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { seedPerf } from "../src/db/seed-perf";
import { migrateDbUrl } from "../src/db/url";

async function main() {
  const url = migrateDbUrl();
  if (!url) throw new Error("Set MIGRATE_DATABASE_URL, POSTGRES_URL_NON_POOLING or DATABASE_URL");
  const client = postgres(url, { max: 1, max_pipeline: 1, prepare: false });
  console.log(await seedPerf(drizzle(client, { schema })));
  await client.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
