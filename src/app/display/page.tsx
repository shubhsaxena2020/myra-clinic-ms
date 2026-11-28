import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import { getSetting } from "@/lib/settings";
import { istTime, todayIST, fmtDate } from "@/lib/time";
import { listDoctors, queueFor } from "@/server/queries";
import { AutoRefresh } from "@/components/nav";

export const metadata = { title: "Now serving" };

/** Waiting-room TV: token numbers only (no patient names), Hindi + English, auto-refresh. */
export default async function DisplayPage() {
  await requirePage("appointments.view");
  const db = await getDb();
  const clinic = await getSetting(db, "clinic");
  const doctors = await listDoctors(db);
  const rows = await queueFor(db, todayIST());
  return (
    <main className="min-h-screen bg-slate-950 p-6 text-white" style={{ ["--brand" as string]: clinic.primaryColor }}>
      <AutoRefresh seconds={10} />
      <header className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-bold">{clinic.name}</h1>
          <p className="text-lg text-slate-300">{clinic.nameHi}</p>
        </div>
        <p className="text-2xl tabular text-slate-300">{fmtDate(todayIST())} · {istTime()}</p>
      </header>
      <div className="grid gap-6 lg:grid-cols-2">
        {doctors.map((d) => {
          const mine = rows.filter((r) => r.a.doctorId === d.id);
          const now = mine.filter((r) => r.a.status === "in_consult").map((r) => r.a.tokenNo);
          const next = mine.filter((r) => r.a.status === "checked_in").slice(0, 5).map((r) => r.a.tokenNo);
          return (
            <section key={d.id} className="rounded-2xl bg-slate-900 p-6" aria-label={d.name}>
              <h2 className="text-2xl font-semibold">{d.name}</h2>
              <p className="text-sm text-slate-400">{d.department}</p>
              <div className="mt-4 flex items-center gap-6">
                <div>
                  <p className="text-sm uppercase tracking-wide text-teal-300">Now serving · अभी</p>
                  <p className="text-7xl font-bold tabular text-teal-300" data-testid="now-serving">{now.length ? now.join(", ") : "—"}</p>
                </div>
                <div>
                  <p className="text-sm uppercase tracking-wide text-amber-300">Next · अगला</p>
                  <p className="text-4xl font-semibold tabular text-amber-200">{next.length ? next.join("  ") : "—"}</p>
                </div>
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-8 text-center text-slate-400">Please wait for your token number · कृपया अपने टोकन नंबर की प्रतीक्षा करें</p>
    </main>
  );
}
