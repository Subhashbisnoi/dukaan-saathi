-- 2026-12-19: tag each planned outflow with where Saathi learned it (voice, UPI AutoPay, Paytm payouts/bills, Account Aggregator).
-- Re-creates the seed's outflow_plans rows. Totals per merchant and day are unchanged, so gaps and loan needs stay the same.
-- Apply: psql "$PG_URL" -f backend/db/patches/2026-12-19_outflow_sources.sql
BEGIN;
DELETE FROM outflow_plans;
INSERT INTO outflow_plans (id, merchant_id, day, kind, amount_paise, source) VALUES
  ('90285a35-061d-52a1-8df1-418731593d2c', '787e0b26-8940-5fc6-a639-529df96228e2', '2026-11-02', 'festival_stock', 4800000, 'voice'),
  ('cbfcf57e-3b79-55ab-8d1d-a055211ca716', '787e0b26-8940-5fc6-a639-529df96228e2', '2026-11-02', 'supplier', 1100000, 'paytm_payouts'),
  ('1b4ca67b-fcf2-5254-9340-80dfe569e643', '787e0b26-8940-5fc6-a639-529df96228e2', '2026-11-02', 'other', 300000, 'upi_autopay'),
  ('b3c4c62f-005c-5387-8ca2-347dd23d41e3', 'a821db3f-dfb3-5879-b3df-3a2ecad08ac0', '2026-11-01', 'rent', 3500000, 'aa_bank'),
  ('3e04e6d3-7b99-5f92-ada4-a49e7af5cd90', 'a821db3f-dfb3-5879-b3df-3a2ecad08ac0', '2026-11-05', 'supplier', 8000000, 'paytm_payouts'),
  ('e0e37d6d-2c18-5b50-848c-0e3224afd1e3', '140b8688-3e42-57bc-8621-6c42eae72666', '2026-11-01', 'rent', 600000, 'voice'),
  ('8c126320-4634-5ac7-95df-62c39c760189', '140b8688-3e42-57bc-8621-6c42eae72666', '2026-11-04', 'supplier', 450000, 'paytm_payouts'),
  ('a2541c05-b601-5ec3-bc35-8fccc903f06c', '140b8688-3e42-57bc-8621-6c42eae72666', '2026-11-11', 'supplier', 450000, 'paytm_payouts'),
  ('812531fb-619f-5de0-95c9-647003ea4694', '1112fb22-dc28-5af4-b791-3e26d3309b22', '2026-11-01', 'rent', 4500000, 'paytm_bills'),
  ('65a7c7ca-33a5-5f3b-bea5-52dc4da52ea7', '1112fb22-dc28-5af4-b791-3e26d3309b22', '2026-11-03', 'supplier', 12000000, 'voice'),
  ('128bcfca-0ba1-5bbe-bd01-e4fe88b63d56', 'afa5c1ef-c801-5e3d-9dc1-eaaeb27ad15e', '2026-11-01', 'rent', 6000000, 'upi_autopay'),
  ('1e58650e-7326-5c41-ae95-9908c3362867', 'afa5c1ef-c801-5e3d-9dc1-eaaeb27ad15e', '2026-11-01', 'salary', 2800000, 'voice'),
  ('9bc3e504-3549-5072-a93a-6276adf78ea9', 'afa5c1ef-c801-5e3d-9dc1-eaaeb27ad15e', '2026-11-02', 'supplier', 44500000, 'aa_bank');
COMMIT;
