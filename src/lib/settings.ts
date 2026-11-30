import type { DB } from "@/db";
import { settings } from "@/db/schema";

export type ClinicProfile = {
  name: string;
  nameHi: string;
  tagline: string;
  address: string;
  city: string;
  phone: string;
  phoneAlt: string;
  whatsapp: string;
  email: string;
  gstin: string;
  hfrId: string;
  logoText: string;
  primaryColor: string;
  accentColor: string;
};

export type OpdSession = { name: string; start: string; end: string; maxTokens: number };
export type Hours = { days: number[]; sessions: OpdSession[]; slotMinutes: number };

export type Numbering = { uhid: string; invoice: string; receipt: string; rx: string };

export type RxHeader = {
  paper: "A4" | "A5";
  /** Print Hindi dosing/advice lines on Rx and consent forms (optional clinical feature). */
  bilingual: boolean;
  showLetterhead: boolean;
  footer: string;
  footerHi: string;
  marginTopMm: number;
};

export type Privacy = {
  retentionYears: number;
  auditRetentionYears: number;
  grievanceOfficer: string;
  breachContact: string;
  receptionCanViewClinical: boolean;
};

export type AiSettings = {
  enabled: boolean;
  dictation: boolean;
  rxDraft: boolean;
  explain: boolean;
  messages: boolean;
  analytics: boolean;
};

export type PromLicences = { WOMAC: boolean; ODI: boolean; QUICKDASH: boolean };

export type ClinicalLists = { signedOffBy: string; signedOffOn: string };

export type WaTemplates = Record<string, { label: string; text: string }>;

/** Doctor leave / clinic holidays. doctorId "all" = clinic closed. */
export type Leave = { date: string; doctorId: string; reason: string };

export const DEFAULT_SETTINGS = {
  clinic: {
    name: "Myra Bone Joint and Spine Clinic",
    nameHi: "मायरा बोन जॉइंट एंड स्पाइन क्लिनिक",
    tagline: "Move Better. Live Better.",
    address: "O-134, 1st Floor, Behind KDMA, Near Nageshwar Apartment, Awas Vikas Keshav Puram, Kalyanpur",
    city: "Kanpur, Uttar Pradesh - 208017",
    phone: "9369941228",
    phoneAlt: "7054957955",
    whatsapp: "9369941228",
    email: "",
    gstin: "",
    hfrId: "",
    logoText: "MYRA",
    primaryColor: "#0f766e",
    accentColor: "#f59e0b",
  } as ClinicProfile,
  hours: {
    days: [1, 2, 3, 4, 5, 6],
    sessions: [
      { name: "Morning", start: "10:00", end: "14:00", maxTokens: 40 },
      { name: "Evening", start: "17:00", end: "20:00", maxTokens: 40 },
    ],
    slotMinutes: 15,
  } as Hours,
  numbering: {
    uhid: "MYR-{YYYY}-{SEQ:6}",
    invoice: "INV/{FY}/{SEQ:5}",
    receipt: "RCP/{FY}/{SEQ:5}",
    rx: "RX-{YYYY}{MM}-{SEQ:5}",
  } as Numbering,
  rx: {
    paper: "A5",
    bilingual: false,
    showLetterhead: true,
    footer: "Medicines are prescribed by generic name. Follow up as advised; contact the clinic if symptoms worsen.",
    footerHi: "बताई गई तारीख़ पर दोबारा दिखाएँ। दवा डॉक्टर की सलाह के बिना बंद न करें।",
    marginTopMm: 0,
  } as RxHeader,
  privacy: {
    retentionYears: 3,
    auditRetentionYears: 1,
    grievanceOfficer: "",
    breachContact: "",
    receptionCanViewClinical: false,
  } as Privacy,
  ai: { enabled: true, dictation: true, rxDraft: true, explain: true, messages: true, analytics: true } as AiSettings,
  promLicences: { WOMAC: false, ODI: false, QUICKDASH: false } as PromLicences,
  clinicalLists: { signedOffBy: "", signedOffOn: "" } as ClinicalLists,
  leaves: [] as Leave[],
  security: { requireAdmin2fa: false, lockoutThreshold: 5, lockoutMinutes: 15 } as { requireAdmin2fa: boolean; lockoutThreshold: number; lockoutMinutes: number },
  whatsapp: {
    reminder: {
      label: "Appointment reminder",
      text: "Namaste {name}, this is a reminder of your appointment with {doctor} at {clinic} on {date} {time}. Token: {token}. Call {phone} to reschedule.",
    },
    token: {
      label: "Token / queue update",
      text: "Namaste {name}, your token number is {token} for {doctor} today at {clinic}. Please reach 10 minutes early.",
    },
    followup: {
      label: "Follow-up due",
      text: "Namaste {name}, your follow-up with {doctor} is due on {date}. Please call {phone} or reply to book a time.",
    },
    cast: {
      label: "Plaster removal due",
      text: "Namaste {name}, your plaster ({site}) is due for removal/review on {date} at {clinic}. Please bring your X-rays.",
    },
    dues: {
      label: "Payment due",
      text: "Namaste {name}, an amount of {amount} is pending at {clinic} (invoice {invoice}). Please clear it at your next visit.",
    },
    rx: {
      label: "Prescription summary",
      text: "Namaste {name}, your prescription from {doctor} ({date}): {rx}. Follow-up: {followup}.",
    },
  } as WaTemplates,
};

export type SettingsShape = typeof DEFAULT_SETTINGS;
export type SettingKey = keyof SettingsShape;

/** Settings change rarely; cache per instance for a minute (invalidated on save here). */
const SETTINGS_TTL_MS = 60_000;
let cached: { value: SettingsShape; until: number } | null = null;

export function invalidateSettingsCache() {
  cached = null;
}

export async function getAllSettings(db: DB): Promise<SettingsShape> {
  if (cached && cached.until > Date.now()) return cached.value;
  const rows = await db.select().from(settings);
  const out = structuredClone(DEFAULT_SETTINGS) as Record<string, unknown>;
  for (const r of rows) {
    const def = (DEFAULT_SETTINGS as Record<string, unknown>)[r.key];
    out[r.key] = def && typeof def === "object" && !Array.isArray(def) ? { ...(def as object), ...(r.value as object) } : r.value;
  }
  cached = { value: out as SettingsShape, until: Date.now() + SETTINGS_TTL_MS };
  return cached.value;
}

export async function getSetting<K extends SettingKey>(db: DB, key: K): Promise<SettingsShape[K]> {
  return (await getAllSettings(db))[key];
}

export async function putSetting<K extends SettingKey>(db: DB, key: K, value: SettingsShape[K]) {
  await db
    .insert(settings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  invalidateSettingsCache();
}
