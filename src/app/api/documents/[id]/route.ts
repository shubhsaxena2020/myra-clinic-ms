import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { documents } from "@/db/schema";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { canAccessDocKind } from "@/lib/document-gate";

export async function GET(_req: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const user = await getUser();
  if (!user || !can(user.role, "documents.upload")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = await getDb();
  const d = await db.query.documents.findFirst({ where: eq(documents.id, id) });
  if (!d || d.deletedAt) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canAccessDocKind(db, user.role, d.kind))) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  await audit(db, { userId: user.id, userName: user.name, action: "document.view", entity: "document", entityId: d.id });
  return new NextResponse(new Uint8Array(d.data), {
    headers: {
      "Content-Type": d.mime,
      "Content-Disposition": `inline; filename="${d.filename.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
