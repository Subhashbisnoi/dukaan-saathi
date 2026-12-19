-- 0002: lender archetypes (kind, turnaround, required documents) and voice-assisted loan applications.
-- Applications hold only masked PII plus keyed hashes; raw identifiers never reach the database (see saathi/domain/pii.py).
BEGIN;

ALTER TABLE lenders ADD COLUMN IF NOT EXISTS kind     text  NOT NULL DEFAULT 'NBFC';
ALTER TABLE lenders ADD COLUMN IF NOT EXISTS tat_days int   NOT NULL DEFAULT 2 CHECK (tat_days >= 0);
ALTER TABLE lenders ADD COLUMN IF NOT EXISTS docs     jsonb NOT NULL DEFAULT '["KYC","INCOME"]';

CREATE TABLE IF NOT EXISTS applications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id  uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  session_id   uuid,
  offer_id     uuid NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','REFERRED','REJECTED')),
  steps        jsonb NOT NULL DEFAULT '{}',   -- per step: status + masked fields only
  pii          jsonb NOT NULL DEFAULT '{}',   -- kind -> {masked, fp}; never the raw value
  decision     jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS applications_merchant ON applications (merchant_id, created_at DESC);

-- Lender archetypes, priced from public 2025-26 ranges (docs/MARKET_RESEARCH.md). Names stay mock.
UPDATE lenders SET name='Lender A (mock fintech NBFC)', apr_bps=2400, fee_bps=200, cooling_off_days=3, kind='FINTECH_NBFC',
  tat_days=1, docs='["KYC","INCOME"]' WHERE id='lender_a';
UPDATE lenders SET name='Lender B (mock NBFC-MFI)', apr_bps=2170, fee_bps=100, cooling_off_days=3, kind='NBFC_MFI',
  tat_days=3, docs='["KYC","BUSINESS","INCOME"]' WHERE id='lender_b';
UPDATE lenders SET name='Lender C (mock bank · Mudra Shishu)', apr_bps=1150, fee_bps=0, cooling_off_days=5, kind='BANK_MUDRA',
  tat_days=10, docs='["KYC","BUSINESS","INCOME","PHOTO"]' WHERE id='lender_c';

INSERT INTO schema_migrations (version) VALUES ('0002_applications') ON CONFLICT DO NOTHING;
COMMIT;
