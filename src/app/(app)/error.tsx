"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui";

/** Friendly error state for any app page; no stack traces or patient data are shown. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("page error", error.digest ?? error.name);
  }, [error]);
  return (
    <div role="alert" className="mx-auto mt-10 max-w-md rounded-lg border border-red-200 bg-white p-6 text-center shadow-sm">
      <h1 className="text-lg font-semibold text-slate-900">Something went wrong loading this page</h1>
      <p className="mt-1 text-sm text-slate-600">Please try again. If it keeps happening, note the time and tell the clinic admin{error.digest ? ` (ref ${error.digest})` : ""}.</p>
      <div className="mt-4 flex justify-center gap-2">
        <Button onClick={() => reset()}>Try again</Button>
        <a href="/dashboard" className="inline-flex h-9 items-center rounded-md border border-slate-300 px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Dashboard
        </a>
      </div>
    </div>
  );
}
