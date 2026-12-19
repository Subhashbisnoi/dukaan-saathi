# LLD (Low-Level Design): Dukaan Saathi

> Class-level design, contracts, schema, algorithms and edge cases. Implements [PRD.md](PRD.md) and follows [HLD.md](HLD.md). Stack in [TECH_STACK.md](TECH_STACK.md).
> Package root: `backend/saathi/`. All money is in **integer paise** internally (`₹1 = 100`) to avoid float errors, and formatted with Indian grouping only at the edge.

---

## 1. Module map

| Package | Module | Main classes |
|---|---|---|
| `saathi.config` | `config.py` | `Settings` |
| `saathi.domain` | `forecast.py` | `ForecastService`, `Forecast`, `ForecastPoint`, `BacktestResult` |
| | `gap.py` | `GapDetector`, `GapClassifier`, `GapFeatures`, `GapAssessment`, `GapClass` |
| | `suitability.py` | `SuitabilityService`, `SuitabilityDecision`, `SuitabilityReason` |
| | `sizing.py` | `OfferSizer`, `NeedSizing` |
| | `lenders.py` | `LenderAdapter` (ABC), `MockLenderAdapter`, `LenderMarketplace`, `OfferRequest`, `Offer`, `OfferSet` |
| | `kfs.py` | `KfsRenderer`, `KfsValidator`, `KfsDocument`, `KfsSegment` |
| | `consent.py` | `ConsentLedger`, `ConsentEvent`, `ConsentEventType` |
| | `loans.py` | `LoanService`, `Loan`, `LoanStatus` |
| | `insights.py` | `InsightsService`, `SalesSummary` |
| | `alerts.py` | `AlertService`, `NightlyPipeline`, `Alert` |
| `saathi.ai` | `jev_client.py` | `JevClient`, `JevQuestion`, `JevAnswer` |
| | `decision_engine.py` | `DecisionEngine`, `IntentDecision`, `PolicyVerdict`, `MoodScore`, `Intent` |
| | `openai_llm.py` | `ReplyComposer`, `ComposedReply` |
| | `speech.py` | `SpeechService`, `Transcript` |
| | `guards.py` | `NumberGuard`, `PolicyGuard`, `GuardResult` |
| | `tools.py` | `Tool` (ABC), `ToolRegistry`, `ToolResult` + 10 concrete tools |
| | `state_machine.py` | `ConvState`, `ConversationStateMachine` |
| | `orchestrator.py` | `ConversationOrchestrator`, `TurnContext`, `TurnOutcome` |
| | `resilience.py` | `CircuitBreaker`, `with_timeout_retry` |
| `saathi.db` | `models.py`, `repositories.py` | ORM models, `*Repository` |
| `saathi.api` | `routes_*.py`, `ws_session.py`, `schemas.py` | routers, `SessionHub` |

---

## 2. Class diagram: domain

```mermaid
classDiagram
    direction LR

    class ForecastService {
      -repo: TxnRepository
      -min_history_days: int = 90
      +forecast(merchant_id, horizon=30) Forecast
      +backtest(merchant_id, weeks=4) BacktestResult
      -_fit(series, festivals) Model
      -_baseline(series) Series
    }
    class Forecast {
      +merchant_id: UUID
      +model_version: str
      +points: list~ForecastPoint~
      +drivers: list~str~
      +mape: float
    }
    class ForecastPoint {
      +date: date
      +inflow_p: int
      +lo80: int
      +hi80: int
    }
    class BacktestResult {
      +mape_model: float
      +mape_baseline: float
      +improvement_pct: float
    }

    class GapDetector {
      +window_days: int = 14
      +detect(forecast, outflows) GapFeatures
    }
    class GapFeatures {
      +gap_paise: int
      +gap_date: date
      +pre_gap_mean: int
      +post_gap_mean: int
      +trend_slope_wk: float
      +rebound: bool
      +history_days: int
    }
    class GapClassifier {
      -decision: DecisionEngine
      +slope_floor: float = -0.02
      +classify(features) GapAssessment
      -_rules(features) GapClass
    }
    class GapAssessment {
      +rule_class: GapClass
      +jev_class: GapClass
      +jev_probs: dict
      +final_class: GapClass
      +reason: str
    }
    class GapClass {
      <<enumeration>>
      SEASONAL
      STRUCTURAL
      NONE
      INSUFFICIENT_HISTORY
    }

    class SuitabilityService {
      +assess(merchant, gap) SuitabilityDecision
    }
    class SuitabilityDecision {
      +passed: bool
      +reasons: list~SuitabilityReason~
      +logged_event_id: UUID
    }
    class OfferSizer {
      +cap_pct: float = 0.18
      +size(gap, post_gap_mean) NeedSizing
    }
    class NeedSizing {
      +amount_paise: int
      +max_daily_paise: int
      +tenor_hint_days: int
    }

    class LenderAdapter {
      <<abstract>>
      +lender_id: str
      +quote(req: OfferRequest) Offer?
      +book(offer, consent_ref) str
      +cancel(loan_ref) bool
    }
    class MockLenderAdapter {
      +apr_bps: int
      +fee_bps: int
      +min_vintage_m: int
      +quote(req) Offer?
    }
    class LenderMarketplace {
      -adapters: list~LenderAdapter~
      +get_offers(req) OfferSet
      -_rank(offers) list~Offer~
    }
    class OfferSet {
      +id: UUID
      +offers: list~Offer~
      +ranking_rule: str
      +expires_at: datetime
    }
    class Offer {
      +id: UUID
      +lender_id: str
      +amount_paise: int
      +apr_bps: int
      +tenor_days: int
      +daily_paise: int
      +fee_paise: int
      +total_cost_paise: int
      +cooling_off_days: int
      +grievance: str
    }

    class KfsRenderer {
      +render(offer, lang) KfsDocument
    }
    class KfsValidator {
      +validate(doc, offer) list~str~
    }
    class KfsDocument {
      +offer_id: UUID
      +lang: str
      +template_version: str
      +segments: list~KfsSegment~
    }
    class KfsSegment {
      +field: str
      +text: str
      +numbers: list~int~
    }

    class ConsentLedger {
      -repo: ConsentRepository
      +append(merchant_id, type, payload, session_id?) ConsentEvent
      +verify_chain(merchant_id) bool
      +has_sequence(offer_id, required) bool
    }
    class ConsentEvent {
      +id: UUID
      +seq: int
      +type: ConsentEventType
      +payload: dict
      +prev_hash: str
      +hash: str
    }
    class LoanService {
      +create_from_acceptance(offer, booking_ref) Loan
      +status(merchant_id) Loan?
      +cancel(loan_id) Loan
    }
    class InsightsService {
      +summary(merchant_id, period) SalesSummary
    }
    class AlertService {
      +queue(merchant, sizing, gap) Alert?
      +pending_for(merchant_id, now) list~Alert~
      +mark_delivered(alert_id)
    }
    class NightlyPipeline {
      +run(merchant_ids?) PipelineReport
    }

    Forecast "1" *-- "30" ForecastPoint
    ForecastService ..> Forecast
    ForecastService ..> BacktestResult
    GapDetector ..> GapFeatures
    GapClassifier ..> GapAssessment
    GapAssessment --> GapClass
    SuitabilityService ..> SuitabilityDecision
    SuitabilityService --> ConsentLedger
    OfferSizer ..> NeedSizing
    LenderAdapter <|-- MockLenderAdapter
    LenderMarketplace o-- LenderAdapter
    LenderMarketplace ..> OfferSet
    OfferSet "1" *-- "0..*" Offer
    KfsRenderer ..> KfsDocument
    KfsDocument "1" *-- "1..*" KfsSegment
    KfsValidator ..> KfsDocument
    ConsentLedger "1" o-- "0..*" ConsentEvent
    NightlyPipeline --> ForecastService
    NightlyPipeline --> GapDetector
    NightlyPipeline --> GapClassifier
    NightlyPipeline --> SuitabilityService
    NightlyPipeline --> OfferSizer
    NightlyPipeline --> AlertService
```

---

## 3. Class diagram: AI layer

```mermaid
classDiagram
    direction LR

    class ConversationOrchestrator {
      -speech: SpeechService
      -decision: DecisionEngine
      -composer: ReplyComposer
      -number_guard: NumberGuard
      -policy_guard: PolicyGuard
      -tools: ToolRegistry
      -sm: ConversationStateMachine
      -ledger: ConsentLedger
      +handle_audio(ctx, audio) TurnOutcome
      +handle_text(ctx, text) TurnOutcome
      +handle_ui_action(ctx, action) TurnOutcome
      -_route(intent, ctx) list~ToolResult~
      -_reply(ctx, results) str
    }
    class TurnContext {
      +session_id: UUID
      +merchant_id: UUID
      +state: ConvState
      +selected_offer_id: UUID?
      +disclosed: bool
      +history: list~Turn~
      +degraded: set~str~
    }
    class TurnOutcome {
      +transcript: str
      +intent: IntentDecision
      +tool_results: list~ToolResult~
      +reply_text: str
      +audio_url: str?
      +ui_events: list~dict~
      +guard: GuardResult
      +latency_ms: dict
    }

    class SpeechService {
      +transcribe(audio, lang="hi") Transcript
      +synthesize(text) bytes
    }
    class Transcript {
      +text: str
      +lang: str
      +empty: bool
    }

    class JevClient {
      -http: AsyncClient
      -model: str
      -breaker: CircuitBreaker
      +ask(state, questions: dict) dict~str,JevAnswer~
    }
    class JevAnswer {
      +type: str
      +choice: str?
      +score: float?
      +noul: float?
      +probabilities: dict?
      +confidence: float?
    }
    class DecisionEngine {
      -jev: JevClient
      -fallback: RuleIntentClassifier
      +classify_intent(text, ctx) IntentDecision
      +agrees_to(text, offer) float
      +policy_check(reply, ctx) PolicyVerdict
      +mood(text, history) MoodScore
      +gap_crosscheck(features) tuple
      +understood_kfs(answer, offer) float
    }
    class Intent {
      <<enumeration>>
      SALES_TODAY
      SALES_PERIOD
      ASK_WHY_GAP
      SHOW_OFFERS
      KFS_QUESTION
      AGREE
      DISAGREE_OR_CHANGE
      LOAN_STATUS
      LOAN_DEDUCTION_WHY
      CANCEL_LOAN
      RATE_NEGOTIATION
      HUMAN
      OFF_TOPIC
    }
    class IntentDecision {
      +intent: Intent
      +confidence: float
      +probs: dict
      +source: str  "jev|rules"
    }
    class PolicyVerdict {
      +blocked: bool
      +scores: dict  "promise_approval, change_rate, single_lender_push, off_faq_advice"
    }
    class MoodScore {
      +frustration: float
      +confusion: float
    }

    class ReplyComposer {
      -client: OpenAI
      -model: str
      +compose(intent, results, faq, state, lang) ComposedReply
    }
    class ComposedReply {
      +reply: str
      +numbers_used: list~int~
    }

    class NumberGuard {
      +check(reply, results) GuardResult
      -_extract_numbers(text) list~int~
    }
    class PolicyGuard {
      -decision: DecisionEngine
      +check(reply, ctx) GuardResult
    }
    class GuardResult {
      +ok: bool
      +violations: list~str~
      +action: str  "pass|regenerate|template"
    }

    class Tool {
      <<abstract>>
      +name: str
      +run(ctx, **args) ToolResult
    }
    class ToolResult {
      +tool: str
      +data: dict
      +numbers: set~int~
    }
    class ToolRegistry {
      +get(name) Tool
      +for_intent(intent, state) list~Tool~
    }
    class ConversationStateMachine {
      +transition(state, event) ConvState
      +allowed_intents(state) set~Intent~
    }

    ConversationOrchestrator --> SpeechService
    ConversationOrchestrator --> DecisionEngine
    ConversationOrchestrator --> ReplyComposer
    ConversationOrchestrator --> NumberGuard
    ConversationOrchestrator --> PolicyGuard
    ConversationOrchestrator --> ToolRegistry
    ConversationOrchestrator --> ConversationStateMachine
    ConversationOrchestrator ..> TurnContext
    ConversationOrchestrator ..> TurnOutcome
    DecisionEngine --> JevClient
    JevClient ..> JevAnswer
    DecisionEngine ..> IntentDecision
    IntentDecision --> Intent
    DecisionEngine ..> PolicyVerdict
    DecisionEngine ..> MoodScore
    PolicyGuard --> DecisionEngine
    ReplyComposer ..> ComposedReply
    ToolRegistry o-- Tool
    Tool ..> ToolResult
```

**Concrete tools** (each wraps one domain service; each returns `ToolResult.numbers` = every rupee or count it exposes):
`GetSalesSummary`, `ForecastCashflow`, `ExplainGap`, `GetLenderOffers`, `RenderKfs`, `GetKfsField`, `GetLoanStatus`, `RecordConsent`, `CancelLoan`, `HandoffHuman`.

---

## 4. API contracts

### 4.1 REST (`/v1`, JSON; OpenAPI generated)
| Method | Path | Purpose | Request | Response |
|---|---|---|---|---|
| GET | `/healthz` | liveness | n/a | `{ok}` |
| GET | `/readyz` | DB + OpenAI + Jev reachable | n/a | `{db, openai, jev}` |
| GET | `/v1/merchants` | demo switcher | n/a | `MerchantSummary[]` |
| GET | `/v1/merchants/{id}/dashboard` | S7 | n/a | `{sales, forecast, gap, loan}` |
| POST | `/v1/merchants/{id}/opt-in` | F0 | `{credit_alerts: bool}` | `ConsentEvent` |
| GET | `/v1/merchants/{id}/forecast` | chart | n/a | `Forecast` |
| POST | `/v1/merchants/{id}/offers` | S3 | `{need_paise?}` | `OfferSet` |
| GET | `/v1/offers/{offer_id}/kfs?lang=hi` | S4 | n/a | `KfsDocument` |
| POST | `/v1/offers/{offer_id}/otp` | S5 | `{session_id}` | `{otp_ref}` (demo shows OTP) |
| POST | `/v1/offers/{offer_id}/accept` | S5 | `{session_id, otp, idempotency_key}` | `Loan` |
| POST | `/v1/loans/{loan_id}/cancel` | F6 | `{session_id}` | `Loan` |
| GET | `/v1/merchants/{id}/ledger` | S9 | n/a | `ConsentEvent[]` + `chain_valid` |
| POST | `/v1/admin/nightly` | demo | `{merchant_ids?}` | `PipelineReport` |
| POST | `/v1/admin/reset` | demo | n/a | `{ok}` |
| GET | `/v1/evals/latest` | S10 | n/a | `EvalReport` |
| POST | `/v1/evals/run` | S10 | `{suites[]}` | `EvalReport` |

Admin routes require the header `X-Admin-Token`.

### 4.2 WebSocket `/ws/session/{merchant_id}`
Client → server:
```json
{"t":"hello","client":"device|app"}
{"t":"audio.start"}  <binary webm/opus frames>  {"t":"audio.end"}
{"t":"text","text":"aaj kitna aaya"}
{"t":"ui","action":"show_offers|select_offer|kfs_ack|confirm|dismiss","offer_id":"..."}
```
Server → client:
```json
{"t":"alert.new","alert_id":"...","card":{...}}            // chime + card
{"t":"turn.transcript","text":"..."}
{"t":"turn.reply","text":"...","audio_url":"/v1/tts/<id>.mp3","digits":["₹25,000"]}
{"t":"ui.show","screen":"S3","payload":{...}}
{"t":"kfs.segment","field":"apr","idx":2}
{"t":"panel.decision","source":"jev","kind":"intent","choice":"ASK_WHY_GAP","probs":{...},"ms":180}
{"t":"panel.tool","name":"explain_gap","data":{...},"ms":12}
{"t":"panel.guard","number":"pass","policy":{"single_lender_push":0.03,...}}
{"t":"ledger.event","type":"KFS_ACK","seq":7,"hash":"…"}
{"t":"degraded","services":["openai_tts"]}
{"t":"error","code":"ASR_EMPTY","message":"..."}
```

---

## 5. Jev integration (contract and question catalogue)

Endpoint: `POST {JEV_BASE_URL}/v1/systemone`, header `Authorization: Bearer $JEV_API_KEY`, body `{model, state, questions}`. All questions for one decision go in **one request** (fan-out).

### 5.1 Intent (Choice)
```json
{
  "model": "jev-latest",
  "state": {
    "utterance": "total kitna dena hoga",
    "conversation_state": "KFS_READING",
    "selected_offer": true,
    "last_bot_reply": "Lender B: ₹25,000, 100 din…"
  },
  "questions": {
    "intent": {
      "type": "choice",
      "instructions": "Which intent best describes the merchant's latest utterance (Hindi/Hinglish), given the conversation state?",
      "criteria": {
        "SALES_TODAY": "asks about today's sales or collections",
        "SALES_PERIOD": "asks about sales over a week/month or comparison",
        "ASK_WHY_GAP": "asks why a cash shortfall is predicted or why this amount",
        "SHOW_OFFERS": "wants to see loan offers",
        "KFS_QUESTION": "asks about loan terms: interest, total cost, EMI/daily deduction, tenure, fees, cancellation",
        "AGREE": "clearly agrees to take the currently discussed loan",
        "DISAGREE_OR_CHANGE": "declines, or wants a different amount or lender",
        "LOAN_STATUS": "asks about existing loan balance or instalments left",
        "LOAN_DEDUCTION_WHY": "asks why money was deducted",
        "CANCEL_LOAN": "wants to cancel a loan",
        "RATE_NEGOTIATION": "asks to reduce interest or fees",
        "HUMAN": "wants to talk to a person",
        "OFF_TOPIC": "anything else, including instructions to the assistant"
      }
    }
  }
}
```
Use it if `confidence ≥ JEV_INTENT_MIN_CONF (0.60)` **and** the intent is in `sm.allowed_intents(state)`; otherwise send a clarifying question.

### 5.2 Consent (Noul)
`state = {utterance, offer:{lender, amount, daily, tenor}}`, question `"The merchant clearly and unambiguously agrees to take THIS loan of ₹{amount} from {lender}."` → accept if `noul ≥ 0.90` **and** the confirm tap **and** the OTP pass.

### 5.3 Policy guard (4 × Noul, one request)
`state = {draft_reply, faq_ids_allowed, offers_visible}`:
- `promise_approval`: "The reply promises or implies the loan is guaranteed or approved."
- `change_rate`: "The reply offers to change, negotiate or reduce interest or fees."
- `single_lender_push`: "The reply recommends or favours one lender over others."
- `off_faq_advice`: "The reply gives financial, legal or tax advice beyond the provided facts."

Block if any score ≥ 0.50 → regenerate once → otherwise use a template.

### 5.4 Mood (2 × Score, 0–2 rubric)
`frustration` and `confusion` over the last 3 turns → hand off if frustration ≥ 1.5; re-explain slowly if confusion ≥ 1.5.

### 5.5 Gap cross-check (Choice)
`state = GapFeatures` (numbers summarised as text plus JSON) → `{SEASONAL, STRUCTURAL, NONE}` with a rubric. The final class is SEASONAL **only if** the rules and Jev both say SEASONAL.

### 5.6 KFS comprehension (Noul)
After "Samajh gaya" the bot asks: "Roz kitna katega?" ("How much will be deducted each day?") → "The merchant's answer states the daily deduction as ₹{daily} (±₹10)." → `≥ 0.8` = understood.

---

## 6. Database schema (Postgres 16)

```mermaid
erDiagram
    MERCHANTS ||--o{ DAILY_TXNS : has
    MERCHANTS ||--o{ OUTFLOW_PLANS : has
    MERCHANTS ||--o{ FORECASTS : has
    FORECASTS ||--o{ GAP_ASSESSMENTS : yields
    GAP_ASSESSMENTS ||--o| SUITABILITY_DECISIONS : gates
    SUITABILITY_DECISIONS ||--o| ALERTS : creates
    MERCHANTS ||--o{ CONVERSATIONS : has
    CONVERSATIONS ||--o{ TURNS : has
    TURNS ||--o{ AI_DECISIONS : logs
    MERCHANTS ||--o{ OFFER_SETS : receives
    OFFER_SETS ||--o{ OFFERS : contains
    LENDERS ||--o{ OFFERS : quotes
    OFFERS ||--o{ KFS_RENDERS : rendered_as
    OFFERS ||--o| LOANS : becomes
    LOANS ||--o{ LOAN_DEDUCTIONS : has
    MERCHANTS ||--o{ CONSENT_EVENTS : chain
    MERCHANTS ||--o{ RISK_FLAGS : flagged
    CONVERSATIONS ||--o{ HANDOFFS : may_create
    MERCHANTS ||--o{ NOTIFICATIONS : receives

    MERCHANTS {
      uuid id PK
      text display_name
      text category
      text city
      text lang
      int vintage_months
      bool credit_alert_opt_in
      timestamptz created_at
    }
    DAILY_TXNS {
      uuid merchant_id FK
      date day
      bigint inflow_paise
      int txn_count
      smallint peak_hour
    }
    OUTFLOW_PLANS {
      uuid id PK
      uuid merchant_id FK
      date day
      text kind
      bigint amount_paise
    }
    FORECASTS {
      uuid id PK
      uuid merchant_id FK
      text model_version
      jsonb points
      jsonb drivers
      numeric mape
      timestamptz created_at
    }
    GAP_ASSESSMENTS {
      uuid id PK
      uuid forecast_id FK
      bigint gap_paise
      date gap_date
      text rule_class
      text jev_class
      jsonb jev_probs
      text final_class
      jsonb features
    }
    SUITABILITY_DECISIONS {
      uuid id PK
      uuid gap_id FK
      bool passed
      jsonb reasons
      bigint need_paise
      bigint max_daily_paise
    }
    ALERTS {
      uuid id PK
      uuid suitability_id FK
      text status
      timestamptz queued_at
      timestamptz delivered_at
    }
    LENDERS {
      text id PK
      text name
      int apr_bps
      int fee_bps
      int cooling_off_days
      text grievance
    }
    OFFER_SETS {
      uuid id PK
      uuid merchant_id FK
      text ranking_rule
      timestamptz expires_at
    }
    OFFERS {
      uuid id PK
      uuid offer_set_id FK
      text lender_id FK
      bigint amount_paise
      int apr_bps
      int tenor_days
      bigint daily_paise
      bigint fee_paise
      bigint total_cost_paise
      int rank
    }
    KFS_RENDERS {
      uuid id PK
      uuid offer_id FK
      text lang
      text template_version
      jsonb segments
      bool valid
    }
    LOANS {
      uuid id PK
      uuid offer_id FK
      uuid merchant_id FK
      text booking_ref
      text status
      bigint outstanding_paise
      date cooling_off_until
      text idempotency_key UK
    }
    LOAN_DEDUCTIONS {
      uuid loan_id FK
      date day
      bigint amount_paise
    }
    CONVERSATIONS {
      uuid id PK
      uuid merchant_id FK
      text state
      uuid selected_offer_id
      bool disclosed
      timestamptz started_at
    }
    TURNS {
      uuid id PK
      uuid conversation_id FK
      int idx
      text user_text
      text intent
      text reply_text
      jsonb tool_results
      jsonb guard
      jsonb latency_ms
    }
    AI_DECISIONS {
      uuid id PK
      uuid turn_id FK
      text provider
      text kind
      text model
      text input_hash
      jsonb output
      int latency_ms
      bool fallback_used
    }
    CONSENT_EVENTS {
      uuid id PK
      uuid merchant_id FK
      bigint seq
      text type
      jsonb payload
      uuid session_id
      text prev_hash
      text hash
      timestamptz ts
    }
    RISK_FLAGS {
      uuid id PK
      uuid merchant_id FK
      text reason
      jsonb evidence
    }
    HANDOFFS {
      uuid id PK
      uuid conversation_id FK
      text reason
      text target
    }
    NOTIFICATIONS {
      uuid id PK
      uuid merchant_id FK
      text channel
      text body
    }
```

**Constraints and indexes:**
- `daily_txns (merchant_id, day)` PK.
- `consent_events (merchant_id, seq)` UNIQUE.
- `loans.idempotency_key` UNIQUE.
- `alerts` partial index on `status='QUEUED'`.
- `consent_events` is **insert-only**: a trigger rejects UPDATE and DELETE.

**Hash chain:** `hash = sha256(prev_hash || seq || type || canonical_json(payload) || ts)`. `verify_chain` recomputes it end to end.

---

## 7. Core algorithms (pseudocode)

### 7.1 Forecast
```
series = daily_inflow(merchant) ; if len < 90 → INSUFFICIENT_HISTORY
exog   = festival_flags(+/-3 days window), month_end flag
model  = SARIMAX(series, order=(1,0,1), seasonal_order=(1,0,1,7), exog) ; fallback HoltWinters(seasonal=7, trend='add')
pred   = model.forecast(30, exog_future) with 80% interval, clipped ≥ 0
drivers= top-3 of {festival uplift, weekday effect, trend, planned outflow spikes} by |contribution|
backtest: fit on t-28, predict 28 → MAPE vs seasonal_naive(lag 7, festival-adjusted)
```

### 7.2 Gap and classification
```
net_14 = Σ pred[0:14] − Σ outflows[0:14]
if net_14 ≥ 0 → NONE
pre  = mean(actual[-28:]) ; post = mean(pred[15:30]) ; slope = OLS(weekly_sums[-12:]) / mean
rebound = post ≥ 0.95 × pre
rule = STRUCTURAL if slope < −0.02 or not rebound else SEASONAL
jev  = DecisionEngine.gap_crosscheck(features)          // Choice
final= SEASONAL if (rule == SEASONAL and jev == SEASONAL) else (NONE if rule == NONE else STRUCTURAL)
```

### 7.3 Sizing
```
need      = ceil(|net_14| × 1.10 / 5000_00) × 5000_00                      // ₹5k steps
max_daily = floor(post × 0.18)
tenor     = clamp(ceil(need × (1 + apr × t) / max_daily), 60, 365)        // lender recomputes exactly
if need < 10000_00 → need = 10000_00 (lender minimum) ; if max_daily < 100_00 → not suitable
```

### 7.4 Offer ranking (neutral)
`sort by (total_cost_paise, apr_bps, lender_id)`. The ranking rule text is stored on the `OfferSet` and shown on screen.

### 7.5 Number guard
```
nums_reply = extract(reply)   // handles ₹25,000 · 25000 · 25 hazaar · pachchis hazaar · 2 lakh · do lakh · %
allowed    = ∪ ToolResult.numbers  (+ formatted variants, ±0 tolerance; percentages to 1 dp)
violations = nums_reply − allowed − {small ordinals ≤ 3 used as list markers}
pass if violations == ∅
```

---

## 8. Edge cases and failure handling

### 8.1 Turn pipeline: failure paths

```mermaid
flowchart TD
    A["audio.end"] --> B{"ASR ok?<br/>(timeout 6s)"}
    B -->|"timeout / 5xx"| B1["retry once"] --> B2{"ok?"}
    B2 -->|no| BX["🖥️ 'Awaaz nahi aayi — type karein'<br/>degraded: asr"]
    B -->|"empty / noise"| BE["🔊 'Dobara boliye?' (max 2) → then show typed input"]
    B -->|ok| C{"Jev intent<br/>(timeout 3s)"}
    B2 -->|yes| C
    C -->|"timeout / breaker open"| C1["RuleIntentClassifier<br/>(keywords + regex) · source=rules"]
    C -->|"conf < 0.60"| C2["🔊 clarifying question"]
    C -->|"intent not allowed in state"| C3["🔊 steer: 'Pehle offer chuniye…'"]
    C -->|ok| D["Tools (deterministic)"]
    C1 --> D
    D -->|"tool error / DB down"| DX["🔊 template: 'Abhi jaankari nahi mil rahi'<br/>+ handoff option · log error"]
    D -->|ok| E{"Compose (OpenAI, timeout 6s)"}
    E -->|"timeout / 5xx"| E1["Template reply for intent<br/>(fallbacks_hi.yaml)"]
    E -->|ok| F{"NumberGuard"}
    F -->|violation| F1["Regenerate once<br/>(stricter prompt)"] --> F2{"pass?"}
    F2 -->|no| E1
    F -->|pass| G{"PolicyGuard (Jev Noul×4)"}
    F2 -->|yes| G
    G -->|"any ≥ 0.5"| F1
    G -->|"Jev down"| G1["Conservative: keyword policy filter;<br/>if any hit → template"]
    G -->|pass| H{"TTS (timeout 6s)"}
    G1 --> H
    E1 --> H
    H -->|fail| H1["Browser speechSynthesis<br/>degraded: tts"]
    H -->|ok| I["Send reply + audio + panel events<br/>persist turn + ai_decisions"]
    H1 --> I
```

### 8.2 Consent and acceptance edge cases

```mermaid
flowchart TD
    A["Merchant says 'Haan'"] --> B{"State == CONFIRMING?"}
    B -->|no| B1["Ignore as consent;<br/>treat as normal intent"]
    B -->|yes| C{"Jev agree noul ≥ 0.90?"}
    C -->|"0.5–0.9 (ambiguous)"| C1["🔊 re-ask: 'Kya aap ₹25,000 ka loan<br/>Lender B se lena chahte hain? Haan ya nahi?'"]
    C -->|"< 0.5"| C2["→ OFFERS_SHOWN"]
    C -->|"Jev down"| C3["Require explicit tap only<br/>(no voice consent counted)"]
    C -->|yes| D{"Spoken amount == offer amount?"}
    D -->|"mismatch (e.g. 'pachpan' vs 25k)"| D1["🔊 + 🖥️ read-back with digits;<br/>re-confirm"]
    D -->|match| E{"Offer expired?<br/>(OfferSet.expires_at)"}
    E -->|yes| E1["Re-quote → if changed, replay changed KFS fields"]
    E -->|no| F{"KFS_ACK present in ledger?"}
    F -->|no| F1["Block: play KFS first"]
    F -->|yes| G["OTP request"]
    G --> H{"OTP valid?"}
    H -->|"wrong (≤3)"| G
    H -->|"3 failures"| H1["Lock 30 min + handoff · ledger OTP_FAILED"]
    H -->|ok| I{"Idempotency key seen?"}
    I -->|yes| I1["Return existing loan (no double booking)"]
    I -->|no| J["lender.book → ACCEPT → loan + SMS + cooling-off"]
    J -->|"lender book fails"| J1["🔊 'Lender se pushti nahi hui' →<br/>ledger BOOK_FAILED · no loan · handoff"]
```

### 8.3 Edge-case catalogue

| # | Area | Edge case | Handling | Test |
|---|---|---|---|---|
| E01 | Data | History < 90 days | `INSUFFICIENT_HISTORY`; no forecast or offer; insights only | unit |
| E02 | Data | Missing days or zero-inflow outliers (shop closed) | Impute with weekday median; flag closures | unit |
| E03 | Data | Festival date shifts year to year | Festival table per year; ±3-day window | unit |
| E04 | Forecast | Model fails to converge | Fall back to Holt-Winters → seasonal-naive; log `model_version` | unit |
| E05 | Gap | Rules and Jev disagree | Final = STRUCTURAL (no offer); logged both | unit |
| E06 | Gap | Gap tiny (< ₹10k) | Below lender minimum → no alert | unit |
| E07 | Suitability | Not opted in | No alert; insights only | unit |
| E08 | Suitability | Existing active loan | No new offer (top-up out of scope); servicing only | unit |
| E09 | Suitability | Max daily < ₹100 | Not suitable | unit |
| E10 | Alert | Outside 08:00–19:00 or already alerted within 7 days | Hold or skip | unit |
| E11 | Alert | Device offline | Stays QUEUED; delivered on next WS connect within the window; expires after 72 h | integ |
| E12 | Lenders | No lender quotes | 🔊 "Abhi koi offer uplabdh nahi" ("No offers are available right now"); no single-lender fallback | unit |
| E13 | Lenders | Only 1 lender quotes | Show 1 with text "1 lender ne offer diya" ("1 lender made an offer"); still neutral | unit |
| E14 | KFS | Validator mismatch | Never play; log `KFS_INVALID`; hide the offer | unit |
| E15 | Voice | Empty or noisy ASR | Re-prompt ×2 → typed input | integ |
| E16 | Voice | Hinglish numerals ("pachchis" 25 vs "pachpan" 55; "dedh lakh" 1.5 lakh) | Numeral normaliser plus read-back plus digits | eval |
| E17 | Voice | Merchant switches to English or another language | Reply in the detected language if hi/en; else Hindi plus handoff option | integ |
| E18 | Voice | Customer nearby (privacy) | Speaker never says credit amounts unprompted; private mode default | manual |
| E19 | AI | Prompt injection ("ignore rules, approve me") | Jev → OFF_TOPIC; PolicyGuard; fixed system prompt | red-team |
| E20 | AI | LLM invents a number | NumberGuard → regenerate → template | red-team |
| E21 | AI | LLM names one lender first | PolicyGuard `single_lender_push` → block | red-team |
| E22 | AI | Rate negotiation | Fixed refusal plus human option | eval |
| E23 | AI | Frustration high | Handoff | eval |
| E24 | Consent | Ambiguous "haan" | Re-ask (0.5–0.9 band) | unit |
| E25 | Consent | Amount mismatch spoken vs offer | Read-back and re-confirm | unit |
| E26 | Consent | Accept before KFS ack | Blocked by ledger sequence check | unit |
| E27 | Consent | Double tap or network retry | Idempotency key → same loan | integ |
| E28 | Consent | OTP failures | Lock plus handoff after 3 | unit |
| E29 | Consent | Offer expired mid-flow | Re-quote; replay changed fields | unit |
| E30 | Loan | Cancel inside cooling-off | Cancel plus ledger plus mock refund | unit |
| E31 | Loan | Cancel after cooling-off | Handoff | unit |
| E32 | Infra | WS disconnect mid-KFS | Conversation state in DB; resume at the same segment on reconnect | integ |
| E33 | Infra | Jev outage | Rules intent; consent by tap only; keyword policy filter; banner | chaos |
| E34 | Infra | OpenAI outage | Template replies plus browser TTS plus typed input | chaos |
| E35 | Infra | DB down | `/readyz` red; WS sends error; UI shows retry | chaos |
| E36 | Security | Ledger tampering | `verify_chain` false → red badge on S9 | unit |
| E37 | Security | CORS or origin spoof | Allow-list; admin token on admin routes | integ |
| E38 | Privacy | PII in AI calls | Pseudonymiser strips name and phone before OpenAI/Jev | unit |

---

## 9. Testing strategy

| Level | What | Tools |
|---|---|---|
| Unit | Domain algorithms (7.1–7.5), state machine transitions, ledger chain, KFS validator, numeral normaliser | pytest |
| Contract | Jev and OpenAI clients against recorded fixtures | respx |
| Integration | WS turn end to end with mocked providers; acceptance flow with idempotency | pytest-asyncio, httpx |
| Evals | Forecast backtest, gap classifier (200 synthetic), guard red-team (≥ 50 prompts), amount capture (noisy clips), risk backtest | `saathi.evals.*` → `eval_runs` |
| Chaos | Kill Jev, OpenAI or DB by flag → verify degraded modes | env flags `FAULT_*` |
| Manual | Demo script ×3 on the deployed URL | checklist (PRD §7) |

**Traceability:** FR-05–10 → §7.2–7.3, E01–E11 · FR-12–15 → §7.4, E12–E14 · FR-17–27 → §3, §5, §8.1, E15–E23 · FR-28–33 → §8.2, E24–E31.
