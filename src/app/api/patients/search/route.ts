import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { searchPatients } from "@/server/patients";
import { ageSex } from "@/server/queries";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user || !can(user.role, "patients.view")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 60);
  const db = await getDb();
  const rows = await searchPatients(db, q, 12);
  return NextResponse.json(
    rows.map((p) => ({ id: p.id, name: p.name, uhid: p.uhid, phone: p.phone, ageSex: ageSex(p), allergies: p.allergies, isDemo: p.isDemo })),
    { headers: { "Cache-Control": "no-store" } },
  );
}
