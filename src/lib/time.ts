/** All calendar logic is in Indian Standard Time (Asia/Kolkata, UTC+05:30, no DST). */
export const TZ = "Asia/Kolkata";

const dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });

/** YYYY-MM-DD for the given instant in IST. */
export function istDate(d: Date = new Date()): string {
  return dateFmt.format(d);
}
export const todayIST = () => istDate(new Date());

/** HH:MM (24h) for the given instant in IST. */
export function istTime(d: Date = new Date()): string {
  return timeFmt.format(d).replace(/^24/, "00");
}

export function addDays(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  const pa = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const pb = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((pb - pa) / 86_400_000);
}

/** 0 = Sunday ... 6 = Saturday, for a YYYY-MM-DD calendar date. */
export function weekday(dateStr: string): number {
  return new Date(dateStr + "T00:00:00Z").getUTCDay();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const [y, m, d] = dateStr.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

export function fmtDateTime(d: Date | null | undefined): string {
  if (!d) return "—";
  return `${fmtDate(istDate(d))}, ${istTime(d)}`;
}

/** Age in whole years on `onDate` (IST calendar). */
export function ageFromDob(dob: string, onDate: string = todayIST()): number {
  const [y, m, d] = dob.split("-").map(Number);
  const [ty, tm, td] = onDate.split("-").map(Number);
  let age = ty - y;
  if (tm < m || (tm === m && td < d)) age--;
  return age;
}

/** Indian financial year label, e.g. 2026-11-29 -> "2026-27", 2027-02-01 -> "2026-27". */
export function financialYear(dateStr: string): string {
  const y = Number(dateStr.slice(0, 4));
  const m = Number(dateStr.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** Minutes between two instants, or null. */
export function minutesBetween(a: Date | null | undefined, b: Date | null | undefined): number | null {
  if (!a || !b) return null;
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 60000));
}
