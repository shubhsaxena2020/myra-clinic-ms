import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getDb } from "@/db";
import { clientIp } from "@/lib/auth";
import { readLimited } from "@/lib/read-limited";
import { rateLimit } from "@/lib/rate-limit";
import { createBookingRequest } from "@/server/bookings";

/**
 * Public, unauthenticated booking request endpoint (usable from the clinic website or the
 * embeddable /book form). Responses never echo submitted data. Spam is silently dropped.
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};
const OK = { ok: true, message: "Thank you. The clinic will call you to confirm your appointment." };

const MAX_BODY_BYTES = 4096;

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: Request) {
  const ip = await clientIp();
  const db = await getDb();
  const rl = await rateLimit(db, `public-booking:${ip}`, 10, 60 * 60_000);
  if (!rl.ok) return NextResponse.json({ ok: false, message: "Too many requests. Please call the clinic." }, { status: 429, headers: { ...CORS, "Retry-After": String(rl.retryAfterSec) } });
  const bytes = await readLimited(req, MAX_BODY_BYTES);
  if (!bytes) return NextResponse.json({ ok: false, message: "Request too large." }, { status: 413, headers: CORS });
  let body: unknown;
  try {
    const ct = req.headers.get("content-type") ?? "";
    const copy = new Request(req.url, { method: "POST", headers: { "content-type": ct }, body: new Uint8Array(bytes) });
    body = ct.includes("application/json") ? await copy.json() : Object.fromEntries((await copy.formData()).entries());
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request." }, { status: 400, headers: CORS });
  }
  try {
    await createBookingRequest(db, body);
    return NextResponse.json(OK, { headers: CORS });
  } catch (e) {
    if (e instanceof ZodError) {
      const fields = [...new Set(e.issues.map((i) => String(i.path[0] ?? "")))].filter(Boolean);
      return NextResponse.json({ ok: false, message: "Please check the highlighted fields.", fields }, { status: 400, headers: CORS });
    }
    console.error("public booking failed", (e as Error)?.name);
    return NextResponse.json({ ok: false, message: "Something went wrong. Please call the clinic." }, { status: 500, headers: CORS });
  }
}
