"use client";

import { useRef, useState, useActionState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Field, Input, Select } from "./ui";
import { SubmitButton } from "./form";
import type { ActionState } from "@/lib/action";

export function UploadDocument({ patientId }: { patientId: string }) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      ref={ref}
      className="grid gap-2 sm:grid-cols-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        const fd = new FormData(e.currentTarget);
        fd.set("patientId", patientId);
        try {
          const r = await fetch("/api/documents", { method: "POST", body: fd });
          const j = await r.json();
          if (!r.ok) setMsg({ tone: "error", text: j.error ?? "Upload failed" });
          else {
            setMsg({ tone: "success", text: "Uploaded." });
            ref.current?.reset();
            router.refresh();
          }
        } catch {
          setMsg({ tone: "error", text: "Network error - try again." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="File (JPEG/PNG/PDF, max 4 MB)" className="sm:col-span-2">
        <input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required className="block w-full text-sm file:mr-2 file:rounded file:border-0 file:bg-teal-50 file:px-2 file:py-1.5 file:text-teal-800" />
      </Field>
      <Field label="Type">
        <Select name="kind" defaultValue="xray">
          <option value="xray">X-ray</option>
          <option value="mri">MRI</option>
          <option value="ct">CT</option>
          <option value="report">Lab / report</option>
          <option value="prescription">Old prescription</option>
          <option value="discharge">Discharge summary</option>
          <option value="photo">Clinical photo</option>
          <option value="consent">Signed consent</option>
          <option value="other">Other</option>
        </Select>
      </Field>
      <Field label="Title / body part">
        <Input name="title" placeholder="e.g. Knee AP R" maxLength={120} />
      </Field>
      <div className="flex items-end">
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Uploading…" : "Upload"}
        </Button>
      </div>
      {msg && (
        <Alert tone={msg.tone} className="sm:col-span-5">
          {msg.text}
        </Alert>
      )}
    </form>
  );
}

export function PromForm({
  action,
  patientId,
  instruments,
}: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  patientId: string;
  instruments: { key: string; label: string; items: number; min: number; max: number; hint: string; enabled: boolean }[];
}) {
  const enabled = instruments.filter((i) => i.enabled);
  const [key, setKey] = useState(enabled[0]?.key ?? "");
  const [state, formAction] = useActionState(action, {} as ActionState);
  const inst = enabled.find((i) => i.key === key);
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="patientId" value={patientId} />
      <Field label="Instrument">
        <Select name="instrument" value={key} onChange={(e) => setKey(e.target.value)}>
          {instruments.map((i) => (
            <option key={i.key} value={i.key} disabled={!i.enabled}>
              {i.label}
              {i.enabled ? "" : " - licence required (Settings)"}
            </option>
          ))}
        </Select>
      </Field>
      {inst && (
        <>
          <p className="text-xs text-slate-500">
            {inst.hint} Enter responses from the patient&apos;s completed official form (item wording is not reproduced here).
          </p>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-9">
            {Array.from({ length: inst.items }, (_, i) => (
              <label key={`${key}-${i}`} className="text-xs text-slate-600">
                Item {i + 1}
                <Input name={`q${i}`} inputMode="numeric" className="mt-0.5 h-8 px-2" aria-label={`Item ${i + 1}`} />
              </label>
            ))}
          </div>
        </>
      )}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      <SubmitButton size="sm">Score &amp; save</SubmitButton>
    </form>
  );
}
