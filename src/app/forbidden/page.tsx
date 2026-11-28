import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-2xl font-semibold">Access restricted</h1>
      <p className="max-w-md text-sm text-slate-600">Your role does not have permission to open this page. Ask the clinic admin if you need access.</p>
      <Link prefetch={false} href="/dashboard" className="text-sm font-medium text-brand underline">Back to dashboard</Link>
    </main>
  );
}
