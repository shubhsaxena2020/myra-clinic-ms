"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Alert, Badge, Button, Input, Select, Textarea } from "./ui";

const EXAMPLES = [
  "What is our no-show rate?",
  "Which diagnoses are most common?",
  "How much did we collect by UPI vs cash?",
  "Which doctor saw the most patients?",
];

export function AskData({ unavailable }: { unavailable?: string }) {
  const [q, setQ] = useState("");
  const [days, setDays] = useState(90);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ text: string; stats: unknown } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      {unavailable && <Alert tone="warn" data-testid="ai-unavailable">{unavailable}</Alert>}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (q.trim().length < 5) {
            setErr("Type a question (at least 5 characters), or pick an example below.");
            return;
          }
          setBusy(true);
          setErr(null);
          setRes(null);
          try {
            const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ feature: "analytics", question: q, days }) });
            const j = await r.json();
            if (!r.ok) setErr(j.error);
            else setRes(j);
          } catch {
            setErr("Network error");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Input value={q} onChange={(e) => setQ(e.target.value.slice(0, 300))} placeholder="e.g. What was our no-show rate and which diagnosis is most common?" className="min-w-72 flex-1" aria-label="Question" />
        <Select value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-36" aria-label="Period">
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
          <option value={365}>Last year</option>
        </Select>
        <Button type="submit" disabled={busy || Boolean(unavailable)} data-testid="ai-ask">
          <Sparkles className="h-4 w-4" /> {busy ? "Thinking…" : "Ask"}
        </Button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((x) => (
          <button key={x} type="button" onClick={() => setQ(x)} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50">
            {x}
          </button>
        ))}
      </div>
      {err && <Alert tone="error">{err}</Alert>}
      {res && (
        <div className="space-y-2">
          <div className="rounded-md border border-violet-200 bg-violet-50 p-3 text-sm">
            <Badge color="violet">AI answer from aggregated statistics</Badge>
            <p className="mt-2 whitespace-pre-wrap">{res.text}</p>
          </div>
          <details>
            <summary className="-my-1 cursor-pointer py-1 text-xs font-medium text-slate-600">Source data sent to the model (aggregates only, no patient identifiers)</summary>
            <pre className="mt-1 max-h-80 overflow-auto rounded bg-slate-900 p-3 text-[11px] text-slate-100">{JSON.stringify(res.stats, null, 2)}</pre>
          </details>
        </div>
      )}
    </div>
  );
}

export function MessageDraft({ unavailable }: { unavailable?: string }) {
  const [purpose, setPurpose] = useState("Recovery check 1 week after plaster removal");
  const [lang, setLang] = useState<"hi" | "en">("hi");
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      {unavailable && <Alert tone="warn">{unavailable}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Input value={purpose} onChange={(e) => setPurpose(e.target.value.slice(0, 80))} className="min-w-64 flex-1" aria-label="Message purpose" />
        <Select value={lang} onChange={(e) => setLang(e.target.value as "hi" | "en")} className="w-28" aria-label="Language">
          <option value="hi">Hindi</option>
          <option value="en">English</option>
        </Select>
        <Button
          type="button"
          variant="secondary"
          disabled={busy || Boolean(unavailable)}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ feature: "message", purpose, lang, context: "" }) });
              const j = await r.json();
              if (!r.ok) setErr(j.error);
              else setOut(j.text);
            } catch {
              setErr("Network error");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Sparkles className="h-4 w-4 text-violet-600" /> {busy ? "Drafting…" : "Draft message"}
        </Button>
      </div>
      {err && <Alert tone="error">{err}</Alert>}
      {out && (
        <>
          <Badge color="violet">AI draft - staff must review before sending; no clinical advice</Badge>
          <Textarea value={out} onChange={(e) => setOut(e.target.value)} aria-label="Draft message" />
          <p className="text-xs text-slate-500">Copy into a template in Settings → WhatsApp templates, or into a click-to-chat message.</p>
        </>
      )}
    </div>
  );
}
