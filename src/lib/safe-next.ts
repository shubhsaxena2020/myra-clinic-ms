/**
 * Post-login redirect target. Only same-origin absolute paths are allowed: it must start with a
 * single "/" (not "//" and not "/\", which browsers normalise to "//"), and contain no backslash
 * or control characters (tab/CR/LF are stripped by browsers, which could rebuild "//").
 */
export function safeNext(next: unknown, fallback: string): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 500) return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  for (let i = 0; i < next.length; i++) {
    const c = next.charCodeAt(i);
    if (c === 0x5c || c <= 0x1f || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029) return fallback;
  }
  return next;
}
