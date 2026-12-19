# PRD: Dukaan Saathi

| | |
|---|---|
| **Product** | Dukaan Saathi: the forecasting brain of a merchant-CFO agent (concept for Paytm) |
| **Version** | 1.0 (hackathon build) · 19 Dec 2026 |
| **Owner** | Team Dukaan Saathi |
| **Status** | Approved for build |
| **Related** | [../IDEA.md](../IDEA.md) · [../VALIDATION.md](../VALIDATION.md) · [../PRODUCT.md](../PRODUCT.md) · [WORKFLOW.md](WORKFLOW.md) · [TECH_STACK.md](TECH_STACK.md) · [HLD.md](HLD.md) · [USERFLOW.md](USERFLOW.md) · [LLD.md](LLD.md) · [../DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) |

> This PRD is the canonical requirements document. PRODUCT.md holds the narrative and demo detail. If they conflict, follow **VALIDATION.md first, then this PRD**.

---

## 1. Summary
Small merchants with a Paytm Soundbox face predictable cash gaps (festival restock, rent, supplier dues) and borrow informally at about 34% because formal credit is screen-based, badly timed and hard to understand. Dukaan Saathi does five things:
1. **Forecasts** each merchant's cash flow for the next 30 days.
2. **Classifies** any gap as *seasonal* (safe to finance) or *structural* (risky; offer nothing).
3. **Opens** a neutral multi-lender comparison of right-sized offers.
4. **Explains** the chosen lender's KFS in Hindi by voice, from an approved template.
5. **Records** explicit consent and answers servicing questions by voice.

## 2. Goals and non-goals

### Goals
| ID | Goal | Measure (demo) | Measure (pilot) |
|---|---|---|---|
| G1 | Predict cash gaps before they happen | Forecast MAPE at least 20% better than seasonal-naive | Gap-alert precision ≥ 70% |
| G2 | Convert *first-time* eligible merchants responsibly | Full journey shown end to end | +1 pp first-time disbursals per 1,000 eligible merchants vs control |
| G3 | Never raise risk through timing | Backtest: seasonal-timed default proxy ≤ untimed | 30+ DPD non-inferior over a 90-day tail |
| G4 | Compliance by design | 100% of acceptances have the full consent chain | 0 mis-selling complaints upheld |
| G5 | Trustworthy voice AI | 0% ungrounded numbers; ≥ 99% amount capture after read-back | Complaint rate ≤ control |

### Non-goals (v1)
Real underwriting · real NBFC, OTP or SMS integrations · Soundbox firmware · collections (Paytm Pi handles these) · languages beyond Hindi and Hinglish · production-grade security and scale.

## 3. Users
| Persona | Role | Primary need |
|---|---|---|
| **Ramesh**, kirana owner, Meerut | First-time borrower (primary) | Know a shortfall early; understand the true cost; privacy in front of customers |
| **Sunita**, chemist, Lucknow | Existing borrower | "Why was money deducted?", "How much is left?" |
| **Vinod**, garments, Kanpur | Declining business | Must **not** be pushed into debt |
| **Lender risk team** | NBFC partner (B2B) | Better-timed originations; early-warning flags |
| **Compliance officer** | Paytm (internal) | Auditable proof: neutral display, KFS delivered, consent, AI disclosure |
| **Hackathon judge** | Evaluator | See that the AI is doing real work, measured |

## 4. Scope: functional requirements

Priority: **P0** = must have for the demo · **P1** = should have · **P2** = nice to have.

### 4.1 Data and forecasting
| ID | Requirement | P |
|---|---|---|
| FR-01 | Seed 5 demo merchants plus 200 synthetic test merchants with 12–18 months of daily UPI inflow (weekday pattern, festival uplift, noise, outliers) and planned outflows. | P0 |
| FR-02 | Produce a 30-day daily inflow forecast with an 80% interval per merchant; store it with the model version. | P0 |
| FR-03 | Backtest the forecast on 4 held-out weeks; report MAPE vs the seasonal-naive baseline. | P0 |
| FR-04 | Refuse to forecast if history is under 90 days; mark the merchant `INSUFFICIENT_HISTORY`. | P0 |

### 4.2 Gap detection, classification and suitability
| ID | Requirement | P |
|---|---|---|
| FR-05 | Detect a gap = Σ forecast inflow − Σ planned outflow over the next 14 days, below zero. | P0 |
| FR-06 | Classify the gap as `SEASONAL`, `STRUCTURAL` or `NONE` using deterministic rules (rebound plus trend slope). | P0 |
| FR-07 | Cross-check the classification with the **Jev** decision model; **if rules and Jev disagree, treat it as STRUCTURAL** (conservative). | P0 |
| FR-08 | Run a suitability assessment (opt-in, vintage, average inflow, existing exposure, classification) and log it **before** any alert. | P0 |
| FR-09 | Size the need: amount = roundup(gap × 1.1, ₹5k), capped so the daily deduction ≤ 18% of the post-gap average daily inflow. | P0 |
| FR-10 | STRUCTURAL merchants: no offer; create a lender early-warning flag. | P0 |

### 4.3 Offers and KFS
| ID | Requirement | P |
|---|---|---|
| FR-11 | Request offers from all eligible lenders (3 mocks) through a common adapter interface. | P0 |
| FR-12 | Show **all** matching offers on screen, ranked neutrally (lowest total cost, then APR), with the ranking rule visible. | P0 |
| FR-13 | Voice must **never** name or recommend a single lender before the merchant selects one. | P0 |
| FR-14 | Render the KFS from approved Hindi or English templates using only offer data. | P0 |
| FR-15 | Validate every number in the rendered KFS against the offer (principal, APR, fee, daily deduction × tenor, total cost). | P0 |
| FR-16 | Highlight on screen whichever KFS field is being spoken (synced to TTS). | P1 |

### 4.4 Conversation (voice agent)
| ID | Requirement | P |
|---|---|---|
| FR-17 | Push-to-talk (Paytm Button) capture → ASR (OpenAI) → text. A typed-input fallback is always available. | P0 |
| FR-18 | Intent decided by **Jev Choice** with confidence; below threshold → clarifying question. | P0 |
| FR-19 | Business logic runs through deterministic tools only; the LLM never computes numbers. | P0 |
| FR-20 | Reply phrased by **OpenAI** from tool output plus the approved FAQ, in Hindi or Hinglish, ≤ 2 short sentences. | P0 |
| FR-21 | **Number guard:** every number in a reply must appear in this turn's tool outputs. If not, regenerate once, then use a template fallback. | P0 |
| FR-22 | **Policy guard (Jev Noul):** block replies that promise approval, change rates, push one lender, or give advice outside the FAQ. | P0 |
| FR-23 | The first turn of every session includes the AI disclosure; every turn offers a human option. | P0 |
| FR-24 | Every amount the merchant states or confirms is spoken back **and** shown in digits. | P0 |
| FR-25 | Frustration or confusion score from Jev above threshold → offer human handoff. | P1 |
| FR-26 | "Why this amount?" returns the top 3 forecast drivers. | P0 |
| FR-27 | TTS (OpenAI) for spoken replies; browser TTS as fallback. | P0 |

### 4.5 Consent, acceptance and servicing
| ID | Requirement | P |
|---|---|---|
| FR-28 | Separate, revocable **credit-alert opt-in** (DPDP purpose limitation). | P0 |
| FR-29 | Acceptance requires all three: Jev Noul "clear agreement" ≥ 0.9, a confirmation tap, and an OTP (mock). | P0 |
| FR-30 | Append-only, hash-chained consent ledger: opt_in → suitability → alert → offers_shown → kfs_played → kfs_ack → otp → accept. | P0 |
| FR-31 | After acceptance: mock SMS with the KFS and transcript, a cooling-off notice, and a Pi handoff record. | P0 |
| FR-32 | Cancel within cooling-off at no cost (mock). | P1 |
| FR-33 | Servicing Q&A: loan status, today's deduction, outstanding balance, instalments left. | P1 |
| FR-34 | Insights Q&A: today's and this week's sales, busiest hour (warm-up). | P1 |

### 4.6 Proactive alerts
| ID | Requirement | P |
|---|---|---|
| FR-35 | Nightly job: forecast → gap → classify → suitability → create alert (demo: a manual "Run nightly" button). | P0 |
| FR-36 | Alerts are delivered only between 08:00 and 19:00, at most 1 credit alert per merchant per 7 days. | P1 |
| FR-37 | The speaker plays only a chime and "naya sandesh" ("new message"); amounts appear on screen only (private mode by default). | P0 |

### 4.7 Judge, admin and evals
| ID | Requirement | P |
|---|---|---|
| FR-38 | "Behind the AI" panel: live transcript, Jev decisions with probabilities, tool calls, guard results, latency per stage. | P0 |
| FR-39 | Live compliance-ledger panel. | P0 |
| FR-40 | Eval page: MAPE, classifier accuracy, guard pass rate, amount-capture accuracy, latency, risk backtest chart. | P0 |
| FR-41 | Demo controls: merchant switcher, reset, shop-noise toggle, "Run nightly". | P0 |

## 5. Non-functional requirements
| ID | Requirement |
|---|---|
| NFR-01 | Voice turn latency p50 < 2.5 s, p95 < 4 s (ASR + Jev + tools + LLM + TTS). |
| NFR-02 | Nightly pipeline < 5 s per merchant; under 1 min for 200 merchants. |
| NFR-03 | Degrade gracefully: if Jev is down → rule-based intent plus conservative guard; if OpenAI is down → template replies plus browser TTS; if ASR fails → typed input. |
| NFR-04 | Secrets live only in the EC2 environment; never in the frontend bundle, logs or git. |
| NFR-05 | HTTPS end to end (Amplify plus TLS on EC2); CORS restricted to the Amplify origin. |
| NFR-06 | Postgres is not publicly exposed; nightly `pg_dump` backup. |
| NFR-07 | No raw PII is sent to OpenAI or Jev: merchant name and phone are replaced with IDs. |
| NFR-08 | Every AI decision is auditable (inputs hash, model, output, probabilities, latency) in `ai_decisions`. |
| NFR-09 | UI follows DESIGN_SYSTEM.md tokens (Inter plus Noto Sans Devanagari, navy and cyan, pill CTAs). |
| NFR-10 | Accessibility: amounts in digits plus words; contrast ≥ 4.5:1 for text. |
| NFR-11 | AWS region ap-south-1 (Mumbai) for data-residency narrative. |

## 6. Success metrics
See G1–G5. Demo acceptance thresholds:

| Metric | Threshold |
|---|---|
| Forecast MAPE improvement over baseline | ≥ 20% |
| Gap classifier accuracy (200 synthetic) | ≥ 90% |
| Ungrounded numbers (≥ 50 adversarial prompts) | 0% |
| Policy-guard violations passed through | 0 |
| Amount capture after read-back (noisy) | ≥ 99% |
| Turn latency p50 | < 2.5 s |

## 7. Release criteria (demo-ready)
- [ ] All P0 FRs pass their acceptance tests (LLD §9).
- [ ] J1 (hero), J4 (structural) and J5 (guardrail) run three times in a row without failure on the deployed URL.
- [ ] Every degraded mode has been triggered once by hand and works.
- [ ] Eval page shows live numbers that meet §6.
- [ ] Backup demo video recorded.

## 8. Assumptions and dependencies
- OpenAI API (ASR, LLM, TTS) and TypeSafe Jev API reachable from EC2 (ap-south-1).
- Synthetic data stands in for Paytm settlement data; mock lenders stand in for the NBFC APIs.
- Regulatory basis: RBI Digital Lending Directions 2025 (LSP, multi-lender view, KFS, consent), RBI mis-selling directions (effective 1 Jan 2027, ⚠️ verify), RBI AI guidance (Dec 2026, ⚠️ verify), DPDP Rules 2025.

## 9. Risks
| Risk | Mitigation |
|---|---|
| Hindi ASR errors in a noisy hall | Read-back plus digits; typed fallback; pre-recorded clips |
| External API latency or outage | Timeouts plus degraded modes (NFR-03) |
| Jev misclassifies intent | Confidence threshold → clarify; rule-based override for critical intents (accept/cancel) |
| Using OpenAI vs Paytm's "not renting intelligence" stance | Provider adapter; slide notes the swap to an open or in-house model |
| Time overrun | Cut order in PRODUCT.md §13 |

## 10. Decision log
| # | Decision | Why |
|---|---|---|
| D1 | Python computes, Jev decides, OpenAI speaks | Numbers stay deterministic; decisions come back calibrated with probabilities; language stays natural |
| D2 | Rules first, Jev cross-check, disagreement → conservative | Adverse-selection risk is the top judge question |
| D3 | Voice explains, screen compares | RBI multi-lender digital-view rule |
| D4 | Backend on EC2 with self-hosted Postgres; frontend on Amplify | Team choice; simple and cheap |
| D5 | Hindi and Hinglish only in v1 | Depth over breadth |
