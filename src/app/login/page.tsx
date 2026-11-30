import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { isDemoMode } from "@/db";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage(props: PageProps<"/login">) {
  if (await getUser()) redirect("/dashboard");
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-white to-emerald-50/40 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-full.webp" alt="Myra Bone Joint and Spine Clinic" width={300} height={105} className="mx-auto mb-4 h-auto w-72 max-w-full" />
          <h1 className="text-lg font-semibold text-slate-900">Staff sign-in</h1>
          <p className="text-sm text-slate-500">Clinic management system</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <LoginForm next={next} />
        </div>
        {(isDemoMode() || process.env.SHOW_DEMO_BANNER === "1") && (
          <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>DEMO.</strong> All patients are fictional; do not enter real patient data. Demo logins are listed in the project README.
          </p>
        )}
      </div>
    </main>
  );
}
