-- ============================================================
-- Migration 002: Interest & Fees subcategories (Fixed Costs)
-- ============================================================
-- Adds two Fixed-Costs subcategories so credit-card interest and
-- bank/card fees stop being excluded and instead count as real
-- fixed costs (per the interest-split model).
--   Interest = CC / LOC interest charges (planned $0 — goal is no balance)
--   Fees     = NSF, overdraft, monthly/annual fees, FX, cash-advance fee,
--              balance-protector / CC protection insurance (planned $0 — leakage alarm)
-- Idempotent: safe to re-run.

do $$
declare
  v_uid uuid;
begin
  select id into v_uid from auth.users limit 1;

  insert into subcategories (user_id, bucket_id, name, planned_monthly, sort_order) values
    (v_uid, 1, 'Interest', 0.00, 62),
    (v_uid, 1, 'Fees', 0.00, 63)
  on conflict (user_id, name) do nothing;
end $$;
