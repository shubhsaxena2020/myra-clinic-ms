import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { documents, patients } from "@/db/schema";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { canAccessDocKind } from "@/lib/document-gate";

const MAX = 4 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const Meta = z.object({
  patientId: z.string().uuid(),
  kind: z.enum(["xray", "mri", "ct", "report", "prescription", "discharge", "consent", "photo", "other"]),
  title: z.string().trim().min(1).max(120),
  bodyPart: z.string().trim().max(60).optional().default(""),
});

/** Sniff magic bytes so a renamed executable cannot pass as an image/PDF. */
function sniff(buf: Buffer): string | null {
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (buf.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  return null;
}

export async function POST(req: Request) {
  const user = await getUser();
  if (!user || !can(user.role, "documents.upload")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const db = await getDb();
  if (!(await rateLimit(db, `upload:${user.id}`, 30, 60_000)).ok) return NextResponse.json({ error: "Too many uploads, wait a minute" }, { status: 429 });
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a file" }, { status: 400 });
  if (file.size === 0 || file.size > MAX) return NextResponse.json({ error: "File must be under 4 MB" }, { status: 400 });
  const meta = Meta.safeParse({ patientId: fd.get("patientId"), kind: fd.get("kind"), title: fd.get("title") || file.name, bodyPart: fd.get("bodyPart") ?? "" });
  if (!meta.success) return NextResponse.json({ error: "Invalid details" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniff(buf);
  if (!mime || !ALLOWED.has(mime)) return NextResponse.json({ error: "Only JPEG, PNG, WebP or PDF files" }, { status: 400 });
  if (!(await canAccessDocKind(db, user.role, meta.data.kind))) return NextResponse.json({ error: "Not allowed to upload clinical documents" }, { status: 403 });
  const p = await db.query.patients.findFirst({ where: eq(patients.id, meta.data.patientId) });
  if (!p) return NextResponse.json({ error: "Patient not found" }, { status: 404 });
  const safeName = file.name.replace(/[^\w.\- ]/g, "_").slice(0, 100);
  const [row] = await db.insert(documents).values({ ...meta.data, filename: safeName, mime, size: file.size, data: buf, uploadedBy: user.id }).returning({ id: documents.id });
  await audit(db, { userId: user.id, userName: user.name, action: "document.upload", entity: "document", entityId: row.id, details: { patientId: p.id, kind: meta.data.kind, size: file.size } });
  return NextResponse.json({ id: row.id });
}
