-- ============================================================
-- Money Compass — Tolu's seed data
-- Generated from 2026_Spending_Plan_Template.xlsx (v2)
-- ============================================================

-- Run AFTER schema is created and you've signed up.
-- No manual substitution needed — user ID is resolved automatically from auth.users.

DO $$
DECLARE
  v_uid uuid;
BEGIN
  -- Single-user app: grab the one and only signed-up user
  SELECT id INTO v_uid FROM auth.users LIMIT 1;

  -- Step 1: budget_settings
  INSERT INTO budget_settings (
    user_id, display_name, currency,
    net_monthly_income, gross_monthly_income,
    fixed_costs_pct, investments_pct, savings_pct, guilt_free_pct,
    misc_buffer_pct
  ) VALUES (
    v_uid, 'Tolu Towoju', 'CAD',
    10500.00, 15000.00,
    0.55, 0.15, 0.10, 0.20,
    0.05
  );

  -- Step 2: subcategories
  INSERT INTO subcategories (user_id, bucket_id, name, planned_monthly, sort_order) VALUES
    (v_uid, 1, 'Rent / Mortgage', 1850.00, 0),
    (v_uid, 1, 'Property tax (if owner)', 0.00, 1),
    (v_uid, 1, 'Utilities (electricity, water, gas, trash)', 200.00, 2),
    (v_uid, 1, 'Internet', 85.00, 3),
    (v_uid, 1, 'Phone bill', 50.00, 4),
    (v_uid, 1, 'Groceries', 400.00, 5),
    (v_uid, 1, 'Household supplies', 0.00, 6),
    (v_uid, 1, 'Work clothing / basics', 150.00, 7),
    (v_uid, 1, 'Transit / Public transport', 0.00, 8),
    (v_uid, 1, 'Car payment', 610.00, 9),
    (v_uid, 1, 'Car & Home insurance', 290.00, 10),
    (v_uid, 1, 'Gas / Fuel', 200.00, 11),
    (v_uid, 1, 'Car maintenance', 0.00, 12),
    (v_uid, 1, 'Health insurance', 0.00, 13),
    (v_uid, 1, 'Medical / Dental', 0.00, 14),
    (v_uid, 1, 'Vision Care', 30.00, 15),
    (v_uid, 1, 'Life Insurance', 170.00, 16),
    (v_uid, 1, 'Fitness / Gym', 125.00, 17),
    (v_uid, 1, 'Childcare', 0.00, 18),
    (v_uid, 1, 'Pet care', 0.00, 19),
    (v_uid, 1, 'Black Tax (family support)', 200.00, 20),
    (v_uid, 1, 'Credit card minimum payments', 765.00, 21),
    (v_uid, 1, 'Personal/term loan minimum payments', 57.00, 22),
    (v_uid, 1, 'Salad Master (installment)', 253.00, 23),
    (v_uid, 1, 'Apple phone payment (installment)', 273.00, 24),
    (v_uid, 1, 'Flexiti (installment)', 120.00, 25),
    (v_uid, 1, 'East Coast loan', 315.00, 26),
    (v_uid, 1, 'Other installment debt', 350.00, 27),
    (v_uid, 1, 'ChatGPT subscription', 30.00, 28),
    (v_uid, 1, 'Claude subscription', 150.00, 29),
    (v_uid, 1, 'LinkedIn subscription', 75.00, 30),
    (v_uid, 1, 'Other necessary subscriptions', 0.00, 31),
    (v_uid, 1, 'Donations / Tithing', 0.00, 32),
    (v_uid, 1, 'Business funding (Clarivue, ENA)', 0.00, 33),
    (v_uid, 2, 'RRSP / 401(k) contribution', 700.00, 34),
    (v_uid, 2, 'TFSA / Roth IRA contribution', 200.00, 35),
    (v_uid, 2, 'FHSA contribution', 200.00, 36),
    (v_uid, 2, 'Non-registered brokerage', 0.00, 37),
    (v_uid, 2, 'Other investments (crypto, etc.)', 0.00, 38),
    (v_uid, 3, 'Emergency fund', 400.00, 39),
    (v_uid, 3, 'Vacation fund', 50.00, 40),
    (v_uid, 3, 'Wedding / Large event fund', 0.00, 41),
    (v_uid, 3, 'Education fund', 100.00, 42),
    (v_uid, 3, 'Major purchase fund', 0.00, 43),
    (v_uid, 3, 'Business savings', 100.00, 44),
    (v_uid, 3, 'Nigeria savings', 200.00, 45),
    (v_uid, 3, 'Extra debt payoff (above minimums)', 200.00, 46),
    (v_uid, 4, 'Dining out / Takeout', 300.00, 47),
    (v_uid, 4, 'Coffee shops', 100.00, 48),
    (v_uid, 4, 'Snacks / Treats', 100.00, 49),
    (v_uid, 4, 'Streaming services', 50.00, 50),
    (v_uid, 4, 'Fun subscriptions (Spotify, etc.)', 100.00, 51),
    (v_uid, 4, 'Concerts, events, experiences', 100.00, 52),
    (v_uid, 4, 'Gaming', 30.00, 53),
    (v_uid, 4, 'Shopping (clothes, etc.)', 100.00, 54),
    (v_uid, 4, 'Electronics / Gadgets', 0.00, 55),
    (v_uid, 4, 'Beauty / Personal care', 100.00, 56),
    (v_uid, 4, 'Hobbies (chess, content creation, etc.)', 0.00, 57),
    (v_uid, 4, 'Home decor / Upgrades', 0.00, 58),
    (v_uid, 4, 'Travel', 0.00, 59),
    (v_uid, 4, 'Gifts (friends, family)', 100.00, 60),
    (v_uid, 4, 'Miscellaneous fun', 100.00, 61),
    -- Cost of debt & banking (Fixed Costs). Planned $0 — any actual is a flag.
    (v_uid, 1, 'Interest', 0.00, 62),
    (v_uid, 1, 'Fees', 0.00, 63);

END $$;