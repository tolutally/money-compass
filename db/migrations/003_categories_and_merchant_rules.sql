-- ============================================================
-- Migration 003 — new subcategories + merchant rules
-- Run this once in the Supabase SQL editor.
-- Idempotent: safe to re-run.
-- ============================================================

do $$
declare
  v_uid uuid;
begin
  select id into v_uid from auth.users limit 1;

  -- New subcategories
  insert into subcategories (user_id, bucket_id, name, planned_monthly, sort_order) values
    (v_uid, 1, 'Parking', 0.00, 64),
    (v_uid, 1, 'Education / Certification', 0.00, 65),
    (v_uid, 1, 'Student loan (NSLSC)', 0.00, 66),
    (v_uid, 1, 'Apple subscription', 0.00, 67),
    (v_uid, 4, 'Personal grooming', 0.00, 62)
  on conflict (user_id, name) do nothing;

  -- Rename existing "Vision Care" -> "Vision Care Loan" (Fairstone financing)
  update subcategories
  set name = 'Vision Care Loan'
  where user_id = v_uid and name = 'Vision Care';

  -- Merchant rules: map statement description substrings to subcategories
  insert into merchant_rules (user_id, pattern, subcategory_id)
  values
    (v_uid, 'maple valley', (select id from subcategories where user_id = v_uid and name = 'Salad Master (installment)')),
    (v_uid, 'apple.com/bill', (select id from subcategories where user_id = v_uid and name = 'Apple subscription')),
    (v_uid, 'nslsc', (select id from subcategories where user_id = v_uid and name = 'Student loan (NSLSC)')),
    (v_uid, 'fairstone', (select id from subcategories where user_id = v_uid and name = 'Vision Care Loan'))
  on conflict (user_id, pattern) do update set subcategory_id = excluded.subcategory_id;

end $$;
