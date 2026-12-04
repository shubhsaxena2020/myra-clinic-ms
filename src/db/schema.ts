import {
  pgTable,
  pgEnum,
  text,
  integer,
  boolean,
  timestamp,
  date,
  jsonb,
  uuid,
  bigserial,
  numeric,
  customType,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const money = (name: string) => numeric(name, { precision: 12, scale: 2, mode: "number" });

export const roleEnum = pgEnum("role", ["admin", "doctor", "receptionist", "billing", "nurse", "physio"]);
export const apptStatusEnum = pgEnum("appt_status", [
  "scheduled",
  "checked_in",
  "in_consult",
  "done",
  "cancelled",
  "no_show",
]);
export const paymentModeEnum = pgEnum("payment_mode", ["cash", "upi", "card"]);

export const branches = pgTable("branches", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  code: text("code").notNull().unique(),
  address: text("address").notNull().default(""),
  phone: text("phone").notNull().default(""),
  isDefault: boolean("is_default").notNull().default(false),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Key/value settings: clinic profile, branding, hours, numbering, rx header, WhatsApp templates. */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull(),
  phone: text("phone").notNull().default(""),
  regNo: text("reg_no").notNull().default(""),
  qualification: text("qualification").notNull().default(""),
  council: text("council").notNull().default(""),
  department: text("department").notNull().default(""), // Orthopaedics | Eye Care | Physiotherapy ...
  specialty: text("specialty").notNull().default(""),
  feeNew: money("fee_new").notNull().default(0),
  feeFollowUp: money("fee_follow_up").notNull().default(0),
  branchId: uuid("branch_id").references(() => branches.id),
  active: boolean("active").notNull().default(true),
  /** Bumped on password change / forced logout to invalidate all JWT sessions. */
  sessionVersion: integer("session_version").notNull().default(1),
  totpSecret: text("totp_secret"),
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  /** Last accepted TOTP time step (replay protection: a step is accepted at most once). */
  lastTotpStep: integer("last_totp_step"),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: ts("locked_until"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Shared (cross-instance) fixed-window rate limit counters: login, 2FA, public booking, AI, uploads, exports. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  resetAt: ts("reset_at").notNull(),
});

/** Atomic counters for UHID, daily tokens, invoice/receipt/rx numbers. */
export const counters = pgTable("counters", {
  key: text("key").primaryKey(),
  value: integer("value").notNull().default(0),
});

export const patients = pgTable(
  "patients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    uhid: text("uhid").notNull().unique(),
    name: text("name").notNull(),
    gender: text("gender").notNull(), // M | F | O
    dob: date("dob"),
    ageYears: integer("age_years"),
    phone: text("phone").notNull(),
    whatsapp: text("whatsapp").notNull().default(""),
    email: text("email").notNull().default(""),
    address: text("address").notNull().default(""),
    city: text("city").notNull().default(""),
    abhaId: text("abha_id").notNull().default(""),
    bloodGroup: text("blood_group").notNull().default(""),
    allergies: text("allergies").notNull().default(""),
    medicalHistory: text("medical_history").notNull().default(""),
    currentMedications: text("current_medications").notNull().default(""),
    emergencyContact: text("emergency_contact").notNull().default(""),
    referredBy: text("referred_by").notNull().default(""),
    abhaAddress: text("abha_address").notNull().default(""),
    occupation: text("occupation").notNull().default(""),
    guardianName: text("guardian_name").notNull().default(""),
    preferredLanguage: text("preferred_language").notNull().default("hi"),
    deletedAt: ts("deleted_at"),
    mergedInto: uuid("merged_into"),
    notes: text("notes").notNull().default(""),
    branchId: uuid("branch_id").references(() => branches.id),
    isDemo: boolean("is_demo").notNull().default(false),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("patients_phone_idx").on(t.phone), index("patients_name_idx").on(t.name)],
);

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    doctorId: uuid("doctor_id").references(() => users.id),
    branchId: uuid("branch_id").references(() => branches.id),
    date: date("date").notNull(), // IST calendar date
    time: text("time"), // HH:MM IST, null for pure walk-in
    durationMin: integer("duration_min").notNull().default(15),
    visitType: text("visit_type").notNull().default("new"), // new | follow_up | review | procedure | physio
    source: text("source").notNull().default("booked"), // booked | walk_in | phone | whatsapp
    session: text("session").notNull().default(""), // OPD session name, e.g. Morning / Evening
    priority: text("priority").notNull().default("normal"), // normal | follow_up | elderly | emergency
    tokenNo: integer("token_no"),
    vitals: jsonb("vitals").$type<Vitals | null>(),
    cancelReason: text("cancel_reason").notNull().default(""),
    status: apptStatusEnum("status").notNull().default("scheduled"),
    reason: text("reason").notNull().default(""),
    notes: text("notes").notNull().default(""),
    checkedInAt: ts("checked_in_at"),
    consultStartedAt: ts("consult_started_at"),
    completedAt: ts("completed_at"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("appt_date_idx").on(t.date),
    uniqueIndex("appt_token_uq").on(t.doctorId, t.date, t.tokenNo),
  ],
);

export type Vitals = { bp?: string; pulse?: string; spo2?: string; weight?: string; height?: string; temp?: string; pain?: string };

export type Examination = {
  region?: string; // knee, hip, shoulder, spine-lumbar...
  side?: string; // left | right | bilateral | na
  inspection?: string;
  palpation?: string;
  rom?: { movement: string; active?: string; passive?: string; normal?: string }[];
  specialTests?: string;
  neuro?: string;
  gait?: string;
  vitals?: { bp?: string; pulse?: string; weight?: string; height?: string; spo2?: string; temp?: string };
};
export type Fracture = { bone?: string; side?: string; system?: string; classification?: string; displacement?: string; open?: boolean };
export type Diagnosis = { code: string; name: string };

export const consultations = pgTable(
  "consultations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    appointmentId: uuid("appointment_id").references(() => appointments.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => users.id),
    template: text("template").notNull().default("general"),
    chiefComplaint: text("chief_complaint").notNull().default(""),
    history: text("history").notNull().default(""),
    examination: jsonb("examination").$type<Examination>().notNull().default({}),
    vas: integer("vas"),
    fracture: jsonb("fracture").$type<Fracture | null>(),
    diagnoses: jsonb("diagnoses").$type<Diagnosis[]>().notNull().default([]),
    plan: text("plan").notNull().default(""),
    advice: text("advice").notNull().default(""),
    followUpDate: date("follow_up_date"),
    status: text("status").notNull().default("draft"), // draft | final
    finalizedAt: ts("finalized_at"),
    /** Signed notes are immutable; corrections are appended as timestamped addenda. */
    addenda: jsonb("addenda").$type<{ at: string; by: string; text: string }[]>().notNull().default([]),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("consult_patient_idx").on(t.patientId)],
);

export const drugs = pgTable("drugs", {
  id: uuid("id").primaryKey().defaultRandom(),
  brand: text("brand").notNull(),
  generic: text("generic").notNull(),
  strength: text("strength").notNull().default(""),
  form: text("form").notNull().default("tab"),
  /** Comma separated drug classes, used by allergy/interaction checks (e.g. "nsaid,cox2"). */
  classes: text("classes").notNull().default(""),
  defaultFrequency: text("default_frequency").notNull().default("1-0-1"),
  defaultDuration: text("default_duration").notNull().default("5 days"),
  defaultTiming: text("default_timing").notNull().default("after_food"),
  instructionsEn: text("instructions_en").notNull().default(""),
  instructionsHi: text("instructions_hi").notNull().default(""),
  active: boolean("active").notNull().default(true),
});

export type RxItem = {
  drugId?: string;
  name: string;
  generic: string;
  strength?: string;
  form?: string;
  classes?: string;
  frequency: string;
  timing: string;
  duration: string;
  instructionsEn?: string;
  instructionsHi?: string;
};

export const prescriptions = pgTable("prescriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  rxNo: text("rx_no").notNull().unique(),
  consultationId: uuid("consultation_id").references(() => consultations.id),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  doctorId: uuid("doctor_id")
    .notNull()
    .references(() => users.id),
  items: jsonb("items").$type<RxItem[]>().notNull().default([]),
  advice: text("advice").notNull().default(""),
  adviceHi: text("advice_hi").notNull().default(""),
  warningsAcknowledged: jsonb("warnings_acknowledged").$type<string[]>().notNull().default([]),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const rxTemplates = pgTable("rx_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  items: jsonb("items").$type<RxItem[]>().notNull().default([]),
  advice: text("advice").notNull().default(""),
  adviceHi: text("advice_hi").notNull().default(""),
});

export const services = pgTable("services", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull().default("consultation"),
  price: money("price").notNull(),
  hsnSac: text("hsn_sac").notNull().default(""),
  /** GST % per item; clinical services are exempt (0). Configurable, never hard-coded. */
  gstRate: numeric("gst_rate", { precision: 5, scale: 2, mode: "number" }).notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceNo: text("invoice_no").notNull().unique(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    appointmentId: uuid("appointment_id").references(() => appointments.id),
    branchId: uuid("branch_id").references(() => branches.id),
    doctorId: uuid("doctor_id").references(() => users.id),
    date: date("date").notNull(),
    subtotal: money("subtotal").notNull(),
    discount: money("discount").notNull().default(0),
    discountReason: text("discount_reason").notNull().default(""),
    taxTotal: money("tax_total").notNull().default(0),
    total: money("total").notNull(),
    paid: money("paid").notNull().default(0),
    refunded: money("refunded").notNull().default(0),
    status: text("status").notNull().default("unpaid"), // unpaid | partial | paid | refunded | cancelled
    notes: text("notes").notNull().default(""),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("inv_date_idx").on(t.date)],
);

export const invoiceItems = pgTable("invoice_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id").references(() => services.id),
  description: text("description").notNull(),
  qty: integer("qty").notNull().default(1),
  unitPrice: money("unit_price").notNull(),
  gstRate: numeric("gst_rate", { precision: 5, scale: 2, mode: "number" }).notNull().default(0),
  taxAmount: money("tax_amount").notNull().default(0),
  amount: money("amount").notNull(),
});

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    receiptNo: text("receipt_no").notNull().unique(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id),
    kind: text("kind").notNull().default("payment"), // payment | refund
    mode: paymentModeEnum("mode").notNull(),
    amount: money("amount").notNull(),
    reference: text("reference").notNull().default(""),
    date: date("date").notNull(),
    branchId: uuid("branch_id").references(() => branches.id),
    receivedBy: uuid("received_by").references(() => users.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("pay_date_idx").on(t.date)],
);

export const cashCloses = pgTable(
  "cash_closes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    date: date("date").notNull(),
    branchId: uuid("branch_id").references(() => branches.id),
    expectedCash: money("expected_cash").notNull(),
    countedCash: money("counted_cash").notNull(),
    upiTotal: money("upi_total").notNull(),
    cardTotal: money("card_total").notNull(),
    refundTotal: money("refund_total").notNull().default(0),
    notes: text("notes").notNull().default(""),
    closedBy: uuid("closed_by").references(() => users.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("cash_close_uq").on(t.date, t.branchId)],
);

export const documents = pgTable("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  kind: text("kind").notNull().default("other"), // xray | mri | ct | report | consent | photo | other
  title: text("title").notNull(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  bodyPart: text("body_part").notNull().default(""),
  data: bytea("data").notNull(),
  deletedAt: ts("deleted_at"),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const casts = pgTable("casts", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  site: text("site").notNull(),
  castType: text("cast_type").notNull().default("POP"), // POP | fiberglass | slab | brace | splint
  appliedOn: date("applied_on").notNull(),
  removalDue: date("removal_due").notNull(),
  removedOn: date("removed_on"),
  status: text("status").notNull().default("on"), // on | removed
  notes: text("notes").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type FollowUpStep = { day: number; label: string; done: boolean };

export const surgeries = pgTable("surgeries", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  surgeonId: uuid("surgeon_id").references(() => users.id),
  procedure: text("procedure").notNull(),
  side: text("side").notNull().default("na"),
  date: date("date").notNull(),
  time: text("time").notNull().default("09:00"),
  venue: text("venue").notNull().default(""),
  anaesthesia: text("anaesthesia").notNull().default(""),
  implants: text("implants").notNull().default(""),
  status: text("status").notNull().default("planned"), // planned | done | cancelled | postponed
  protocol: jsonb("protocol").$type<FollowUpStep[]>().notNull().default([]),
  notes: text("notes").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const physioPlans = pgTable("physio_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  name: text("name").notNull(),
  totalSessions: integer("total_sessions").notNull(),
  price: money("price").notNull().default(0),
  startDate: date("start_date").notNull(),
  goals: text("goals").notNull().default(""),
  status: text("status").notNull().default("active"), // active | completed | stopped
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const physioSessions = pgTable("physio_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => physioPlans.id),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  date: date("date").notNull(),
  therapistId: uuid("therapist_id").references(() => users.id),
  modalities: text("modalities").notNull().default(""),
  exercises: text("exercises").notNull().default(""),
  painBefore: integer("pain_before"),
  painAfter: integer("pain_after"),
  notes: text("notes").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const investigations = pgTable("investigations", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  consultationId: uuid("consultation_id").references(() => consultations.id),
  name: text("name").notNull(),
  category: text("category").notNull().default("xray"), // xray | mri | ct | lab | bmd | ncv | usg
  status: text("status").notNull().default("ordered"), // ordered | done | reviewed
  result: text("result").notNull().default(""),
  orderedBy: uuid("ordered_by").references(() => users.id),
  orderedAt: ts("ordered_at").notNull().defaultNow(),
  resultAt: ts("result_at"),
});

export const inventoryItems = pgTable("inventory_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("drug"), // drug | implant | consumable
  sku: text("sku").notNull().default(""),
  unit: text("unit").notNull().default("unit"),
  reorderLevel: integer("reorder_level").notNull().default(10),
  mrp: money("mrp").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const inventoryBatches = pgTable("inventory_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  itemId: uuid("item_id")
    .notNull()
    .references(() => inventoryItems.id),
  batchNo: text("batch_no").notNull(),
  expiry: date("expiry"),
  qty: integer("qty").notNull(),
  costPrice: money("cost_price").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const promScores = pgTable("prom_scores", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  instrument: text("instrument").notNull(), // WOMAC | ODI | KOOS | DASH
  score: numeric("score", { precision: 6, scale: 2, mode: "number" }).notNull(),
  answers: jsonb("answers").$type<number[]>().notNull().default([]),
  recordedOn: date("recorded_on").notNull(),
  recordedBy: uuid("recorded_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const consentTemplates = pgTable("consent_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  bodyEn: text("body_en").notNull(),
  bodyHi: text("body_hi").notNull().default(""),
  version: text("version").notNull().default("v1"),
});

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: ts("at").notNull().defaultNow(),
    userId: uuid("user_id"),
    userName: text("user_name").notNull().default(""),
    action: text("action").notNull(),
    entity: text("entity").notNull().default(""),
    entityId: text("entity_id").notNull().default(""),
    /** Never PHI: ids, counts, field names only. */
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    ip: text("ip").notNull().default(""),
  },
  (t) => [index("audit_at_idx").on(t.at)],
);

/** DPDP purpose-wise consent ledger (treatment, reminders, marketing, abdm, ai). */
export const consentRecords = pgTable("consent_records", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  purpose: text("purpose").notNull(),
  status: text("status").notNull().default("given"), // given | withdrawn
  channel: text("channel").notNull().default("in_person"), // in_person | paper | whatsapp | phone
  textVersion: text("text_version").notNull().default("v1"),
  givenAt: ts("given_at").notNull().defaultNow(),
  withdrawnAt: ts("withdrawn_at"),
  recordedBy: uuid("recorded_by").references(() => users.id),
});

/** Signed procedure consent forms tied to a template version. */
export const consentForms = pgTable("consent_forms", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  templateId: uuid("template_id")
    .notNull()
    .references(() => consentTemplates.id),
  templateVersion: text("template_version").notNull().default("v1"),
  signedBy: text("signed_by").notNull(),
  relation: text("relation").notNull().default("self"),
  witness: text("witness").notNull().default(""),
  signedOn: date("signed_on").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Every AI call: feature, model, pseudonymised input summary, output and the human decision. */
export const aiInteractions = pgTable("ai_interactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  feature: text("feature").notNull(),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull().default("v1"),
  inputRef: text("input_ref").notNull().default(""),
  output: text("output").notNull().default(""),
  decision: text("decision").notNull().default("pending"), // pending | accepted | edited | rejected | error
  latencyMs: integer("latency_ms"),
  userId: uuid("user_id").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Server-side session registry: lets users see devices and sign out everywhere. */
export const userSessions = pgTable("user_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  ip: text("ip").notNull().default(""),
  userAgent: text("user_agent").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  revokedAt: ts("revoked_at"),
});

/** Public website booking requests, accepted/declined by reception. */
export const bookingRequests = pgTable("booking_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  preferredDate: date("preferred_date"),
  preferredSession: text("preferred_session").notNull().default(""),
  reason: text("reason").notNull().default(""),
  source: text("source").notNull().default("website"),
  status: text("status").notNull().default("pending"), // pending | accepted | declined
  declineReason: text("decline_reason").notNull().default(""),
  patientId: uuid("patient_id").references(() => patients.id),
  appointmentId: uuid("appointment_id").references(() => appointments.id),
  handledBy: uuid("handled_by").references(() => users.id),
  handledAt: ts("handled_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Duplicate-patient merges, with the moved row ids so a merge can be undone. */
export const patientMerges = pgTable("patient_merges", {
  id: uuid("id").primaryKey().defaultRandom(),
  primaryId: uuid("primary_id")
    .notNull()
    .references(() => patients.id),
  duplicateId: uuid("duplicate_id")
    .notNull()
    .references(() => patients.id),
  moved: jsonb("moved").$type<Record<string, string[]>>().notNull().default({}),
  mergedBy: uuid("merged_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  undoneAt: ts("undone_at"),
});

export const camps = pgTable("camps", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  date: date("date").notNull(),
  location: text("location").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const campScreenings = pgTable("camp_screenings", {
  id: uuid("id").primaryKey().defaultRandom(),
  campId: uuid("camp_id")
    .notNull()
    .references(() => camps.id),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  tScore: numeric("t_score", { precision: 4, scale: 1, mode: "number" }),
  uricAcid: numeric("uric_acid", { precision: 4, scale: 1, mode: "number" }),
  bp: text("bp").notNull().default(""),
  notes: text("notes").notNull().default(""),
  referred: boolean("referred").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});
