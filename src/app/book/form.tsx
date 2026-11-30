"use client";

import { useState } from "react";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";

export function BookingForm({ min, max, renderedAt, phone }: { min: string; max: string; renderedAt: number; phone: string }) {
  const [state, setState] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const form = e.currentTarget;
        const data = Object.fromEntries(new FormData(form).entries());
        try {
          const r = await fetch("/api/public/booking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
          const j = await r.json();
          setState({ tone: j.ok ? "success" : "error", text: j.message });
          if (j.ok) form.reset();
        } catch {
          setState({ tone: "error", text: `Network error. Please call ${phone}.` });
        } finally {
          setBusy(false);
        }
      }}
    >
      <input type="hidden" name="ts" value={renderedAt} />
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Company
          <input name="company" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <Field label="Full name">
        <Input name="name" required minLength={2} maxLength={80} autoComplete="name" />
      </Field>
      <Field label="Mobile number">
        <Input name="phone" required inputMode="tel" maxLength={14} autoComplete="tel" />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Preferred date">
          <Input name="preferredDate" type="date" min={min} max={max} />
        </Field>
        <Field label="Session">
          <Select name="preferredSession" defaultValue="">
            <option value="">Any</option>
            <option value="Morning">Morning</option>
            <option value="Evening">Evening</option>
          </Select>
        </Field>
      </div>
      <Field label="Problem (optional)">
        <Textarea name="reason" maxLength={300} />
      </Field>
      {state && <Alert tone={state.tone}>{state.text}</Alert>}
      <Button type="submit" className="w-full" size="lg" disabled={busy} data-testid="book-request">
        {busy ? "Sending…" : "Request appointment"}
      </Button>
    </form>
  );
}
