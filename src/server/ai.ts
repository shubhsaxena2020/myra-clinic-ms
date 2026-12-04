import { generateText, Output } from "ai";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { aiInteractions } from "@/db/schema";

/**
 * All AI is assistive: outputs are drafts shown to staff, never saved or sent automatically.
 * Uses the Vercel AI Gateway (OIDC on Vercel, or AI_GATEWAY_API_KEY locally). The model is
 * configurable via AI_MODEL. Inputs are pseudonymised before leaving the server.
 */
export const AI_MODEL = process.env.AI_MODEL || "openai/gpt-5-mini";
export const PROMPT_VERSION = "2026-11-29.1";

export function aiConfigured(): boolean {
  return Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL);
}

export class AiUnavailable extends Error {}

/** Remove direct identifiers: phone numbers, ABHA numbers, emails, and the given names. */
export function pseudonymise(text: string, names: string[] = []): string {
  let t = text
    .replace(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, "[PHONE]")
    .replace(/\b\d{2}-?\d{4}-?\d{4}-?\d{4}\b/g, "[ABHA]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[EMAIL]")
    .replace(/\b[\w.]{3,}@(abdm|sbx)\b/gi, "[ABHA-ADDRESS]");
  for (const n of names) {
    for (const part of n.split(/\s+/).filter((p) => p.length >= 3)) {
      t = t.replace(new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "[PATIENT]");
    }
  }
  return t;
}

const SYSTEM = `You are a documentation assistant inside an orthopaedic clinic management system in India.
Rules: you only restructure, summarise or explain what the clinician has written or said. Never invent findings,
never make a diagnosis, never suggest new drugs or doses. If information is missing, leave the field empty.
Output is a DRAFT that a doctor will review.`;

async function logInteraction(db: DB, row: typeof aiInteractions.$inferInsert) {
  const [r] = await db.insert(aiInteractions).values(row).returning({ id: aiInteractions.id });
  return r.id;
}

export async function runAi<T>(
  db: DB,
  opts: { feature: string; userId: string; inputRef: string },
  fn: () => Promise<{ value: T; outputText: string }>,
): Promise<{ value: T; interactionId: string }> {
  if (!aiConfigured()) throw new AiUnavailable("AI is not configured on this deployment (no AI Gateway credentials). Everything else works normally.");
  const t0 = Date.now();
  try {
    const { value, outputText } = await fn();
    const interactionId = await logInteraction(db, { feature: opts.feature, model: AI_MODEL, promptVersion: PROMPT_VERSION, inputRef: opts.inputRef, output: outputText.slice(0, 8000), latencyMs: Date.now() - t0, userId: opts.userId });
    return { value, interactionId };
  } catch (e) {
    const msg = (e as Error)?.message ?? "";
    // Provider error text only (no prompt/PHI), so admins can see why AI is unavailable.
    await logInteraction(db, { feature: opts.feature, model: AI_MODEL, promptVersion: PROMPT_VERSION, inputRef: opts.inputRef, output: `error: ${msg.replace(/\s+/g, " ").slice(0, 300)}`, decision: "error", latencyMs: Date.now() - t0, userId: opts.userId });
    console.error("ai call failed", opts.feature, (e as Error)?.name);
    const reason = explainAiError(msg);
    if (!/temporarily/.test(reason)) markAiUnavailable(reason);
    throw new AiUnavailable(reason);
  }
}

/** Records the user's accept/edit/reject on an AI draft. Only the user who triggered the call may set it. Returns true if a row was updated. */
export async function setDecision(db: DB, id: string, userId: string, decision: "accepted" | "edited" | "rejected"): Promise<boolean> {
  const rows = await db.update(aiInteractions).set({ decision }).where(and(eq(aiInteractions.id, id), eq(aiInteractions.userId, userId))).returning({ id: aiInteractions.id });
  return rows.length === 1;
}

export const StructureSchema = z.object({
  chiefComplaint: z.string().describe("Main complaint with duration and side, as stated"),
  history: z.string().describe("History / mechanism of injury as stated"),
  inspection: z.string(),
  palpation: z.string(),
  neuro: z.string(),
  plan: z.string().describe("Plan exactly as the doctor dictated"),
  advice: z.string(),
  diagnosisText: z.string().describe("Diagnosis only if the doctor explicitly stated one, else empty"),
  vas: z.number().nullable().describe("Pain score 0-10 only if stated"),
});

export async function structureDictation(text: string) {
  const { output } = await generateText({
    model: AI_MODEL,
    system: SYSTEM,
    output: Output.object({ schema: StructureSchema }),
    prompt: `Map this doctor's dictation (English/Hindi/Hinglish) into the note fields. Translate Hindi to clinical English. Use empty strings for anything not said.\n\nDICTATION:\n${text}`,
  });
  return output;
}

export async function explainForPatient(input: { lang: "hi" | "en"; diagnoses: string[]; plan: string; advice: string }) {
  const { text } = await generateText({
    model: AI_MODEL,
    system: SYSTEM,
    prompt: `Write a short, warm explanation for the patient in ${input.lang === "hi" ? "simple Hindi (Devanagari script)" : "simple English"} at a 6th-grade reading level.
Use ONLY the information below. Do not add any medicine, dose, test or claim that is not written below. Do not name the patient.
End with: "${input.lang === "hi" ? "कोई भी परेशानी हो तो क्लिनिक से संपर्क करें।" : "Contact the clinic if you have any concerns."}"
DIAGNOSIS: ${input.diagnoses.join("; ") || "(not stated)"}
PLAN: ${input.plan || "(not stated)"}
ADVICE: ${input.advice || "(not stated)"}`,
  });
  return text.trim();
}

export async function suggestTemplate(diagnoses: string[], templates: string[]) {
  const { output } = await generateText({
    model: AI_MODEL,
    system: SYSTEM,
    output: Output.object({ schema: z.object({ template: z.string(), reason: z.string() }) }),
    prompt: `The doctor has these prescription templates: ${JSON.stringify(templates)}.
Diagnoses on this visit: ${JSON.stringify(diagnoses)}.
Pick the single template name (exactly as written) that the doctor most likely uses for these diagnoses, or "" if none fits. Give a one-line reason.`,
  });
  return output.template && templates.includes(output.template) ? output : { template: "", reason: output.reason };
}

export async function draftMessage(input: { purpose: string; lang: "hi" | "en"; context: string; clinic: string }) {
  const { text } = await generateText({
    model: AI_MODEL,
    system: `${SYSTEM}\nYou write short, polite WhatsApp messages for clinic staff to send. No clinical advice. No diagnosis. Use the placeholder {name} for the patient's name.`,
    prompt: `Purpose: ${input.purpose}. Language: ${input.lang === "hi" ? "Hindi (Devanagari)" : "English"}. Clinic: ${input.clinic}. Context: ${input.context || "none"}. Max 60 words.`,
  });
  return text.trim();
}

export async function answerFromStats(question: string, stats: unknown) {
  const { text } = await generateText({
    model: AI_MODEL,
    system: `You answer questions about a clinic's operations using ONLY the aggregated, non-identifying statistics provided as JSON. If the data does not answer the question, say so and suggest which report to open. Be concise; show numbers. Never guess.`,
    prompt: `STATS JSON:\n${JSON.stringify(stats)}\n\nQUESTION: ${question}`,
  });
  return text.trim();
}

export type AiStatus = { ok: boolean; reason: string };
let statusCache: { value: AiStatus; until: number } | null = null;

/** Map provider errors to a clear, non-technical reason shown in the UI. */
export function explainAiError(msg: string): string {
  if (/credit card|card on file|add a card|credits|billing|payment|quota|insufficient|402/i.test(msg))
    return "AI is paused: the Vercel AI Gateway for this clinic has no active credits (the free monthly credit needs a card on file in Vercel). Everything else works normally.";
  if (/auth|oidc|token|401|403/i.test(msg)) return "AI is paused: the AI Gateway rejected this deployment's credentials. Everything else works normally.";
  return "AI is temporarily unavailable. Please try again later; everything else works normally.";
}

/**
 * Readiness probe (cached 10 minutes per instance): one tiny Gateway call so the UI can
 * disable AI buttons with a reason instead of failing on click.
 */
export async function aiStatus(): Promise<AiStatus> {
  if (statusCache && statusCache.until > Date.now()) return statusCache.value;
  let value: AiStatus;
  if (!aiConfigured()) value = { ok: false, reason: "AI is not configured on this deployment (no AI Gateway credentials). Everything else works normally." };
  else {
    try {
      await generateText({ model: AI_MODEL, prompt: "Reply with OK.", maxOutputTokens: 5 });
      value = { ok: true, reason: "" };
    } catch (e) {
      value = { ok: false, reason: explainAiError((e as Error)?.message ?? "") };
    }
  }
  statusCache = { value, until: Date.now() + (value.ok ? 10 : 5) * 60_000 };
  return value;
}

export function markAiUnavailable(reason: string) {
  statusCache = { value: { ok: false, reason }, until: Date.now() + 5 * 60_000 };
}
