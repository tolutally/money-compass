-- ============================================================
-- Migration 004 — debt payment flag + income type
-- Run this once in the Supabase SQL editor.
-- Idempotent: safe to re-run.
-- ============================================================

alter table subcategories add column if not exists is_debt_payment boolean not null default false;

alter table transactions add column if not exists income_type text;

alter table transactions drop constraint if exists transactions_income_type_check;
alter table transactions add constraint transactions_income_type_check
  check (income_type in ('salary', 'unusual_inflow', 'gift', 'reimbursement', 'other'));

do $$
declare
  v_uid uuid;
begin
  select id into v_uid from auth.users limit 1;

  -- Debt-service subcategories: excluded from Fixed Costs spend, shown only
  -- in the dashboard's Debt & Card Payments rollup.
  update subcategories
  set is_debt_payment = true
  where user_id = v_uid
    and name in (
      'Credit card minimum payments',
      'Personal/term loan minimum payments',
      'Salad Master (installment)',
      'Apple phone payment (installment)',
      'Flexiti (installment)',
      'East Coast loan',
      'Other installment debt',
      'Student loan (NSLSC)',
      'Vision Care Loan'
    );
end $$;
