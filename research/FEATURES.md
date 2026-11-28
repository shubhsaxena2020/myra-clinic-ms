# FEATURES.md — Myra Clinic MS: prioritised feature spec (ortho clinic management system)

Research date: 2026-11-29. Inputs: CLINIC.md (clinic realities) and MARKET.md (competitors, Indian compliance). Staff dashboard only; the public website is out of scope.

**Priorities**
- **P0**: needed for go-live at Myra; the clinic cannot run on the system without it.
- **P1**: industry-level parity; due within about 1–2 releases after go-live.
- **P2**: differentiator or scale feature; build when demand is proven.

**Design principles**
1. Walk-in token queue first. 2. Bilingual output (Hindi + English). 3. Works on a reception PC plus the doctor's phone/tablet. 4. Everything configurable per clinic/branch, with no Myra-specific hard-coding. 5. Soft delete, plus an audit log on every clinical/financial write. 6. **AI assists and the doctor decides**: nothing AI-generated reaches a patient or the record without explicit doctor confirmation. 7. Migrate the existing v0 Supabase dashboard data (website_bookings, patients, appointments, consultation_notes, doctors, availability/leaves).

Entity names are in `snake_case`. Every entity implicitly carries `id, clinic_id, branch_id (where relevant), created_at/by, updated_at/by, deleted_at`.

---

## 1. Patients

| ID | Feature | Description | P |
|---|---|---|---|
| PT-1 | Quick registration | Name, mobile, age or DOB, sex in under 20 s; duplicate check on mobile + name + DOB | P0 |
| PT-2 | UHID | Auto-generated per clinic with a configurable pattern (e.g. `MYR-2026-000123`); printed with barcode/QR | P0 |
| PT-3 | Family on one mobile | Several patients share one phone number; the picker shows all of them | P0 |
| PT-4 | Demographics | Address, locality, guardian (mandatory if under 18), emergency contact, occupation (relevant for ortho: manual labour, sport), preferred language (hi/en), referral source | P0 |
| PT-5 | ABHA fields | ABHA number (14-digit, checksum-validated) + ABHA address; verify/link via ABDM gateway (P1); stored optionally and only with consent | P0 field / P1 verify |
| PT-6 | Medical history | Comorbidities (DM, HTN, thyroid, RA, osteoporosis), past surgeries/implants, fractures, family history; structured + free text | P0 |
| PT-7 | Allergies & alerts | Drug/food/latex allergies with severity; banner on every screen; used by Rx safety checks | P0 |
| PT-8 | Current medications | Including anticoagulants and steroids (flagged for surgery/injection) | P0 |
| PT-9 | Documents & imaging | Upload X-ray photos, MRI/CT reports, old Rx, discharge summaries (camera capture from phone, PDF, JPEG; DICOM file storage in P2); tag by body part, date and type | P0 |
| PT-10 | Patient timeline | Chronological visits, Rx, investigations, procedures, casts, surgeries, physio, bills and messages | P0 |
| PT-11 | Merge duplicates | Admin merges two UHIDs, preserving history and the audit trail | P1 |
| PT-12 | Consent ledger | DPDP purpose-wise consent (treatment, reminders, marketing/camps, ABDM sharing, AI processing), with channel/timestamp and withdrawal | P0 |
| PT-13 | Tags/segments | "Post-op TKR", "Osteoporosis", "Camp lead": used for lists and messaging | P1 |
| PT-14 | ABDM Scan & Share intake | Patient scans the clinic QR; profile auto-fills registration and issues a token | P1 |
| PT-15 | DICOM viewer | Lightweight in-browser viewer for CD/USB DICOM | P2 |

Entities: `patient`, `patient_identifier` (UHID/ABHA no./ABHA address/other), `patient_contact`, `guardian`, `medical_history_item`, `allergy`, `current_medication`, `document` (type, body_part, file_ref, source), `consent_record` (purpose, status, channel, text_version, given_at, withdrawn_at), `patient_tag`.

## 2. Appointments, walk-in token queue and reception desk

| ID | Feature | Description | P |
|---|---|---|---|
| AP-1 | OPD sessions | Per doctor, per day: multiple sessions (e.g. 10:00–13:00, 17:00–20:00) with slot length, max tokens and walk-in quota | P0 |
| AP-2 | Booking | Phone/WhatsApp/website/walk-in source; slot or "session-only" (token) booking; new vs follow-up visit type | P0 |
| AP-3 | Website-booking inbox | Pending web requests → convert/dismiss (carries over v0 behaviour) | P0 |
| AP-4 | Token queue | Auto token number on check-in; priority lanes (pre-booked, follow-up/review, elderly/emergency/trauma); reorder by drag; skip/recall | P0 |
| AP-5 | Reception desk view | One screen: today's queue with status (booked → arrived → vitals → with doctor → billing → done), quick register, quick bill, call/WhatsApp buttons | P0 |
| AP-6 | Doctor queue view | Doctor's phone/tablet shows next patient, summary and a "call next" button | P0 |
| AP-7 | Waiting-room display | TV screen showing "Now serving: Token 14" (Hindi/English) | P1 |
| AP-8 | Token ETA message | WhatsApp click-to-chat (P0) or API (P1) with token number and estimated time; re-sent if the doctor is delayed | P1 |
| AP-9 | Doctor delayed / OPD cancelled | One action notifies everyone booked for the session; bulk reschedule | P0 |
| AP-10 | Doctor leave & holidays | Blocks sessions; warns on existing bookings (extends v0 availability/leave) | P0 |
| AP-11 | Calendar | Day/week views per doctor/room (physio, X-ray, BMD as resources) | P1 |
| AP-12 | Status lifecycle | Cancel ≠ delete; no-show marking; reason codes | P0 |
| AP-13 | Recurring/series booking | For physio packages and dressing schedules | P1 |
| AP-14 | Camp mode | Bulk quick-register at bone-health camps (name, phone, age, BMD T-score, uric acid); offline-tolerant; conversion tracking to OPD | P1 |
| AP-15 | Online self-booking link | Public slot picker with OTP, rate-limited, feeding the same queue | P2 |
| AP-16 | Visit vitals | Nurse/receptionist records BP, pulse, SpO2, weight, height (BMI) and pain score before the consult | P0 |

Entities: `doctor_session_template`, `session_instance` (date, status, delay_minutes), `appointment` (source, type, slot, status, reason), `token` (number, lane, status timestamps), `queue_event`, `resource` (room/equipment), `doctor_leave`, `holiday`, `website_booking`, `camp`, `camp_registration`, `vitals`.

## 3. OPD consultation / EMR with ortho templates

| ID | Feature | Description | P |
|---|---|---|---|
| EM-1 | Consult note skeleton | Chief complaints (with duration and side), HPI, mechanism of injury, examination, provisional/final diagnosis, plan, advice, follow-up date | P0 |
| EM-2 | Complaint/diagnosis masters | Pick lists with doctor favourites; Hindi patient phrases mapped to clinical terms | P0 |
| EM-3 | ICD-10 coding | Searchable ICD-10 (M, S, T chapters prioritised); multiple diagnoses with laterality | P0 |
| EM-4 | Body-map picker | Tap a joint/spine segment on a figure, which sets the region and side for the note | P1 |
| EM-5 | Joint exam templates | Knee (effusion, McMurray, Lachman, anterior/posterior drawer, varus/valgus stress, patellar tests), shoulder (Neer, Hawkins, empty-can, apprehension), hip (FABER, FADIR, Trendelenburg), ankle, elbow, wrist/hand; each finding +/–/NA | P0 |
| EM-6 | Spine exam template | Inspection, tenderness level, SLR with angle, femoral stretch, myotomes/dermatomes/reflexes by root (L2–S1, C5–T1), bladder/bowel red flags | P0 |
| EM-7 | ROM recording | Active/passive degrees per joint and movement, left vs right vs normal reference, trend chart across visits | P0 |
| EM-8 | Pain scores | VAS/NRS 0–10 every visit, graphed over time | P0 |
| EM-9 | Fracture classification | Pickers for AO/OTA (region-bone-type-group), Gartland (supracondylar), Garden (NOF), Schatzker (tibial plateau), Weber (ankle), Neer (proximal humerus), Salter-Harris (paediatric physis), open-fracture Gustilo-Anderson | P0 |
| EM-10 | Arthritis grading | Kellgren-Lawrence on X-ray; osteoporosis WHO T-score category from BMD | P1 |
| EM-11 | Templates per doctor | Clinic-level and doctor-level templates (e.g. "OA knee review", "PIVD L4-5", "Post-op TKR 2 wk"); copy last visit | P0 |
| EM-12 | Image annotation | Draw lines/angles/arrows/text on an X-ray photo; save as a derived image (Cobb angle and HKA angle are useful) | P1 |
| EM-13 | Procedure notes (OPD) | Intra-articular injection, PRP, plaster/splint application, dressing, suture removal, aspiration: drug/dose/site/side/lot | P0 |
| EM-14 | Referral letters | Generate referral or fitness certificate on letterhead | P1 |
| EM-15 | Medical certificates | Rest/fitness/injury certificates with reg. no. (bilingual) | P1 |
| EM-16 | Specialty plug-in | Template sets for non-ortho doctors on the premises (eye care) without code changes | P1 |
| EM-17 | Medico-legal case flag | MLC for RTAs and assault: stricter retention, no edit after sign, police intimation note field | P1 |
| EM-18 | Note signing | Doctor signs/locks the note; later edits create versioned addenda | P0 |

Entities: `encounter`, `complaint`, `diagnosis` (icd10_code, laterality, certainty), `exam_template`, `exam_finding`, `rom_measurement` (joint, movement, side, active/passive, degrees), `pain_score`, `fracture_classification` (system, code, bone, side), `procedure_record`, `note_template`, `annotation`, `certificate`, `referral`, `encounter_signature`/`addendum`.

## 4. Prescriptions

| ID | Feature | Description | P |
|---|---|---|---|
| RX-1 | Drug master | Generic name (primary), strength, form, common brands, schedule (H/H1/X), default dose; clinic can extend it | P0 |
| RX-2 | Generic-first printing | Prints GENERIC NAME IN CAPITALS, brand optional in brackets (NMC) | P0 |
| RX-3 | Rx templates | Doctor favourites ("NSAID + PPI 5 days", "Post-op TKR discharge"), one-tap apply then edit | P0 |
| RX-4 | Bilingual dosing | Frequency/timing/duration phrases from a master with Hindi (खाने के बाद, सुबह-शाम) + English; custom instruction lines | P0 |
| RX-5 | Non-drug advice | Exercises, ice/heat, brace/belt/collar, weight-bearing status (NWB/PWB/FWB), diet; bilingual advice library | P0 |
| RX-6 | Safety checks | Allergy conflict, duplicate therapeutic class (two NSAIDs), max dose, renal/age caution, pregnancy flag, drug-drug interactions (P1 via a licensed DDI dataset); warnings never block, and an override reason is logged | P0 basic / P1 DDI |
| RX-7 | Print layouts | A5/A4, full letterhead or "body only" for pre-printed pads, margins configurable; doctor name, degrees, **registration no.**, signature image, clinic timings, UHID, QR to verify | P0 |
| RX-8 | Share | WhatsApp the PDF (click-to-chat P0 with link; API P1), SMS link | P0/P1 |
| RX-9 | Repeat/modify last Rx | One click | P0 |
| RX-10 | Telemedicine Rx rules | If the visit type is tele, restrict to the permitted drug lists and stamp "teleconsultation" | P2 |
| RX-11 | ABDM Prescription FHIR | Push as a care context to the patient's PHR | P2 |

Entities: `drug` (generic, strength, form, schedule, brands[]), `dose_phrase` (en, hi), `prescription`, `prescription_item`, `advice_item`, `rx_template`, `safety_alert_log` (rule, severity, overridden_by, reason), `print_layout`.

## 5. Investigations and imaging

| ID | Feature | Description | P |
|---|---|---|---|
| IN-1 | Order sets | X-ray (view + side, e.g. "Knee AP/Lat weight-bearing R"), MRI, CT, BMD/DEXA, blood (CBC, ESR, CRP, uric acid, Vit D, RA factor, HbA1c, pre-op panel) | P0 |
| IN-2 | In-house tests | X-ray, BMD and uric acid done on site: worklist, result entry, billing line auto-added | P0 |
| IN-3 | External orders | Printed/WhatsApp requisition to an outside lab/diagnostic centre (partner master) | P0 |
| IN-4 | Result capture | Upload report PDF/photo; key values as structured fields (T-score, uric acid, Vit D) with trends | P0 |
| IN-5 | Pending-results tracker | Ordered but not received, so staff can follow up | P1 |
| IN-6 | Lab integration | HL7/API with a partner lab | P2 |

Entities: `investigation_master`, `investigation_order`, `order_item`, `result` (value, unit, ref_range, file_ref), `external_partner` (lab/imaging centre/hospital).

## 6. Fracture / cast / plaster tracking

| ID | Feature | Description | P |
|---|---|---|---|
| FX-1 | Fracture episode | Links injury date, mechanism, classification, side, management (conservative/operative) and all related visits | P0 |
| FX-2 | Cast/splint record | Type (POP/fibreglass/slab/brace), region, applied date, applied by, planned check-X-ray date, **planned removal date** | P0 |
| FX-3 | Reminders | Auto tasks + patient messages: 24–48 h swelling check, check X-ray, removal day, post-removal physio | P0 |
| FX-4 | Overdue dashboard | Casts past their removal date, missed check X-rays | P0 |
| FX-5 | Cast-care instructions | Bilingual printed/WhatsApp sheet (warning signs: pain, numbness, colour change) | P0 |
| FX-6 | Healing timeline | Sequential X-rays side by side with union notes | P1 |

Entities: `fracture_episode`, `cast_record` (type, region, side, applied_at, check_due, removal_due, removed_at), `task`/`reminder`.

## 7. Surgery / OT scheduling and post-op protocol

The clinic is OPD-only; surgeries happen at affiliated hospitals (see CLINIC.md).

| ID | Feature | Description | P |
|---|---|---|---|
| SG-1 | Surgery booking | Procedure (master: TKR, THR, DHS, PFN, ORIF plate, IMIL nail, ACL reconstruction, arthroscopic meniscectomy, spine decompression, etc.), side, **venue (hospital master)**, date/time, assistants, anaesthesia type | P0 |
| SG-2 | Surgical calendar | Doctor's OT list across venues, with conflict check against OPD sessions | P0 |
| SG-3 | Pre-op checklist | Fitness (PAC), investigations, consent signed, anticoagulant stopped, implant arranged, advance paid, site marking; status per item | P0 |
| SG-4 | Package & estimate | Procedure package estimate (surgeon fee, implant, hospital part if quoted) printed for the patient; deposit tracking | P0 |
| SG-5 | Operative note | Findings, procedure steps template, implants used (from the implant register), blood loss, complications | P1 |
| SG-6 | Implant traceability | Implant brand, model, size, **lot/serial**, sticker photo, linked to patient and surgery; recall lookup | P0 |
| SG-7 | Post-op protocol | Template-driven schedule (e.g. TKR: day-3 dressing, day-14 suture removal, 6 wk, 3 mo, 6 mo, 1 yr X-ray), auto-creating follow-up appointments, physio plan and PROM requests | P0 |
| SG-8 | Discharge summary upload | From the hospital, attached to the episode | P0 |
| SG-9 | Complication/outcome registry | SSI, DVT, revision, readmission: surgeon audit | P1 |
| SG-10 | Hospital-side sharing | Share OT list/consent PDFs with the venue coordinator | P2 |

Entities: `procedure_master`, `venue`, `surgery` (status, side, scheduled_at, venue_id), `preop_checklist_item`, `surgery_estimate`, `operative_note`, `implant_used`, `postop_protocol_template` (steps with day offsets), `postop_plan_step`, `complication`.

## 8. Physiotherapy

| ID | Feature | Description | P |
|---|---|---|---|
| PH-1 | Physio referral | Doctor orders physio with diagnosis, goals, precautions (weight-bearing, ROM limits) | P0 |
| PH-2 | Packages | E.g. 10 sessions ₹X, validity days; prepaid balance consumption | P0 |
| PH-3 | Session log | Attendance, modalities (IFT, TENS, US, SWD, traction, CPM, exercises), duration, therapist, pain before/after, ROM | P0 |
| PH-4 | Home exercise programme | Bilingual exercise sheets with images/video links, sent on WhatsApp | P1 |
| PH-5 | Therapist schedule | Room/equipment booking, recurring slots | P1 |
| PH-6 | Progress report | ROM/pain/PROM trend for the doctor review | P1 |

Entities: `physio_referral`, `physio_package` (master), `patient_package` (sessions_total/used, valid_till), `physio_session`, `modality`, `exercise` (en/hi, media), `hep_assignment`.

## 9. Billing, invoices, receipts, dues, refunds, day-close

| ID | Feature | Description | P |
|---|---|---|---|
| BL-1 | Service/fee master | Consultation (new/follow-up/review-within-N-days free), procedures, physio, X-ray, BMD, certificates; per-doctor and per-branch prices | P0 |
| BL-2 | Quick bill from queue | Auto-adds the consult fee by visit type plus services ordered in the encounter | P0 |
| BL-3 | Payment modes | Cash, UPI (static QR P0; dynamic QR + auto-reconcile P1), card, split payments, advance/deposit | P0 |
| BL-4 | Invoice/receipt | Configurable numbering per branch and financial year; "Bill of Supply" for exempt services and "Tax Invoice" for GST items; doctor reg. no. on the receipt | P0 |
| BL-5 | GST handling | Item-level SAC/HSN, rate, exempt flag; optional GSTIN; GST summary report | P0 |
| BL-6 | Discounts & concessions | Percent/amount, reason mandatory, role-limited, approval above a threshold | P0 |
| BL-7 | Dues/credit | Partial payment, outstanding ledger per patient, reminder | P0 |
| BL-8 | Refunds & cancellations | Against the original receipt, reason, approval, mode; credit notes | P0 |
| BL-9 | Day-close | Cash count vs system, mode-wise totals, user-wise collection, lock the day (edits after close need admin + audit) | P0 |
| BL-10 | Packages & estimates | Surgery/physio packages; convert estimate into an advance | P1 |
| BL-11 | Insurance/TPA/PM-JAY | Claim documents capture (OPD is mostly self-pay); full TPA workflow out of scope | P2 |
| BL-12 | Tally export | Day-book export for the accountant | P1 |

Entities: `service_item` (sac_hsn, gst_rate, exempt), `price_list`, `invoice` (type, number, fy), `invoice_line`, `payment` (mode, ref, upi_txn_id), `refund`, `credit_note`, `discount_approval`, `patient_ledger`, `day_close` (expected, counted, variance, closed_by), `number_sequence`.

## 10. Pharmacy and implant/consumable inventory

| ID | Feature | Description | P |
|---|---|---|---|
| IV-1 | Item master | Medicines, consumables (POP rolls, cotton, crepe bandage, syringes, injectables like steroids/hyaluronic acid/PRP kits), braces/belts/collars, implants | P1 |
| IV-2 | Stock with batch & expiry | GRN from supplier with batch, expiry, MRP, purchase rate, HSN/GST | P1 |
| IV-3 | Dispense from Rx | Rx-to-sale in one click, FEFO batch pick, Schedule H/H1 register | P1 |
| IV-4 | Consumption on procedures | Injection/plaster auto-deducts stock | P1 |
| IV-5 | Expiry & reorder alerts | 30/60/90-day expiry list, min-stock reorder | P1 |
| IV-6 | Implant register | Consignment vs owned implants, size matrix, lot/serial, linked to SG-6 | P1 |
| IV-7 | Supplier & PO | Purchase orders, returns, supplier ledger | P2 |
| IV-8 | Stock audit | Physical count vs system, adjustments with reason | P2 |

Entities: `item` (category, hsn, gst_rate, schedule), `batch` (expiry, mrp, cost), `stock_ledger` (in/out, ref), `supplier`, `grn`, `purchase_order`, `sale`, `schedule_h1_register`, `implant_item` (size, lot, serial, consignment).

## 11. Staff, roles and permissions

| ID | Feature | Description | P |
|---|---|---|---|
| ST-1 | Users & login | Email/phone + password/OTP; 2FA for admin and doctor; session timeout on shared reception PCs | P0 |
| ST-2 | Roles | Admin, Doctor, Receptionist, Billing, Nurse, Physio, Pharmacist, plus custom roles; a user can hold multiple roles | P0 |
| ST-3 | Permission matrix | Per module × action (view/create/edit/delete/approve/export/print); field-level restrictions (receptionist cannot see clinical notes unless granted, the v0 toggle) | P0 |
| ST-4 | Doctor profile | Degrees, **registration no. + council**, HPR ID, signature image, specialty, fee schedule, templates | P0 |
| ST-5 | Branch scoping | User limited to assigned branches | P1 |
| ST-6 | Break-glass access | Emergency access to a restricted record with a reason, flagged for admin review | P2 |
| ST-7 | Staff attendance / shifts | Simple check-in log | P2 |

Entities: `user`, `role`, `permission`, `role_permission`, `user_role`, `doctor_profile`, `branch_membership`.

## 12. Multi-branch and full customisation

| ID | Feature | Description | P |
|---|---|---|---|
| CF-1 | Clinic profile | Name, logo, address, phones, WhatsApp, GSTIN, HFR ID, timings, bilingual name | P0 |
| CF-2 | Branding | Colours, letterhead header/footer, print fonts (incl. Devanagari) | P0 |
| CF-3 | Hours & sessions | Weekly schedule, holidays, per-branch | P0 |
| CF-4 | Fees & price lists | Per branch/doctor; effective-dated | P0 |
| CF-5 | Templates | Note, Rx, advice, consent, certificate, message and post-op protocol templates editable in the UI, with a merge-field language (`{patient.name}`, `{token.no}`) | P0 |
| CF-6 | Numbering | UHID, invoice, receipt, Rx, token formats; reset rules (daily token, yearly invoice) | P0 |
| CF-7 | Masters | Drugs, complaints, diagnoses, procedures, services, venues, partners, all editable | P0 |
| CF-8 | Multi-branch | Shared patient master across branches, branch-specific queue/billing/stock, consolidated reports | P1 |
| CF-9 | Multi-tenant | Same codebase serving other clinics with full data isolation | P2 |
| CF-10 | Language toggle | UI in English/Hindi; patient-output language per patient | P1 UI / P0 output |
| CF-11 | Custom fields | Add fields to patient/encounter without code | P1 |

Entities: `clinic`, `branch`, `clinic_setting` (key/value, typed), `template` (kind, locale, body, version), `number_format`, `custom_field_def`, `custom_field_value`.

## 13. Communications

| ID | Feature | Description | P |
|---|---|---|---|
| CM-1 | WhatsApp click-to-chat | Prefilled bilingual templates opened via `wa.me` from any patient/appointment/bill; logged as "sent by staff" | P0 |
| CM-2 | Message templates | Booking confirmation, token/ETA, reminder (day before / morning of), follow-up due, cast removal, Rx/bill share, doctor delayed, camp invite; Hindi + English | P0 |
| CM-3 | Reminder engine | Scheduled tasks from follow-ups, casts, post-op steps and physio; a staff "to-send" list in P0 (click-to-chat), automated in P1 | P0 list / P1 auto |
| CM-4 | WhatsApp Business API adapter | BSP-agnostic (Cloud API/Interakt/WATI/Gupshup), approved templates, delivery status, opt-in check, cost tracking | P1 |
| CM-5 | SMS fallback | DLT-registered templates | P2 |
| CM-6 | Two-way inbox | Inbound WhatsApp replies tied to the patient | P2 |
| CM-7 | Opt-out handling | STOP keyword / consent withdrawal blocks non-essential messages | P0 |

Entities: `message_template` (channel, category utility/marketing, locale, body, provider_template_id), `message` (patient, channel, status, cost, sent_by), `reminder_rule`, `scheduled_reminder`, `opt_out`.

## 14. Patient-reported outcome measures (PROMs)

| ID | Feature | Description | P |
|---|---|---|---|
| PR-1 | PROM library | VAS/NRS (free), **KOOS / KOOS-JR** (free for clinical use), **QuickDASH/DASH** (licence needed for commercial software), **Oswestry ODI** and **WOMAC** gated behind a "clinic holds licence" toggle; Hindi versions only where officially licensed | P1 |
| PR-2 | Collection | Tablet at reception, or a WhatsApp link to a mobile form (OTP-less signed token) | P1 |
| PR-3 | Auto-scheduling | Attached to post-op protocols (pre-op, 6 wk, 3 mo, 6 mo, 1 yr) | P1 |
| PR-4 | Scoring & charts | Validated scoring algorithms, MCID markers, trend in the encounter sidebar | P1 |
| PR-5 | Outcomes report | Per-procedure improvement for surgeon audit/marketing (aggregated, consented) | P2 |

Entities: `prom_instrument` (licence_status, items, scoring), `prom_request` (token, due_at), `prom_response`, `prom_score`.

## 15. Consent forms

| ID | Feature | Description | P |
|---|---|---|---|
| CN-1 | Procedure consent templates | General, injection, plaster, surgery-specific (TKR, fixation, arthroscopy, spine) with risks listed; Hindi + English side by side | P0 |
| CN-2 | e-sign capture | Patient/guardian signature on tablet, or print and sign then scan back; witness; doctor counter-sign; timestamp | P0 |
| CN-3 | High-risk & anaesthesia | Separate anaesthesia consent placeholder (usually taken at the hospital) | P1 |
| CN-4 | Photo/video consent | For clinical photos and for marketing use (separate purposes) | P0 |
| CN-5 | Version control | Consent tied to the template version text | P0 |

Entities: `consent_template` (version, locale), `consent_form` (patient, encounter/surgery, signed_by, relation, signature_ref, witness, file_ref).

## 16. Reports and analytics

| ID | Feature | Description | P |
|---|---|---|---|
| RP-1 | Daily dashboard | Patients seen (new/follow-up), tokens, average wait, collections by mode, dues, pending web bookings, follow-ups due, casts due | P0 |
| RP-2 | Financial reports | Collection, user-wise, service-wise, discounts, refunds, GST summary, outstanding | P0 |
| RP-3 | Clinical reports | Diagnosis mix (ICD-10), procedures, surgeries by venue, fracture types | P1 |
| RP-4 | Operational | Wait-time distribution, no-show rate, peak hours, session overrun | P1 |
| RP-5 | Marketing | Referral source, camp conversion, locality heat-map | P1 |
| RP-6 | Inventory | Stock value, expiry, consumption | P1 |
| RP-7 | Export | CSV/XLSX/PDF for every report | P0 |

Entities: mostly views/materialised views; `saved_report`.

## 17. Audit log

| ID | Feature | Description | P |
|---|---|---|---|
| AU-1 | Immutable audit trail | Who/when/what (before/after diff) for every create/update/delete on clinical, financial and settings entities; also print, export, view of restricted records, login and failed login | P0 |
| AU-2 | Audit viewer | Admin filter by user/patient/entity/date | P0 |
| AU-3 | Retention | At least 1 year of logs (DPDP Rules); clinical record versions kept per the retention policy | P0 |
| AU-4 | AI audit | Every AI suggestion stored with model, prompt version, input reference, output, and the accept/edit/reject decision | P0 (when AI ships) |

Entities: `audit_event` (append-only), `ai_interaction`.

## 18. Data export, backup and privacy operations

| ID | Feature | Description | P |
|---|---|---|---|
| DX-1 | Automated backups | Daily encrypted DB + file-storage backups, point-in-time recovery, quarterly restore test | P0 |
| DX-2 | Clinic data export | Full export (CSV/JSON + files) so the clinic owns its data and has no lock-in | P0 |
| DX-3 | Patient record export | Patient-requested copy (PDF bundle); ABDM FHIR in P2 | P1 |
| DX-4 | DPDP rights handling | Access/correction/erasure requests queue with a 90-day outer deadline; erasure respects medical-retention legal holds | P1 |
| DX-5 | Breach runbook support | Incident log, affected-patient list query, notification templates (patients + Board, 72 h report) | P1 |
| DX-6 | Retention policy engine | Per record type (OPD, MLC, minors, billing) with legal hold | P1 |
| DX-7 | Encryption | TLS everywhere; at rest; field-level encryption for ABHA number/mobile where feasible; signed URLs for files | P0 |
| DX-8 | Offline resilience | Reception queue and billing keep working through short internet drops (local cache + sync) | P1 |

Entities: `backup_run`, `export_job`, `data_request` (type, status, due_at), `incident`, `retention_policy`, `legal_hold`.

## 19. ABDM integration

| ID | Feature | Description | P |
|---|---|---|---|
| AB-1 | Store HFR ID / HPR ID | In clinic and doctor profiles | P0 |
| AB-2 | ABHA verify/create (M1) | Via a certified gateway: OTP verify, fetch demographics | P1 |
| AB-3 | Scan & Share token | Facility QR into the queue (see PT-14) | P1 |
| AB-4 | Link care contexts / HIP (M2) | Push OP consult, Rx and reports as FHIR with consent | P2 |
| AB-5 | HIU fetch (M3) | Pull prior records with patient consent | P2 |

Entities: `abdm_link` (patient, abha, status), `care_context`, `abdm_consent_artifact`, `abdm_transaction_log`.

## 20. AI features (all assistive, with doctor confirmation)

| ID | Feature | Description | P |
|---|---|---|---|
| AI-1 | Voice dictation to structured note | Doctor dictates in Hindi/English/Hinglish; transcription is mapped into EMR fields (complaints, exam findings, ROM, diagnosis, plan). Shown as a **diff/draft** the doctor edits and accepts | P1 |
| AI-2 | Ambient visit summary | With patient consent (AI purpose in PT-12), the doctor–patient conversation becomes a draft note. Audio is deleted after N days per policy | P2 |
| AI-3 | Rx draft with safety checks | Suggests a Rx from the diagnosis + doctor's own templates; **always passes the deterministic RX-6 checks**; never adds drugs outside the drug master; the doctor confirms each line | P1 |
| AI-4 | Patient-friendly explanation | Diagnosis/plan/exercise explained in plain Hindi/English at a low reading level, drawn only from the signed note; the doctor previews before print/send | P1 |
| AI-5 | Follow-up message drafts | Personalised reminder/recovery-check text from templates + record context; staff approve before sending | P1 |
| AI-6 | No-show risk | Score from history (past no-shows, lead time, distance, visit type, weather/festival calendar), used only for overbooking and reminder intensity, never to deny care; shows the factors | P2 |
| AI-7 | "Ask your clinic data" | Natural-language analytics ("How many TKR patients missed their 6-week review this year?") translated to **read-only, permission-scoped, aggregate** queries; shows the generated query and row counts; no free-text PHI dump | P2 |
| AI-8 | Document/report summariser | Uploaded MRI/discharge/outside reports become a summary of key findings with **page/line citations back to the source**; flagged "AI summary, verify against original" | P1 |
| AI-9 | Smart search | Semantic search across a patient's notes/documents | P2 |
| AI-10 | Coding assist | Suggests ICD-10 codes from the diagnosis text for doctor pick | P1 |

**Safety guardrails (apply to all AI features)**
1. **Human-in-the-loop**: AI output is a *draft*. It is saved to the record, printed or sent only after an explicit doctor action ("Accept" / "Accept with edits"). Receptionist-facing AI (AI-5) needs staff approval and contains no new clinical advice.
2. **No autonomous diagnosis or treatment.** AI may structure what the doctor said, summarise documents and suggest from the doctor's own templates. It must not originate diagnoses, change doses, or message patients clinical advice on its own. UI copy: "Suggestion – doctor to confirm".
3. **Deterministic safety layer first**: allergy/duplicate/dose checks run on any AI-drafted Rx exactly as on a manual one. AI cannot suppress alerts.
4. **Grounding & citations**: summaries and explanations cite source spans. A claim without a citation is shown as "unsupported" and dropped from patient-facing text.
5. **Consent & data minimisation** (DPDP): AI processing is a separate consent purpose. Send the minimum fields, pseudonymise identifiers (no name/mobile/ABHA) to external model APIs, prefer India-region or no-retention endpoints, and record which vendor processed what.
6. **Audit**: every AI interaction is logged (AU-4), and acceptance/edit rates are tracked per feature so drift can be detected.
7. **Kill switch**: per-clinic and per-feature AI toggles; the system is fully usable with AI off.
8. **Language safety**: Hindi output from an explanation template is reviewed once by the doctor and then reused; free-generated Hindi always gets a preview.
9. **Regulatory**: positioned as documentation/administrative assistance, not a diagnostic device (avoids CDSCO medical-device-software scope; **UNVERIFIED**, needs legal review before marketing any decision-support claims).

Entities: `ai_interaction` (feature, model, prompt_version, input_ref, output, decision, edited_output, latency, cost), `ai_feature_setting`, `transcript` (audio_ref, retention_until).

---

## 21. Release cut (suggested)

- **R1 (P0 go-live)**: Patients (PT-1..10, 12), Queue/Reception (AP-1..6, 9, 10, 12, 16), EMR with ortho templates (EM-1..3, 5..9, 11, 13, 18), Rx (RX-1..9 basic), Investigations (IN-1..4), Fracture/cast (FX-1..5), Surgery (SG-1..4, 6..8), Physio (PH-1..3), Billing (BL-1..9), Roles (ST-1..4), Customisation (CF-1..7), WhatsApp click-to-chat (CM-1..3 list, CM-7), Consent (CN-1, 2, 4, 5), Reports (RP-1, 2, 7), Audit (AU-1..3), Backup/export (DX-1, 2, 7), v0 data migration.
- **R2 (P1)**: inventory/pharmacy, PROMs, WhatsApp API, ABDM M1 + Scan & Share, waiting display + ETA, camp mode, AI-1/3/4/5/8/10, multi-branch, Tally export, DPDP rights queue, offline resilience.
- **R3 (P2)**: ABDM M2/M3, ambient scribe, no-show model, ask-your-data, DICOM viewer, multi-tenant, telemedicine rules, insurance.

## 22. Core entity map (summary)

`clinic` 1–n `branch` · `patient` 1–n `encounter` (n–1 `appointment`/`token`) · `encounter` 1–n `diagnosis`, `exam_finding`, `rom_measurement`, `pain_score`, `procedure_record`, `prescription` (1–n `prescription_item`), `investigation_order` (1–n `result`) · `patient` 1–n `fracture_episode` 1–n `cast_record` · `patient` 1–n `surgery` (n–1 `venue`, 1–n `implant_used`, 1–n `postop_plan_step`) · `patient` 1–n `patient_package` 1–n `physio_session` · `encounter`/`surgery` 1–n `invoice` 1–n `invoice_line`/`payment` · `item` 1–n `batch` 1–n `stock_ledger` · `patient` 1–n `consent_record`, `consent_form`, `document`, `prom_request`, `message` · global `audit_event`, `ai_interaction`.

Sources: see MARKET.md (vendor features, ABDM, DPDP, NMC, GST, WhatsApp, PROM licensing) and CLINIC.md (clinic workflow). Clinical classification systems (AO/OTA, Gartland, Garden, Schatzker, Weber, Neer, Salter-Harris, Gustilo-Anderson, Kellgren-Lawrence) are standard orthopaedic references, listed from domain knowledge; the clinical owner should confirm the final pick-list.
