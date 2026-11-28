/**
 * Deterministic prescription safety checks (allergy conflict, duplicate therapeutic class,
 * a small set of well-known interactions/cautions). Warnings never block; the doctor must
 * acknowledge them and the acknowledgement is stored with the Rx. This is NOT a licensed
 * drug-interaction database: it is a basic safety net, and the doctor remains responsible.
 */
export type RxCheckItem = { name: string; generic: string; classes?: string };
export type RxWarning = { id: string; severity: "high" | "medium" | "low"; message: string };

const CLASS_ALIASES: Record<string, string[]> = {
  nsaid: ["nsaid", "nsaids", "painkiller", "aspirin", "ibuprofen", "diclofenac", "aceclofenac", "naproxen", "etoricoxib", "nimesulide"],
  sulfa: ["sulfa", "sulpha", "sulfonamide"],
  penicillin: ["penicillin", "amoxicillin", "ampicillin", "beta-lactam", "beta lactam"],
  cephalosporin: ["cephalosporin", "cefuroxime", "cefixime", "ceftriaxone"],
  opioid: ["opioid", "tramadol", "codeine", "tapentadol", "morphine"],
  steroid: ["steroid", "corticosteroid", "prednisolone", "methylprednisolone", "dexamethasone", "triamcinolone"],
  quinolone: ["quinolone", "fluoroquinolone", "ciprofloxacin", "levofloxacin", "ofloxacin"],
};

const NSAID_CLASSES = new Set(["nsaid", "cox2"]);

function classesOf(item: RxCheckItem): string[] {
  return (item.classes ?? "")
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
}

function allergyTokens(allergies: string): string[] {
  return allergies
    .toLowerCase()
    .split(/[,;\n/]+/)
    .map((s) => s.trim())
    .filter((s) => s && !/^(none|nil|nkda|no known( drug)? allerg(y|ies)|na|n\/a)$/.test(s));
}

export function checkPrescription(
  items: RxCheckItem[],
  ctx: { allergies?: string; ageYears?: number | null; history?: string; currentMeds?: string; pregnant?: boolean } = {},
): RxWarning[] {
  const warnings: RxWarning[] = [];
  const allergies = allergyTokens(ctx.allergies ?? "");
  const history = (ctx.history ?? "").toLowerCase();
  const meds = (ctx.currentMeds ?? "").toLowerCase();

  // 1. Allergy conflicts: allergy text matches the generic name, a component, or a class/alias.
  for (const item of items) {
    const generic = item.generic.toLowerCase();
    const cls = classesOf(item);
    for (const a of allergies) {
      const genericHit = generic.split(/[+,]/).some((g) => g.trim() && (g.trim().includes(a) || a.includes(g.trim())));
      const classHit = cls.some((c) => (CLASS_ALIASES[c] ?? [c]).some((alias) => a.includes(alias) || alias === a));
      if (genericHit || classHit) {
        warnings.push({
          id: `allergy:${generic}:${a}`,
          severity: "high",
          message: `ALLERGY: patient has a recorded allergy to "${a}" - ${item.generic.toUpperCase()} may conflict.`,
        });
      }
    }
  }

  // 2. Duplicate therapeutic class.
  const byClass = new Map<string, string[]>();
  for (const item of items) {
    for (const c of classesOf(item)) {
      const key = NSAID_CLASSES.has(c) ? "nsaid" : c;
      if (["ppi", "calcium", "vitamin", "topical", "supplement"].includes(key)) continue;
      byClass.set(key, [...(byClass.get(key) ?? []), item.generic.toUpperCase()]);
    }
  }
  for (const [c, names] of byClass) {
    const unique = [...new Set(names)];
    if (unique.length > 1) {
      warnings.push({ id: `dup:${c}`, severity: "medium", message: `DUPLICATE CLASS (${c.toUpperCase()}): ${unique.join(" + ")}.` });
    }
  }

  const has = (c: string) => items.some((i) => classesOf(i).includes(c));
  const hasNsaid = items.some((i) => classesOf(i).some((c) => NSAID_CLASSES.has(c)) && !classesOf(i).includes("topical"));

  // 3. Well-known cautions.
  if (hasNsaid && /(warfarin|acitrom|acenocoumarol|apixaban|rivaroxaban|dabigatran|clopidogrel)/.test(meds + " " + history)) {
    warnings.push({ id: "int:nsaid-anticoag", severity: "high", message: "BLEEDING RISK: oral NSAID with an anticoagulant/antiplatelet in current medications." });
  }
  if (hasNsaid && /(ckd|kidney|renal|creatinine)/.test(history)) {
    warnings.push({ id: "caution:nsaid-renal", severity: "high", message: "RENAL CAUTION: oral NSAID in a patient with recorded kidney disease." });
  }
  if (hasNsaid && /(peptic|ulcer|gi bleed|gastritis)/.test(history) && !has("ppi")) {
    warnings.push({ id: "caution:nsaid-gi", severity: "medium", message: "GI CAUTION: oral NSAID with history of peptic ulcer/gastritis and no PPI cover." });
  }
  if (hasNsaid && !has("ppi") && (ctx.ageYears ?? 0) >= 65) {
    warnings.push({ id: "caution:nsaid-elderly", severity: "medium", message: "AGE >= 65: consider gastroprotection / lowest NSAID dose and shortest duration." });
  }
  if (has("opioid") && /(sertraline|fluoxetine|escitalopram|paroxetine|ssri|amitriptyline)/.test(meds)) {
    warnings.push({ id: "int:tramadol-ssri", severity: "high", message: "SEROTONIN SYNDROME / SEIZURE RISK: tramadol with an SSRI/TCA in current medications." });
  }
  if (has("steroid") && /(diabet|dm\b|t2dm)/.test(history)) {
    warnings.push({ id: "caution:steroid-dm", severity: "medium", message: "DIABETES: systemic steroid may raise blood sugar - monitor." });
  }
  if (ctx.pregnant && hasNsaid) {
    warnings.push({ id: "caution:pregnancy-nsaid", severity: "high", message: "PREGNANCY: oral NSAIDs are generally avoided, especially in the third trimester." });
  }
  return warnings;
}
