/**
 * DEMO seed. Every patient here is FICTIONAL (marked is_demo, UHID prefix "DEMO-", phone
 * numbers in the unused 90000-xxxxx range). Never put real patient data in this file.
 * IDs are deterministic so that JWT sessions and links stay valid across serverless instances.
 */
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import type { DB } from "./index";
import * as s from "./schema";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { addDays, todayIST } from "@/lib/time";
import { POST_OP_PROTOCOLS } from "@/lib/clinical/references";

const id = (prefix: number, n: number) => `00000000-0000-4000-8${String(prefix).padStart(3, "0")}-${String(n).padStart(12, "0")}`;

export const DEMO_IDS = {
  branchMain: id(1, 1),
  branchDemo: id(1, 2),
  admin: id(2, 1),
  drRaj: id(2, 2),
  drEye: id(2, 3),
  reception: id(2, 4),
  billing: id(2, 5),
  nurse: id(2, 6),
  physio: id(2, 7),
};

export const DEMO_USERS = [
  { id: DEMO_IDS.admin, name: "Aarav Mehta (DEMO Admin)", email: "admin@myra.demo", role: "admin", password: "Myra@Admin2026" },
  { id: DEMO_IDS.drRaj, name: "Dr. S. K. Raj", email: "doctor@myra.demo", role: "doctor", password: "Myra@Doctor2026" },
  { id: DEMO_IDS.drEye, name: "Dr. Neha Agarwal (DEMO)", email: "eye.doctor@myra.demo", role: "doctor", password: "Myra@Doctor2026" },
  { id: DEMO_IDS.reception, name: "Riya Sharma (DEMO)", email: "reception@myra.demo", role: "receptionist", password: "Myra@Reception2026" },
  { id: DEMO_IDS.billing, name: "Kunal Verma (DEMO)", email: "billing@myra.demo", role: "billing", password: "Myra@Billing2026" },
  { id: DEMO_IDS.nurse, name: "Sunita Yadav (DEMO)", email: "nurse@myra.demo", role: "nurse", password: "Myra@Nurse2026" },
  { id: DEMO_IDS.physio, name: "Vikram Singh (DEMO)", email: "physio@myra.demo", role: "physio", password: "Myra@Physio2026" },
] as const;

const FIRST_M = ["Ramesh", "Suresh", "Mohit", "Anil", "Deepak", "Rajeev", "Imran", "Gurpreet", "Harish", "Ashok", "Nitin", "Sanjay", "Faizan"];
const FIRST_F = ["Sunita", "Kavita", "Pooja", "Meena", "Rekha", "Shabana", "Anjali", "Geeta", "Neelam", "Priya", "Savita", "Farah"];
const LAST = ["Gupta", "Verma", "Tiwari", "Yadav", "Mishra", "Srivastava", "Khan", "Kushwaha", "Pandey", "Dubey", "Saxena", "Singh", "Shukla"];
const LOCALITIES = ["Kalyanpur", "Keshav Puram", "Rawatpur", "Swaroop Nagar", "Kakadeo", "Govind Nagar", "Panki", "Barra", "Shastri Nagar", "Bithoor"];

const CONDITIONS: { cc: string; dx: s.Diagnosis; template: string; region: string; plan: string; vas: number }[] = [
  { cc: "Pain both knees on climbing stairs x 2 years", dx: { code: "M17.0", name: "Primary gonarthrosis, bilateral (knee OA)" }, template: "knee", region: "Knee", plan: "Conservative: analgesics, quadriceps strengthening, weight reduction. Review 4 weeks.", vas: 6 },
  { cc: "Low back pain radiating to left leg x 3 months", dx: { code: "M51.1", name: "Lumbar and other intervertebral disc disorders with radiculopathy (PIVD)" }, template: "lumbar", region: "Lumbar spine", plan: "MRI LS spine. Neuropathic pain cover. Physiotherapy - core strengthening.", vas: 7 },
  { cc: "Right shoulder pain and stiffness x 4 months", dx: { code: "M75.0", name: "Adhesive capsulitis of shoulder (frozen shoulder)" }, template: "shoulder", region: "Shoulder", plan: "Physiotherapy - pendulum and wall-climb exercises. Consider intra-articular injection if no relief.", vas: 5 },
  { cc: "Fall on outstretched hand, left wrist pain and swelling", dx: { code: "S52.5", name: "Fracture of lower end of radius (Colles / distal radius)" }, template: "fracture", region: "Wrist", plan: "Closed reduction and below-elbow POP cast. Check X-ray after 1 week.", vas: 8 },
  { cc: "Neck pain with tingling in right hand x 6 weeks", dx: { code: "M50.1", name: "Cervical disc disorder with radiculopathy" }, template: "cervical", region: "Cervical spine", plan: "Cervical collar for 2 weeks, analgesics, isometric neck exercises.", vas: 6 },
  { cc: "Heel pain on first steps in the morning", dx: { code: "M72.2", name: "Plantar fascial fibromatosis (plantar fasciitis)" }, template: "ankle", region: "Ankle", plan: "Silicone heel cup, stretching, ice massage.", vas: 4 },
  { cc: "Pain outer elbow while lifting x 2 months", dx: { code: "M77.1", name: "Lateral epicondylitis (tennis elbow)" }, template: "elbow_wrist", region: "Elbow", plan: "Tennis elbow brace, eccentric exercises, topical NSAID.", vas: 5 },
  { cc: "Generalised body ache, fatigue; low vitamin D", dx: { code: "M81.0", name: "Postmenopausal osteoporosis" }, template: "general", region: "", plan: "BMD scan. Calcium + vitamin D3, weight-bearing exercise.", vas: 3 },
];

const DRUGS: Omit<typeof s.drugs.$inferInsert, "id">[] = [
  { brand: "Dolo 650", generic: "Paracetamol", strength: "650 mg", form: "tab", classes: "analgesic", defaultFrequency: "1-1-1", defaultDuration: "5 days", defaultTiming: "after_food", instructionsEn: "Not more than 4 tablets a day", instructionsHi: "दिन में 4 गोली से ज़्यादा न लें" },
  { brand: "Zerodol-P", generic: "Aceclofenac + Paracetamol", strength: "100/325 mg", form: "tab", classes: "nsaid", defaultFrequency: "1-0-1", defaultDuration: "5 days", defaultTiming: "after_food" },
  { brand: "Zerodol-SP", generic: "Aceclofenac + Paracetamol + Serratiopeptidase", strength: "100/325/15 mg", form: "tab", classes: "nsaid", defaultFrequency: "1-0-1", defaultDuration: "5 days", defaultTiming: "after_food" },
  { brand: "Etoshine 90", generic: "Etoricoxib", strength: "90 mg", form: "tab", classes: "nsaid,cox2", defaultFrequency: "1-0-0", defaultDuration: "7 days", defaultTiming: "after_food" },
  { brand: "Voveran SR 100", generic: "Diclofenac sodium", strength: "100 mg", form: "tab", classes: "nsaid", defaultFrequency: "0-0-1", defaultDuration: "5 days", defaultTiming: "after_food" },
  { brand: "Volini gel", generic: "Diclofenac diethylamine (topical)", strength: "1.16% w/w", form: "gel", classes: "nsaid,topical", defaultFrequency: "local", defaultDuration: "2 weeks", defaultTiming: "na" },
  { brand: "Brufen 400", generic: "Ibuprofen", strength: "400 mg", form: "tab", classes: "nsaid", defaultFrequency: "1-1-1", defaultDuration: "3 days", defaultTiming: "after_food" },
  { brand: "Ultracet", generic: "Tramadol + Paracetamol", strength: "37.5/325 mg", form: "tab", classes: "opioid", defaultFrequency: "1-0-1", defaultDuration: "3 days", defaultTiming: "after_food", instructionsEn: "May cause drowsiness; do not drive", instructionsHi: "नींद आ सकती है; गाड़ी न चलाएँ" },
  { brand: "Pan 40", generic: "Pantoprazole", strength: "40 mg", form: "tab", classes: "ppi", defaultFrequency: "1-0-0", defaultDuration: "5 days", defaultTiming: "before_food" },
  { brand: "Razo 20", generic: "Rabeprazole", strength: "20 mg", form: "tab", classes: "ppi", defaultFrequency: "1-0-0", defaultDuration: "5 days", defaultTiming: "before_food" },
  { brand: "Pregabid M 75", generic: "Pregabalin + Methylcobalamin", strength: "75 mg/750 mcg", form: "cap", classes: "gabapentinoid", defaultFrequency: "0-0-1", defaultDuration: "14 days", defaultTiming: "bedtime", instructionsEn: "May cause dizziness", instructionsHi: "चक्कर आ सकते हैं" },
  { brand: "Gabapin NT", generic: "Gabapentin + Nortriptyline", strength: "400/10 mg", form: "tab", classes: "gabapentinoid", defaultFrequency: "0-0-1", defaultDuration: "14 days", defaultTiming: "bedtime" },
  { brand: "Myoril 4", generic: "Thiocolchicoside", strength: "4 mg", form: "cap", classes: "muscle_relaxant", defaultFrequency: "1-0-1", defaultDuration: "5 days", defaultTiming: "after_food" },
  { brand: "Shelcal 500", generic: "Calcium carbonate + Vitamin D3", strength: "500 mg/250 IU", form: "tab", classes: "calcium", defaultFrequency: "0-1-0", defaultDuration: "1 month", defaultTiming: "after_food" },
  { brand: "Calcirol 60K", generic: "Cholecalciferol", strength: "60000 IU", form: "sachet", classes: "vitamin", defaultFrequency: "weekly", defaultDuration: "8 weeks", defaultTiming: "with_food", instructionsEn: "One sachet in milk once a week", instructionsHi: "हफ़्ते में एक बार दूध में घोलकर लें" },
  { brand: "Jointace DN", generic: "Glucosamine + Diacerein", strength: "750/50 mg", form: "tab", classes: "supplement", defaultFrequency: "1-0-1", defaultDuration: "1 month", defaultTiming: "after_food" },
  { brand: "Osteofos 70", generic: "Alendronate sodium", strength: "70 mg", form: "tab", classes: "bisphosphonate", defaultFrequency: "weekly", defaultDuration: "3 months", defaultTiming: "before_food", instructionsEn: "Empty stomach with a full glass of water; stay upright 30 minutes", instructionsHi: "खाली पेट पूरे गिलास पानी के साथ; 30 मिनट तक लेटें नहीं" },
  { brand: "Omnacortil 10", generic: "Prednisolone", strength: "10 mg", form: "tab", classes: "steroid", defaultFrequency: "1-0-0", defaultDuration: "5 days", defaultTiming: "after_food" },
  { brand: "Zyloric 100", generic: "Allopurinol", strength: "100 mg", form: "tab", classes: "urate", defaultFrequency: "0-0-1", defaultDuration: "1 month", defaultTiming: "after_food" },
  { brand: "Colchicine 0.5", generic: "Colchicine", strength: "0.5 mg", form: "tab", classes: "gout", defaultFrequency: "1-0-1", defaultDuration: "5 days", defaultTiming: "after_food" },
  { brand: "Augmentin 625", generic: "Amoxicillin + Clavulanic acid", strength: "500/125 mg", form: "tab", classes: "penicillin,antibiotic", defaultFrequency: "1-0-1", defaultDuration: "5 days", defaultTiming: "after_food" },
  { brand: "Ceftum 500", generic: "Cefuroxime axetil", strength: "500 mg", form: "tab", classes: "cephalosporin,antibiotic", defaultFrequency: "1-0-1", defaultDuration: "5 days", defaultTiming: "after_food" },
  { brand: "Chymoral Forte", generic: "Trypsin + Chymotrypsin", strength: "100000 AU", form: "tab", classes: "enzyme", defaultFrequency: "1-1-1", defaultDuration: "5 days", defaultTiming: "before_food" },
  { brand: "Neurobion Forte", generic: "Vitamin B complex with B12", strength: "", form: "tab", classes: "vitamin", defaultFrequency: "1-0-0", defaultDuration: "1 month", defaultTiming: "after_food" },
  { brand: "Depo-Medrol 40", generic: "Methylprednisolone acetate (injection)", strength: "40 mg/ml", form: "inj", classes: "steroid", defaultFrequency: "SOS", defaultDuration: "single dose", defaultTiming: "na" },
];

const SERVICES: Omit<typeof s.services.$inferInsert, "id">[] = [
  { code: "CONS-NEW", name: "Consultation - new patient", category: "consultation", price: 500 },
  { code: "CONS-FU", name: "Consultation - follow-up", category: "consultation", price: 300 },
  { code: "CONS-REV", name: "Review (within 7 days)", category: "consultation", price: 0 },
  { code: "XR-1", name: "X-ray (single view)", category: "investigation", price: 350 },
  { code: "XR-2", name: "X-ray (two views)", category: "investigation", price: 500 },
  { code: "BMD", name: "BMD screening", category: "investigation", price: 600 },
  { code: "UA", name: "Uric acid (point of care)", category: "investigation", price: 150 },
  { code: "POP-BE", name: "POP cast - below elbow", category: "procedure", price: 1200 },
  { code: "POP-BK", name: "POP cast - below knee", category: "procedure", price: 1500 },
  { code: "SLAB", name: "Plaster slab", category: "procedure", price: 800 },
  { code: "POP-REM", name: "Plaster removal", category: "procedure", price: 300 },
  { code: "INJ-IA", name: "Intra-articular injection (procedure fee)", category: "procedure", price: 1500 },
  { code: "PRP", name: "PRP injection", category: "procedure", price: 6000 },
  { code: "DRESS", name: "Dressing", category: "procedure", price: 200 },
  { code: "SUT-REM", name: "Suture removal", category: "procedure", price: 300 },
  { code: "PHYSIO-1", name: "Physiotherapy session", category: "physio", price: 400 },
  { code: "PHYSIO-10", name: "Physiotherapy package (10 sessions)", category: "physio", price: 3500 },
  { code: "CERT", name: "Medical / fitness certificate", category: "other", price: 200 },
  { code: "EYE-CONS", name: "Eye consultation", category: "consultation", price: 400 },
  { code: "BRACE-LS", name: "Lumbar belt (pharmacy item)", category: "pharmacy", price: 850, hsnSac: "9021", gstRate: 5 },
  { code: "KNEE-CAP", name: "Knee cap (pharmacy item)", category: "pharmacy", price: 450, hsnSac: "6307", gstRate: 5 },
];

/**
 * Refuses to seed demo accounts (known passwords, see DEMO_USERS) into a real database in production.
 * The in-memory demo database (createPglite/createTestDb) passes inMemory:true and is exempt.
 */
export function assertSeedAllowed(env: Record<string, string | undefined> = process.env) {
  if (env.NODE_ENV === "production" && env.ALLOW_DEMO_SEED !== "1") {
    throw new Error("Refusing to seed demo accounts with NODE_ENV=production. Set ALLOW_DEMO_SEED=1 only for a deliberate demo database.");
  }
}

export async function seed(db: DB, opts: { inMemory?: boolean } = {}): Promise<string> {
  if (!opts.inMemory) assertSeedAllowed();
  const existing = await db.select({ n: sql<number>`count(*)::int` }).from(s.users);
  if (Number(existing[0]?.n ?? 0) > 0) return "seed skipped (users exist)";

  const today = todayIST();
  const now = Date.now();

  await db.insert(s.branches).values([
    { id: DEMO_IDS.branchMain, name: "Kalyanpur (Main)", code: "KLP", address: DEFAULT_SETTINGS.clinic.address, phone: DEFAULT_SETTINGS.clinic.phone, isDefault: true },
    { id: DEMO_IDS.branchDemo, name: "Swaroop Nagar (DEMO branch)", code: "SWN", address: "DEMO address, Swaroop Nagar, Kanpur", phone: "9000000000" },
  ]);

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.insert(s.settings).values({ key, value });
  }

  const hashes = new Map<string, string>();
  for (const u of DEMO_USERS) {
    if (!hashes.has(u.password)) hashes.set(u.password, await bcrypt.hash(u.password, 10));
  }
  await db.insert(s.users).values(
    DEMO_USERS.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      passwordHash: hashes.get(u.password)!,
      branchId: DEMO_IDS.branchMain,
      phone: "",
      ...(u.id === DEMO_IDS.drRaj
        ? { qualification: "MBBS, M.S. (Ortho), AO Trauma Fellow", regNo: "REG-NO-TO-BE-SET", council: "UP Medical Council", department: "Orthopaedics", specialty: "Orthopaedic Surgeon", feeNew: 500, feeFollowUp: 300 }
        : u.id === DEMO_IDS.drEye
          ? { qualification: "MBBS, MS (Ophthalmology) - DEMO", regNo: "DEMO-00000", council: "DEMO Council", department: "Eye Care", specialty: "Ophthalmologist", feeNew: 400, feeFollowUp: 250 }
          : { department: u.role === "physio" ? "Physiotherapy" : "" }),
    })),
  );

  const drugRows = await db.insert(s.drugs).values(DRUGS).returning();
  const drug = (g: string) => drugRows.find((d) => d.generic.startsWith(g))!;
  const rxItem = (g: string): s.RxItem => {
    const d = drug(g);
    return { drugId: d.id, name: d.brand, generic: d.generic, strength: d.strength, form: d.form, classes: d.classes, frequency: d.defaultFrequency, timing: d.defaultTiming, duration: d.defaultDuration, instructionsEn: d.instructionsEn, instructionsHi: d.instructionsHi };
  };
  await db.insert(s.rxTemplates).values([
    { name: "NSAID + PPI (5 days)", items: [rxItem("Aceclofenac + Paracetamol"), rxItem("Pantoprazole")], advice: "Ice pack 15 minutes, 3-4 times a day", adviceHi: "दिन में 3-4 बार 15 मिनट बर्फ़ की सिकाई करें" },
    { name: "OA knee - conservative", items: [rxItem("Etoricoxib"), rxItem("Rabeprazole"), rxItem("Glucosamine"), rxItem("Calcium")], advice: "Quadriceps strengthening exercises as taught. Avoid squatting and Indian toilet.", adviceHi: "जाँघ की मांसपेशियों के व्यायाम करें। उकड़ूँ बैठने और इंडियन टॉयलेट से बचें।" },
    { name: "Radiculopathy (PIVD)", items: [rxItem("Pregabalin"), rxItem("Aceclofenac + Paracetamol"), rxItem("Pantoprazole"), rxItem("Thiocolchicoside")], advice: "Use lumbar belt while travelling. Avoid forward bending and lifting weight.", adviceHi: "सफ़र में कमर की बेल्ट पहनें। आगे झुकने और वज़न उठाने से बचें।" },
    { name: "Vitamin D / bone health", items: [rxItem("Cholecalciferol"), rxItem("Calcium")], advice: "20 minutes of morning sunlight, calcium-rich diet", adviceHi: "सुबह 20 मिनट धूप लें, कैल्शियम युक्त आहार" },
    { name: "Fracture - post cast", items: [rxItem("Paracetamol"), rxItem("Calcium"), rxItem("Trypsin")], advice: "Keep the plaster dry; elevate the limb. Return immediately if fingers turn blue or numb.", adviceHi: "प्लास्टर सूखा रखें; हाथ ऊँचा रखें। उँगलियाँ नीली या सुन्न हों तो तुरंत आएँ।" },
  ]);

  const serviceRows = await db.insert(s.services).values(SERVICES).returning();
  const svc = (code: string) => serviceRows.find((x) => x.code === code)!;

  await db.insert(s.consentTemplates).values([
    { title: "General consent for examination and treatment", version: "v1", bodyEn: "I consent to clinical examination, investigations and treatment advised by the treating doctor at this clinic. The nature of my condition, the proposed treatment, alternatives and common risks have been explained to me in a language I understand. I may withdraw consent at any time.", bodyHi: "मैं इस क्लिनिक में उपचार करने वाले डॉक्टर द्वारा जाँच, परीक्षण और उपचार के लिए सहमति देता/देती हूँ। मेरी बीमारी, प्रस्तावित उपचार, विकल्प और सामान्य जोखिम मुझे मेरी समझ की भाषा में समझाए गए हैं। मैं किसी भी समय सहमति वापस ले सकता/सकती हूँ।" },
    { title: "Intra-articular / soft-tissue injection", version: "v1", bodyEn: "I consent to an injection into the joint/soft tissue as explained. Risks include pain at the site, temporary flare, infection (rare), skin discoloration, raised blood sugar with steroids, and failure to relieve symptoms.", bodyHi: "मैं समझाए गए अनुसार जोड़/ऊतक में इंजेक्शन के लिए सहमति देता/देती हूँ। जोखिम: इंजेक्शन की जगह दर्द, अस्थायी सूजन, संक्रमण (दुर्लभ), त्वचा का रंग बदलना, स्टेरॉयड से शुगर बढ़ना, और आराम न मिलना।" },
    { title: "Plaster / cast application", version: "v1", bodyEn: "I consent to application of a plaster/cast. I understand I must keep it dry, elevate the limb and return immediately for swelling, severe pain, numbness or blue/pale fingers or toes.", bodyHi: "मैं प्लास्टर लगाने के लिए सहमति देता/देती हूँ। मुझे इसे सूखा रखना है, अंग ऊँचा रखना है, और सूजन, तेज़ दर्द, सुन्नपन या उँगलियाँ नीली/पीली होने पर तुरंत आना है।" },
    { title: "Clinical photography (treatment record only)", version: "v1", bodyEn: "I consent to clinical photographs/videos being taken for my treatment record only. They will not be used for teaching or marketing without separate written consent.", bodyHi: "मैं केवल अपने इलाज के रिकॉर्ड के लिए फ़ोटो/वीडियो लेने की सहमति देता/देती हूँ। अलग लिखित सहमति के बिना इनका उपयोग शिक्षण या प्रचार में नहीं होगा।" },
  ]);

  // --- DEMO patients ---
  const patientsData: (typeof s.patients.$inferInsert)[] = [];
  for (let i = 1; i <= 28; i++) {
    const female = i % 2 === 0;
    const first = female ? FIRST_F[i % FIRST_F.length] : FIRST_M[i % FIRST_M.length];
    const last = LAST[(i * 7) % LAST.length];
    const age = 18 + ((i * 13) % 62);
    patientsData.push({
      id: id(10, i),
      uhid: `DEMO-${String(i).padStart(4, "0")}`,
      name: `${first} ${last}`,
      gender: female ? "F" : "M",
      ageYears: age,
      dob: i % 3 === 0 ? `${Number(today.slice(0, 4)) - age}-0${(i % 9) + 1}-1${i % 9}` : null,
      phone: `90000${String(10000 + i * 37).slice(-5)}`,
      whatsapp: i % 4 === 0 ? "" : `90000${String(10000 + i * 37).slice(-5)}`,
      address: `DEMO house ${i}, ${LOCALITIES[i % LOCALITIES.length]}`,
      city: "Kanpur",
      bloodGroup: ["B+", "O+", "A+", "AB+", "O-"][i % 5],
      allergies: i === 3 ? "NSAIDs (rash)" : i === 7 ? "Penicillin" : i === 11 ? "Sulfa drugs" : "",
      medicalHistory: i % 5 === 0 ? "Type 2 diabetes (T2DM), hypertension" : i === 9 ? "CKD stage 3, hypertension" : i % 6 === 0 ? "Hypothyroidism" : "",
      currentMedications: i === 13 ? "Warfarin 2 mg OD" : i % 5 === 0 ? "Metformin 500 mg BD, Amlodipine 5 mg OD" : "",
      occupation: ["Shopkeeper", "Homemaker", "Factory worker", "Teacher", "Driver", "Student", "Retired"][i % 7],
      referredBy: ["Self", "Google", "Patient referral", "Bone-health camp", "Dr. referral"][i % 5],
      preferredLanguage: i % 3 === 0 ? "en" : "hi",
      abhaId: i % 6 === 1 ? `91-0000-0000-${String(1000 + i)}` : "",
      notes: "DEMO patient - fictional record for demonstration only.",
      isDemo: true,
      branchId: DEMO_IDS.branchMain,
      createdBy: DEMO_IDS.reception,
      createdAt: new Date(now - (60 - i) * 86_400_000),
    });
  }
  await db.insert(s.patients).values(patientsData);
  await db.insert(s.counters).values([{ key: "uhid:" + today.slice(0, 4), value: 0 }]);

  // --- Past visits (last 60 days): appointments, consultations, Rx, invoices, payments ---
  const appts: (typeof s.appointments.$inferInsert)[] = [];
  const consults: (typeof s.consultations.$inferInsert)[] = [];
  const rxs: (typeof s.prescriptions.$inferInsert)[] = [];
  const invs: (typeof s.invoices.$inferInsert)[] = [];
  const items: (typeof s.invoiceItems.$inferInsert)[] = [];
  const pays: (typeof s.payments.$inferInsert)[] = [];
  let apptN = 0;
  let invN = 0;
  let rxN = 0;
  const tokenByDay = new Map<string, number>();
  for (let day = 60; day >= 1; day--) {
    const date = addDays(today, -day);
    if (new Date(date + "T00:00:00Z").getUTCDay() === 0) continue; // Sunday closed
    const perDay = 2 + ((day * 7) % 4);
    for (let k = 0; k < perDay; k++) {
      apptN++;
      const pIdx = ((day * 3 + k * 5) % 28) + 1;
      const cond = CONDITIONS[pIdx % CONDITIONS.length];
      const doctorId = pIdx % 9 === 0 ? DEMO_IDS.drEye : DEMO_IDS.drRaj;
      const tk = (tokenByDay.get(date + doctorId) ?? 0) + 1;
      tokenByDay.set(date + doctorId, tk);
      const noShow = apptN % 11 === 0;
      const apptId = id(20, apptN);
      const base = new Date(date + "T05:00:00Z").getTime() + k * 20 * 60000; // 10:30 IST onwards
      appts.push({
        id: apptId,
        patientId: id(10, pIdx),
        doctorId,
        branchId: DEMO_IDS.branchMain,
        date,
        time: null,
        session: k % 2 ? "Evening" : "Morning",
        visitType: day % 3 === 0 ? "new" : "follow_up",
        source: k % 3 === 0 ? "walk_in" : "phone",
        tokenNo: tk,
        status: noShow ? "no_show" : "done",
        reason: cond.cc,
        checkedInAt: noShow ? null : new Date(base),
        consultStartedAt: noShow ? null : new Date(base + (10 + (k * 7) % 25) * 60000),
        completedAt: noShow ? null : new Date(base + (25 + (k * 7) % 25) * 60000),
        createdBy: DEMO_IDS.reception,
        createdAt: new Date(base - 86_400_000 * (k % 3)),
      });
      if (noShow) continue;
      if (doctorId === DEMO_IDS.drRaj) {
        const cId = id(30, apptN);
        consults.push({
          id: cId,
          appointmentId: apptId,
          patientId: id(10, pIdx),
          doctorId,
          template: cond.template,
          chiefComplaint: cond.cc,
          history: "DEMO history.",
          examination: { region: cond.region, side: pIdx % 2 ? "right" : "left", inspection: "No obvious deformity (DEMO)", palpation: "Tenderness present" },
          vas: Math.max(1, cond.vas - (day < 20 ? 2 : 0)),
          diagnoses: [cond.dx],
          plan: cond.plan,
          advice: "",
          followUpDate: addDays(date, 14),
          status: "final",
          finalizedAt: new Date(base + 30 * 60000),
          createdAt: new Date(base + 12 * 60000),
        });
        rxN++;
        rxs.push({
          id: id(31, apptN),
          rxNo: `RX-DEMO-${String(rxN).padStart(5, "0")}`,
          consultationId: cId,
          patientId: id(10, pIdx),
          doctorId,
          items: [rxItem("Paracetamol"), rxItem("Calcium")],
          advice: "DEMO advice",
          createdAt: new Date(base + 30 * 60000),
        });
      }
      invN++;
      const fee = day % 3 === 0 ? svc("CONS-NEW") : svc("CONS-FU");
      const extra = apptN % 4 === 0 ? svc("XR-2") : null;
      const subtotal = fee.price + (extra?.price ?? 0);
      const discount = apptN % 10 === 0 ? 100 : 0;
      const total = subtotal - discount;
      const paidAll = apptN % 9 !== 0;
      const paid = paidAll ? total : Math.min(total, 200);
      const invId = id(40, invN);
      invs.push({
        id: invId,
        invoiceNo: `INV/DEMO/${String(invN).padStart(5, "0")}`,
        patientId: id(10, pIdx),
        appointmentId: apptId,
        branchId: DEMO_IDS.branchMain,
        doctorId,
        date,
        subtotal,
        discount,
        discountReason: discount ? "Senior citizen (DEMO)" : "",
        total,
        paid,
        status: paid >= total ? "paid" : paid > 0 ? "partial" : "unpaid",
        createdBy: DEMO_IDS.reception,
        createdAt: new Date(base + 32 * 60000),
      });
      items.push({ invoiceId: invId, serviceId: fee.id, description: fee.name, qty: 1, unitPrice: fee.price, amount: fee.price });
      if (extra) items.push({ invoiceId: invId, serviceId: extra.id, description: extra.name, qty: 1, unitPrice: extra.price, amount: extra.price });
      if (paid > 0)
        pays.push({
          receiptNo: `RCP/DEMO/${String(invN).padStart(5, "0")}`,
          invoiceId: invId,
          kind: "payment",
          mode: (["cash", "upi", "upi", "card"] as const)[apptN % 4],
          amount: paid,
          date,
          branchId: DEMO_IDS.branchMain,
          receivedBy: DEMO_IDS.reception,
          createdAt: new Date(base + 33 * 60000),
        });
    }
  }

  // --- Today's queue (IST) ---
  const todayStatuses: { status: (typeof s.apptStatusEnum.enumValues)[number]; minsAgo: number; source: string; time: string | null; priority?: string }[] = [
    { status: "done", minsAgo: 150, source: "walk_in", time: null },
    { status: "done", minsAgo: 120, source: "booked", time: "10:30" },
    { status: "in_consult", minsAgo: 60, source: "walk_in", time: null },
    { status: "checked_in", minsAgo: 40, source: "booked", time: "11:30", priority: "follow_up" },
    { status: "checked_in", minsAgo: 25, source: "walk_in", time: null, priority: "elderly" },
    { status: "checked_in", minsAgo: 10, source: "walk_in", time: null },
    { status: "scheduled", minsAgo: 0, source: "booked", time: "17:00" },
    { status: "scheduled", minsAgo: 0, source: "booked", time: "17:15" },
    { status: "scheduled", minsAgo: 0, source: "booked", time: "17:30" },
    { status: "scheduled", minsAgo: 0, source: "booked", time: "18:00" },
  ];
  let tk = 0;
  todayStatuses.forEach((t, i) => {
    apptN++;
    const pIdx = 1 + ((i * 5 + 2) % 28);
    const arrived = t.status !== "scheduled";
    if (arrived) tk++;
    appts.push({
      id: id(20, apptN),
      patientId: id(10, pIdx),
      doctorId: DEMO_IDS.drRaj,
      branchId: DEMO_IDS.branchMain,
      date: today,
      time: t.time,
      session: t.time && t.time >= "17:00" ? "Evening" : "Morning",
      visitType: i % 3 === 0 ? "new" : "follow_up",
      source: t.source,
      priority: t.priority ?? "normal",
      tokenNo: arrived ? tk : null,
      status: t.status,
      reason: CONDITIONS[pIdx % CONDITIONS.length].cc,
      vitals: arrived ? { bp: "130/84", pulse: "78", spo2: "98", weight: "68" } : null,
      checkedInAt: arrived ? new Date(now - t.minsAgo * 60000) : null,
      consultStartedAt: t.status === "in_consult" || t.status === "done" ? new Date(now - (t.minsAgo - 15) * 60000) : null,
      completedAt: t.status === "done" ? new Date(now - (t.minsAgo - 30) * 60000) : null,
      createdBy: DEMO_IDS.reception,
      createdAt: new Date(now - 86_400_000),
    });
  });
  // Upcoming booked appointments for the next week.
  for (let d = 1; d <= 6; d++) {
    for (let k = 0; k < 3; k++) {
      apptN++;
      appts.push({
        id: id(20, apptN),
        patientId: id(10, ((d * 4 + k) % 28) + 1),
        doctorId: k === 2 ? DEMO_IDS.drEye : DEMO_IDS.drRaj,
        branchId: DEMO_IDS.branchMain,
        date: addDays(today, d),
        time: ["10:30", "11:00", "17:30"][k],
        session: k === 2 ? "Evening" : "Morning",
        visitType: "follow_up",
        source: "phone",
        status: "scheduled",
        reason: "Follow-up (DEMO)",
        createdBy: DEMO_IDS.reception,
        createdAt: new Date(now - k * 86_400_000 * 5),
      });
    }
  }
  await db.insert(s.counters).values([{ key: `token:${today}:${DEMO_IDS.drRaj}`, value: tk }]);

  for (let i = 0; i < appts.length; i += 200) await db.insert(s.appointments).values(appts.slice(i, i + 200));
  for (let i = 0; i < consults.length; i += 200) await db.insert(s.consultations).values(consults.slice(i, i + 200));
  for (let i = 0; i < rxs.length; i += 200) await db.insert(s.prescriptions).values(rxs.slice(i, i + 200));
  for (let i = 0; i < invs.length; i += 200) await db.insert(s.invoices).values(invs.slice(i, i + 200));
  for (let i = 0; i < items.length; i += 200) await db.insert(s.invoiceItems).values(items.slice(i, i + 200));
  for (let i = 0; i < pays.length; i += 200) await db.insert(s.payments).values(pays.slice(i, i + 200));

  // --- P1 demo data ---
  await db.insert(s.casts).values([
    { patientId: id(10, 4), site: "Left distal radius", castType: "POP", appliedOn: addDays(today, -40), removalDue: addDays(today, 2), notes: "DEMO", createdBy: DEMO_IDS.drRaj },
    { patientId: id(10, 12), site: "Right ankle", castType: "Fiberglass", appliedOn: addDays(today, -44), removalDue: addDays(today, -2), notes: "DEMO - overdue", createdBy: DEMO_IDS.drRaj },
    { patientId: id(10, 20), site: "Right scaphoid", castType: "POP", appliedOn: addDays(today, -10), removalDue: addDays(today, 46), notes: "DEMO", createdBy: DEMO_IDS.drRaj },
  ]);
  const tkr = POST_OP_PROTOCOLS["Total knee replacement (TKR)"];
  await db.insert(s.surgeries).values([
    { patientId: id(10, 6), surgeonId: DEMO_IDS.drRaj, procedure: "Total knee replacement (TKR)", side: "right", date: addDays(today, 5), time: "09:00", venue: "DEMO Partner Hospital, Kanpur", anaesthesia: "Spinal", implants: "DEMO cemented PS knee", status: "planned", protocol: tkr.map((p) => ({ ...p, done: false })) },
    { patientId: id(10, 8), surgeonId: DEMO_IDS.drRaj, procedure: "ORIF / internal fixation", side: "left", date: addDays(today, -16), time: "10:00", venue: "DEMO Partner Hospital, Kanpur", anaesthesia: "Regional block", implants: "DEMO distal radius volar plate", status: "done", protocol: POST_OP_PROTOCOLS["ORIF / internal fixation"].map((p) => ({ ...p, done: p.day <= 3 })) },
  ]);
  const planId = id(50, 1);
  await db.insert(s.physioPlans).values([{ id: planId, patientId: id(10, 2), name: "Lumbar core strengthening (10 sessions)", totalSessions: 10, price: 3500, startDate: addDays(today, -9), goals: "Pain < 3/10, return to work" }]);
  await db.insert(s.physioSessions).values(
    [8, 6, 4, 2].map((d, i) => ({ planId, patientId: id(10, 2), date: addDays(today, -d), therapistId: DEMO_IDS.physio, modalities: "IFT, hot pack", exercises: "Core stabilisation, McKenzie extensions", painBefore: 7 - i, painAfter: 5 - i, notes: "DEMO" })),
  );
  await db.insert(s.investigations).values([
    { patientId: id(10, 2), name: "MRI LS spine", category: "mri", status: "ordered", orderedBy: DEMO_IDS.drRaj },
    { patientId: id(10, 1), name: "X-ray Knee AP/Lat (weight-bearing)", category: "xray", status: "done", result: "DEMO: Medial joint space narrowing, osteophytes (KL grade 3)", orderedBy: DEMO_IDS.drRaj, resultAt: new Date(now - 3 * 86_400_000) },
    { patientId: id(10, 8), name: "Vitamin D (25-OH)", category: "lab", status: "reviewed", result: "DEMO: 14 ng/mL (deficient)", orderedBy: DEMO_IDS.drRaj, resultAt: new Date(now - 7 * 86_400_000) },
  ]);
  const inv = await db
    .insert(s.inventoryItems)
    .values([
      { name: "POP bandage 15 cm", kind: "consumable", sku: "POP15", unit: "roll", reorderLevel: 20, mrp: 90 },
      { name: "Crepe bandage 10 cm", kind: "consumable", sku: "CRP10", unit: "roll", reorderLevel: 15, mrp: 120 },
      { name: "Methylprednisolone 40 mg inj", kind: "drug", sku: "MPA40", unit: "vial", reorderLevel: 5, mrp: 210 },
      { name: "Hyaluronic acid 2 ml inj", kind: "drug", sku: "HA2", unit: "syringe", reorderLevel: 3, mrp: 3800 },
      { name: "Lumbar belt (M)", kind: "consumable", sku: "LSB-M", unit: "piece", reorderLevel: 4, mrp: 850 },
      { name: "DEMO 3.5 mm locking plate (consignment)", kind: "implant", sku: "IMP-LP35", unit: "piece", reorderLevel: 1, mrp: 0 },
    ])
    .returning();
  await db.insert(s.inventoryBatches).values([
    { itemId: inv[0].id, batchNo: "P2611", expiry: addDays(today, 400), qty: 34, costPrice: 55 },
    { itemId: inv[1].id, batchNo: "C2609", expiry: addDays(today, 300), qty: 9, costPrice: 70 },
    { itemId: inv[2].id, batchNo: "M2512", expiry: addDays(today, 20), qty: 6, costPrice: 150 },
    { itemId: inv[3].id, batchNo: "H2601", expiry: addDays(today, 75), qty: 2, costPrice: 2900 },
    { itemId: inv[4].id, batchNo: "L2603", expiry: null, qty: 7, costPrice: 520 },
    { itemId: inv[5].id, batchNo: "LOT-DEMO-1", expiry: null, qty: 2, costPrice: 0 },
  ]);
  await db.insert(s.promScores).values([
    { patientId: id(10, 1), instrument: "KOOS_PAIN", score: 41.7, answers: [3, 2, 3, 2, 2, 2, 3, 2, 2], recordedOn: addDays(today, -45), recordedBy: DEMO_IDS.nurse },
    { patientId: id(10, 1), instrument: "KOOS_PAIN", score: 55.6, answers: [2, 2, 2, 2, 1, 2, 2, 2, 1], recordedOn: addDays(today, -20), recordedBy: DEMO_IDS.nurse },
    { patientId: id(10, 1), instrument: "KOOS_PAIN", score: 69.4, answers: [1, 1, 2, 1, 1, 1, 2, 1, 1], recordedOn: addDays(today, -2), recordedBy: DEMO_IDS.nurse },
  ]);
  await db.insert(s.consentRecords).values(
    [1, 2, 3, 4, 5, 6].flatMap((i) => [
      { patientId: id(10, i), purpose: "treatment", channel: "in_person", recordedBy: DEMO_IDS.reception },
      { patientId: id(10, i), purpose: "reminders", channel: "in_person", recordedBy: DEMO_IDS.reception },
      { patientId: id(10, i), purpose: "ai", channel: "in_person", recordedBy: DEMO_IDS.reception },
    ]),
  );
  return `seeded ${patientsData.length} DEMO patients, ${appts.length} appointments, ${invs.length} invoices`;
}
