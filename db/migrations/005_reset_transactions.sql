-- ============================================================
-- Migration 005 — reset transactions & uploads
-- Run this once in the Supabase SQL editor to start fresh.
-- Merchant rules, subcategories, and budget settings are untouched.
-- Storage can't be cleared from SQL (Supabase blocks direct deletes on
-- storage.objects) — run `node --env-file=.env.local scripts/clear-statements-storage.mjs` too.
-- ============================================================

do $$
declare
  v_uid uuid;
begin
  select id into v_uid from auth.users limit 1;

  delete from transactions where user_id = v_uid;
  delete from uploads where user_id = v_uid;
end $$;
