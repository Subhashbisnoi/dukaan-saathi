# End-to-End Workflow: Dukaan Saathi

> The complete lifecycle, from raw transactions to a disbursed and serviced loan, plus how we build, deploy and run the demo.
> System view in [HLD.md](HLD.md); screen-by-screen flows in [USERFLOW.md](USERFLOW.md); class-level detail in [LLD.md](LLD.md).

---

## 1. Lifecycle at a glance

```mermaid
flowchart LR
    S1["① Data in<br/>daily UPI inflows<br/>+ planned outflows"] --> S2["② Forecast<br/>30-day inflow"]
    S2 --> S3["③ Gap<br/>detect + classify<br/>(rules + Jev)"]
    S3 --> S4["④ Suitability<br/>+ sizing"]
    S4 --> S5["⑤ Alert<br/>chime + screen card"]
    S5 --> S6["⑥ Conversation<br/>why · offers · KFS"]
    S6 --> S7["⑦ Consent<br/>Jev + tap + OTP"]
    S7 --> S8["⑧ Post-acceptance<br/>SMS · cooling-off · Pi"]
    S8 --> S9["⑨ Servicing<br/>voice Q&A"]
    S9 --> S10["⑩ Learn<br/>evals · backtest · logs"]
    S10 -.-> S2
```

| Stage | Actor | Trigger | Output | Persisted in |
|---|---|---|---|---|
| ① Data in | Seeder (demo) / settlement feed (prod) | Seed or nightly ingest | `daily_txns`, `outflow_plans` | Postgres |
| ② Forecast | `ForecastService` | Nightly 02:00 IST / "Run nightly" | `forecasts` (+ backtest MAPE) | `forecasts` |
| ③ Gap | `GapDetector`, `GapClassifier`, Jev | After forecast | `gap_assessments` (SEASONAL/STRUCTURAL/NONE) | `gap_assessments`, `ai_decisions` |
| ④ Suitability | `SuitabilityService`, `OfferSizer` | SEASONAL gap | decision + need amount | `suitability_decisions`, `consent_events` |
| ⑤ Alert | `AlertService` | Suitability pass, inside the window | queued alert → device | `alerts`, `consent_events` |
| ⑥ Conversation | `ConversationOrchestrator` | Merchant taps or speaks | turns, offers, KFS | `conversations`, `turns`, `offers`, `kfs_renders` |
| ⑦ Consent | Orchestrator + `ConsentLedger` | "Haan" + tap + OTP | loan application accepted | `consent_events`, `loans` |
| ⑧ Post-accept | `NotificationService`, `PiHandoff` | Accept | SMS (mock), cooling-off, handoff | `notifications`, `handoffs` |
| ⑨ Servicing | Orchestrator + `LoanService` | Merchant question | answer | `turns` |
| ⑩ Learn | Eval scripts | On demand / after deploy | metrics | `eval_runs` |

---

## 2. Stage ①–⑤: proactive pipeline (swimlane)

```mermaid
sequenceDiagram
    autonumber
    participant SCH as Scheduler
    participant FC as ForecastService
    participant GD as GapDetector/Classifier
    participant JEV as Jev
    participant SU as Suitability+Sizer
    participant CL as ConsentLedger
    participant AL as AlertService
    participant DEV as Device (WS)

    SCH->>FC: run(merchant_ids with opt-in)
    loop each merchant
        FC->>FC: fit Holt-Winters/SARIMAX + festival regressors
        FC-->>GD: Forecast(30d, interval)
        GD->>GD: net = Σinflow − Σoutflow (14d), check rebound and slope
        GD->>JEV: Choice{SEASONAL,STRUCTURAL,NONE} on feature summary
        JEV-->>GD: choice + probs
        alt rules == Jev == SEASONAL
            GD-->>SU: GapAssessment(SEASONAL, amount)
            SU->>SU: eligibility + cap (≤18% post-gap inflow)
            SU->>CL: append SUITABILITY(pass, reasons)
            SU-->>AL: NeedSizing(amount, max_daily)
            AL->>CL: append ALERT_QUEUED
        else STRUCTURAL or disagreement
            GD->>GD: create lender risk flag
        end
    end
    Note over AL,DEV: Alert delivered when the device connects inside 08:00–19:00
    DEV->>AL: WS connect
    AL-->>DEV: event alert.new (chime + card, no amounts on speaker)
    AL->>CL: append ALERT_DELIVERED
```

---

## 3. Stage ⑥–⑦: conversation to consent

```mermaid
sequenceDiagram
    autonumber
    actor M as Merchant
    participant FE as Frontend
    participant OR as Orchestrator
    participant JEV as Jev
    participant T as Tools
    participant LLM as OpenAI LLM
    participant CL as ConsentLedger

    M->>FE: 👆 "Offers dekhein"
    FE->>OR: ui.action(show_offers)
    OR->>T: get_lender_offers(need)
    T-->>OR: 3 offers (ranked by total cost)
    OR->>CL: OFFERS_SHOWN(offer_ids, ranking_rule)
    OR-->>FE: offers.show + 🔊 neutral line (no lender named)
    M->>FE: 👆 select Lender B
    FE->>OR: ui.action(select_offer, B)
    OR->>T: render_kfs(B, lang=hi) + validate
    T-->>OR: KFS segments (all numbers validated)
    OR->>CL: KFS_PLAYED(offer B, template v)
    OR-->>FE: kfs.play (segments + audio)
    M->>FE: 🎙️ "Total kitna dena hoga?"
    FE->>OR: audio
    OR->>JEV: intent Choice → KFS_QUESTION (0.95)
    OR->>T: kfs_field(B, total_cost)
    OR->>LLM: compose(reply from tool data)
    OR->>JEV: policy Noul×4 ✓
    OR-->>FE: 🔊 "Kul ₹27,000 dena hoga" + digits
    M->>FE: 👆 "Samajh gaya"
    OR->>CL: KFS_ACK
    OR-->>FE: confirm.show(₹25,000 · ₹270/day · 100 days)
    M->>FE: 🎙️ "Haan, le lo" + 👆 Confirm
    OR->>JEV: Noul "clearly agrees to ₹25,000 from Lender B?" → 0.97
    OR->>CL: CONFIRM_INTENT
    OR-->>FE: otp.request
    M->>FE: OTP
    OR->>CL: OTP_VERIFIED → ACCEPT (hash-chained)
    OR-->>FE: success + cooling-off text
```

---

## 4. Stage ⑧–⑨: after acceptance and servicing

```mermaid
flowchart TD
    A["ACCEPT recorded"] --> B["LenderAdapter.book(offer) (mock)<br/>→ loan_id, disbursal to merchant bank (mock)"]
    B --> C["NotificationService: SMS with KFS PDF link + transcript (mock)"]
    B --> D["Cooling-off timer = lender.cooling_off_days"]
    B --> E["PiHandoff: create reminder/collections record (mock)"]
    D -->|"cancel inside window"| F["CANCEL → lender.cancel (mock) → ledger"]
    B --> G["Daily: settlement deduction → repayment to lender account (mock)<br/>loan_deductions row"]
    G --> H["Servicing Q&A via voice:<br/>status · why deducted · balance"]
    H -->|"prepay / hardship / dispute"| I["Human handoff (ticket)"]
```

---

## 5. Conversation lifecycle (states)

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> DISCLOSED: first turn → AI disclosure
    DISCLOSED --> INSIGHTS: SALES_* intent
    DISCLOSED --> GAP_EXPLAINED: ASK_WHY_GAP / alert opened
    DISCLOSED --> SERVICING: LOAN_* intent
    INSIGHTS --> DISCLOSED
    GAP_EXPLAINED --> OFFERS_SHOWN: SHOW_OFFERS
    OFFERS_SHOWN --> KFS_READING: select_offer
    KFS_READING --> KFS_QA: question
    KFS_QA --> KFS_READING: resume
    KFS_READING --> CONFIRMING: kfs_ack
    KFS_QA --> CONFIRMING: kfs_ack
    CONFIRMING --> OFFERS_SHOWN: reject / change
    CONFIRMING --> AWAITING_OTP: agree (Jev ≥ 0.9) + tap
    AWAITING_OTP --> ACCEPTED: otp ok
    AWAITING_OTP --> HANDOFF: 3 failures
    ACCEPTED --> COOLING_OFF
    COOLING_OFF --> CANCELLED: cancel
    SERVICING --> DISCLOSED
    DISCLOSED --> HANDOFF: HUMAN / frustration
    OFFERS_SHOWN --> HANDOFF: HUMAN
    KFS_QA --> HANDOFF: HUMAN
    HANDOFF --> [*]
    ACCEPTED --> [*]
    CANCELLED --> [*]
```

---

## 6. Build workflow (team)

```mermaid
flowchart LR
    subgraph Day["Hackathon day (≈12 h), see PRODUCT.md §13"]
      B1["B1 data seed"] --> B2["B2 forecast + gap + Jev cross-check"]
      B2 --> B3["B3 suitability · lenders · KFS"]
      B3 --> B4["B4 orchestrator · tools · guards · ledger"]
      B4 --> B6["B6 voice loop (OpenAI ASR/TTS)"]
      B5["B5 frontend screens (parallel from h3)"] --> B6
      B6 --> B7["B7 evals + backtest"]
      B7 --> B8["B8 polish + rehearse"]
    end
```

**Git flow:** `main` is always deployable; short feature branches `feat/<module>`; merge after `pytest` and `npm run build` pass.

---

## 7. Deploy workflow

```mermaid
sequenceDiagram
    autonumber
    participant Dev
    participant GH as GitHub
    participant AMP as Amplify
    participant GA as GitHub Actions
    participant EC2

    Dev->>GH: push main
    par Frontend
        GH->>AMP: webhook
        AMP->>AMP: npm ci && npm run build (frontend/)
        AMP-->>Dev: https://main.<id>.amplifyapp.com
    and Backend
        GH->>GA: workflow
        GA->>GA: pytest
        GA->>EC2: ssh: git pull, docker compose up -d --build api
        EC2->>EC2: alembic upgrade head
        GA->>EC2: curl /healthz
    end
```

**One-time EC2 bootstrap:**
1. Launch Ubuntu 24.04 `t3.medium` in ap-south-1, attach an Elastic IP, and open security group ports 22 (my IP), 80 and 443.
2. Install Docker and the compose plugin; clone the repo to `/opt/saathi`.
3. Copy `.env` to `/opt/saathi/.env` (`chmod 600`).
4. Run `docker compose up -d postgres api nginx`, then `docker compose exec api alembic upgrade head && python -m saathi.data.seed`.
5. Run `certbot --nginx -d api.<domain>` (or `<eip>.sslip.io`).
6. Set `CORS_ORIGINS` to the Amplify URL; set Amplify env `VITE_API_BASE` and `VITE_WS_BASE`; redeploy the frontend.
7. Add a cron job for `deploy/backup.sh` (`pg_dump` → S3).

---

## 8. Demo-day runbook

| When | Do |
|---|---|
| T−60 min | `/readyz` green (DB, OpenAI, Jev); run `evals` → numbers on S10; pin `JEV_MODEL=jev-1.16.0` |
| T−30 min | `POST /admin/reset` → seed; test the mic on the venue laptop (Chrome, HTTPS) |
| T−10 min | Open the device view + AI panel + ledger; shop-noise track loaded; backup video ready |
| Demo | Follow PRODUCT.md §14 script; F1 → F4 → F5 → evals |
| If ASR fails | Switch to typed input (always visible) |
| If OpenAI fails | Degraded mode auto-switches to templates + browser TTS (banner shown) |
| If network dies | Play the backup video; walk through the S10 eval screenshots |
