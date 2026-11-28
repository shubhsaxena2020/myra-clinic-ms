# CLINIC.md — Myra Bone Joint and Spine Clinic (public business profile)

Research date: 2026-11-29. Scope: professional and business information only. Nothing here covers the doctor's personal, family or home life.
Legend: **UNVERIFIED** means one secondary source only, or a search-engine summary that I could not open first-hand.

## 1. Identity and contact

| Field | Value | Source |
|---|---|---|
| Name | Myra Bone Joint and Spine Clinic (listed on magicpin as "MYRA (Bone Joint and Spine Clinic)") | magicpin [1]; website data [W] |
| Doctor | Dr. S. K. Raj, Orthopaedic Surgeon. MBBS, M.S. (Ortho), AO Trauma Fellow | [W] |
| Roles (as the clinic states them) | Assistant Professor, Hallett Hospital (GSVM Medical College) Kanpur; ex-Senior Resident at Hallett Hospital and PGI Saifai | [W]. Not found on any public GSVM faculty list: **UNVERIFIED** externally [5] |
| Address | O-134, 1st Floor, Behind KDMA, Near Nageshwar Apartment, Awas Vikas Keshav Puram, Kalyanpur, Kanpur, UP 208017 | [1], [W] |
| Primary phone | 9369941228 (also the WhatsApp number used by the website) | [1], [W] |
| Alt phone | 7054957955 | [W] |
| Other numbers seen on listings | 08401063135 and 9129620244 (Justdial); +91 87965 76868 as a WhatsApp enquiry number on magicpin. These are probably platform-masked or virtual numbers. **UNVERIFIED** | Justdial via search summary [2]; [1] |
| Timings | Mon–Sat, "until 8:00 PM". Opening time is not public. Sunday is presumably closed | [W]. magicpin lists no hours [1] |
| Maps | https://maps.app.goo.gl/UybzMrSnpXM7GH2g7 | [W] |
| Social | instagram.com/myrabonejointandspineclinic, facebook.com/myrabonejointandspineclinic | [W] |

## 2. Listings and ratings

| Platform | Status | Rating | Notes |
|---|---|---|---|
| magicpin | Verified listing; the "claim listing" option is still shown | 4.8 / 29 ratings (search snippet and website data; the page I fetched showed no rating block) | The listing's own copy says "best orthopedic clinic for bone, joint and spine", with eye care, pain management and physiotherapy. magicpin sells clinic-issued vouchers [1] |
| Justdial | Listed as "Myra Bone Joint and Spine Clinic (Dr. S K Raj)", Nageshwar Road, Keshav Puram, Kalyanpur, Justdial-verified | 4.9 / 37 ratings. **UNVERIFIED**: from a search-engine summary, because the Justdial page returned 403 to automated fetch [2] | — |
| Google Maps | Exists (maps link above) | Not retrieved. **UNVERIFIED** | Ask the clinic for Google Business Profile access |
| Practo, Lybrate, Sulekha, Apollo247, DocIndia, Eka | **No listing found** in searches of the Kanpur ortho directories [3][4] | — | The clinic does not use marketplace online booking, so appointments come by phone, WhatsApp, walk-in and the website |

## 3. Services and facilities (as the clinic presents them)

From the clinic's printed flyer as mirrored on the website [W], plus magicpin [1]:
- Joint replacement (hip, knee, shoulder)
- Trauma and fracture management: casting, fixation (AO Trauma trained)
- Spine care: back/neck pain, sciatica; conservative first
- Arthroscopy and sports injury: ligament tears, knee/ankle
- Pediatric orthopaedics: deformity, growth, fractures
- Rehabilitation and post-op care: **in-house physiotherapy**, pain-management clinic
- Diagnostics on site: **BMD (bone density) scan, uric acid test**; **X-ray** is mentioned in magicpin review summaries (**UNVERIFIED** [2])
- **Free bone-health check-up camps** across Kanpur (BMD and uric acid) [W]
- Conditions listed: arthritis, joint pain, back/neck pain, fractures, sports injuries, osteoporosis, deformities, trauma [W]
- **Co-located eye care** (cornea, cataract, retina) run by associated eye specialists [W]. The premises is therefore effectively **multi-specialty**

Fees: **no consultation fee is published anywhere**. For context, Kanpur orthopaedic consults on Practo commonly show ₹500–₹700 (for example ₹700 at a Swaroop Nagar hospital, ₹550–₹600 at clinics) [3]. The clinic's real fee schedule must come from the clinic.

Surgery venue: **not public**. The clinic is a 1st-floor OPD with no inpatient beds listed. Joint replacement, fixation and arthroscopy are therefore almost certainly done at an affiliated or partner hospital or nursing home (**UNVERIFIED**; confirm with the doctor).

## 4. What patients say (themes, not names)

Only aggregate and summary text was accessible. No individual review text was verified (the website code itself notes that no sourceable review text was found) [W].
- **Praise** (magicpin review summary via search [2], **UNVERIFIED** wording): the doctor's expertise, politeness and **clear explanations**; **supportive, helpful staff**; **comprehensive facilities under one roof** (X-ray, physiotherapy, pain management).
- **Complaints**: none surfaced. A 4.8–4.9 average across about 66 ratings suggests few. Typical complaints at Indian OPDs are wait time and lack of a token ETA; treat these as hypotheses to design against, not findings.

## 5. How appointments work today

- Phone or WhatsApp to 9369941228. The website booking form says staff "confirm your slot over a quick call" [W].
- **Walk-ins are seen, subject to the day's schedule** [W]. "Call ahead to confirm the day's schedule" [W] suggests that **OPD timing varies**. That fits a doctor with a teaching-hospital post, where evening OPD is the likely peak (inference).
- No referral needed [W]. Patients are asked to bring old X-ray/MRI/CT reports and medicine lists [W].
- There is **an existing Supabase-backed admin dashboard** in the website repo, specified in 8 phases (`docs/superpowers/specs/2026-07-14…` to `2026-07-15…`). It covers website bookings that a receptionist converts into appointments, patients (search-or-create by phone), consultation notes with a light payment note, follow-ups as appointments, doctor availability and leave, analytics (7/30/90-day), a notifications bell, and settings. WhatsApp is **wa.me click-to-chat, not the Business API**. File uploads and real billing were deferred. The new system should treat this as v0: migrate its data, and keep "follow-up = appointment" and "cancel ≠ delete (soft delete)".

## 6. Implications for the system

1. **Walk-in token queue is the core of the front desk**, not slot booking. Pre-booked phone/WhatsApp patients get priority tokens, and the queue mixes them with walk-ins. An ETA SMS or WhatsApp keeps waiting patients informed.
2. **Variable, evening-heavy OPD.** Sessions should be configurable per day, with one-tap "doctor delayed / OPD cancelled today" broadcasts to booked patients.
3. **WhatsApp-first.** Start with free click-to-chat (`wa.me` with prefilled Hindi/English text). Make the Business API an optional paid add-on later (see MARKET.md).
4. **Hindi-speaking patients** (Kanpur, UP): Rx instructions, consent forms, reminders and patient explanations must be bilingual (Hindi in Devanagari + English). Staff UI can stay English with Hindi labels.
5. **Surgeries at an external hospital.** Surgery records need a *venue* field (a partner hospital master), plus a pre-op checklist, implant details, discharge-summary upload and a post-op follow-up protocol. Full OT or IPD management is not needed.
6. **In-house diagnostics** (X-ray, BMD, uric acid): small internal orders/results module with billing lines. Imaging stored as photos or DICOM-exported JPEG/PDF.
7. **Physiotherapy on site.** Session packages, attendance and a therapist role.
8. **Fracture-heavy practice** (trauma focus): cast/plaster tracking with check-X-ray and removal reminders is a high-value differentiator.
9. **Multi-specialty premises** (eye care): multi-doctor, multi-department support from day one, with per-doctor templates and fee schedules.
10. **Health camps**: bulk quick-registration (name, phone, age, BMD T-score), with conversion tracking to OPD.
11. **Doctor on a hospital roster**: doctor-leave and "OPD hours today" handling, and remote Rx/notes review on mobile.
12. **Small staff.** Roles will overlap (receptionist also bills), so permissions must be combinable.

## Sources
- [W] Clinic website project, read-only: `C:\Users\shubh\Shubh_ Active_projects\myra-clinic\src\lib\clinic-data.ts` and `docs\superpowers\specs\*.md`
- [1] magicpin listing: https://magicpin.in/Kanpur/Keshavpuram/Healthcare/Myra-(Bone-Joint-And-Spine-Clinic)/store/1b9324c
- [2] Justdial Kanpur orthopaedic surgeons (403 to direct fetch; data from a search-engine summary): https://www.justdial.com/Kanpur/Orthopaedic-Surgeons/nct-10345132
- [3] Practo Kanpur orthopaedists: https://www.practo.com/kanpur/orthopedist ; Kalyanpur: https://www.practo.com/kanpur/orthopedist/kalyanpur?page=2 ; https://www.practo.com/kanpur-nagar/doctor/ravi-garg-orthopedist
- [4] Lybrate Kanpur bone doctors, Kalyanpur: https://www.lybrate.com/kanpur/bone-doctor/kalyanpur-kanpur
- [5] GSVM faculty (not listed): https://www.gsvmmedicalcollege.com/faculty.php (referenced by https://apps.searo.who.int/PHI/Institute/Details/476)
