import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic gate only (cookie present). Real authorisation is enforced server-side in every
 * page, route handler and server action via requirePage/requirePerm.
 */
export function proxy(req: NextRequest) {
  // A NUL byte (%00) in the URL reaches Postgres as text, which rejects it (error 22021) and crashes the page.
  if (/%00/i.test(req.url)) return new NextResponse("Bad request", { status: 400 });
  const has = req.cookies.has("mcms_session");
  if (!has) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Must stay a literal (Next reads it statically). Exempt only the exact public paths (and their
  // sub-paths), not any path that merely starts with the same letters (e.g. /bookings, /login-audit).
  matcher: ["/((?!(?:login|book|api/health|_next/image|icon[.]png|apple-icon[.]png|favicon[.]ico|robots[.]txt)(?:/|$)|(?:brand|api/public|_next/static)/).*)"],
};
