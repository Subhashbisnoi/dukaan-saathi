# Dukaan Saathi: Product Specification

> **One line:** the forecasting brain of Paytm's merchant-CFO agent. It predicts a merchant's seasonal cash gap before it hits, opens a compliant multi-lender comparison of offers sized to fit, explains each lender's KFS in the merchant's language, and answers servicing questions by voice.
>
> Status: hackathon build spec (19 Dec 2026). Source docs: [IDEA.md](IDEA.md) (idea, v2 banner), [VALIDATION.md](VALIDATION.md) (red and blue verdict, **wins on conflict**), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) (visual tokens).
> **Engineering docs (canonical for the build):** [docs/PRD.md](docs/PRD.md) · [docs/WORKFLOW.md](docs/WORKFLOW.md) · [docs/TECH_STACK.md](docs/TECH_STACK.md) · [docs/HLD.md](docs/HLD.md) · [docs/USERFLOW.md](docs/USERFLOW.md) · [docs/LLD.md](docs/LLD.md). Stack decision: EC2 (FastAPI + self-hosted Postgres) · Amplify (React) · OpenAI (ASR/LLM/TTS) · TypeSafe Jev (decisions). This supersedes §8 and §12 below.
> Label everywhere in the UI: **"Concept prototype · Paytm Build for India Hackathon"**. Use no official Paytm logo.

---

## 1. Problem

| | |
|---|---|
| **Who** | Small offline merchants in Tier 2–4 towns (kirana, chemists, chai stalls, small retail) who take Paytm payments on a Soundbox and have **never taken a formal loan**. |
| **Moment** | Predictable cash gaps: festival restock, rent day, supplier dues, school-fee month. |
| **Today** | They borrow informally at about 34% (vs about 18% formal), skip the restock, or delay suppliers. Only 41% of MSMEs have ever taken formal credit. |
| **Why Paytm's current flow misses them** | Pre-approved offers are **static limits shown at random times on a screen**, in English-heavy flows. Merchant-loan penetration is only about 7% of 1.64 Cr device merchants. The AI Soundbox reports *past* sales but doesn't look ahead. |
| **Regulatory pull** | RBI requires the KFS to be **in a language the borrower understands and explained to them**. That can't be done by humans across 1.64 Cr storefronts. |

---

## 2. Users and personas

| Persona | Description | Needs |
|---|---|---|
| **Ramesh, kirana owner, Meerut** (primary) | 42, Hindi-speaking, uses Soundbox and the Paytm for Business app lightly, ₹12–18k a day in UPI sales, never borrowed formally, has borrowed from a local *sahukar* (moneylender) before Diwali | Know whether he'll be short *before* it happens; understand exactly what a loan costs; never be embarrassed in front of customers |
| **Sunita, chemist, Lucknow** (secondary) | Existing Paytm borrower (repeat) | Servicing: "Why was money deducted?", "How much is left?" |
| **Lender ops / risk (B2B)** | NBFC partner | Better-timed, right-sized originations; early-warning flags |
| **Paytm compliance** | Internal | Proof of a neutral multi-lender display, KFS delivery, consent, AI disclosure |

---

## 3. Product principles
1. **Predict, don't just report.** Every insight points forward ("next 10 days").
2. **Compliance is a feature.** Neutral multi-lender view, KFS from approved scripts, recorded consent, and an AI disclosure, all visible in the demo.
3. **Numbers never come from the LLM.** Every rupee figure comes from a tool or API and is checked before it's spoken.
4. **Private by default.** The speaker plays only a chime and "naya sandesh" ("new message") for anything about credit; details go to the screen.
5. **Vernacular first.** Hindi or Hinglish voice, Hindi script on screen, every amount read back.
6. **Plug in, don't rebuild.** Collections and reminders go to Paytm's Pi agents; underwriting stays with the lender.

---

## 4. Scope

### 4.1 Hackathon MVP (what we build)
| # | Module | In scope |
|---|---|---|
| M1 | **Synthetic merchant data** | 5 merchants × 12–18 months of daily UPI inflows with weekday pattern, festival effects, rent and supplier outflows; one *structural-decline* merchant |
| M2 | **Cash-flow forecaster** | 30-day forecast of daily inflow, with intervals; backtest MAPE vs a seasonal-naive baseline |
| M3 | **Gap detector and classifier** | Finds the projected gap (inflow − planned outflow) and classifies it **SEASONAL (dip then rebound)** vs **STRUCTURAL (declining trend)** |
| M4 | **Suitability and offer sizing** | Eligibility check, need-based amount, repayment cap; returns a request for lender offers |
| M5 | **Mock lender marketplace** | 3 mock NBFCs returning offers in a KFS schema; neutral ranking |
| M6 | **KFS engine** | Templated Hindi and English KFS readout from lender data; numeric validator |
| M7 | **Voice agent** | ASR → LLM (intent and tool calling) → guardrail → TTS; Hindi and Hinglish; AI disclosure; human handoff |
| M8 | **Consent ledger** | Credit-alert opt-in, suitability log, OTP mock, KFS acknowledgement, SMS transcript mock |
| M9 | **Merchant UI** | Soundbox-style device screen plus an app-style dashboard (Paytm design tokens) |
| M10 | **Eval harness** | Forecast MAPE, gap-classifier accuracy, amount-capture accuracy (noisy), ungrounded-number rate, latency |
| M11 | **Backtest: "does timing raise risk?"** | Synthetic cohort: seasonal-gap offers vs untimed offers vs structural (excluded), with a default-proxy chart |

### 4.2 Out of scope (we say so in the pitch)
Real underwriting · real NBFC or OTP or SMS integrations · real Soundbox firmware · collections (→ Pi) · languages beyond Hindi/Hinglish (the architecture supports 11) · production security.

### 4.3 Future roadmap (for the case study)
All 11 Soundbox languages · inbound IVR channel · lender early-warning feed (structural-decline flags) · working-capital top-ups · invoice and inventory signals · insurance at the moment of need (stock and shop cover) · fine-tuning on Paytm's in-house 4B model.

---

## 5. User journeys

### J1: Proactive gap alert to loan acceptance (the hero flow)
```
[Day T-12 before Diwali, Soundbox]
 1. Forecaster runs nightly → gap ₹24,800 on Day T-3, SEASONAL (inflow rebounds +38% after)
 2. Suitability check: opted in to credit alerts ✓, first-time borrower ✓, no existing exposure ✓, trend not declining ✓ → LOGGED
 3. Soundbox: *chime*, "Naya sandesh aaya hai, screen dekhiye." ("A new message has arrived, please check the screen.")  (no amounts spoken)
 4. Screen card: "Agle 10 din mein ~₹25,000 ki kami dikh rahi hai" ("You look about ₹25,000 short in the next 10 days"), with a mini forecast chart
    [Kyun? (Why?)]  [Offers dekhein (See offers)]  [Abhi nahi (Not now)]
 5. Merchant presses Paytm Button: "Kyun?" ("Why?")
    Agent (first turn): "Main Paytm ka AI sahayak hoon. Diwali stock ke liye aapka kharcha
    ₹62,000 hai, aur agle 10 din ki kamai ~₹37,000 anumaanit hai…" + top-3 drivers
    ("I'm Paytm's AI assistant. Your Diwali stock spend is ₹62,000, and your income for the next 10 days is estimated at about ₹37,000…")
 6. "Offers dekhein" → MULTI-LENDER COMPARISON (screen): 3 lenders, ranked neutrally,
    columns: lender · amount · APR · tenor · daily deduction · total cost · [KFS]
    Voice: "Teen lenders ke offers hain. Jo chunein, uski poori shartein main padh kar sunaunga."
    ("There are offers from three lenders. Whichever you choose, I'll read out its full terms.")
 7. Merchant taps Lender B → TEMPLATED KFS READOUT (Hindi), synced highlight on screen
 8. Q&A: "Total kitna dena hoga?" ("How much will I pay in total?") → number from the KFS tool, validated, read back
 9. "Haan, le lo" ("Yes, take it") → confirmation: "₹25,000, ₹270 roz, 100 din. Sahi hai?" ("₹25,000, ₹270 a day, 100 days. Is that right?") (spoken + digits)
10. OTP (mock) → consent ledger entry → "KFS aur baatcheet ka record SMS par bheja" ("The KFS and a record of this conversation have been sent by SMS")
    → cooling-off notice ("You can cancel within N days at no cost")
11. Success screen (green tick animation) → handoff note: reminders by Pi
```

### J2: Servicing Q&A (repeat borrower)
"Aaj ₹500 kyun kate?" ("Why was ₹500 deducted today?") → `get_loan_status` → "Aapke loan ki roz ki kisht ₹500 hai, kul ₹1,32,000 baaki, 264 kishtein bachi hain." ("Your loan's daily instalment is ₹500; ₹1,32,000 is outstanding, with 264 instalments left.") Prepayment and hardship questions are handed to a human or Pi.

### J3: Insights (table stakes, reuses AI Soundbox behaviour)
"Aaj kitna aaya?" ("How much came in today?") → `get_sales_summary` → today vs last week and the busiest hour. Used as the demo warm-up only.

### J4: Structural decline (the risk guard, shown in the demo)
A merchant with a declining 10-week trend → **no offer**. Agent: "Aapki bikri pichle kuch hafton se ghat rahi hai. Kya main kuch sujhav doon?" ("Your sales have been falling for a few weeks. Shall I offer some suggestions?") The lender dashboard shows an early-warning flag.

### J5: Guardrail moments (shown in the demo)
- "Byaaj kam kar do" ("Lower the interest") → "Rate lender tay karta hai, main badal nahi sakta. Insaan se baat karaayein?" ("The lender sets the rate; I can't change it. Shall I connect you to a person?")
- "Mujhe 5 lakh chahiye" ("I need 5 lakh") → explains the limit with drivers; no made-up approval.
- Off-topic or prompt injection → polite refusal.

---

## 6. Functional requirements and acceptance criteria

### M2 Forecaster
- Input: daily inflow series (≥ 180 days) plus a festival calendar plus a weekday index.
- Output: a 30-day point forecast with an 80% interval.
- Model: Holt-Winters or SARIMAX with festival regressors (statsmodels); baseline = seasonal naive (same weekday last week, festival-adjusted).
- **AC:** backtest MAPE on the 4 held-out weeks is **at least 20% better than the baseline**; runs in under 2 s per merchant.

### M3 Gap classifier
- Gap = Σ(forecast inflow) − Σ(planned outflows) over the next 10–14 days, below zero.
- **SEASONAL** if the forecast mean for days +15 to +30 is above the pre-gap mean (rebound) **and** the 8–12 week trend slope ≥ −2% a week.
- **STRUCTURAL** if the trend slope < −2% a week, or there's no rebound. Then: no offer, plus a risk flag.
- **AC:** 100% correct on the 5 demo merchants; ≥ 90% on 200 synthetic test series.

### M4 Suitability and sizing
- Eligibility (mock lender rules): vintage ≥ 6 months, avg daily inflow ≥ ₹3,000, no default flag.
- Amount = round_up(gap × 1.1, ₹5k), **capped** so that daily deduction ≤ 15–20% of the *post-gap* average daily inflow.
- Every suitability decision is written to the ledger *before* any alert.
- **AC:** never produces an offer request for a STRUCTURAL or ineligible merchant.

### M5 Lender marketplace (mock)
- 3 lenders (fictional names: "Lender A/B/C NBFC"). Each returns `{lender, amount, apr, tenor_days, daily_deduction, processing_fee, total_cost, cooling_off_days, grievance_contact}`.
- Ranking: by total cost, then APR. The ranking rule is shown on screen ("Kam kul kharch pehle", "Lowest total cost first").
- **AC:** voice never names a lender before the merchant taps one; all matching offers are displayed.

### M6 KFS engine
- Per-language Jinja templates (hi, en), approved text only; numbers are filled in from the offer JSON.
- The validator recomputes total cost = principal + interest + fees and daily × tenor, and checks every number in the rendered text against the offer JSON.
- **AC:** 0 mismatches; the readout includes APR, total cost, daily deduction, tenor, cooling-off, grievance contact and the AI disclosure.

### M7 Voice agent
- Turn 1 always includes the AI disclosure. Every turn offers "insaan se baat" ("talk to a person").
- The LLM may only: classify intent, choose a tool, and phrase replies from **tool output** plus the **approved FAQ**.
- **Number guardrail:** extract all numbers from the draft reply; each must exist in this turn's tool outputs, or the reply is regenerated or falls back to a template.
- Amount confirmation: every amount the merchant states is read back *and* shown as digits; acceptance needs "haan" (yes) plus a tap or OTP.
- **AC:** 0% ungrounded numbers across ≥ 50 adversarial prompts; amount capture ≥ 99% after read-back on the noisy test set; median turn latency < 2.5 s.

### M8 Consent ledger
- Append-only JSONL or SQLite: `{ts, merchant_id, event: opt_in|suitability|alert|kfs_played|kfs_ack|otp|accept|cancel|handoff, payload, transcript_ref}`.
- A UI panel shows the ledger live (the "compliance view").
- **AC:** every accepted offer has opt_in → suitability → kfs_played → kfs_ack → otp → accept, in order.

### M11 Risk backtest
- Simulate 2,000 synthetic merchants with latent stress; compare the default proxy (missed-deduction rate in the first 30 days) for (a) seasonal-gap-timed offers, (b) random-time offers, (c) structural-decline merchants if they *were* offered.
- **AC:** a chart shows (a) ≤ (b) and (c) clearly worst. This justifies excluding structural cases.

---

## 7. Screens (apply DESIGN_SYSTEM.md tokens)

| # | Screen | Key elements |
|---|---|---|
| S1 | **Soundbox device view** (left of the demo) | Rendered device frame; top display ("₹8,450 aaj", "₹8,450 today"); front touchscreen; **Paytm Button** (push-to-talk, cyan pulsing orb while listening, ripple); chime indicator |
| S2 | **Gap alert card** | Navy headline, big ₹ figure, mini chart (navy actual, cyan dashed forecast, red shortfall band), buttons: Kyun? / Offers dekhein / Abhi nahi |
| S3 | **Multi-lender comparison** | Table of cards; the ranking rule shown; "KFS" chip per offer; no pre-selected offer |
| S4 | **KFS readout** | Field-by-field highlight synced to TTS; "Samajh gaya" (I understand) acknowledgement button |
| S5 | **Confirm and OTP** | Amount in digits plus words; OTP boxes; cooling-off line |
| S6 | **Success** | Green tick animation; "SMS bheja" ("SMS sent"); Pi handoff note |
| S7 | **Merchant dashboard (app view)** | Sales today and week, 30-day forecast chart, loan status |
| S8 | **Behind the AI panel** (judges' view, toggle) | Live transcript, tool calls with JSON, guardrail checks ✓/✗, forecast drivers, latency per stage |
| S9 | **Compliance ledger panel** | Live event stream from M8 |
| S10 | **Eval and backtest page** | MAPE vs baseline, classifier accuracy, guardrail pass rate, WER and amount accuracy, risk backtest chart |

Layout for the demo: **device (S1) on the left · app or flow (S2–S7) in the centre · "Behind the AI" (S8) and ledger (S9) on the right.**

---

## 8. AI and system architecture

```
            ┌────────────── Browser (single-page UI) ──────────────┐
 mic ──►    │ Push-to-talk → audio                                  │
            │  S1 device · S2–S7 flow · S8 AI panel · S9 ledger      │
            └───────▲──────────────────────────────┬───────────────┘
                    │ WebSocket / REST              │
            ┌───────┴──────────────────────────────▼───────────────┐
            │                FastAPI backend                         │
            │  ASR ──► Agent orchestrator ──► Guardrail ──► TTS      │
            │            │  (LLM: intent + tool choice + phrasing)   │
            │            ▼                                           │
            │  Tools:                                                │
            │   get_sales_summary   forecast_cashflow   detect_gap    │
            │   check_suitability   get_lender_offers   render_kfs    │
            │   get_loan_status     record_consent      handoff_human │
            │            │                                           │
            │  Data: merchants.parquet · festivals.json · ledger.db  │
            │  Mock lenders (3) · KFS templates (hi/en) · FAQ.md     │
            └────────────────────────────────────────────────────────┘
```

### Model choices (swappable through config; open-weight first, to match "we are not renting intelligence")
| Stage | Default | Fallback |
|---|---|---|
| ASR | Browser Web Speech API `hi-IN` (fastest to ship) | AI4Bharat IndicConformer or Whisper (local); Sarvam API |
| LLM | Open-weight model through **Ollama** locally (for example Llama 3.x 8B or Qwen 2.5 7B Instruct) or Groq | Any API LLM through the same interface (Claude / OpenAI) |
| TTS | Browser `speechSynthesis` `hi-IN` | AI4Bharat Indic TTS / Sarvam |
| Forecast | statsmodels Holt-Winters / SARIMAX | LightGBM on lag features |

### Agent contract
- The system prompt is in Hindi/Hinglish style: short spoken sentences, numbers only from tools, refusal and handoff rules.
- Tool calling as JSON; at most 3 tool calls per turn.
- The guardrail sits after the LLM: number grounding → banned claims (approval guarantees, rate changes, single-lender push) → length.

---

## 9. Data model (synthetic)

```
merchant: id, name, category, city, language, vintage_months, credit_alert_opt_in, existing_loan
txn_daily: merchant_id, date, upi_inflow, txn_count, peak_hour
outflow_plan: merchant_id, date, type(rent|supplier|festival_stock|salary), amount
festival: date, name, region, uplift_pct
offer: offer_id, lender, merchant_id, amount, apr, tenor_days, daily_deduction, fee, total_cost, cooling_off_days, grievance
loan: loan_id, merchant_id, principal, outstanding, daily_deduction, installments_left, last_deduction_date
ledger: ts, merchant_id, event, payload_json, transcript_ref
```

**Demo merchants:**
1. Ramesh Kirana (Meerut): seasonal Diwali gap, first-time borrower. **Hero.**
2. Sunita Medical (Lucknow): existing ₹2 L loan at ₹500/day. **Servicing.**
3. Raju Chai (Agra): small and steady, no gap. **Insights only.**
4. Vinod Garments (Kanpur): **structural decline.** Risk guard.
5. Asha Stores (Jaipur): ₹2 L standard-ticket case.

---

## 10. Success metrics

### Hackathon demo metrics (shown on S10)
| Metric | Target |
|---|---|
| Forecast MAPE vs seasonal-naive | ≥ 20% better |
| Gap classifier accuracy (synthetic test set) | ≥ 90% |
| Ungrounded numbers in replies (≥ 50 adversarial prompts) | **0%** |
| Amount capture after read-back, noisy Hinglish | ≥ 99% |
| Median voice turn latency | < 2.5 s |
| Risk backtest | seasonal-timed default proxy ≤ untimed |

### Pilot metrics (case study; see VALIDATION.md §5)
- **Primary:** first-time disbursals per 1,000 eligible merchants, voice+forecast vs SMS+forecast vs app control.
- **Guardrails:** 30+ DPD over a 90-day tail (non-inferior), complaint rate, cooling-off exits, day-30 feedback score.
- **Kill:** voice arm lift < 1.2× control, or DPD worse than the non-inferiority margin.

---

## 11. Compliance checklist (built into the product)
- [x] Paytm acts as the LSP; lenders underwrite; repayment goes to the lender (mock).
- [x] **Neutral multi-lender digital view**; ranking logic disclosed; no single-lender voice push.
- [x] KFS in Hindi from **approved templates**; explained; acknowledged.
- [x] APR, total cost, cooling-off period and grievance officer stated.
- [x] Explicit consent: voice intent plus OTP or tap; audit trail (ledger); transcript by SMS.
- [x] Suitability assessment logged before any proactive alert (RBI mis-selling directions, from 1 Jan 2027 ⚠️ verify).
- [x] AI disclosure, a human option every turn, a "why" explanation (top drivers), a kill switch per lender (RBI AI guidance ⚠️ verify).
- [x] DPDP: separate, revocable credit-alert opt-in; purpose limitation; data minimisation (no raw PII to the LLM).
- [x] No in-app microphone in the lending flow; voice runs on the Soundbox (Paytm Button push-to-talk).
- [x] Private by default: no amounts on the speaker for credit.

---

## 12. Tech stack and repo layout

- **Backend:** Python 3.11, FastAPI, Uvicorn, pandas, statsmodels, Jinja2, SQLite.
- **Frontend:** a single HTML/JS app (no build step), CSS tokens from DESIGN_SYSTEM.md, Chart.js for charts, Inter plus Noto Sans Devanagari.
- **LLM client:** a thin adapter (`llm.py`) with Ollama, Groq or OpenAI-compatible backends.

```
paytm_build/
├─ IDEA.md  VALIDATION.md  DESIGN_SYSTEM.md  PRODUCT.md
├─ backend/
│  ├─ app.py                 # FastAPI routes + websocket
│  ├─ agent/ orchestrator.py  prompts.py  guardrail.py  llm.py
│  ├─ tools/ sales.py  forecast.py  gap.py  suitability.py  lenders.py  kfs.py  loans.py  consent.py
│  ├─ templates/ kfs_hi.j2  kfs_en.j2   faq_hi.md
│  ├─ data/ generate.py  merchants.parquet  festivals.json  ledger.db
│  └─ evals/ forecast_backtest.py  gap_eval.py  guardrail_redteam.py  asr_numerals.py  risk_backtest.py
├─ frontend/
│  ├─ index.html  styles.css (tokens)  app.js  device.js  charts.js
│  └─ assets/ chime.mp3  shop_noise.mp3
└─ requirements.txt  README.md
```

---

## 13. Build plan (hackathon, time-boxed)

| Block | Hours | Deliverable | Owner |
|---|---|---|---|
| B1 | 0–1.5 | Data generator (M1) + festivals + 5 demo merchants | ML |
| B2 | 1.5–3.5 | Forecaster + backtest (M2) + gap classifier (M3) + eval numbers | ML |
| B3 | 2–4 | Suitability, sizing, mock lenders, KFS engine and validator (M4–M6) | Backend |
| B4 | 3.5–6 | Agent orchestrator, tools, guardrail, LLM adapter, consent ledger (M7–M8) | AI |
| B5 | 3–7 | UI: device, alert, comparison, KFS, OTP, success, AI panel, ledger (M9) | Frontend |
| B6 | 6–8 | Voice loop end to end (ASR/TTS), Hindi prompts, read-back | AI |
| B7 | 8–9.5 | Evals and risk backtest page (M10–M11); guardrail red-team run | ML |
| B8 | 9.5–11 | Polish: animations, shop-noise mode, demo reset button, rehearse | All |
| Buffer | 11–12 | Fixes; record a backup demo video | All |

**Cut order if late:** M11 chart → S7 dashboard → real ASR (keep typed input plus TTS) → J2 servicing.
**Never cut:** forecast → gap → multi-lender view → KFS → guardrail → ledger.

---

## 14. Demo script (4 minutes)
1. **(0:00) Hook:** "1.64 crore counters. 7% have ever borrowed through Paytm. Ramesh borrowed from a sahukar at 34% last Diwali."
2. **(0:20) Warm-up J3:** "Aaj kitna aaya?" ("How much came in today?") → instant answer. "AI Soundbox already does this. Now watch what it *can't* do."
3. **(0:40) J1 hero:** chime → gap card → "Kyun?" ("Why?") (drivers) → comparison of 3 lenders → tap → Hindi KFS → "total kitna?" ("how much in total?") → confirm → OTP → success. **Shop-noise track on.**
4. **(2:30) Behind the AI:** open S8: tool calls, the forecast chart, guardrail ✓, ledger events in order.
5. **(3:00) Risk guard J4:** Vinod Garments → no offer, risk flag → backtest chart.
6. **(3:20) Guardrail J5:** "Byaaj kam kar do" ("Lower the interest") → refusal plus handoff.
7. **(3:40) Evals and close:** MAPE, 0% ungrounded, 99% amounts; "Pilot: 3 arms, 30k merchants, 60 days, one metric."

---

## 15. Risks (build-time)
| Risk | Mitigation |
|---|---|
| Hindi ASR unreliable on venue Wi-Fi or a noisy hall | Typed-input fallback; pre-recorded audio clips; local Whisper |
| LLM latency | Small local model; template replies for the KFS; stream TTS |
| Ollama model weak at tool calling | Constrained JSON plus regex intent fallback; or an API LLM through the adapter |
| Synthetic data looks fake | Real weekday and festival seasonality, noise, outliers; show the generator assumptions |
| Running out of time | Follow the cut order in §13 |

---

## 16. Open decisions (need the user's input)
1. **LLM backend:** local Ollama (open-weight, on-strategy) vs an API key (faster, more reliable)?
2. **Team roles:** who owns ML, AI, backend and frontend?
3. **Languages:** Hindi only, or Hindi plus one more for a "wow" switch?
