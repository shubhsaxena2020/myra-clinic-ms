import { financialYear } from "./time";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const fmtINR = (n: number | null | undefined) => inr.format(Number(n ?? 0));

/** Round to paise. */
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Number patterns: {YYYY} {YY} {MM} {DD} {FY} {BR} {SEQ:n}
 * e.g. "MYR-{YYYY}-{SEQ:6}" -> MYR-2026-000123, "INV/{FY}/{SEQ:5}" -> INV/2026-27/00042
 */
export function formatNumber(pattern: string, seq: number, dateStr: string, branchCode = ""): string {
  return pattern
    .replace(/\{YYYY\}/g, dateStr.slice(0, 4))
    .replace(/\{YY\}/g, dateStr.slice(2, 4))
    .replace(/\{MM\}/g, dateStr.slice(5, 7))
    .replace(/\{DD\}/g, dateStr.slice(8, 10))
    .replace(/\{FY\}/g, financialYear(dateStr))
    .replace(/\{BR\}/g, branchCode)
    .replace(/\{SEQ(?::(\d+))?\}/g, (_, w) => String(seq).padStart(Number(w ?? 1), "0"));
}

/** The counter key resets with the pattern's period: yearly for {YYYY}, per FY for {FY}, else global. */
export function counterScope(pattern: string, dateStr: string): string {
  if (pattern.includes("{DD}")) return dateStr;
  if (pattern.includes("{MM}")) return dateStr.slice(0, 7);
  if (pattern.includes("{FY}")) return financialYear(dateStr);
  if (pattern.includes("{YYYY}") || pattern.includes("{YY}")) return dateStr.slice(0, 4);
  return "all";
}

/** Normalises an Indian mobile number to 10 digits, or returns null if invalid. */
export function normalizeMobile(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

/** wa.me click-to-chat link (free; no WhatsApp Business API). */
export function waLink(mobile: string, text: string): string {
  const m = normalizeMobile(mobile);
  return `https://wa.me/${m ? "91" + m : ""}?text=${encodeURIComponent(text)}`;
}

/** ABHA number: 14 digits, displayed XX-XXXX-XXXX-XXXX. Checksum is not enforced (algorithm unverified). */
export function normalizeAbha(input: string): string | null {
  const d = input.replace(/\D/g, "");
  if (d.length === 0) return "";
  if (d.length !== 14) return null;
  return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6, 10)}-${d.slice(10)}`;
}

/** ABHA address like name@abdm (or legacy @sbx). */
export const isAbhaAddress = (s: string) => s === "" || /^[a-zA-Z0-9._]{3,32}@(abdm|sbx)$/.test(s);

/** Fill {placeholders} in a message template. Unknown placeholders are left blank. */
export function fillTemplate(tpl: string, vars: Record<string, string | number | null | undefined>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? "").toString());
}

export function initials(name: string) {
  return name
    .replace(/^(dr\.?|mr\.?|mrs\.?|ms\.?)\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** Escapes a value for CSV (RFC 4180) and neutralises spreadsheet formula injection. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const cols = Object.keys(rows[0]);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\r\n");
}

/** Amount still owed on an invoice. Refunded or cancelled invoices owe nothing. */
export function invoiceDue(i: { total: number; paid: number; refunded: number; status: string }): number {
  if (i.status === "refunded" || i.status === "cancelled") return 0;
  return Math.max(0, r2(i.total - (i.paid - i.refunded)));
}
