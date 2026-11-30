import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getAllSettings } from "@/lib/settings";
import { fmtDate, todayIST } from "@/lib/time";
import { ageSex } from "@/server/queries";
import { PrintButton } from "@/components/nav";

export const metadata = { title: "Consent form" };

export default async function ConsentPrint(props: PageProps<"/print/consent">) {
  await requirePage("consent.manage");
  const sp = await props.searchParams;
  const pid = typeof sp.patient === "string" && /^[0-9a-f-]{36}$/i.test(sp.patient) ? sp.patient : null;
  if (!pid) notFound();
  const db = await getDb();
  const p = await db.query.patients.findFirst({ where: eq(s.patients.id, pid) });
  if (!p) notFound();
  const templates = await db.select().from(s.consentTemplates);
  const t = templates.find((x) => x.id === sp.t) ?? templates[0];
  const st = await getAllSettings(db);
  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 15mm; }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-3xl flex-wrap gap-2 px-4">
        <PrintButton label="Print consent" />
        {templates.map((x) => (
          <a key={x.id} href={`?patient=${p.id}&t=${x.id}`} className={`rounded-md border px-3 py-2 text-sm ${x.id === t?.id ? "border-brand bg-teal-50" : "border-slate-300 bg-white"}`}>{x.title}</a>
        ))}
      </div>
      {t && (
        <div className="mx-auto w-[210mm] bg-white p-10 text-[13px] text-black shadow print:shadow-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-full.webp" alt={st.clinic.name} className="mx-auto h-14 w-auto" />
          <p className="text-center text-xs">{st.clinic.address}, {st.clinic.city}</p>
          <h1 className="mt-4 text-center text-base font-bold uppercase">{t.title}</h1>
          <p className="text-center text-[11px]">Template version {t.version}</p>
          <p className="mt-4">Patient: <strong>{p.name}</strong> · {ageSex(p)} · UHID {p.uhid} · Date {fmtDate(todayIST())}</p>
          {st.rx.bilingual && t.bodyHi ? (
            <div className="mt-4 grid grid-cols-2 gap-6">
              <div><p className="font-semibold">English</p><p className="mt-1 leading-relaxed">{t.bodyEn}</p></div>
              <div lang="hi"><p className="font-semibold">हिन्दी</p><p className="mt-1 leading-relaxed">{t.bodyHi}</p></div>
            </div>
          ) : (
            <p className="mt-4 leading-relaxed">{t.bodyEn}</p>
          )}
          <div className="mt-12 grid grid-cols-3 gap-6 text-xs">
            {["Patient / guardian signature (relation)", "Witness", "Doctor signature & Reg. No."].map((l) => (
              <div key={l}><div className="mb-1 h-10 border-b border-black" />{l}</div>
            ))}
          </div>
          <p className="mt-6 text-[10px] text-slate-600">Scan the signed form and upload it to the patient&apos;s documents (type: Signed consent).</p>
        </div>
      )}
    </div>
  );
}
