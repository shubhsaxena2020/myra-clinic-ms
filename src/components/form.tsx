"use client";

import * as React from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Alert, Button, type BtnVariant } from "./ui";
import type { ActionState } from "@/lib/action";

export function SubmitButton({ children, variant = "primary", size = "md", className, pendingText, ...rest }: { children: React.ReactNode; variant?: BtnVariant; size?: "sm" | "md" | "lg"; className?: string; pendingText?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size={size} className={className} disabled={pending} aria-busy={pending} {...rest}>
      {pending ? (pendingText ?? "Saving…") : children}
    </Button>
  );
}

export function FormMessage({ state }: { state: ActionState | undefined }) {
  if (!state) return null;
  if (state.error) return <Alert tone="error">{state.error}</Alert>;
  if (state.ok && state.message) return <Alert tone="success">{state.message}</Alert>;
  return null;
}

/** A form wired to a server action with inline error display. */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: React.ReactNode | ((state: ActionState) => React.ReactNode);
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, {} as ActionState);
  const ref = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => {
    if (resetOnSuccess && state.ok) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {typeof children === "function" ? children(state) : children}
      <div className="mt-3 empty:hidden">
        <FormMessage state={state} />
      </div>
    </form>
  );
}

/** Small inline action button (e.g. queue transitions) that posts hidden fields. */
export function InlineAction({
  action,
  fields,
  label,
  variant = "secondary",
  confirm,
  size = "sm",
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  fields: Record<string, string>;
  label: string;
  variant?: BtnVariant;
  confirm?: string;
  size?: "sm" | "md";
}) {
  const [state, formAction] = useActionState(action, {} as ActionState);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className="inline"
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton variant={variant} size={size} pendingText="…">
        {label}
      </SubmitButton>
      {state.error && <span className="ml-2 text-xs text-red-600" role="alert">{state.error}</span>}
    </form>
  );
}
