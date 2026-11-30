import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { getAllSettings } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { fmtDate, istDate } from "@/lib/time";
import { ageSex } from "@/server/queries";
import { FREQUENCIES, TIMINGS } from "@/lib/clinical/references";
import { PrintButton } from "@/components/nav";

export const metadata = { title: "Prescription" };

export default async function PrintRx(props: PageProps<"/print/rx/[id]">) {
  const user = await requirePage("clinical.view");
  const { id } = await props.params;
  const sp = await props.searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const rx = await db.query.prescriptions.findFirst({ where: eq(s.prescriptions.id, id) });
  if (!rx) notFound();
  const [p, doc, c, settings] = await Promise.all([
    db.query.patients.findFirst({ where: eq(s.patients.id, rx.patientId) }),
    db.query.users.findFirst({ where: eq(s.users.id, rx.doctorId) }),
    rx.consultationId ? db.query.consultations.findFirst({ where: eq(s.consultations.id, rx.consultationId) }) : Promise.resolve(undefined),
    getAllSettings(db),
  ]);
  if (!p || !doc) notFound();
  await audit(db, { userId: user.id, userName: user.name, action: "rx.print", entity: "prescription", entityId: rx.id });
  const paper = sp.paper === "A4" || sp.paper === "A5" ? sp.paper : settings.rx.paper;
  const letterhead = sp.body === "1" ? false : settings.rx.showLetterhead;
  const clinic = settings.clinic;
  const freq = (c: string) => FREQUENCIES.find((f) => f.code === c);
  const tim = (c: string) => TIMINGS.find((t) => t.code === c);
  const vitals = c?.examination?.vitals;
  const hi = settings.rx.bilingual;

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`@page { size: ${paper}; margin: 10mm; } @media print { .sheet { box-shadow: none !important; width: auto !important; min-height: auto !important; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-3xl flex-wrap items-center gap-2 px-4">
        <PrintButton label="Print prescription" />
        <a className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" href={`?paper=A5${letterhead ? "" : "&body=1"}`}>A5</a>
        <a className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" href={`?paper=A4${letterhead ? "" : "&body=1"}`}>A4</a>
        <a className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" href={`?paper=${paper}${letterhead ? "&body=1" : ""}`}>{letterhead ? "Body only (pre-printed pad)" : "With letterhead"}</a>
        <a className="text-sm underline" href={`/patients/${p.id}`}>Back to patient</a>
      </div>
      <div className={`sheet mx-auto bg-white p-8 text-[13px] leading-snug text-black shadow ${paper === "A5" ? "w-[148mm] min-h-[210mm]" : "w-[210mm] min-h-[297mm]"}`} style={{ paddingTop: `${8 + settings.rx.marginTopMm}mm` }}>
        {letterhead ? (
          <header className="flex items-start justify-between gap-4 border-b-2 pb-3" style={{ borderColor: clinic.primaryColor }}>
            <div>
              <p className="text-lg font-bold" style={{ color: clinic.primaryColor }}>{doc.name}</p>
              <p className="text-xs">{doc.qualification}</p>
              <p className="text-xs">{doc.specialty}</p>
              <p className="text-xs font-semibold">Reg. No.: {doc.regNo || "—"} {doc.council && `(${doc.council})`}</p>
            </div>
            <div className="text-right">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo-full.webp" alt={clinic.name} className="ml-auto h-14 w-auto" />
              {hi && <p className="text-xs">{clinic.nameHi}</p>}
              <p className="max-w-[260px] text-[11px]">{clinic.address}, {clinic.city}</p>
              <p className="text-[11px]">Ph: {clinic.phone}{clinic.phoneAlt && `, ${clinic.phoneAlt}`}</p>
              {settings.hours.sessions.length > 0 && <p className="text-[11px]">Timings: {settings.hours.sessions.map((x) => `${x.start}-${x.end}`).join(", ")} (Mon-Sat)</p>}
            </div>
          </header>
        ) : (
          <p className="text-xs">Reg. No.: {doc.regNo} · {doc.name}</p>
        )}
        <section className="mt-3 flex flex-wrap justify-between gap-2 border-b border-slate-300 pb-2">
          <p>
            <strong>{p.name}</strong> · {ageSex(p)} · UHID {p.uhid}
            {p.isDemo && <span className="ml-1 rounded border border-black px-1 text-[10px]">DEMO</span>}
          </p>
          <p>Date: {fmtDate(istDate(rx.createdAt))} · {rx.rxNo}</p>
        </section>
        {p.allergies && <p className="mt-1 text-xs font-bold">Allergies: {p.allergies}</p>}
        {vitals && Object.values(vitals).some(Boolean) && <p className="mt-1 text-xs">Vitals: {Object.entries(vitals).filter(([, v]) => v).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(", ")}</p>}
        {c && (
          <section className="mt-2 space-y-0.5 text-xs">
            {c.chiefComplaint && <p><strong>C/O:</strong> {c.chiefComplaint}</p>}
            {c.diagnoses.length > 0 && <p><strong>Diagnosis:</strong> {c.diagnoses.map((d) => `${d.name} (${d.code})`).join("; ")}</p>}
          </section>
        )}
        <p className="mt-3 text-2xl font-bold" style={{ color: clinic.primaryColor }}>℞</p>
        <ol className="mt-1 space-y-2">
          {rx.items.map((it, i) => (
            <li key={i} className="border-b border-dashed border-slate-300 pb-1.5">
              <p>
                <strong>{i + 1}. {it.generic.toUpperCase()}</strong> {it.strength} {it.form ? `(${it.form})` : ""} <span className="text-[11px]">[{it.name}]</span>
              </p>
              <p className="pl-4 text-xs">{[it.frequency, freq(it.frequency)?.en, tim(it.timing)?.en, it.duration, it.instructionsEn].filter(Boolean).join(" · ")}</p>
              {hi && <p className="pl-4 text-xs" lang="hi">{[freq(it.frequency)?.hi, tim(it.timing)?.hi, it.duration, it.instructionsHi].filter(Boolean).join(" · ")}</p>}
            </li>
          ))}
        </ol>
        {(rx.advice || (hi && rx.adviceHi) || c?.advice) && (
          <section className="mt-3 text-xs">
            <p className="font-semibold">{hi ? "Advice / सलाह:" : "Advice:"}</p>
            <p className="whitespace-pre-line">{rx.advice || c?.advice}</p>
            {hi && rx.adviceHi && <p className="whitespace-pre-line" lang="hi">{rx.adviceHi}</p>}
          </section>
        )}
        {c?.followUpDate && <p className="mt-3 text-sm font-semibold">{hi ? "Follow-up / दोबारा दिखाएँ" : "Follow-up"}: {fmtDate(c.followUpDate)}</p>}
        <div className="mt-10 flex justify-end">
          <div className="text-center text-xs">
            <div className="mb-1 h-8 w-40 border-b border-black" />
            {doc.name}
            <br />
            Reg. No. {doc.regNo}
          </div>
        </div>
        <footer className="mt-6 border-t border-slate-300 pt-1 text-[10px] text-slate-700">
          <p>{settings.rx.footer}</p>
          {hi && <p lang="hi">{settings.rx.footerHi}</p>}
        </footer>
      </div>
    </div>
  );
}
