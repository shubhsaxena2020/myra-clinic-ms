import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getSetting } from "@/lib/settings";
import { fmtDate } from "@/lib/time";
import { tScoreCategory } from "@/server/camps";
import { PrintButton } from "@/components/nav";

export const metadata = { title: "Camp screening sheet" };

/** Printable bone-health screening sheet: filled rows first, then blank rows for paper use. */
export default async function CampSheet(props: PageProps<"/print/camp/[id]">) {
  await requirePage("patients.edit");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const camp = await db.query.camps.findFirst({ where: eq(s.camps.id, id) });
  if (!camp) notFound();
  const clinic = await getSetting(db, "clinic");
  const rows = await db.select({ x: s.campScreenings, p: s.patients }).from(s.campScreenings).innerJoin(s.patients, eq(s.patients.id, s.campScreenings.patientId)).where(eq(s.campScreenings.campId, id));
  const blanks = Math.max(8, 20 - rows.length);
  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4 landscape; margin: 10mm; }`}</style>
      <div className="no-print mx-auto mb-4 max-w-5xl px-4"><PrintButton label="Print sheet" /></div>
      <div className="mx-auto w-[297mm] bg-white p-8 text-[11px] text-black shadow print:shadow-none">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-mark.webp" alt="" className="h-10 w-10" />
          <h1 className="text-base font-bold">{clinic.name}: bone-health camp screening sheet</h1>
        </div>
        <p>{camp.name} · {fmtDate(camp.date)} · {camp.location}</p>
        <p className="text-[10px]">T-score: ≥ -1 normal, -1 to -2.5 osteopenia range, ≤ -2.5 osteoporosis range (screening only). Uric acid high: &gt; 7 (M), &gt; 6 (F) mg/dL. Consent: participant agrees to screening and to be contacted about results.</p>
        <table className="mt-2 w-full border-collapse">
          <thead>
            <tr className="text-left">
              {["#", "Name", "Mobile", "Age/Sex", "T-score", "Category", "Uric acid", "BP", "Refer", "Consent (sign)"].map((h) => (
                <th key={h} className="border border-black px-1 py-1">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ x, p }, i) => (
              <tr key={x.id}>
                <td className="border border-black px-1">{i + 1}</td>
                <td className="border border-black px-1">{p.name}</td>
                <td className="border border-black px-1">{p.phone}</td>
                <td className="border border-black px-1">{p.ageYears ?? ""}/{p.gender}</td>
                <td className="border border-black px-1">{x.tScore ?? ""}</td>
                <td className="border border-black px-1">{tScoreCategory(x.tScore) ?? ""}</td>
                <td className="border border-black px-1">{x.uricAcid ?? ""}</td>
                <td className="border border-black px-1">{x.bp}</td>
                <td className="border border-black px-1">{x.referred ? "Yes" : ""}</td>
                <td className="border border-black px-1" />
              </tr>
            ))}
            {Array.from({ length: blanks }, (_, i) => (
              <tr key={`b${i}`} className="h-7">
                <td className="border border-black px-1">{rows.length + i + 1}</td>
                {Array.from({ length: 9 }, (_, j) => <td key={j} className="border border-black" />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
