import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { isDemoMode } from "@/db";
import { LoginForm } from "./login-form";
import { setLangAction } from "@/actions/session";
import { getLang } from "@/lib/i18n";

export const metadata = { title: "Sign in" };

export default async function LoginPage(props: PageProps<"/login">) {
  if (await getUser()) redirect("/dashboard");
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  const lang = await getLang();
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-teal-50 via-white to-amber-50 px-4">
      <div className="w-full max-w-sm">
        <form action={setLangAction} className="mb-3 flex justify-end">
          <input type="hidden" name="lang" value={lang === "hi" ? "en" : "hi"} />
          <button className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs" aria-label="Switch language">{lang === "hi" ? "English" : "हिन्दी"}</button>
        </form>
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-brand text-lg font-bold text-white">M</div>
          <h1 className="text-xl font-semibold text-slate-900">Myra Bone Joint &amp; Spine Clinic</h1>
          <p className="text-sm text-slate-500">Staff sign-in · Clinic management system</p>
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
