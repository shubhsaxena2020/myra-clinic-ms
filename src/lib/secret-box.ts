import { createCipheriv, createHash, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encryption at rest for small secrets (TOTP seeds). AES-256-GCM, key from TOTP_ENC_KEY
 * (32 bytes, base64 or 64 hex chars). Stored form: `enc:v1:<iv>.<ciphertext>.<tag>` (base64url).
 * Values without the prefix are legacy plaintext and are returned unchanged by openSecret, so rows
 * written before encryption keep working until scripts/encrypt-totp-secrets.ts rewrites them.
 */
const PREFIX = "enc:v1:";

export const isSealed = (v: string) => v.startsWith(PREFIX);

function key(env: Record<string, string | undefined>): Buffer {
  const raw = env.TOTP_ENC_KEY?.trim();
  if (!raw) {
    // Local dev, tests and CI only; production must configure a real key.
    if (env.NODE_ENV !== "production") return createHash("sha256").update("myra-dev-only-totp-key").digest();
    throw new Error("TOTP_ENC_KEY is not set");
  }
  const k = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("TOTP_ENC_KEY must be 32 bytes (base64 or 64 hex chars)");
  return k;
}

export function sealSecret(plain: string, env: Record<string, string | undefined> = process.env): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(env), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return PREFIX + [iv, ct, c.getAuthTag()].map((b) => b.toString("base64url")).join(".");
}

/** Decrypts a sealed value (throws on a wrong key or tampering); legacy plaintext is returned as is. */
export function openSecret(stored: string, env: Record<string, string | undefined> = process.env): string {
  if (!isSealed(stored)) return stored;
  const [iv, ct, tag] = stored.slice(PREFIX.length).split(".").map((s) => Buffer.from(s, "base64url"));
  if (!iv || !ct || !tag || iv.length !== 12 || tag.length !== 16) throw new Error("Malformed encrypted secret");
  const d = createDecipheriv("aes-256-gcm", key(env), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString("utf8");
}
