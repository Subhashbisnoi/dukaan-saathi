-- Dukaan Saathi: initial schema (Postgres 16). Source of truth: docs/LLD.md §6.
-- Money is always integer paise. Rates are integer basis points.
BEGIN;

CREATE TABLE app_settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

CREATE TABLE festivals (
  day        date NOT NULL,
  name       text NOT NULL,
  region     text NOT NULL DEFAULT 'IN',
  uplift_pct int  NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name)
);

CREATE TABLE merchants (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                text UNIQUE NOT NULL,
  display_name        text NOT NULL,
  category            text NOT NULL,
  city                text NOT NULL,
  lang                text NOT NULL DEFAULT 'hi',
  vintage_months      int  NOT NULL CHECK (vintage_months >= 0),
  credit_alert_opt_in bool NOT NULL DEFAULT false,
  demo_role           text,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE daily_txns (
  merchant_id  uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  day          date NOT NULL,
  inflow_paise bigint NOT NULL CHECK (inflow_paise >= 0),
  txn_count    int NOT NULL CHECK (txn_count >= 0),
  peak_hour    smallint CHECK (peak_hour BETWEEN 0 AND 23),
  PRIMARY KEY (merchant_id, day)
);

CREATE TABLE outflow_plans (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id  uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  day          date NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('rent','supplier','festival_stock','salary','other')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  source       text NOT NULL DEFAULT 'voice'
);
CREATE INDEX outflow_plans_merchant_day ON outflow_plans (merchant_id, day);

CREATE TABLE forecasts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id   uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  model_version text NOT NULL,
  points        jsonb NOT NULL,
  drivers       jsonb NOT NULL DEFAULT '[]',
  mape          numeric(6,4),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX forecasts_merchant_created ON forecasts (merchant_id, created_at DESC);

CREATE TABLE gap_assessments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  forecast_id uuid NOT NULL REFERENCES forecasts(id) ON DELETE CASCADE,
  gap_paise   bigint NOT NULL,
  gap_date    date,
  rule_class  text NOT NULL CHECK (rule_class IN ('NONE','SEASONAL','STRUCTURAL')),
  jev_class   text CHECK (jev_class IN ('NONE','SEASONAL','STRUCTURAL')),
  jev_probs   jsonb,
  final_class text NOT NULL CHECK (final_class IN ('NONE','SEASONAL','STRUCTURAL')),
  features    jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE suitability_decisions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gap_id          uuid NOT NULL UNIQUE REFERENCES gap_assessments(id) ON DELETE CASCADE,
  passed          bool NOT NULL,
  reasons         jsonb NOT NULL DEFAULT '[]',
  need_paise      bigint,
  max_daily_paise bigint
);

CREATE TABLE alerts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  suitability_id uuid NOT NULL UNIQUE REFERENCES suitability_decisions(id) ON DELETE CASCADE,
  status         text NOT NULL CHECK (status IN ('QUEUED','DELIVERED','DISMISSED','EXPIRED')),
  queued_at      timestamptz NOT NULL DEFAULT now(),
  delivered_at   timestamptz
);
CREATE INDEX alerts_queued ON alerts (queued_at) WHERE status = 'QUEUED';

CREATE TABLE lenders (
  id               text PRIMARY KEY,
  name             text NOT NULL,
  apr_bps          int NOT NULL CHECK (apr_bps > 0),
  fee_bps          int NOT NULL CHECK (fee_bps >= 0),
  cooling_off_days int NOT NULL CHECK (cooling_off_days >= 1),
  grievance        text NOT NULL
);

CREATE TABLE offer_sets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id  uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  ranking_rule text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL
);

CREATE TABLE offers (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_set_id     uuid NOT NULL REFERENCES offer_sets(id) ON DELETE CASCADE,
  lender_id        text NOT NULL REFERENCES lenders(id),
  amount_paise     bigint NOT NULL CHECK (amount_paise > 0),
  apr_bps          int NOT NULL,
  tenor_days       int NOT NULL CHECK (tenor_days > 0),
  daily_paise      bigint NOT NULL CHECK (daily_paise > 0),
  fee_paise        bigint NOT NULL CHECK (fee_paise >= 0),
  total_cost_paise bigint NOT NULL CHECK (total_cost_paise >= 0),
  rank             int NOT NULL CHECK (rank >= 1),
  UNIQUE (offer_set_id, rank)
);

CREATE TABLE kfs_renders (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id         uuid NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  lang             text NOT NULL,
  template_version text NOT NULL,
  segments         jsonb NOT NULL,
  valid            bool NOT NULL
);

CREATE TABLE loans (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id          uuid NOT NULL UNIQUE REFERENCES offers(id),
  merchant_id       uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  booking_ref       text NOT NULL,
  status            text NOT NULL CHECK (status IN ('BOOKED','ACTIVE','CANCELLED_COOLING_OFF','CLOSED')),
  outstanding_paise bigint NOT NULL CHECK (outstanding_paise >= 0),
  cooling_off_until date NOT NULL,
  idempotency_key   text NOT NULL UNIQUE,
  booked_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE loan_deductions (
  loan_id      uuid NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  day          date NOT NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  PRIMARY KEY (loan_id, day)
);

CREATE TABLE conversations (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id       uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  state             text NOT NULL,
  selected_offer_id uuid REFERENCES offers(id),
  disclosed         bool NOT NULL DEFAULT false,
  started_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE turns (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  idx             int NOT NULL,
  user_text       text,
  intent          text,
  reply_text      text,
  tool_results    jsonb NOT NULL DEFAULT '[]',
  guard           jsonb NOT NULL DEFAULT '{}',
  latency_ms      jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, idx)
);

CREATE TABLE ai_decisions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  turn_id       uuid REFERENCES turns(id) ON DELETE CASCADE,
  provider      text NOT NULL CHECK (provider IN ('openai','jev','rules')),
  kind          text NOT NULL,
  model         text NOT NULL,
  input_hash    text NOT NULL,
  output        jsonb NOT NULL,
  latency_ms    int,
  fallback_used bool NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Append-only, hash-chained consent ledger.
-- hash = sha256(prev_hash|seq|type|canonical_json(payload)|ts_utc), see backend/db/seed.py.
CREATE TABLE consent_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES merchants(id),
  seq         bigint NOT NULL,
  type        text NOT NULL,
  payload     jsonb NOT NULL,
  session_id  uuid,
  prev_hash   text NOT NULL,
  hash        text NOT NULL UNIQUE,
  ts          timestamptz NOT NULL,
  UNIQUE (merchant_id, seq)
);

CREATE FUNCTION consent_events_no_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'consent_events is append-only (% rejected)', TG_OP;
END $$;
CREATE TRIGGER consent_events_append_only
  BEFORE UPDATE OR DELETE ON consent_events
  FOR EACH ROW EXECUTE FUNCTION consent_events_no_change();
CREATE TRIGGER consent_events_no_truncate
  BEFORE TRUNCATE ON consent_events
  FOR EACH STATEMENT EXECUTE FUNCTION consent_events_no_change();

CREATE TABLE risk_flags (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  reason      text NOT NULL,
  evidence    jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE handoffs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  reason          text NOT NULL,
  target          text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  channel     text NOT NULL CHECK (channel IN ('soundbox','sms','app')),
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE schema_migrations (
  version    text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO schema_migrations (version) VALUES ('0001_init');

COMMIT;
