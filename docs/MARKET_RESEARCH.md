# Market and process research: voice-first loan applications for rural micro-merchants

> Compiled 19 Dec 2026 for the pivot: Dukaan Saathi helps rural and small-town merchants **apply** for small business loans from third-party lenders, by voice on their phone, inside Paytm for Business.
>
> **[S]** marks a secondary source (blog, aggregator, press): check it before quoting. TAM/SAM/SOM figures are our own estimates, and every assumption is labelled.

## 1. Who the merchants are

| Metric | Value | Source |
|---|---|---|
| Unincorporated non-farm establishments | **7.34 cr** (2023-24) | ASUSE 2023-24, MoSPI · [PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2087581) |
| Rural share | **3.97 cr (54%)** | ASUSE Statement 2 |
| Own-account (no hired worker) | **6.34 cr (86%)**; 3.70 cr rural | ASUSE |
| Using the internet for business | 26.7% | [ASUSE factsheet](https://www.mospi.gov.in/sites/default/files/publication_reports/Factsheet_of_ASUSE_2023_24.pdf) |
| Rural GVA per establishment | **₹1.61 L/yr ≈ ₹13,400/month** | [ASUSE full report](https://www.mospi.gov.in/sites/default/files/publication_reports/ASUSE_2023_24_Full_Report-L.pdf) |
| Own-account GVA per establishment | ₹1.32 L/yr ≈ ₹11,000/month | ASUSE |
| Gross output per establishment | ₹4.92 L/yr ≈ ₹41,000/month | ASUSE |
| Kirana stores | 1.3–1.4 cr (no census) | [S] India Today 2025; minister quote 2026 |
| Udyam registrations (incl. Udyam Assist) | 9.82 cr (Oct 2026), 4.37 cr informal micro via Udyam Assist | [MSME dashboard](https://dashboard.msme.gov.in/dashboard.aspx) |

**Credit access**
- Only **41%** of registered MSMEs have ever taken formal credit (TransUnion CIBIL–SIDBI MSME Pulse, Jul 2026) [seen via secondary citation].
- MSME credit gap **₹30 lakh cr, 24% of demand** (SIDBI/Crisil, May 2025). In the same survey, 90% of micro firms accept digital payments but only 18% have used a digital lending platform.
- Moneylenders: **median 36%/yr** (SIDBI informal lending study, 2018, dated). Kirana informal credit runs 1–2% a month plus distributor credit [S Redseer 2026].
- Ticket sizes:
  - Mudra FY26: 5.0 cr loans, ₹6.05 L cr, average ≈ ₹1.2 L; Shishu (≤ ₹50k) average ≈ ₹39k.
  - NBFC-MFI joint-liability loans average ₹62k (Sa-Dhan Q2 FY26).
  - Aye Finance hypothecation average ₹1.6 L.

## 2. Market size (our estimates)

| | Arithmetic | Result |
|---|---|---|
| **TAM** | 7.34 cr establishments × ₹1 L annual working-capital need (A1) | **≈ ₹7.3 lakh cr/yr** (rural only ≈ ₹4.0 lakh cr) |
| **SAM** | 6.5 cr UPI-QR merchants × 54% non-urban (A2) × 50% eligible (A3) | **≈ 1.75 cr merchants ≈ ₹1.75 lakh cr/yr** |
| **SOM (yr 3)** | 1% of SAM (A4) × ₹1 L | **≈ ₹1,750 cr disbursed/yr**; at 2–3% distribution fee (A5) ≈ ₹35–53 cr revenue |

Assumptions:
- **A1:** ≈ 20% of annual gross output; matches the Mudra average (₹1.2 L) and Aye's (₹1.6 L).
- **A2:** ASUSE rural share, used as a proxy.
- **A3:** at least 1 year of vintage and ≈ ₹500/day repayment capacity.
- **A4:** 1% of SAM. Benchmark: PhonePe merchant loans grew from ₹1.7k cr to ₹4.5k cr in one year [S].
- **A5:** 2–3% distribution fee.

Within Paytm alone: 1.64 cr device merchants; moving loan penetration from about 7% to 8% adds ≈ 1.6 L borrowers (A6).

Digital base:
- 6.5 cr UPI-QR merchants (FY25, DFS Lok Sabha answer).
- 88.6 cr UPI QR codes (RBI, Sep 2026).
- PIDF has funded 5.8 cr touchpoints in Tier 3–6 towns, 53% of them in Tier 5–6.

## 3. Lenders and prices

| Lender | Type | Ticket | Interest | Fee | Tenure |
|---|---|---|---|---|---|
| Kinara Capital | NBFC | ₹1–30 L | from 24% (14–36%) | 0–5% + 2% docs | 12–60 m |
| Indifi | NBFC / platform | to ₹50 L | from 18%; up to 36% | up to 4–5% | 6–48 m |
| FlexiLoans | NBFC | ₹50k–50 L | from 12% | 3–6% | 12–42 m |
| Lendingkart [S] | NBFC | to ₹50 L | 13.5–35% | up to 3–4% | to 36 m |
| Aye Finance | NBFC | ₹1.6 L avg | yield 23.6%; min 29.5% | up to 2% | ~2 yrs |
| NBFC-MFIs (joint liability) | MFI | ~₹62k | **21.66%** weighted average (18–33.5%) | in yield | 12–24 m |
| Mudra via PSU banks | Bank / RRB | Shishu ≤ ₹50k, Kishor ≤ ₹5 L | **≈ 9–13%** (benchmark-linked) | often nil | to 60–84 m |
| PM SVANidhi | Banks / MFIs | ₹15k / 25k / 50k | lender rate − **7% subsidy** | nil | 12–36 m |

**The insight for our pitch:** the cheapest money, Mudra at ≈ 9–13% or SVANidhi, is also the hardest to apply for (documents, branch visits; SVANidhi averages 23 days to sanction). Fintech NBFC loans are fast but cost 18–36% plus 2–6% fees. A moneylender charges 36% and needs no paperwork. **Making documentation easy is what makes cheap credit reachable.**

## 4. How small-business loan applications work today

**Flow:**
1. Lead and OTP sign-up.
2. KYC: Aadhaar OTP e-KYC, offline XML or DigiLocker; PAN; CKYC; video KYC (V-CIP) if needed.
3. Business proof: Udyam / GST / Shop & Establishment licence.
4. 6–12 months of bank statements: PDF upload or Account Aggregator.
5. Bureau pull plus bank, GST and analytics.
6. Sanction.
7. **KFS with APR**, in a language the borrower understands.
8. e-sign and e-stamp.
9. Repayment mandate: eNACH / UPI Autopay / QR-settlement deduction.
10. Disbursal to the borrower's own account.
11. Cooling-off period (≥ 1 day).

**Documents lenders publish:**
- Bajaj Finance: Aadhaar, PAN, GST/trade licence, 6 m bank statements, 2 yrs ITR, P&L; CIBIL 650+.
- Tata Capital: KYC, business proof (GST, S&E, Udyam), 2–3 yrs ITR, 6–12 m bank statements.
- Lendingkart: 12 m bank statements, business registration, PAN, Aadhaar; CIBIL 685+.
- Indifi: KYC (borrower and co-borrower), 6 m bank statements, ≥ 1 yr vintage, ₹12 L+ turnover.
- BoB Digital Mudra: PAN, Udyam, GSTN if registered, 6 m statements.
- Thin-file route: SVANidhi needs only a promissory note and an undertaking; Udyam Assist works without PAN or GST.

**Where rural applicants get stuck:**
- **90% need help applying even when they own a smartphone** (CGAP/MSC, 2023).
- 44% of micro entrepreneurs want help with the application itself (NITI for States, MP).
- No informal enterprise in MicroSave's sample had the full set of business documents (2023).
- Only 21% of rural youth could search, email *and* bank online (PIB, 2022-23).
- Pain points: processing time 27%, timeline transparency 18%, documents 15% (BCG/Omidyar 2021). Assisted onboarding cut drop-off.

**Public infrastructure we can use:**
- Account Aggregator: 372.6 mn accounts linked; ₹3.82 L cr of AA-enabled lending in FY26, 18.2% of it to new-to-credit borrowers (Sahamati).
- ULI (RBI Innovation Hub): 117 lenders.
- DigiLocker: 72.4 cr users.
- Aadhaar offline XML: carries only the last 4 digits of Aadhaar.
- GSTN via Account Aggregator.
- Udyam Assist.

## 5. Regulation and PII

**RBI digital lending (Directions 2025, now inside the Credit Facilities Directions):**
- KFS with all-in APR before signing.
- Cooling-off ≥ 1 day.
- Disbursal and repayment go directly between borrower and lender; the LSP (us) cannot be paid by the borrower.
- **A multi-lender LSP must show all matching offers, ranked on a pre-disclosed metric, with no dark patterns** (from 1 Nov 2025).
- Data minimisation, explicit consent with an audit trail, data stored in India, no biometric storage.
- **Camera, microphone and location may be accessed only once, for onboarding or KYC.** This needs legal review for a voice-first app; see the design response below.

**DPDP Act 2023 / Rules 2025:**
- Consent Manager provisions live since 13 Nov 2026.
- Most duties start **13 May 2027**: itemised notice, safeguards (encryption or masking, access control, 1-year logs), 72-hour breach notice.
- Penalties up to **₹250 cr**.

**Aadhaar (UIDAI):**
- Display only the last 4 digits; the first 8 must be redacted on stored copies.
- Anyone storing Aadhaar needs an **Aadhaar Data Vault** (reference keys, AES-256, keys in an HSM).
- The simplest compliant design is to never hold the number at all: DigiLocker / offline XML.

**AI (RBI FREE-AI report, Aug 2025):** keep customer data in controlled environments, use anonymisation and privacy-enhancing techniques, disclose when the customer is dealing with AI.

### Our design response
- **Voice guides; it never carries an identifier.**
  - Aadhaar, PAN and OTPs are never spoken: anyone in or near the shop can hear them.
  - KYC is one of two things. A DigiLocker consent tap, which returns Aadhaar masked, so the full number never reaches us. Or a photo of the card.
  - OTPs are auto-read from the SMS into an OTP box, then confirmed with a tap.
  - Consents (DigiLocker, Account Aggregator, KFS, loan) are taps, never "haan".
- **What the voice does:**
  - Says what to do next and lights up the button on screen.
  - Answers "DigiLocker kya hai?" style questions.
  - Fills non-sensitive answers (shop age).
  - Offers help when the merchant stalls on a step.
- **Push-to-talk only:** the mic opens while the merchant holds the button. No background listening. **Legal review needed** on the "once only" access rule.
- **PII shield, defence in depth:**
  - If a merchant reads out an ID anyway, the transcript is masked on the server before any model, log or screen sees it.
  - Aadhaar is matched by its Verhoeff checksum. PAN, mobile, account, IFSC and email are also matched, and so are OTP-like codes while an OTP is pending.
  - Saathi then tells them not to say IDs aloud.
- **Card photos:**
  - The number is read on the server and masked inside the same function.
  - The image is discarded; only its SHA-256 is kept.
  - The database keeps masked values plus keyed hashes.
- **Pull, don't photograph:**
  - Cash flow via Account Aggregator plus Paytm settlement history.
  - Shop details pre-filled from the Paytm profile; Udyam lookup instead of uploading certificates.
- **Measured touch points** (demo, bank/Mudra lender):
  - Saathi fills 20 of 22 fields.
  - About 10 taps, 0 characters typed, 0 IDs spoken.
- **Consent recorded:** each consent (DigiLocker, Account Aggregator, bureau pull) is a hash-chained ledger event with purpose and expiry.

## Uncertain figures
- Kirana store count.
- The 41% figure (secondary citation).
- The rural/urban split of the SIDBI gap.
- Aggregator-sourced lender rates.
- PhonePe run rate.
- Paytm's ₹2 L average ticket.
- All TAM/SAM/SOM assumptions.
- The 2018 informal-rate study is dated.
- The consolidation of the RBI directions (verify on rbi.org.in).
