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
  matcher: ["/((?!login|book|brand/|icon.png|apple-icon.png|api/public|api/health|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
