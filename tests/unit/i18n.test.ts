import { describe, it, expect } from "vitest";
import { HI } from "@/lib/i18n/hi";
// @ts-expect-error - .mts script imported for its extractor
import { extractUiStrings } from "../../scripts/extract-ui-strings.mts";

describe("Hindi translation completeness", () => {
  const strings: Map<string, string> = extractUiStrings();

  it("finds the UI strings in the source", () => {
    expect(strings.size).toBeGreaterThan(300);
  });

  it("every user-facing English string has a Hindi entry", () => {
    const missing = [...strings.entries()].filter(([k]) => !(k in HI)).map(([k, f]) => `${k}  (${f})`);
    expect(missing, `Missing Hindi for:\n${missing.join("\n")}`).toEqual([]);
  });

  it("entries are non-empty and contain Devanagari (or are intentional codes/brand terms)", () => {
    const keepEnglish = new Set(["UHID", "MRI", "CT", "UPI", "IP", "HSN/SAC", "English", "SKU", "SpO2", "HSN", "NEW-CODE", "MRP ₹", "XX-XXXX-XXXX-XXXX", "name@abdm", "X-ray Knee AP/Lat…"]);
    const bad = Object.entries(HI).filter(([k, v]) => !v.trim() || (!/[ऀ-ॿ]/.test(v) && !keepEnglish.has(k)));
    expect(bad).toEqual([]);
  });
});
