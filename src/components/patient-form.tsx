"use client";

import { useActionState } from "react";
import { Alert, Field, Input, Select, Textarea } from "./ui";
import { SubmitButton } from "./form";
import type { ActionState } from "@/lib/action";

type P = Partial<Record<string, string | number | null>>;

export function PatientForm({
  action,
  patient,
  next,
  mode,
}: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  patient?: P;
  next?: string;
  mode: "create" | "edit";
}) {
  const [state, formAction] = useActionState(action, {} as ActionState);
  const fe = state.fieldErrors ?? {};
  const v = (k: string) => (patient?.[k] ?? "") as string;
  const dup = (state.data as { duplicate?: boolean } | undefined)?.duplicate;
  return (
    <form action={formAction} className="space-y-5" noValidate>
      {patient?.id && <input type="hidden" name="id" value={String(patient.id)} />}
      {next && <input type="hidden" name="next" value={next} />}
      <fieldset className="grid gap-3 sm:grid-cols-6">
        <legend className="mb-2 text-sm font-semibold text-slate-800">Quick registration</legend>
        <Field label="Full name *" error={fe.name} className="sm:col-span-3" htmlFor="name">
          <Input id="name" name="name" defaultValue={v("name")} required maxLength={100} autoFocus={mode === "create"} />
        </Field>
        <Field label="Mobile *" error={fe.phone} className="sm:col-span-2" htmlFor="phone" hint="Families can share one number">
          <Input id="phone" name="phone" inputMode="tel" defaultValue={v("phone")} required maxLength={14} />
        </Field>
        <Field label="Sex *" error={fe.gender} htmlFor="gender">
          <Select id="gender" name="gender" defaultValue={v("gender") || ""} required>
            <option value="" disabled>
              Select
            </option>
            <option value="M">Male</option>
            <option value="F">Female</option>
            <option value="O">Other</option>
          </Select>
        </Field>
        <Field label="Age (years)" error={fe.ageYears} htmlFor="ageYears">
          <Input id="ageYears" name="ageYears" inputMode="numeric" defaultValue={v("ageYears")} maxLength={3} />
        </Field>
        <Field label="or Date of birth" error={fe.dob} className="sm:col-span-2" htmlFor="dob">
          <Input id="dob" name="dob" type="date" defaultValue={v("dob")} />
        </Field>
        <Field label="WhatsApp (if different)" error={fe.whatsapp} className="sm:col-span-2" htmlFor="whatsapp">
          <Input id="whatsapp" name="whatsapp" inputMode="tel" defaultValue={v("whatsapp")} maxLength={14} />
        </Field>
        <Field label="Preferred language" htmlFor="preferredLanguage">
          <Select id="preferredLanguage" name="preferredLanguage" defaultValue={v("preferredLanguage") || "hi"}>
            <option value="hi">Hindi</option>
            <option value="en">English</option>
          </Select>
        </Field>
      </fieldset>

      <details className="rounded-md border border-slate-200 p-3" open={mode === "edit"}>
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">Demographics, ABHA &amp; contacts</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-6">
          <Field label="Address / locality" error={fe.address} className="sm:col-span-4">
            <Input name="address" defaultValue={v("address")} maxLength={300} />
          </Field>
          <Field label="City" className="sm:col-span-2">
            <Input name="city" defaultValue={v("city") || "Kanpur"} maxLength={80} />
          </Field>
          <Field label="ABHA number (14 digits)" error={fe.abhaId} className="sm:col-span-2" hint="Store only with patient consent">
            <Input name="abhaId" inputMode="numeric" defaultValue={v("abhaId")} placeholder="XX-XXXX-XXXX-XXXX" maxLength={20} />
          </Field>
          <Field label="ABHA address" error={fe.abhaAddress} className="sm:col-span-2">
            <Input name="abhaAddress" defaultValue={v("abhaAddress")} placeholder="name@abdm" maxLength={60} />
          </Field>
          <Field label="Email" error={fe.email} className="sm:col-span-2">
            <Input name="email" type="email" defaultValue={v("email")} maxLength={120} />
          </Field>
          <Field label="Occupation" className="sm:col-span-2">
            <Input name="occupation" defaultValue={v("occupation")} maxLength={80} />
          </Field>
          <Field label="Guardian (required if under 18)" className="sm:col-span-2">
            <Input name="guardianName" defaultValue={v("guardianName")} maxLength={100} />
          </Field>
          <Field label="Emergency contact" className="sm:col-span-2">
            <Input name="emergencyContact" defaultValue={v("emergencyContact")} maxLength={120} />
          </Field>
          <Field label="Blood group" error={fe.bloodGroup}>
            <Select name="bloodGroup" defaultValue={v("bloodGroup")}>
              {["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((b) => (
                <option key={b} value={b}>
                  {b || "Unknown"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Referred by" className="sm:col-span-2">
            <Input name="referredBy" defaultValue={v("referredBy")} maxLength={80} placeholder="Self / Google / Camp / Dr…" />
          </Field>
        </div>
      </details>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-slate-800">Medical alerts</legend>
        <Field label="Allergies (drug / food / latex)" error={fe.allergies} hint="Shown on every screen and used by Rx safety checks. Comma separated.">
          <Input name="allergies" defaultValue={v("allergies")} maxLength={500} placeholder="e.g. NSAIDs (rash), penicillin" />
        </Field>
        <Field label="Current medications" hint="Include anticoagulants / steroids">
          <Input name="currentMedications" defaultValue={v("currentMedications")} maxLength={1000} />
        </Field>
        <Field label="Medical / surgical history" className="sm:col-span-2" hint="DM, HTN, thyroid, RA, osteoporosis, past surgeries & implants">
          <Textarea name="medicalHistory" defaultValue={v("medicalHistory")} maxLength={2000} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea name="notes" defaultValue={v("notes")} maxLength={2000} />
        </Field>
      </fieldset>

      {mode === "create" && (
        <fieldset className="rounded-md border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-slate-800">Consent (DPDP Act) - purpose-wise</legend>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            {[
              ["treatment", "Treatment & clinical records", true],
              ["reminders", "Appointment reminders on WhatsApp/SMS", true],
              ["marketing", "Health camps & clinic updates", false],
              ["abdm", "Linking records with ABHA / ABDM", false],
              ["ai", "AI-assisted documentation (pseudonymised)", false],
            ].map(([k, label, def]) => (
              <label key={k as string} className="flex items-center gap-2">
                <input type="checkbox" name={`consent_${k}`} defaultChecked={def as boolean} className="h-4 w-4 accent-teal-700" /> {label as string}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {dup && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="confirmDuplicate" value="1" className="h-4 w-4" /> This is a different person - save anyway
        </label>
      )}
      <div className="flex gap-2">
        <SubmitButton size="lg" data-testid="save-patient">{mode === "create" ? "Register patient" : "Save changes"}</SubmitButton>
      </div>
    </form>
  );
}
