import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getUser } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { rateLimit } from "@/lib/rate-limit";
import { getSetting } from "@/lib/settings";
import { AiUnavailable, answerFromStats, draftMessage, explainForPatient, pseudonymise, runAi, structureDictation, suggestTemplate } from "@/server/ai";
import { clinicStats, defaultRange } from "@/server/stats";

export const maxDuration = 60;

const Body = z.discriminatedUnion("feature", [
  z.object({ feature: z.literal("structure"), text: z.string().min(10).max(6000), consultationId: z.string().uuid().optional() }),
  z.object({ feature: z.literal("explain"), lang: z.enum(["hi", "en"]), diagnoses: z.array(z.string().max(200)).max(10), plan: z.string().max(5000), advice: z.string().max(3000) }),
  z.object({ feature: z.literal("rx_draft"), diagnoses: z.array(z.string().max(200)).min(1).max(10), templates: z.array(z.string().max(120)).max(50) }),
  z.object({ feature: z.literal("message"), purpose: z.string().max(80), lang: z.enum(["hi", "en"]), context: z.string().max(300).default("") }),
  z.object({ feature: z.literal("analytics"), question: z.string().min(5).max(300), days: z.number().int().min(7).max(365).default(90) }),
]);

const PERM: Record<string, Permission> = { structure: "ai.clinical", explain: "ai.clinical", rx_draft: "ai.clinical", message: "ai.messages", analytics: "ai.analytics" };
const TOGGLE: Record<string, "dictation" | "explain" | "rxDraft" | "messages" | "analytics"> = { structure: "dictation", explain: "explain", rx_draft: "rxDraft", message: "messages", analytics: "analytics" };

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const b = parsed.data;
  if (!can(user.role, PERM[b.feature])) return NextResponse.json({ error: "Your role cannot use this AI feature." }, { status: 403 });
  if (!rateLimit(`ai:${user.id}`, 20, 60_000).ok) return NextResponse.json({ error: "Too many AI requests. Wait a minute." }, { status: 429 });
  const db = await getDb();
  const ai = await getSetting(db, "ai");
  if (!ai.enabled || !ai[TOGGLE[b.feature]]) return NextResponse.json({ error: "This AI feature is switched off in Settings." }, { status: 403 });
  try {
    if (b.feature === "structure") {
      let names: string[] = [];
      if (b.consultationId) {
        const c = await db.query.consultations.findFirst({ where: eq(s.consultations.id, b.consultationId) });
        if (c) {
          const p = await db.query.patients.findFirst({ where: eq(s.patients.id, c.patientId) });
          const consent = await db.query.consentRecords.findFirst({ where: and(eq(s.consentRecords.patientId, c.patientId), eq(s.consentRecords.purpose, "ai"), eq(s.consentRecords.status, "given")) });
          if (!consent) return NextResponse.json({ error: "This patient has not consented to AI-assisted documentation. Record the consent on the patient page, or type the note manually." }, { status: 403 });
          names = p ? [p.name] : [];
        }
      }
      const text = pseudonymise(b.text, names);
      const r = await runAi(db, { feature: "structure", userId: user.id, inputRef: b.consultationId ?? "dictation" }, async () => {
        const out = await structureDictation(text);
        return { value: out, outputText: JSON.stringify(out) };
      });
      return NextResponse.json({ draft: r.value, interactionId: r.interactionId });
    }
    if (b.feature === "explain") {
      const r = await runAi(db, { feature: "explain", userId: user.id, inputRef: "note" }, async () => {
        const t = await explainForPatient({ lang: b.lang, diagnoses: b.diagnoses, plan: pseudonymise(b.plan), advice: pseudonymise(b.advice) });
        return { value: t, outputText: t };
      });
      return NextResponse.json({ text: r.value, interactionId: r.interactionId });
    }
    if (b.feature === "rx_draft") {
      const r = await runAi(db, { feature: "rx_draft", userId: user.id, inputRef: "diagnoses" }, async () => {
        const t = await suggestTemplate(b.diagnoses, b.templates);
        return { value: t, outputText: JSON.stringify(t) };
      });
      return NextResponse.json({ ...r.value, interactionId: r.interactionId });
    }
    if (b.feature === "message") {
      const clinic = await getSetting(db, "clinic");
      const r = await runAi(db, { feature: "message", userId: user.id, inputRef: b.purpose }, async () => {
        const t = await draftMessage({ purpose: b.purpose, lang: b.lang, context: pseudonymise(b.context), clinic: clinic.name });
        return { value: t, outputText: t };
      });
      return NextResponse.json({ text: r.value, interactionId: r.interactionId });
    }
    const range = defaultRange(b.days);
    const stats = await clinicStats(db, range.from, range.to);
    const r = await runAi(db, { feature: "analytics", userId: user.id, inputRef: `stats:${range.from}..${range.to}` }, async () => {
      const t = await answerFromStats(b.question, stats);
      return { value: t, outputText: t };
    });
    return NextResponse.json({ text: r.value, stats, interactionId: r.interactionId });
  } catch (e) {
    if (e instanceof AiUnavailable) return NextResponse.json({ error: e.message }, { status: 503 });
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
