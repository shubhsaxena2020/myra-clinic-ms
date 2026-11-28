import { getDb } from "@/db";
import { getSetting } from "@/lib/settings";
import { addDays, todayIST } from "@/lib/time";
import { BookingForm } from "./form";

export const metadata = { title: "Book an appointment", robots: { index: false } };

/** Public, embeddable booking form (iframe-friendly). Creates a request for reception to confirm. */
export default async function BookPage() {
  const db = await getDb();
  const clinic = await getSetting(db, "clinic");
  return (
    <main className="min-h-screen bg-white px-4 py-6" style={{ ["--brand" as string]: clinic.primaryColor }}>
      <div className="mx-auto max-w-md">
        <h1 className="text-lg font-semibold text-slate-900">{clinic.name}</h1>
        <p className="mb-4 text-sm text-slate-500">Request an appointment · अपॉइंटमेंट का अनुरोध करें</p>
        <BookingForm min={todayIST()} max={addDays(todayIST(), 60)} renderedAt={new Date().getTime()} phone={clinic.phone} />
        <p className="mt-4 text-[11px] text-slate-400">
          We use your name and phone only to contact you about this appointment. आपकी जानकारी केवल अपॉइंटमेंट के लिए उपयोग होगी।
        </p>
      </div>
    </main>
  );
}
