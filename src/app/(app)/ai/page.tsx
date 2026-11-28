import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import { getSetting } from "@/lib/settings";
import { aiConfigured, AI_MODEL } from "@/server/ai";
import { Alert, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { AskData } from "@/components/ai-widgets";

export const metadata = { title: "AI assistant" };

export default async function AiPage() {
  await requirePage("ai.analytics");
  const db = await getDb();
  const ai = await getSetting(db, "ai");
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader title="AI assistant" subtitle={`Model ${AI_MODEL} via Vercel AI Gateway`} />
      <Alert tone="info">
        AI in this system only drafts: dictation → note draft, Rx template suggestion (safety checks still run), patient-friendly explanations, message drafts and answers about aggregated clinic numbers. It never diagnoses, never doses, and nothing is saved or sent without a person confirming. Every call is logged (Audit log → AI interactions).
      </Alert>
      {!aiConfigured() && <Alert tone="warn">AI Gateway credentials are not available in this environment. AI buttons will show a clear message; all other features work.</Alert>}
      {!ai.enabled || !ai.analytics ? (
        <Alert tone="warn">&quot;Ask your clinic data&quot; is switched off in Settings → AI &amp; PROMs.</Alert>
      ) : (
        <Card>
          <CardHeader title="Ask your clinic data" subtitle="Answers use only aggregated, non-identifying statistics (counts, totals). The exact data sent is shown with every answer." />
          <CardBody>
            <AskData />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
