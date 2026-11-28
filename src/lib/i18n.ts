import { cookies } from "next/headers";

export type Lang = "en" | "hi";

const DICT = {
  dashboard: { en: "Dashboard", hi: "डैशबोर्ड" },
  reception: { en: "Reception desk", hi: "रिसेप्शन" },
  queue: { en: "My queue", hi: "मेरी कतार" },
  appointments: { en: "Appointments", hi: "अपॉइंटमेंट" },
  bookings: { en: "Booking requests", hi: "बुकिंग अनुरोध" },
  camps: { en: "Health camps", hi: "स्वास्थ्य शिविर" },
  patients: { en: "Patients", hi: "मरीज़" },
  billing: { en: "Billing", hi: "बिलिंग" },
  casts: { en: "Plaster / casts", hi: "प्लास्टर" },
  surgeries: { en: "Surgery / OT", hi: "सर्जरी / ओटी" },
  physio: { en: "Physiotherapy", hi: "फ़िज़ियोथेरेपी" },
  investigations: { en: "Investigations", hi: "जाँचें" },
  inventory: { en: "Inventory", hi: "स्टॉक" },
  reports: { en: "Reports", hi: "रिपोर्ट" },
  ai: { en: "AI assistant", hi: "एआई सहायक" },
  messages: { en: "WhatsApp messages", hi: "व्हाट्सऐप संदेश" },
  settings: { en: "Settings", hi: "सेटिंग्स" },
  audit: { en: "Audit log", hi: "ऑडिट लॉग" },
  signOut: { en: "Sign out", hi: "लॉग आउट" },
  today: { en: "Today", hi: "आज" },
  search: { en: "Search", hi: "खोजें" },
  newPatient: { en: "New patient", hi: "नया मरीज़" },
  walkIn: { en: "Walk-in", hi: "वॉक-इन" },
  waiting: { en: "Waiting", hi: "प्रतीक्षा में" },
  withDoctor: { en: "With doctor", hi: "डॉक्टर के पास" },
  done: { en: "Done", hi: "पूरा" },
  booked: { en: "Booked", hi: "बुक" },
  save: { en: "Save", hi: "सहेजें" },
} as const;

export type DictKey = keyof typeof DICT;

export async function getLang(): Promise<Lang> {
  const jar = await cookies();
  return jar.get("lang")?.value === "hi" ? "hi" : "en";
}

export function t(lang: Lang, key: DictKey): string {
  return DICT[key][lang];
}
