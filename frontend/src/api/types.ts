// Types mirror docs/API.md (v1). Money is integer paise everywhere.

export type MerchantSummary = {
  id: string;
  slug: string;
  display_name: string;
  category: string;
  city: string;
  demo_role: string;
  has_loan: boolean;
};

export type Sales = {
  today_paise: number;
  txn_today: number;
  week_paise: number;
  last_week_paise: number;
  month_paise: number;
  peak_hour: number;
};

export type ForecastPoint = { day: string; yhat_paise: number; lo_paise: number; hi_paise: number };
export type Driver = { key: string; label_en: string; label_hi: string; impact_paise: number };
export type Forecast = {
  model_version: string;
  as_of: string;
  history: { day: string; inflow_paise: number }[];
  points: ForecastPoint[];
  /** source: how Saathi knows about the payment (voice, upi_autopay, paytm_payouts, paytm_bills, aa_bank). */
  outflows: { day: string; kind: string; amount_paise: number; source?: string }[];
  drivers: Driver[];
  mape: number | null;
  baseline_mape: number | null;
};

export type GapClass = "NONE" | "SEASONAL" | "STRUCTURAL";
export type Gap = {
  gap_paise: number;
  gap_date: string | null;
  rule_class: GapClass;
  jev_class: GapClass | null;
  jev_probs: Record<string, number> | null;
  final_class: GapClass;
  features: {
    inflow_14_paise: number;
    outflow_14_paise: number;
    pre_avg_paise: number;
    post_avg_paise: number;
    slope_pct_per_week: number;
    rebound: boolean;
  } | null;
  suitability: {
    passed: boolean;
    reasons: string[];
    need_paise: number | null;
    max_daily_paise: number | null;
  } | null;
  risk_flag: string | null;
};

export type Lender = {
  id: string;
  name: string;
  cooling_off_days: number;
  grievance: string;
  kind?: string;
  tat_days?: number;
  /** Documents this lender needs: KYC, BUSINESS, INCOME, PHOTO. Saathi fills them. */
  docs?: string[];
};
export type Offer = {
  id: string;
  lender: Lender;
  amount_paise: number;
  apr_bps: number;
  tenor_days: number;
  daily_paise: number;
  fee_paise: number;
  total_cost_paise: number;
  total_repay_paise: number;
  rank: number;
};
export type OfferSet = { id: string; ranking_rule: string; expires_at: string; offers: Offer[] };

export type KfsSegment = { field: string; label_hi: string; label_en: string; value_text: string; speech_hi: string };
export type KfsDocument = {
  offer_id: string;
  lang: "hi" | "en";
  template_version: string;
  valid: boolean;
  segments: KfsSegment[];
};

export type LoanStatus = "BOOKED" | "ACTIVE" | "CANCELLED_COOLING_OFF" | "CLOSED";
export type Loan = {
  id: string;
  booking_ref: string;
  status: LoanStatus;
  lender_name: string;
  amount_paise: number;
  daily_paise: number;
  tenor_days: number;
  outstanding_paise: number;
  paid_days: number;
  cooling_off_until: string;
};

export type ConsentEvent = {
  seq: number;
  type: string;
  payload?: Record<string, unknown>;
  session_id?: string | null;
  prev_hash?: string;
  hash: string;
  ts: string;
};

export type Dashboard = {
  merchant: MerchantSummary;
  as_of: string;
  sales: Sales | null;
  forecast: Forecast | null;
  gap: Gap | null;
  loan: Loan | null;
};

export type AlertCard = {
  gap_paise: number;
  gap_date: string | null;
  need_paise: number | null;
  headline_hi: string;
  headline_en: string;
};

export type ConfirmPayload = { offer: Offer; otp_ref?: string | null; demo_otp?: string | null };

export type ScreenId = "S2" | "S3" | "S4" | "S5" | "S6" | "S7" | "S8";

// ---- loan application (S8) ----
export type AppStepKey = "KYC" | "BUSINESS" | "INCOME" | "PHOTO" | "REVIEW";
export type DocKind = "AADHAAR" | "PAN" | "SHOP" | "SELFIE";
export type AppField = { group: string; label: string; value: string | null; source: string | null };
export type AppDoc = {
  kind: DocKind;
  label: string;
  bytes: number;
  sha256: string;
  image_stored: boolean;
  quality?: string;
  pii?: { kind: string; masked: string }[];
  checks?: Record<string, number | boolean>;
};
export type Application = {
  id: string;
  offer_id: string;
  status: "DRAFT" | "SUBMITTED" | "APPROVED" | "REFERRED" | "REJECTED";
  step: AppStepKey;
  steps: { key: AppStepKey; label: string; status: "todo" | "active" | "done"; note?: string }[];
  lender: { id: string; name: string; kind?: string; tat_days?: number; docs?: string[] };
  amount_paise: number;
  purpose: string | null;
  form: AppField[];
  touch: { fields: number; filled: number; by_saathi: number; taps: number; typed: number; spoken: number };
  pii: { kind: string; masked: string; where?: string }[];
  otp: { purpose: "DIGILOCKER" | "AA"; to: string; auto_read: boolean; demo_otp: string } | null;
  decision: { status: string; sanction_ref: string; amount_paise: number; lender: string; reason: string; simulated: boolean } | null;
  docs: Partial<Record<DocKind, AppDoc>>;
  business: { shop_type?: string; years?: number | null; monthly_sales_rs?: number; udyam?: string; year_choices?: number[] };
  aa_consent: { purpose: string; fi_types: string[]; range_months: number; expires_days: number; fetch: string; aa: string } | null;
};

// ---- WebSocket messages ----
export type ServerMsg =
  | { t: "session"; session_id: string; as_of: string }
  | { t: "alert.new"; card: AlertCard }
  | { t: "turn.transcript"; text: string }
  | { t: "turn.reply"; text: string; audio_url?: string | null; digits?: string[] | null }
  | { t: "ui.show"; screen: ScreenId; payload: unknown }
  | { t: "kfs.segment"; field: string; idx: number }
  | {
      t: "panel.decision";
      source: string;
      kind: string;
      choice: string;
      probs?: Record<string, number> | null;
      score?: number | null;
      ms?: number | null;
    }
  | { t: "panel.tool"; name: string; data: unknown; ms?: number | null }
  | {
      t: "panel.guard";
      number: "pass" | "fail" | string;
      violations?: unknown[] | null;
      policy?: Record<string, number> | null;
      action?: string | null;
    }
  | { t: "panel.latency"; stages: Record<string, number> }
  | { t: "panel.pii"; items: { kind: string; masked: string }[]; where?: string }
  | { t: "ui.guide"; target: string; open?: string }
  | { t: "ledger.event"; seq: number; type: string; hash: string; ts: string }
  | { t: "degraded"; services: string[] }
  | { t: "error"; code: string; message: string };

export type UiAction =
  | { action: "show_offers" }
  | { action: "select_offer"; offer_id: string }
  | { action: "kfs_ack"; offer_id: string }
  | { action: "confirm"; offer_id: string }
  | { action: "dismiss" }
  | { action: "why_gap" }
  | { action: "app_digilocker" | "app_aa" | "app_biz_ok" | "app_submit" | "app_stuck" | "app_help" }
  | { action: "app_otp" | "app_business"; value: string };

export type EvalReport = Record<string, unknown>;
