# MARKET.md — Indian clinic/OPD software and what ortho clinics need

Research date: 2026-11-29. Prices are ballparks drawn mostly from aggregators that disagree with each other. Treat every price as **UNVERIFIED** until a vendor quote confirms it.

## 1. How Indian clinic/OPD software works (common pattern)

A typical solo or small Indian OPD product is a cloud web app plus Android app with:
1. **Front desk**: patient registration by mobile number (one phone often covers a whole family), appointment calendar, walk-in queue/token, check-in.
2. **Doctor's Rx pad**: complaints, diagnosis, medicines from a drug master with brand↔generic lookup, advice, follow-up date. Printed on the clinic's letterhead (A4/A5), in a regional language.
3. **Billing**: consult fee, procedures, packages, receipts, dues. UPI, cash and card. Day-end collection report.
4. **SMS/WhatsApp**: booking confirmations, reminders, follow-up nudges, often bundled SMS credits.
5. **ABDM compliance**: ABHA creation/linking, Scan & Share, and record sharing as a selling badge.
6. **Upsells**: pharmacy/inventory, lab, multi-branch, IPD/HMIS, online listing marketplace (Practo), AI scribe.

The pricing norm is **₹0 (freemium mobile EMR) up to about ₹1,000–2,000 per doctor per month**, billed yearly. Hospital/HMIS tiers are quote-based.

## 2. Vendor survey

| Vendor | Core modules | Ortho-specific | AI features | Price ballpark |
|---|---|---|---|---|
| **Practo Ray** (IN) | Calendar, patient charting, professional billing, SMS centre (8,000 SMS and 20 GB on the clinic plan), Practo.com listing integration; ABDM-compliant per Practo; no public API per one listing [P1][P2] | Generic specialty templates | Not prominent | ₹999–₹1,499/mo billed yearly (SaaSworthy); Capterra about $15/mo [P2][P3] |
| **Eka Care (Eka EMR / Eka Doc)** (IN) | EMR, customisable Rx pad, WhatsApp integration, patient self-assessment, ABDM (claims 2k+ ABDM-compliant facilities), HMIS for hospitals [E1][E2] | Specialty pages (e.g. cardiology); ortho templates not confirmed | **EkaScribe** (ambient scribe), **DocAssist** [E1] | Free app tier; paid about ₹9,999–₹18,749/yr per doctor; clinic about ₹1 L/yr for 5 doctors [E1] |
| **HealthPlix** (IN) | EMR used by 14,000+ doctors (vendor claim), Rx printing in 14 regional languages, telemedicine, record sharing [H1][H2] | Specialty templates (ortho not detailed) | CDSS nudges, drug-drug interaction alerts, Rx generation from conversation in 11 languages, clinical summaries [H1][H3] | Mobile EMR free; desktop quote-based [H1] |
| **MocDoc** (IN) | Cloud CMS + HMS: appointments, billing, EMR, pharmacy, lab; listed for IVF, cardiac, dental, eye, **ortho** [M1][M2] | Listed under ortho EMR category; specifics not confirmed | — | Quote-based; Techjockey shows ₹15,000 (period unclear) [M2] |
| **DocPulse** (IN) | Smart calendar, **IVR appointment booking** with a dedicated number, Rx/receipt printing, multi-location (clinics, labs, pharmacy, inventory) [D1] | — | AI tools category listing only | "From ₹500" (period unclear); 7-day trial [D2] |
| **Clinicea** (IN/global) | Customisable EMR, scheduling, financials, inventory, reports, patient portal, telemedicine, membership/loyalty [C1] | Generic | — | $59/$69/$89 per practitioner per month; portal add-on $9/mo [C1] |
| **DocEngage** (IN) | EHR + healthcare CRM (marketing automation) [DE1] | — | — | EHR about $29/mo basic, $49/user advanced; CRM $49–$99 [DE1] |
| **MediXcel** (IN) | EMR + PM for clinic chains: timeslots, automated reminders, billing reports, e-Rx, lab integration, patient portal [MX1] | — | — | Quote; AWS listing about $1,612 enterprise (hospital tier) [MX1] |
| **Halemind** (IN) | Cloud HMS/EMR: appointments, charting, e-Rx, IPD/OPD, billing, bed management, customisable templates and reports [HM1] | None found | — | Quote [HM1] |
| **Healthray** (IN), ortho page | Pre/op/post-op templates, ICD-11 embedded, **X-ray/CT/MRI annotation** (lines, circles, arrows, text), **implant management**, physio coordination and exercise suggestions on Rx, **procedure packages** (e.g. TKR) [HR1] | Yes, the closest Indian analogue | "AI-powered" branding only | Quote |
| **ModMed Orthopedics (EMA)** (US) | Ortho EHR + PM + RCM, adaptive templates by body part [MM1] | Deep ortho content, surgical orders, ModMed Procure (supply/inventory) [MM2] | **ModMed Scribe 2.0**: ambient listening produces structured notes, orders and Rx (240k visits in 3 months, vendor claim); AI claim-denial check; AI message routing [MM2] | US enterprise pricing |
| **Nextech (SRSPro lineage)** (US) | Specialty EHR+PM, ortho documentation, imaging workflow, ASC integration [NX1] | Yes | Ambient scribe, predictive analytics, virtual assistants (platform-wide) [NX1] | Quote; users complain of per-feature charging [NX1] |

**Gap for us.** No Indian product combines (a) a walk-in token queue, (b) ortho-native exam/fracture/cast/implant/PROM workflows, (c) bilingual Hindi output and (d) safe AI, at a solo-clinic price. Healthray comes closest on ortho; Eka and HealthPlix lead on AI and ABDM. The US tools show the ceiling: ambient scribe producing structured orders, body-part templates and implant/supply tracking.

## 3. India-specific requirements

### 3.1 ABDM (Ayushman Bharat Digital Mission)
- **ABHA number** (14-digit health ID) and **ABHA address** (`name@abdm`, a PHR address). Store both on the patient record; they are optional for the patient.
- **HFR** (Health Facility Registry): the clinic registers as a facility and gets an HFR ID. **HPR** (Healthcare Professionals Registry): the doctor registers and gets an HPR ID. Professionals at ABDM-participating facilities are required to enrol in HPR [AB2].
- **Scan & Share**: the facility displays an HFR-linked QR; the patient scans it with an ABHA app and shares their demographic profile; the HMIS gets the data and issues an **OPD token** (average token validity about 30 min per the onboarding manual) [AB1][AB3]. 4 crore+ OPD registrations have gone through it nationally; UP alone has 2.27 crore+ tokens and is "expanding to private facilities using ABDM-certified EMR solutions" [AB4][AB3]. This **directly replaces manual walk-in registration**, a strong fit for this clinic.
- **Milestones** (definitions vary between sources, so verify with the current NHA sandbox docs): M1 = ABHA creation/verification; M2 = link care contexts and act as a Health Information Provider (HIP); M3 = consent-based retrieval as a Health Information User (HIU) [AB2][AB5]. Software must pass NHA sandbox certification per milestone.
- **Records** go out as FHIR R4 bundles (OPConsultation, Prescription, DiagnosticReport, DischargeSummary). This is from knowledge of the ABDM spec; **UNVERIFIED** here.
- **DHIS incentive** (Digital Health Incentive Scheme) pays facilities per ABHA-linked record above a threshold. Details: **UNVERIFIED**.
- Practical route: integrate through an **ABDM-certified gateway/vendor** (Eka's developer APIs offer ABDM Connect [AB6]) rather than self-certifying v1.

### 3.2 DPDP Act 2023 + DPDP Rules 2025
- Rules notified **13 Nov 2025**. Phase I is immediate; consent-manager rules apply from **13 Nov 2026**; **substantive fiduciary obligations apply from 13 May 2027** [DP1][DP2]. The system should be compliant at launch anyway.
- **Notice + consent**: itemised description of the data, specific purposes, and a link to withdraw consent, exercise rights and complain to the Data Protection Board [DP2]. Consent must be recorded per purpose (treatment; reminders/marketing; ABDM sharing; AI processing), with timestamp and channel, and must be withdrawable.
- **Breach**: notify the Board without delay, with a detailed report **within 72 hours**; notify affected patients without delay, stating the nature, consequences, mitigation and a contact [DP2].
- **Security + logs**: reasonable safeguards (encryption, masking and access control are illustrative); **retain logs and processing data at least 1 year** [DP2].
- **Children**: verifiable parental consent normally applies, but **clinical establishments and healthcare professionals are exempt when processing is limited to healthcare** [DP2]. This matters for pediatric orthopaedics, but the guardian should still be captured.
- **Grievance redressal**: response timelines with an outer limit of **90 days** [DP2]. Penalties up to ₹250 crore per the Act (from knowledge; **UNVERIFIED** here).
- **Retention vs. erasure conflict**: medical records must be kept under medical rules (IMC Regulations 2002 require **3 years** for indoor records; many clinics keep OPD records longer; medico-legal cases longer). That comes from knowledge; **UNVERIFIED** here. Design a retention policy per record type plus a legal-hold flag instead of hard delete.

### 3.3 NMC / prescriptions / telemedicine
- **Generic names**: current regulations require prescribing by **generic name, legibly, preferably in CAPITAL letters** [NM1][NM2]. The 2023 RMP Conduct Regulations were put in abeyance and the 2002 Ethics Regulations still apply, but the generic-name requirement stands [NM1]. Design: generic name as the primary line, optional brand in brackets.
- **Registration number** (state medical council / NMC) printed on Rx, certificates and receipts. The 2023 regulations also asked self-employed RMPs to show the registration ID on money receipts [NM1].
- **Telemedicine Practice Guidelines 2020** (Appendix 5 to the Ethics Regulations): Rx must carry the RMP's **name, qualification, registration number, signature (digital for e-Rx)**, patient details and date. A sample prescription format is annexed. Drug lists **O** (OTC), **A** (first-consult via video), **B** (follow-up add-ons) and a **prohibited list** (Schedule X/NDPS) restrict what can be prescribed remotely [TM1][TM2]. The list labels are from knowledge of the guideline text; **UNVERIFIED** in this session's fetch.
- **Rx layout**: clinic letterhead (logo, address, timings, phones), doctor block (degrees, reg. no.), patient (UHID, name, age/sex, ABHA optional), vitals, complaints, findings, diagnosis, Rx table (generic + strength + dose + frequency + duration + Hindi instruction), investigations, advice, follow-up date, signature/stamp, QR to verify. **A5 is common for OPD; A4 for discharge/consent**. The clinic's existing pre-printed pads need a "print body only on letterhead" margin mode.

### 3.4 GST
- **Healthcare services by a clinical establishment / authorised medical practitioner are exempt** (Notification 12/2017-Central Tax (Rate), entry 74, from knowledge; GST 2.0 keeps healthcare services exempt per PIB) [G1][G2]. Consultation, physio and diagnostics billed as services: 0%.
- **Medicines sold from an in-clinic pharmacy over the counter are taxable** by HSN. Most medicines moved from 12% to **5% from 22 Sep 2025** [G3]. Items supplied *as part of treatment* are generally treated as a composite exempt healthcare supply (clearer for IPD) [G3].
- **Implants/consumables** sold separately carry their own HSN rates (orthopaedic appliances were cut to 5% under GST 2.0 per reports; **UNVERIFIED**).
- Design: item-level HSN/SAC + GST rate + exempt flag; GSTIN optional (a solo clinic may be below the threshold); separate "Bill of Supply" (exempt) from "Tax Invoice" (pharmacy).

### 3.5 UPI
- Static UPI QR (zero MDR on UPI P2M) is free and universal. The clinic's QR can be printed on the bill.
- A dynamic QR with amount plus auto-reconciliation needs a PG/PSP (Razorpay, PhonePe Business, Paytm, Cashfree) and a webhook. Make it P1.
- Must support split payments (part UPI, part cash), advances/deposits for surgery and refunds.

### 3.6 WhatsApp
- **Click-to-chat (`wa.me/91XXXXXXXXXX?text=...`)** is free and needs no approval. Staff press "Send" on their own phone. The existing dashboard uses this, and it is the v1 default.
- **WhatsApp Business Platform (Cloud API)** has been **per-message pricing since 1 Jul 2025** [WA1]. India utility/authentication run about ₹0.115/msg at Meta's base and marketing about ₹0.86 (raised about 10% Jan 2026) [WA2][WA3]. BSPs add about ₹0.10–0.30 markup [WA3]. Replies inside a 24h customer-initiated window are free [WA3]. Templates need Meta approval; reminders = "utility"; camp promotions = "marketing". Hindi templates are allowed.
- Realities: number verification, Meta Business verification, template rejections, opt-in required, per-message cost. Use an adapter so a BSP (Interakt, WATI, AiSensy, Gupshup) can be plugged in later.
- SMS fallback needs **DLT registration** (TRAI) for transactional SMS. From knowledge; **UNVERIFIED**.

### 3.7 Language
- Hindi (Devanagari) is required for patient-facing output: Rx instructions ("1 गोली सुबह-शाम खाने के बाद"), consent forms, reminders and AI explanations. HealthPlix prints in 14 languages and Eka has a Hindi UI [H1][E1]. Use Noto Sans Devanagari in print, support transliteration input (typing "khane ke baad" gives खाने के बाद) and a bilingual dosage-phrase master.

### 3.8 PROM licensing (relevant to FEATURES.md)
- **KOOS**: free for clinical/academic use (registration); commercial eCOA platforms need a licence [PR1].
- **DASH/QuickDASH**: free for non-profit use; **commercial software licence from about CAD 625** [PR2].
- **WOMAC**: **licensed** (not public domain) [PR1].
- **Oswestry (ODI)**: proprietary via Mapi Research Trust [PR1].
- Implication: ship **KOOS/KOOS-JR, QuickDASH (with licence), VAS/NRS, and in-house validated Hindi versions where licensed**. Gate WOMAC and ODI behind "clinic confirms it holds a licence".

## Sources
- [P1] https://www.practo.com/ray · [P2] https://www.saasworthy.com/product/ray-by-practo · [P3] https://www.capterra.com/p/167778/Ray/
- [E1] https://www.techjockey.com/detail/eka-care , https://eka.care/s/for-doctors/ai-enhanced-emr · [E2] https://eka.care/s/for-healthcare-providers
- [H1] https://healthplix.com/overview-healthplix · [H2] https://healthplix.com/bestemrsoftwareinindia · [H3] https://cxotoday.com/media-coverage/healthplix-transforms-healthcare-with-h-a-l-o-the-ai-solution-revolutizing-doctor-patient-conversations/
- [M1] https://www.capterra.com/p/161290/MocDoc-HMS/ · [M2] https://www.techjockey.com/detail/mocdoc-clinic-management-system
- [D1] https://docpulse.com/solutions/clinic-management-software/ · [D2] https://www.techimply.com/profile/docpulse
- [C1] https://clinicea.com/pricing · [DE1] https://www.saasworthy.com/product/docengage-ehr/pricing , https://www.g2.com/products/docengage-healthcare-crm-hcrm/pricing
- [MX1] https://www.capterra.com/p/10031353/MediXcel/ , https://aws.amazon.com/marketplace/pp/prodview-6hkgacdpezu6y
- [HM1] https://www.capterra.in/software/206523/halemind · [HR1] https://healthray.com/orthopedics
- [MM1] https://www.modmed.com/orthopedics/ · [MM2] https://www.businesswire.com/news/home/20250311021071/en
- [NX1] https://ehrsource.com/articles/ehr-for-orthopedic-practices-2026/ , https://www.softwareadvice.com/medical/nextech-emr-and-pm-profile/
- [AB1] https://abdm.gov.in/strapicms/uploads/ABDM_Scan_and_Share_Onboarding_Manual_18_01_2023_1_0600fe7747.pdf · [AB2] https://abdm.gov.in:8081/uploads/HIP_HIU_Guidelines_f85df336ec.pdf · [AB3] https://www.nitiforstates.gov.in/public-assets/images/20250625_121028_best-practices-draft-scan-%26-share-%2B-hmis-implementation.pdf · [AB4] https://mohfw.gov.in/press-info/7476 · [AB5] https://hmpi.org/2026/07/09/from-infrastructure-to-impact-operationalizing-indias-ayushman-bharat-digital-mission/ · [AB6] https://developer.eka.care/api-reference/user-app/abdm-connect/overview
- [DP1] https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf · [DP2] https://www.azbpartners.com/bank/update-indias-digital-personal-data-protection-framework-comes-into-effect/
- [NM1] https://www.drishtiias.com/daily-updates/daily-news-analysis/nmc-registered-medical-practitioner-professional-conduct-regulations-2023 , https://www.barandbench.com/columns/nmc-professional-conduct-guidelines-a-knee-jerk-approach-to-medical-regulation · [NM2] https://news.careers360.com/nmc-medical-colleges-directive-sub-committee-dtc-monitor-prescription-legible-handwriting-generic-drugs-right-to-health , https://medicaldialogues.in/news/health/doctors/doctor-prescriptions-must-be-generic-health-minister-tells-parliament-146038
- [TM1] https://covid19dashboard.mohfw.gov.in/pdf/Telemedicine.pdf (504 at fetch time) · [TM2] https://aiims.edu/images/pdf/notice/FAQ_Telemedicine.pdf
- [G1] https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/sep/doc2025912633801.pdf · [G2] https://busy.in/gst-rates/hospital/ · [G3] https://busy.in/gst-rates/hospital.md , https://www.businesstoday.in/amp/industry/pharma/story/how-will-indias-new-gst-reforms-impact-medicines-diagnostics-and-insurance-492674-2025-09-05
- [WA1] https://developers.facebook.com/docs/whatsapp/pricing · [WA2] https://www.exchange4media.com/marketing-news/whatsapp-introduces-permessage-billing-for-business-messaging-144935.html , https://montymobile.com/blogs/whatsapp-business-api-pricing-in-india-inr-rates-gst-and-the-2026-currency-migration-deadline · [WA3] https://myoperator.com/blog/whatsapp-business-api-pricing-india-2026
- [PR1] https://casrai.org/guides/womac , https://casrai.org/guides/koos · [PR2] https://dash.iwh.on.ca/faq , https://dash.iwh.on.ca/licences
