-- ============================================================
-- Money Compass schema
-- Run this once in the Supabase SQL editor.
-- Order matters because of FK constraints.
-- ============================================================


-- ============================================================
-- 1. buckets (global, seeded)
-- ============================================================
create table buckets (
  id smallint primary key,
  name text not null unique,
  sort_order smallint not null
);

insert into buckets (id, name, sort_order) values
  (1, 'Fixed Costs', 1),
  (2, 'Investments', 2),
  (3, 'Savings goals', 3),
  (4, 'Guilt-Free Spending', 4);

alter table buckets enable row level security;
create policy "anyone authenticated can read buckets" on buckets
  for select using (auth.role() = 'authenticated');


-- ============================================================
-- 2. budget_settings (per user)
-- ============================================================
create table budget_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  currency text default 'CAD',
  net_monthly_income numeric(12,2) default 0,
  gross_monthly_income numeric(12,2) default 0,
  fixed_costs_pct numeric(5,4) default 0.55,
  investments_pct numeric(5,4) default 0.15,
  savings_pct numeric(5,4) default 0.10,
  guilt_free_pct numeric(5,4) default 0.20,
  misc_buffer_pct numeric(5,4) default 0.05,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table budget_settings enable row level security;
create policy "users select own settings" on budget_settings
  for select using (auth.uid() = user_id);
create policy "users insert own settings" on budget_settings
  for insert with check (auth.uid() = user_id);
create policy "users update own settings" on budget_settings
  for update using (auth.uid() = user_id);


-- ============================================================
-- 3. subcategories (per user)
-- ============================================================
create table subcategories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket_id smallint not null references buckets(id),
  name text not null,
  planned_monthly numeric(12,2) default 0,
  sort_order smallint default 0,
  is_active boolean default true,
  is_misc_buffer boolean default false,
  is_debt_payment boolean not null default false,       -- excluded from Fixed Costs spend, tracked in Debt & Card Payments
  created_at timestamptz default now(),
  unique (user_id, name)
);

create index on subcategories(user_id, bucket_id);

alter table subcategories enable row level security;
create policy "users full access own subcats" on subcategories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);


-- ============================================================
-- 4. uploads (per user)
-- ============================================================
create table uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null,
  storage_path text not null,
  file_type text not null,                              -- 'pdf', 'csv', 'xlsx'
  account_name text,
  statement_period_start date,
  statement_period_end date,
  status text default 'uploaded',                       -- 'uploaded', 'parsing', 'parsed', 'failed'
  parse_error text,
  transactions_count integer default 0,
  created_at timestamptz default now()
);

alter table uploads enable row level security;
create policy "users full access own uploads" on uploads
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);


-- ============================================================
-- 5. transactions (per user)
-- ============================================================
create table transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  upload_id uuid references uploads(id) on delete set null,
  transaction_date date not null,
  description text not null,
  amount numeric(12,2) not null,                        -- positive = expense, negative = inflow/refund
  account_name text,
  subcategory_id uuid references subcategories(id),
  category_source text,                                 -- 'llm', 'rule', 'manual', null
  category_confidence numeric(3,2),
  is_internal_transfer boolean default false,
  is_reviewed boolean default false,
  notes text,
  income_type text check (income_type in ('salary', 'unusual_inflow', 'gift', 'reimbursement', 'other')),
  created_at timestamptz default now()
);

create index on transactions(user_id, transaction_date desc);
create index on transactions(user_id, subcategory_id);
create index on transactions(user_id, is_reviewed) where is_reviewed = false;

alter table transactions enable row level security;
create policy "users full access own transactions" on transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);


-- ============================================================
-- 6. merchant_rules (per user)
-- ============================================================
create table merchant_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pattern text not null,                                -- substring matched in transaction description
  subcategory_id uuid not null references subcategories(id),
  match_count integer default 1,
  created_at timestamptz default now(),
  last_used_at timestamptz default now(),
  unique (user_id, pattern)
);

create index on merchant_rules(user_id);

alter table merchant_rules enable row level security;
create policy "users full access own rules" on merchant_rules
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);


-- ============================================================
-- Done. Next: run db/seed.sql after signing up to the app.
-- ============================================================
