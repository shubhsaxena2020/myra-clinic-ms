import { redirect } from "next/navigation";
import { readPending2fa } from "@/lib/auth";
import { TwoFactorForm } from "./form";

export const metadata = { title: "Two-step verification" };

export default async function TwoFactorPage(props: PageProps<"/login/2fa">) {
  if (!(await readPending2fa())) redirect("/login");
  const sp = await props.searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-teal-50 via-white to-amber-50 px-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-semibold">Two-step verification</h1>
        <p className="mb-4 text-sm text-slate-500">Enter the 6-digit code from your authenticator app.</p>
        <TwoFactorForm next={typeof sp.next === "string" ? sp.next : ""} />
      </div>
    </main>
  );
}
