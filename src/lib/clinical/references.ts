/**
 * Standard orthopaedic pick-lists (fracture classifications, exam templates, ROM norms).
 * Listed from domain knowledge: the clinic doctor must review and sign off (see Settings > Clinical lists).
 */

export const FRACTURE_SYSTEMS: Record<string, { label: string; classes: string[] }> = {
  AO: { label: "AO/OTA (bone-segment-type)", classes: ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "C3"] },
  Gartland: { label: "Gartland (paediatric supracondylar humerus)", classes: ["Type I", "Type IIA", "Type IIB", "Type III", "Type IV"] },
  Garden: { label: "Garden (femoral neck)", classes: ["I", "II", "III", "IV"] },
  Schatzker: { label: "Schatzker (tibial plateau)", classes: ["I", "II", "III", "IV", "V", "VI"] },
  Weber: { label: "Danis-Weber (ankle)", classes: ["A", "B", "C"] },
  Neer: { label: "Neer (proximal humerus)", classes: ["1-part", "2-part", "3-part", "4-part"] },
  SalterHarris: { label: "Salter-Harris (physeal)", classes: ["I", "II", "III", "IV", "V"] },
  Gustilo: { label: "Gustilo-Anderson (open fracture)", classes: ["I", "II", "IIIA", "IIIB", "IIIC"] },
  Frykman: { label: "Frykman (distal radius)", classes: ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"] },
};

export const KELLGREN_LAWRENCE = ["Grade 0", "Grade 1 (doubtful)", "Grade 2 (minimal)", "Grade 3 (moderate)", "Grade 4 (severe)"];

export type ExamTemplate = {
  key: string;
  label: string;
  region: string;
  tests: string[];
  rom: { movement: string; normal: string }[];
  plan?: string;
};

export const EXAM_TEMPLATES: ExamTemplate[] = [
  {
    key: "knee",
    label: "Knee",
    region: "Knee",
    tests: ["Effusion", "McMurray", "Lachman", "Anterior drawer", "Posterior drawer", "Varus stress", "Valgus stress", "Patellar apprehension", "Patellar grind"],
    rom: [
      { movement: "Flexion", normal: "0-135" },
      { movement: "Extension", normal: "0" },
    ],
  },
  {
    key: "shoulder",
    label: "Shoulder",
    region: "Shoulder",
    tests: ["Neer", "Hawkins-Kennedy", "Empty can (Jobe)", "Apprehension", "Speed", "Drop arm", "Cross-body adduction"],
    rom: [
      { movement: "Flexion", normal: "0-180" },
      { movement: "Abduction", normal: "0-180" },
      { movement: "External rotation", normal: "0-90" },
      { movement: "Internal rotation", normal: "0-70" },
    ],
  },
  {
    key: "hip",
    label: "Hip",
    region: "Hip",
    tests: ["FABER (Patrick)", "FADIR", "Trendelenburg", "Thomas test", "Log roll"],
    rom: [
      { movement: "Flexion", normal: "0-120" },
      { movement: "Abduction", normal: "0-45" },
      { movement: "Internal rotation", normal: "0-35" },
      { movement: "External rotation", normal: "0-45" },
    ],
  },
  {
    key: "lumbar",
    label: "Lumbar spine",
    region: "Lumbar spine",
    tests: ["SLR (angle)", "Crossed SLR", "Femoral stretch", "Tenderness level", "Bladder/bowel red flags", "Saddle anaesthesia"],
    rom: [
      { movement: "Forward flexion", normal: "0-90" },
      { movement: "Extension", normal: "0-30" },
      { movement: "Lateral flexion", normal: "0-30" },
    ],
  },
  {
    key: "cervical",
    label: "Cervical spine",
    region: "Cervical spine",
    tests: ["Spurling", "Distraction", "Hoffmann", "Myotomes C5-T1", "Dermatomes C5-T1", "Reflexes (biceps/triceps/supinator)"],
    rom: [
      { movement: "Flexion", normal: "0-50" },
      { movement: "Extension", normal: "0-60" },
      { movement: "Rotation", normal: "0-80" },
    ],
  },
  {
    key: "ankle",
    label: "Ankle & foot",
    region: "Ankle",
    tests: ["Anterior drawer (ankle)", "Talar tilt", "Thompson", "Squeeze test", "Ottawa rules"],
    rom: [
      { movement: "Dorsiflexion", normal: "0-20" },
      { movement: "Plantarflexion", normal: "0-50" },
    ],
  },
  {
    key: "elbow_wrist",
    label: "Elbow / wrist / hand",
    region: "Elbow/Wrist",
    tests: ["Cozen (tennis elbow)", "Golfer's elbow test", "Finkelstein", "Phalen", "Tinel", "Froment"],
    rom: [
      { movement: "Elbow flexion", normal: "0-145" },
      { movement: "Wrist flexion", normal: "0-80" },
      { movement: "Wrist extension", normal: "0-70" },
    ],
  },
  {
    key: "fracture",
    label: "Fracture / trauma",
    region: "Trauma",
    tests: ["Distal neurovascular status", "Skin integrity / open wound", "Compartment signs", "Deformity"],
    rom: [],
  },
  {
    key: "general",
    label: "General / other",
    region: "",
    tests: [],
    rom: [],
  },
];

export const FREQUENCIES: { code: string; en: string; hi: string }[] = [
  { code: "1-0-0", en: "Once daily (morning)", hi: "रोज़ सुबह एक बार" },
  { code: "0-0-1", en: "Once daily (night)", hi: "रोज़ रात को एक बार" },
  { code: "0-1-0", en: "Once daily (afternoon)", hi: "रोज़ दोपहर को एक बार" },
  { code: "1-0-1", en: "Twice daily (morning & night)", hi: "सुबह और रात" },
  { code: "1-1-0", en: "Twice daily (morning & afternoon)", hi: "सुबह और दोपहर" },
  { code: "0-1-1", en: "Twice daily (afternoon & night)", hi: "दोपहर और रात" },
  { code: "1-1-1", en: "Three times daily", hi: "दिन में तीन बार" },
  { code: "1-1-1-1", en: "Four times daily", hi: "दिन में चार बार" },
  { code: "SOS", en: "Only when needed (SOS)", hi: "ज़रूरत पड़ने पर ही" },
  { code: "weekly", en: "Once a week", hi: "हफ़्ते में एक बार" },
  { code: "local", en: "Apply locally 2-3 times a day", hi: "दर्द वाली जगह पर दिन में 2-3 बार लगाएँ" },
];

export const TIMINGS: { code: string; en: string; hi: string }[] = [
  { code: "after_food", en: "after food", hi: "खाने के बाद" },
  { code: "before_food", en: "before food (empty stomach)", hi: "खाली पेट / खाने से पहले" },
  { code: "with_food", en: "with food", hi: "खाने के साथ" },
  { code: "bedtime", en: "at bedtime", hi: "सोते समय" },
  { code: "na", en: "", hi: "" },
];

export const ADVICE_LIBRARY: { en: string; hi: string }[] = [
  { en: "Ice pack 15 minutes, 3-4 times a day", hi: "दिन में 3-4 बार 15 मिनट बर्फ़ की सिकाई करें" },
  { en: "Hot fomentation 15 minutes twice a day", hi: "दिन में दो बार 15 मिनट गरम सिकाई करें" },
  { en: "Quadriceps strengthening exercises as taught", hi: "बताए गए अनुसार जाँघ की मांसपेशियों के व्यायाम करें" },
  { en: "Avoid squatting, sitting cross-legged and Indian toilet", hi: "उकड़ूँ बैठना, पालथी मारना और इंडियन टॉयलेट से बचें" },
  { en: "Use lumbar belt while travelling / lifting", hi: "सफ़र या वज़न उठाते समय कमर की बेल्ट पहनें" },
  { en: "Keep the plaster dry; elevate the limb", hi: "प्लास्टर को सूखा रखें; हाथ/पैर ऊँचा रखें" },
  { en: "Non weight bearing (NWB) - use walker/crutches", hi: "पैर पर वज़न न डालें - वॉकर/बैसाखी का प्रयोग करें" },
  { en: "Partial weight bearing (PWB) as tolerated", hi: "सहन हो उतना आंशिक वज़न डालें" },
  { en: "Return immediately if fingers/toes turn blue, numb or swollen", hi: "उँगलियाँ नीली, सुन्न या सूजी हों तो तुरंत आएँ" },
  { en: "Calcium-rich diet, 20 minutes of morning sunlight", hi: "कैल्शियम युक्त आहार, सुबह 20 मिनट धूप लें" },
  { en: "Weight reduction advised", hi: "वज़न कम करने की सलाह" },
];

export const INVESTIGATIONS: { name: string; category: string }[] = [
  { name: "X-ray Knee AP/Lat (weight-bearing)", category: "xray" },
  { name: "X-ray LS spine AP/Lat", category: "xray" },
  { name: "X-ray Cervical spine AP/Lat", category: "xray" },
  { name: "X-ray Pelvis with both hips AP", category: "xray" },
  { name: "X-ray Shoulder AP/Axial", category: "xray" },
  { name: "X-ray Wrist AP/Lat", category: "xray" },
  { name: "X-ray Ankle AP/Lat/Mortise", category: "xray" },
  { name: "MRI LS spine", category: "mri" },
  { name: "MRI Knee", category: "mri" },
  { name: "MRI Shoulder", category: "mri" },
  { name: "CT scan (3D) of fracture site", category: "ct" },
  { name: "BMD (DEXA) / heel ultrasound densitometry", category: "bmd" },
  { name: "CBC, ESR, CRP", category: "lab" },
  { name: "Serum uric acid", category: "lab" },
  { name: "Vitamin D (25-OH)", category: "lab" },
  { name: "RA factor, Anti-CCP", category: "lab" },
  { name: "HbA1c", category: "lab" },
  { name: "Pre-op panel (CBC, RFT, LFT, PT/INR, viral markers, ECG, CXR)", category: "lab" },
  { name: "NCV / EMG", category: "ncv" },
];

export const CAST_DEFAULT_WEEKS: Record<string, number> = {
  "Distal radius": 6,
  Scaphoid: 8,
  "Ankle (undisplaced)": 6,
  Metacarpal: 4,
  "Supracondylar humerus (paeds)": 3,
  Clavicle: 4,
  "Tibia shaft": 10,
  Other: 6,
};

export const POST_OP_PROTOCOLS: Record<string, { day: number; label: string }[]> = {
  "Total knee replacement (TKR)": [
    { day: 2, label: "Wound check / dressing" },
    { day: 14, label: "Suture/staple removal, ROM check (target 0-90)" },
    { day: 42, label: "6-week review + X-ray, KOOS" },
    { day: 90, label: "3-month review, KOOS" },
    { day: 365, label: "1-year review + X-ray, KOOS" },
  ],
  "Total hip replacement (THR)": [
    { day: 2, label: "Wound check" },
    { day: 14, label: "Suture removal, hip precautions review" },
    { day: 42, label: "6-week review + X-ray" },
    { day: 90, label: "3-month review" },
  ],
  "ORIF / internal fixation": [
    { day: 3, label: "Wound check" },
    { day: 14, label: "Suture removal" },
    { day: 42, label: "6-week X-ray for union" },
    { day: 90, label: "3-month X-ray, weight-bearing plan" },
  ],
  "Arthroscopy (ACL / meniscus)": [
    { day: 3, label: "Dressing" },
    { day: 14, label: "Suture removal, brace check" },
    { day: 42, label: "6-week rehab review" },
    { day: 180, label: "6-month return-to-sport assessment" },
  ],
  "Spine surgery": [
    { day: 3, label: "Wound check" },
    { day: 14, label: "Suture removal, neuro check" },
    { day: 42, label: "6-week review" },
    { day: 90, label: "3-month review" },
  ],
};
