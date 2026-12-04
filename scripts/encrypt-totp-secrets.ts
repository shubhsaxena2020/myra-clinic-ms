/**
 * One-off: encrypts legacy plaintext users.totp_secret values with TOTP_ENC_KEY (AES-256-GCM).
 * Idempotent (already-sealed rows are skipped). Dry run by default; pass --apply to write.
 * Uses DATABASE_URL / MIGRATE_DATABASE_URL like the other scripts, so check which database that is first.
 *   TOTP_ENC_KEY=... npx tsx scripts/encrypt-totp-secrets.ts [--apply]
 */
import postgres from "postgres";
import { migrateDbUrl } from "../src/db/url";
import { isSealed, openSecret, sealSecret } from "../src/lib/secret-box";

async function main() {
  const url = migrateDbUrl();
  if (!url) throw new Error("Set MIGRATE_DATABASE_URL or DATABASE_URL");
  if (!process.env.TOTP_ENC_KEY) throw new Error("Set TOTP_ENC_KEY (a dev fallback key must never encrypt real data)");
  const apply = process.argv.includes("--apply");
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  const rows = await sql<{ id: string; totp_secret: string }[]>`select id, totp_secret from users where totp_secret is not null`;
  let sealed = 0;
  let skipped = 0;
  for (const r of rows) {
    if (isSealed(r.totp_secret)) {
      skipped++;
      continue;
    }
    const enc = sealSecret(r.totp_secret);
    if (openSecret(enc) !== r.totp_secret) throw new Error(`round-trip failed for user ${r.id}; aborting`);
    if (apply) await sql`update users set totp_secret = ${enc} where id = ${r.id} and totp_secret = ${r.totp_secret}`;
    sealed++;
  }
  console.log(`${apply ? "encrypted" : "would encrypt"} ${sealed} secret(s); ${skipped} already encrypted; ${rows.length} total with a secret${apply ? "" : " (dry run, pass --apply to write)"}`);
  await sql.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
