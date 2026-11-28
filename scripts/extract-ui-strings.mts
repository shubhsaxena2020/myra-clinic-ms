/**
 * Extracts user-facing English strings from the UI source (JSX text, common text attributes,
 * and static user-facing messages in actions). Used by the translation completeness test and
 * to list missing Hindi phrases: `npx tsx scripts/extract-ui-strings.ts`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOTS = ["src/app", "src/components", "src/actions", "src/server", "src/lib/action.ts"];
const SKIP = [/src[\/]app[\/]print[\/]/, /src[\/]app[\/]api[\/]/, /migrations\.generated/, /src[\/]lib[\/]i18n/];

function walk(p: string, out: string[] = []): string[] {
  const st = statSync(p);
  if (st.isFile()) {
    if (/\.(tsx?|ts)$/.test(p)) out.push(p);
    return out;
  }
  for (const f of readdirSync(p)) walk(join(p, f), out);
  return out;
}

const NOISE = /&&|\?\s|\breturn\b|=>|`|\)\s*;|^[:;,.)]|::|\.length|Math\.|new Date|Promise|Record|border-|^0 |\(null\)|^\(/;
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<");

const ATTRS = ["label", "placeholder", "title", "subtitle", "aria-label", "confirm", "pendingText", "hint"];

export function extractUiStrings(root = process.cwd()): Map<string, string> {
  const found = new Map<string, string>();
  const files = ROOTS.flatMap((r) => walk(join(root, r))).filter((f) => !SKIP.some((re) => re.test(f)));
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    const add = (raw: string) => {
      const s = decode(raw.replace(/\s+/g, " ").trim());
      if (NOISE.test(s)) return;
      if (!s || !/[A-Za-z]{2}/.test(s) || /[{}<>=]/.test(s) || /^[\w.-]+$/.test(s) && !/\s/.test(s) && s === s.toLowerCase()) return;
      if (/[ऀ-ॿ]/.test(s) && !/[A-Za-z]{3}/.test(s.replace(/[ऀ-ॿ].*/, ""))) return; // already Hindi
      if (!found.has(s)) found.set(s, file);
    };
    if (file.endsWith(".tsx")) {
      for (const m of src.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)) add(m[1]);
      for (const a of ATTRS) for (const m of src.matchAll(new RegExp(String.raw`(?:^|\s)${a}="([^"]+)"`, "g"))) add(m[1]);
    }
    for (const m of src.matchAll(/(?:error|message):\s*"([^"]+)"/g)) add(m[1]);
    for (const m of src.matchAll(/(?:UserError|AuthzError)\("([^"]+)"\)/g)) add(m[1]);
  }
  return found;
}

if (process.argv[1]?.endsWith("extract-ui-strings.mts")) {
  const all = extractUiStrings();
  const { HI } = await import("../src/lib/i18n/hi");
  const missing = [...all.keys()].filter((k) => !(k in HI));
  console.log(`${all.size} strings, ${missing.length} missing`);
  if (process.argv.includes("--missing")) console.log(JSON.stringify(missing, null, 0));
}
