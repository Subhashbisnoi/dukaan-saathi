# Paytm Build for India AI Hackathon (Gurugram): Idea Context

> Working notes for the hackathon. This file is the single source of truth for what we are building and why.
> Hackathon date: 19/12/2026, Gurugram (offline). Role targeted: **AI Engineer at Paytm**.

> ## ⚡ v2: updated after red and blue team validation (see VALIDATION.md, which wins on any conflict)
> - **Positioning:** "the forecasting brain of Paytm's merchant-CFO agent", a skill on AI Soundbox plus Pi. Not a standalone voice lending agent.
> - **What we claim as new:** forward cash-flow forecast · seasonal vs structural gap classification · forecast-timed and sized offers · **KFS explained by voice from approved templates** · voice servicing Q&A. Collections and reminders → Paytm's existing Pi agents.
> - **Compliance by design:** voice never names a single lender. A multi-lender comparison is shown on screen (RBI LSP rule). AI disclosure, human option, suitability log, opt-in for credit alerts, voice intent plus OTP or tap, KFS and transcript by SMS.
> - **Numbers:** 1.64 Cr devices (Q2 FY27, not 13.7M) · average merchant ticket ₹2 L at about ₹500/day · about 7% penetration · ₹912 Cr per quarter financial-services distribution revenue (+49%).
> - **Sizing:** uplift in *first-time* borrowers versus control (+1 pp ≈ 1.64 L borrowers ≈ ₹3,300 Cr a year), not "3–5% of base".
> - **Pilot:** 3 arms (app / SMS plus forecast / voice plus forecast) × about 10k merchants, 60 days plus a 90-day DPD tail; metric = first-time disbursals per 1,000 eligible merchants.
> - The sections below are the **v1 draft**. Where they differ from the points above, the points above apply.

---

## 1. Hackathon rules (summary of what was provided)

**Format**
- Pick **one theme**, submit a **one-page idea** (template in section 5).
- The panel screens submissions against its scoring framework.
- Shortlisted teams present a **detailed case study** and a **functional prototype**. A slide deck alone is not enough.

**Case study must cover:** customer and problem with evidence, market and capture estimate, why Paytm, regulatory and partner route, business case, key risks, and the pilot plan with its metric and target.

**Prototype must be:** a working demonstration of the core journey, with AI doing the central job. Mock screens or a slide walkthrough don't count.

**Ground rules**
1. **AI is a core product feature.** Test: if the AI is removed, the idea should no longer work.
2. **Size of prize:** target segment, rough addressable market, and the share Paytm could realistically capture in 12 to 24 months.
3. **Right to win:** distribution, merchant network, data, brand or partners.
4. **Regulatory realism:** must work within RBI, NPCI, IRDAI and SEBI norms and Paytm's current licences and partners, or say clearly what would need to change. Wallet ideas: name the licensed entity or partner route. Cross-border ideas: name the authorised route. Data and AI use must respect consent and privacy, including the **DPDP Act**.
5. **Smallest test:** a 30 to 60 day pilot and the **one metric** that would prove or kill the idea.

### Themes offered
1. Payments: merchant payment mix, the next 100M users, a weekly habit
2. Wallet: default balance, wallet as the way into BFSI, merchant and platform play
3. Credit: credit at the right moment, **credit for merchants and micro-enterprises**
4. Insurance: at the moment of need, health and life cover for the uncovered, merchant business insurance
5. Investments and Wealth: from saving to investing
6. Cross-Border: remittances and NRIs, outbound, Paytm beyond India
7. Cross-Cutting: trust as a feature, **conversations not screens (voice and chat in Indian languages)**, the underserved segment

---

## 2. Chosen problem statement

**Primary theme:** 7. Cross-Cutting, "Conversations, not screens"
**Applied to:** 3. Credit, "Credit for the merchant and the micro-enterprise"

> Rebuild the merchant lending journey (sales, servicing, collections) around **voice in Indian languages**, driven by the merchant's own Paytm cash flows.

### Why this maximises AI-engineer hiring chances
1. **Shows the full AI engineering stack:** vernacular ASR, an LLM agent with tool calling, time-series cash-flow forecasting, guardrails and compliance for regulated finance, and TTS. Other themes show only part of this.
2. **Fits Paytm's direction:** Paytm is pushing AI and voice on Soundbox, and merchant lending is a core revenue and growth area. Judges can picture it shipping.
3. **Passes the "remove the AI" test trivially:** without ASR, the LLM and forecasting there is no product.
4. **Demo-friendly:** a live voice conversation is hard to fake and memorable.
5. **Avoids PM-heavy themes:** wallet, cross-border and investments (SEBI rules on advice) are mostly regulatory and business arguments, with little room to show engineering.

### Backup idea (if we pivot)
**Theme 7, "Trust as a product feature":** a real-time scam guard that checks payee risk, payment-pattern anomalies and pasted SMS or chat text (LLM classifier) before a UPI payment is confirmed. Strong, but many teams will choose fraud.

---

## 3. The product: "Dukaan Saathi" (working name)

**One line:** a Hindi and vernacular voice agent, on Paytm Soundbox, the app or a phone call, that tells a small merchant what their business earned, predicts a cash crunch before it happens, and offers, explains and services a right-sized loan from a partner NBFC, all by conversation.

### Example interaction
> Merchant: "Aaj kitna aaya? Agle hafte stock ke liye paise chahiye."
> ("How much came in today? I need money for stock next week.")
>
> Agent: "Aaj ₹8,450 aaye, pichle Mangalwar se 12% zyada. Diwali se pehle aapke paas lagbhag ₹25,000 ki kami dikh rahi hai. Aapke liye ₹30,000 ka loan taiyaar hai, roz ₹350 ki kisht. Sunna chahenge poori shartein?"
> ("₹8,450 came in today, 12% more than last Tuesday. Before Diwali you look about ₹25,000 short. A ₹30,000 loan is ready for you, at ₹350 a day. Would you like to hear the full terms?")

### Core capabilities
1. **Sales insights by voice:** daily and weekly income, comparisons, best days and peak hours, all read from Paytm transaction data with consent.
2. **Cash-flow forecasting:** forecast the next 7 to 30 days and detect shortfalls (festival restock, rent day, supplier payment).
3. **Credit at the right moment:** proactively offer a pre-approved loan sized to the forecasted gap and repayment capacity (daily deduction from settlements).
4. **Plain-language explanation:** the LLM explains the Key Fact Statement (KFS), APR, total cost and EMI in the merchant's language. Rates and numbers come only from the partner API, never generated.
5. **Servicing and collections:** EMI status, "why was money deducted", payment reminders, restructuring requests handed off to a human.
6. **Consent and guardrails:** explicit voice and OTP consent for data access and loan acceptance; no unsolicited hard selling; escalation to a human.

### ⚠️ Positioning vs Paytm AI Soundbox (already launched, Oct 2025)
Paytm's AI Soundbox already answers "how much did I collect today?" in 11 languages. **So the voice sales summary is table stakes, not our innovation.** Our pitch is a **credit-and-servicing skill on top of AI Soundbox**:
- **Predictive:** cash-flow forecasting and shortfall detection (AI Soundbox is descriptive).
- **Credit at the right moment:** proactive, right-sized NBFC loan offer, with the KFS explained by voice.
- **Servicing and collections by voice:** EMI status, settlement deductions, reminders.
- This turns 13.7M devices into a lending distribution channel and fits VSS's plan to monetise AI through subscription and inference fees.

### Why AI is core (the "remove the AI" test)
| Component | Role | Without it |
|---|---|---|
| Vernacular ASR and TTS | Merchant talks in Hindi or Hinglish | Back to English forms, which the target user avoids |
| LLM agent and tool calling | Understands intent, calls data, forecast and loan tools | No conversation, just static screens |
| Cash-flow forecasting model | Decides *when* to offer and *how much* | Generic, badly timed offers |
| LLM explanation with guardrails | Makes loan terms understandable | Low trust, low conversion |

---

## 4. Business case notes

**Target segment:** small offline merchants (kirana, chai stalls, pharmacies, small retail) in Tier 2 to 4 towns who already accept Paytm QR or Soundbox but don't take formal credit.

**Current coping:** informal moneylenders and supplier credit at about 3 to 5% a month, or giving up the restock. Formal loan apps feel like English forms, opaque terms and low trust.

**What is broken:** credit is "apply for a loan" instead of "money is available when needed"; terms aren't understood; servicing is screen-based.

**Market (rough, verify before quoting):**
- India has tens of millions of small and micro merchants (MSME estimates of about 6 crore+ enterprises).
- Paytm had **13.7M merchant device subscriptions** (Sept 2025, per the Q2 FY26 earnings call), up 2.5M year on year. Recheck the latest quarter before pitching.
- Capture target to state: a share of the Soundbox base converting to a voice-originated loan in 12 to 24 months (for example 3 to 5%), sized against an average ticket of about ₹50k to ₹1.5L.

**Why Paytm (right to win)**
- **Distribution:** Soundbox is physically on the counter, with a speaker already in place.
- **Data:** real-time settlement data gives better underwriting and forecasting than bureau data alone.
- **Partners:** existing NBFC lending partnerships.
- **Collections:** repayment can be deducted from daily settlements.
- **Brand:** high trust and recall among small merchants.

**Revenue:** distribution and service fee from the lending partner (LSP model), plus higher Soundbox retention and engagement.

---

## 5. One-page submission (template answers)

**1. Team and Theme**
- Team name: _TBD_
- Members: _TBD_
- Theme: Cross-Cutting, "Conversations, not screens" (merchant credit journey)

**2. Customer and Problem**
Small merchants in Tier 2 to 4 towns face short cash gaps (festival restock, supplier dues). They borrow informally at 3 to 5% a month because formal loan flows are English, form-heavy and opaque. Paytm sees their cash flows but still sells credit through screens they don't use.

**3. The Idea**
Dukaan Saathi is a vernacular voice agent on Soundbox, the app and IVR that answers "how is my business doing", forecasts cash shortfalls from Paytm transaction data, and offers, explains and services a right-sized partner-NBFC loan through conversation. AI is the product: ASR and TTS for vernacular voice, an LLM agent for intent and tools, and a forecasting model for timing and sizing.

**4. Market and Capture**
Segment: Paytm's Soundbox and QR merchants (13.7M device subscriptions, Sept 2025), within India's crores of MSMEs. Capture: 3 to 5% of the device base taking a voice-originated loan within 24 months.

**5. Why Paytm**
Counter-top device distribution, real-time settlement data, existing NBFC partners, collection through settlement deductions, and merchant trust.

**6. Regulatory and Partner Route**
- Paytm acts as the **Lending Service Provider (LSP)** under RBI's **Digital Lending Directions**; loans are made by the partner **NBFC**.
- **KFS** disclosed before acceptance; APR shown; cooling-off period honoured; grievance officer.
- **DPDP Act:** explicit, purpose-limited consent for using transaction data; voice and OTP consent logs.
- Optional: **Account Aggregator** for non-Paytm data.
- Open questions: RBI position on voice-based consent for loan acceptance (fall back to OTP or app confirmation); call recording and retention policy.

**7. First Pilot**
- 45 days, about 2,000 Soundbox merchants in one Tier 2 city (Hindi-speaking).
- Split into a voice arm and a control arm (current app flow).
- **One metric:** loan conversion rate from offer to disbursal.
- **Target:** at least **2×** the control arm, with no worse 30-day early delinquency.
- Kill criterion: conversion below 1.2× the control arm, or a rise in complaints or delinquency.

**8. What You Need**
- People: 2 AI or ML engineers, 1 backend engineer, 1 PM, 1 compliance reviewer.
- Data: anonymised merchant settlement data in a sandbox.
- Partners: 1 NBFC API (offer, KFS, disbursal), an ASR and TTS vendor or in-house model.
- Budget: LLM and speech inference for 2,000 merchants (small; estimate per-minute cost).

---

## 6. Key risks and mitigations
| Risk | Mitigation |
|---|---|
| LLM hallucinates rates or terms | Numbers only from tool outputs; templated KFS readout; output validator |
| Mis-selling or over-lending | Forecast-based sizing capped by repayment capacity; no-pressure prompts; human handoff |
| ASR errors in noisy shops or dialects | Confirmation turns for amounts; fallback to the app or OTP; per-language evaluation |
| Consent validity of voice | Dual confirmation (voice plus OTP or app tap); consent logs |
| Privacy and DPDP | Purpose-limited consent; data minimisation; no raw PII sent to the LLM |
| Delinquency | Settlement-linked repayment; early-warning model; soft voice reminders |

---

## 7. Prototype plan (what we build at the hackathon)

**Goal:** an end-to-end working voice journey: ask about sales, see the forecast, get a loan offer, hear the KFS explained, consent.

### Architecture
```
Browser mic → ASR (Whisper / Sarvam / Google STT, hi-IN)
           → LLM agent (tool calling)
                ├─ get_sales_summary(merchant_id, period)
                ├─ forecast_cashflow(merchant_id, horizon_days)
                ├─ get_loan_offer(merchant_id, need_amount)   ← mock NBFC API
                ├─ explain_kfs(offer_id)                      ← templated + LLM
                └─ record_consent(merchant_id, action)        ← OTP mock
           → Guardrail layer (no invented numbers; consent check)
           → TTS (hi-IN) → speaker
Dashboard: transactions chart, forecast with shortfall band, offer card, consent log
```

### Components
- **Synthetic data:** 6 to 12 months of UPI transactions for 3 to 5 demo merchants (seasonality, festival spikes, weekday patterns).
- **Forecasting:** Prophet, SARIMA or a moving average with seasonality; shortfall = forecast inflow minus planned outflows.
- **Offer engine:** loan amount = f(shortfall, average daily settlement, repayment cap of about 15 to 20% of daily inflow); daily EMI.
- **Agent:** LLM with a strict system prompt (Hindi or Hinglish, short spoken replies, numbers only from tools).
- **UI:** simple web page with a push-to-talk button, transcript, and dashboard panels.

### Demo script (3 minutes)
1. Merchant: "Aaj kitna aaya?" → sales summary by voice.
2. "Agle hafte kaisa rahega?" ("How will next week look?") → forecast plus shortfall shown on the chart.
3. Agent proactively offers a loan sized to the gap.
4. "Kitna byaaj lagega?" ("How much interest will I pay?") → KFS explained simply (APR, total cost, daily EMI).
5. "Haan, chahiye" ("Yes, I want it") → consent with mock OTP → confirmation.
6. Show guardrail: ask "rate kam kar do" ("lower the rate") → agent refuses to invent and offers a human callback.

### Evaluation to show judges
- ASR word error rate on a small Hindi test set.
- Forecast MAPE on held-out weeks.
- Guardrail test: percentage of responses with numbers not from tools (target 0%).
- Latency per voice turn.

---

## 8. Open TODOs
- [ ] Team name and members
- [x] Device count: 13.7M (Sept 2025); still check the latest quarter and merchant-loan numbers
- [x] Design system research → see DESIGN_SYSTEM.md
- [ ] Pick the ASR and TTS provider (Hindi quality vs latency)
- [ ] Pick the LLM and agent framework
- [ ] Build synthetic data, forecast, agent, UI
- [ ] Write the detailed case study for the pitch round
