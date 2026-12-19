# API contract (build-time, v1): Dukaan Saathi

This file is the single source of truth for payload shapes between `backend/` and `frontend/`. It implements and narrows [LLD.md §4](LLD.md#4-api-contracts).

- Base: `VITE_API_BASE` (e.g. `http://localhost:8000`), WebSocket base `VITE_WS_BASE` (e.g. `ws://localhost:8000`).
- Money is **integer paise** everywhere (`₹1 = 100`). The UI formats with Indian grouping (`₹25,000`, `₹1,94,500`).
- Dates are `YYYY-MM-DD`; timestamps are ISO-8601 UTC.
- The app's "today" is `as_of` from the server (demo clock, `2026-10-29`), never the browser clock.
- Errors: HTTP 4xx/5xx with `{"error": {"code": "STRING", "message": "human text"}}`.

## Types

```ts
type MerchantSummary = { id: string; slug: string; display_name: string; category: string; city: string;
  demo_role: string; has_loan: boolean };

type Sales = { today_paise: number; txn_today: number; week_paise: number; last_week_paise: number;
  month_paise: number; peak_hour: number };

type ForecastPoint = { day: string; yhat_paise: number; lo_paise: number; hi_paise: number };
type Driver = { key: string; label_en: string; label_hi: string; impact_paise: number };
type Forecast = { model_version: string; as_of: string;
  history: { day: string; inflow_paise: number }[];          // last 60 days
  points: ForecastPoint[];                                    // next 30 days
  outflows: { day: string; kind: string; amount_paise: number }[];
  drivers: Driver[];                                          // top 3
  mape: number | null; baseline_mape: number | null };         // fractions, e.g. 0.082

type GapClass = "NONE" | "SEASONAL" | "STRUCTURAL";
type Gap = { gap_paise: number; gap_date: string | null;      // gap_paise ≥ 0 (size of shortfall)
  rule_class: GapClass; jev_class: GapClass | null; jev_probs: Record<string, number> | null;
  final_class: GapClass;
  features: { inflow_14_paise: number; outflow_14_paise: number; pre_avg_paise: number;
              post_avg_paise: number; slope_pct_per_week: number; rebound: boolean };
  suitability: { passed: boolean; reasons: string[]; need_paise: number | null;
                 max_daily_paise: number | null } | null;
  risk_flag: string | null };                                  // set for STRUCTURAL

type Lender = { id: string; name: string; cooling_off_days: number; grievance: string };
type Offer = { id: string; lender: Lender; amount_paise: number; apr_bps: number; tenor_days: number;
  daily_paise: number; fee_paise: number; total_cost_paise: number; total_repay_paise: number; rank: number };
type OfferSet = { id: string; ranking_rule: string; expires_at: string; offers: Offer[] };

type KfsSegment = { field: string; label_hi: string; label_en: string; value_text: string; speech_hi: string };
type KfsDocument = { offer_id: string; lang: "hi" | "en"; template_version: string; valid: boolean;
  segments: KfsSegment[] };   // fields in order: lender, amount, apr, fee, daily, tenor, total_repay, cooling_off, grievance

type Loan = { id: string; booking_ref: string; status: "BOOKED"|"ACTIVE"|"CANCELLED_COOLING_OFF"|"CLOSED";
  lender_name: string; amount_paise: number; daily_paise: number; tenor_days: number;
  outstanding_paise: number; paid_days: number; cooling_off_until: string };

type ConsentEvent = { seq: number; type: string; payload: Record<string, unknown>; session_id: string | null;
  prev_hash: string; hash: string; ts: string };

type Dashboard = { merchant: MerchantSummary; as_of: string; sales: Sales; forecast: Forecast;
  gap: Gap; loan: Loan | null };
```

## REST

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/healthz` | | `{ok: true}` |
| GET | `/readyz` | | `{db: bool, openai: bool, jev: bool}` |
| GET | `/v1/merchants` | | `MerchantSummary[]` |
| GET | `/v1/merchants/{id}/dashboard` | | `Dashboard` |
| GET | `/v1/merchants/{id}/forecast` | | `Forecast` |
| POST | `/v1/merchants/{id}/offers` | `{session_id}` | `OfferSet` (409 `NOT_SUITABLE` if the gap is not SEASONAL+passed) |
| GET | `/v1/offers/{offer_id}/kfs?lang=hi` | | `KfsDocument` |
| POST | `/v1/offers/{offer_id}/otp` | `{session_id}` | `{otp_ref: string, demo_otp: string}` (demo shows the OTP) |
| POST | `/v1/offers/{offer_id}/accept` | `{session_id, otp, idempotency_key}` | `Loan` (409 `CONSENT_INCOMPLETE` lists missing steps) |
| POST | `/v1/loans/{loan_id}/cancel` | `{session_id}` | `Loan` |
| GET | `/v1/merchants/{id}/ledger` | | `{events: ConsentEvent[], chain_valid: boolean}` |
| GET | `/v1/tts/{id}.mp3` | | `audio/mpeg` |
| POST | `/v1/admin/nightly` | `{merchant_ids?: string[]}` | `{alerts: number, flags: number}`; pushes `alert.new` to open sessions |
| POST | `/v1/admin/reset` | | `{ok: true}` (clears sessions, offers, new loans; keeps seed) |
| GET | `/v1/evals/latest` | | `EvalReport` (free-form JSON with `forecast`, `gap`, `guard`, `latency` sections) |

Admin routes need header `X-Admin-Token` (value from backend env `ADMIN_TOKEN`; the demo UI reads `VITE_ADMIN_TOKEN`).

**Acceptance gate.** `accept` succeeds only if this `session_id` has, for this offer: `KFS_ACK`, `CONSENT_GIVEN` (voice agreement scored by Jev ≥ 0.90, or the text fallback), `CONFIRM_TAP`, and the correct OTP. Each step is a ledger event.

## WebSocket `/ws/session/{merchant_id}`

On connect the server sends `{"t":"session","session_id":"...","as_of":"2026-10-29"}` and records `AI_DISCLOSED` (the UI must show "Main ek AI sahayak hoon" / "I am an AI assistant" once).

Client → server:
```json
{"t":"hello","client":"device"}
{"t":"audio.start","mime":"audio/webm"}   then binary frames   {"t":"audio.end"}
{"t":"text","text":"aaj kitna aaya"}
{"t":"ui","action":"show_offers"}
{"t":"ui","action":"select_offer","offer_id":"..."}
{"t":"ui","action":"kfs_ack","offer_id":"..."}
{"t":"ui","action":"confirm","offer_id":"..."}
{"t":"ui","action":"dismiss"}
{"t":"ui","action":"why_gap"}
```

Server → client:
```json
{"t":"session","session_id":"...","as_of":"2026-10-29"}
{"t":"alert.new","card":{"gap_paise":2500000,"gap_date":"2026-11-02","need_paise":3000000,"headline_hi":"...","headline_en":"..."}}
{"t":"turn.transcript","text":"..."}
{"t":"turn.reply","text":"...","audio_url":"/v1/tts/abc.mp3","digits":["₹25,000"]}
{"t":"ui.show","screen":"S2|S3|S4|S5|S6|S7","payload":{}}
{"t":"kfs.segment","field":"apr","idx":2}
{"t":"panel.decision","source":"jev|rules","kind":"intent|consent|policy|mood|gap","choice":"...","probs":{},"score":0.0,"ms":180}
{"t":"panel.tool","name":"get_sales_summary","data":{},"ms":12}
{"t":"panel.guard","number":"pass|fail","violations":[],"policy":{"promise_approval":0.02,"change_rate":0.01,"single_lender_push":0.03,"off_faq_advice":0.04},"action":"pass|regenerated|template"}
{"t":"panel.latency","stages":{"asr":0,"intent":0,"tools":0,"llm":0,"guard":0,"tts":0,"total":0}}
{"t":"ledger.event","seq":7,"type":"KFS_ACK","hash":"…","ts":"..."}
{"t":"degraded","services":["openai_tts"]}
{"t":"error","code":"ASR_EMPTY","message":"..."}
```

`ui.show` payloads: `S2` → `{gap: Gap, forecast: Forecast}`; `S3` → `OfferSet`; `S4` → `KfsDocument`; `S5` → `{offer: Offer, otp_ref, demo_otp}`; `S6` → `Loan`; `S7` → `Dashboard`.
