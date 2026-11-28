/**
 * PROM scoring engines. Questionnaire WORDING is intentionally NOT shipped: staff enter the
 * item responses from the clinic's own licensed paper/official form. Licensed instruments
 * (WOMAC, Oswestry ODI, QuickDASH) are disabled until Settings confirms the clinic holds a licence.
 * KOOS is free for clinical use and enabled by default.
 */
export type PromInstrument = {
  key: string;
  label: string;
  items: number;
  min: number;
  max: number;
  licensed: boolean;
  /** Higher score = better (true) or worse (false). */
  higherIsBetter: boolean;
  minAnswered: number;
  score: (answers: number[]) => number;
  hint: string;
};

const round = (n: number) => Math.round(n * 10) / 10;

export const PROMS: Record<string, PromInstrument> = {
  KOOS_PAIN: {
    key: "KOOS_PAIN",
    label: "KOOS - Pain subscale (9 items)",
    items: 9,
    min: 0,
    max: 4,
    licensed: false,
    higherIsBetter: true,
    minAnswered: 5,
    score: (a) => round(100 - (mean(a) * 100) / 4),
    hint: "Each item 0 (none) to 4 (extreme). Score 0-100, 100 = no symptoms.",
  },
  KOOS_ADL: {
    key: "KOOS_ADL",
    label: "KOOS - Function in daily living (17 items)",
    items: 17,
    min: 0,
    max: 4,
    licensed: false,
    higherIsBetter: true,
    minAnswered: 9,
    score: (a) => round(100 - (mean(a) * 100) / 4),
    hint: "Each item 0-4. Score 0-100, 100 = no difficulty.",
  },
  WOMAC: {
    key: "WOMAC",
    label: "WOMAC (24 items, Likert)",
    items: 24,
    min: 0,
    max: 4,
    licensed: true,
    higherIsBetter: false,
    minAnswered: 20,
    // Normalised 0-100 (sum scaled up for missing items).
    score: (a) => round((mean(a) / 4) * 100),
    hint: "Each item 0-4. Normalised score 0-100, higher = worse.",
  },
  ODI: {
    key: "ODI",
    label: "Oswestry Disability Index (10 sections)",
    items: 10,
    min: 0,
    max: 5,
    licensed: true,
    higherIsBetter: false,
    minAnswered: 8,
    score: (a) => round((sum(a) / (5 * a.length)) * 100),
    hint: "Each section 0-5. % disability = total / (5 x sections answered) x 100.",
  },
  QUICKDASH: {
    key: "QUICKDASH",
    label: "QuickDASH (11 items)",
    items: 11,
    min: 1,
    max: 5,
    licensed: true,
    higherIsBetter: false,
    minAnswered: 10,
    score: (a) => round((mean(a) - 1) * 25),
    hint: "Each item 1-5. Score = (mean - 1) x 25, 0-100, higher = worse. Needs >= 10 answers.",
  },
};

function sum(a: number[]) {
  return a.reduce((s, x) => s + x, 0);
}
function mean(a: number[]) {
  return a.length ? sum(a) / a.length : 0;
}

/** Validates answers (null = unanswered) and returns the score, or an error message. */
export function scoreProm(key: string, raw: (number | null)[]): { score: number; answered: number } | { error: string } {
  const inst = PROMS[key];
  if (!inst) return { error: "Unknown instrument" };
  if (raw.length > inst.items) return { error: "Too many answers" };
  const answered = raw.filter((x): x is number => x !== null && x !== undefined && !Number.isNaN(x));
  for (const x of answered) {
    if (!Number.isInteger(x) || x < inst.min || x > inst.max) return { error: `Each answer must be ${inst.min}-${inst.max}` };
  }
  if (answered.length < inst.minAnswered) return { error: `At least ${inst.minAnswered} of ${inst.items} items must be answered` };
  return { score: inst.score(answered), answered: answered.length };
}
