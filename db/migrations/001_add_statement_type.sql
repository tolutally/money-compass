-- ============================================================
-- Migration 001 — add statement_type + triage_type
-- Run this once in the Supabase SQL editor.
-- ============================================================

alter table uploads
  add column if not exists statement_type text default 'chequing'
  check (statement_type in ('chequing', 'credit_card', 'investment', 'savings'));

alter table transactions
  add column if not exists triage_type text
  check (triage_type in ('expense', 'income', 'transfer', 'cash_withdrawal', 'refund', 'fee', 'unknown'));

create index if not exists idx_transactions_triage
  on transactions(user_id, triage_type) where triage_type != 'expense';
