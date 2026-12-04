import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { DB } from "@/db";
import { users } from "@/db/schema";
import { matchTotpStep } from "@/lib/totp";
import { openSecret } from "@/lib/secret-box";

/**
 * Verify a TOTP code for a user and burn its time step in one atomic UPDATE, so the same code
 * (or an older one) can never be accepted twice, even by two concurrent requests.
 */
export async function consumeTotp(db: DB, user: { id: string; totpSecret: string | null; lastTotpStep: number | null }, code: string, at = Date.now()): Promise<boolean> {
  if (!user.totpSecret) return false;
  const step = matchTotpStep(openSecret(user.totpSecret), code, at, user.lastTotpStep);
  if (step === null) return false;
  const won = await db
    .update(users)
    .set({ lastTotpStep: step })
    .where(and(eq(users.id, user.id), or(isNull(users.lastTotpStep), lt(users.lastTotpStep, step))))
    .returning({ id: users.id });
  return won.length === 1;
}
