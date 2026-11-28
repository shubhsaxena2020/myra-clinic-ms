"use client";

import { useActionState } from "react";
import { verify2faAction } from "@/actions/session";
import { Alert, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/form";

export function TwoFactorForm({ next }: { next: string }) {
  const [state, action] = useActionState(verify2faAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next} />
      <Field label="Authentication code" htmlFor="code">
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus />
      </Field>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <SubmitButton className="w-full" size="lg" pendingText="Verifying…">
        Verify
      </SubmitButton>
    </form>
  );
}
