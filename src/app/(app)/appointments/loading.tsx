/** Same geometry as the appointments page (header, controls, list) so date switches never shift layout. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading appointments" className="animate-pulse">
      <div className="mb-5 space-y-2">
        <div className="h-7 w-48 rounded bg-slate-200" />
        <div className="h-4 w-40 rounded bg-slate-100" />
      </div>
      <div className="mb-4 h-9 rounded-lg bg-slate-100" />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="h-11 border-b border-slate-100" />
          <div className="h-[calc(100vh-330px)] min-h-[360px] space-y-2 p-3">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="h-11 rounded bg-slate-100" />
            ))}
          </div>
        </div>
        <div className="hidden h-[520px] rounded-lg border border-slate-200 bg-white xl:block" />
      </div>
    </div>
  );
}
