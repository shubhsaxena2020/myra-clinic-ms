import { NextResponse } from "next/server";

/**
 * Language switch as a full page navigation (so a Hindi -> English switch re-renders every
 * text node). Redirects back to the same-origin page the user came from.
 */
export function GET(req: Request) {
  const url = new URL(req.url);
  const lang = url.searchParams.get("l") === "hi" ? "hi" : "en";
  let back = "/dashboard";
  const ref = req.headers.get("referer");
  if (ref) {
    try {
      const r = new URL(ref);
      if (r.host === url.host && r.pathname.startsWith("/") && !r.pathname.startsWith("/api/")) back = r.pathname + r.search;
    } catch {
      /* ignore malformed referer */
    }
  }
  const res = NextResponse.redirect(new URL(back, url.origin), 303);
  res.cookies.set("lang", lang, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  return res;
}
