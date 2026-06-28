# Week-by-week build plan

Six weekends. Each week ends with something demoable. If a week slips, cut scope from the NEXT week before extending the current one.

---

## Week 1 — Foundation

**Goal:** Empty app skeleton, auth working, schema deployed.

**Tasks:**
- Create Next.js 15 app with App Router, Tailwind, shadcn/ui — deploy to Vercel
- Create Supabase project in Canadian region; deploy schema from `db/schema.sql`
- Wire up Supabase Auth — email/password sign up/in, protected route shell
- Build a basic `/settings` page that reads/writes `budget_settings`
- Run `db/seed.sql` (replace `YOUR_USER_ID` with your real auth.users.id) to seed the 62 subcategories

**Demo at end of week:** You can sign up, log in, see your default subcategories in a table, and update your net monthly income.

---

## Week 2 — Manual entry path

**Goal:** Without statement upload, you can already use the app to track a month.

**Tasks:**
- Build `/spending-plan` page: 4 bucket sections with subcategory list, editable planned amounts
- % allocation editor with bucket targets and live sanity checks (mirror the spreadsheet's logic)
- Build `/tracker` page with month selector dropdown — shows planned vs actual per subcategory
- Add manual "enter actual amount" for each subcategory (the lazy fallback if upload breaks)
- Variance + status indicator (✓ Under / ~ On target / ⚠ Slightly over / ✗ Over)

**Demo at end of week:** You can use Money Compass exactly like the spreadsheet — set plan, type actuals, see variance. Statement upload is bonus from here.

---

## Week 3 — Statement upload + LLM parsing

**Goal:** Upload a PDF or Excel, get a list of transactions in your DB.

**Tasks:**
- Build `/upload` page with drag-drop (shadcn) — accepts PDF, CSV, XLSX
- Store uploaded file in Supabase Storage; create `uploads` row
- Server action: extract text from PDF (`pdf-parse`) or rows from Excel/CSV (SheetJS / Papa Parse)
- Send extracted content to Claude API with structured output prompt — return JSON array of transactions
- Insert transactions into DB, link to upload
- Build `/review` page listing parsed transactions with bulk select — no categorization yet, just listing and de-duping

**Demo at end of week:** Upload an RBC statement PDF. See all transactions populated correctly with date, description, amount.

> **Tip:** Start with Wealthsimple's CSV export (clean tabular data). Build PDF parsing on top once CSV works. Resist tuning the prompt for two weekends — 70% accurate is fine, you'll iterate on real data.

---

## Week 4 — Auto-categorize + merchant rules

**Goal:** Most transactions get pre-categorized; you only touch the uncertain ones.

**Tasks:**
- On parse: for each transaction, check `merchant_rules` first (substring match) — if hit, apply `category_source='rule'`
- If no rule match, send batch to Claude API with subcategory list — get suggested subcategory_id + confidence per transaction (`category_source='llm'`)
- Build `/review` enhanced: show suggested category as editable dropdown, color-coded by confidence
- Approve flow: clicking "Approve" marks transaction reviewed AND creates a merchant_rule from a normalized description substring
- Internal transfer toggle (excludes from spending totals)
- Bulk approve button — approve all >0.9 confidence in one click

**Demo at end of week:** Second statement upload pre-fills 60%+ of categorizations from rules learned on the first one. Review takes 5 minutes.

---

## Week 5 — Yearly dashboard + polish

**Goal:** Looks good. Feels good on phone. Charts.

**Tasks:**
- Build `/dashboard`: KPI tiles (saved+invested, total spent, guilt-free, save rate), bucket rollup table by month
- Recharts: stacked bar of monthly spending by bucket, line chart of save rate over time
- Mobile responsive pass on every page — table → card layout below 768px
- Empty states for every page (so the first-week experience isn't broken-looking)
- Loading states, error states for upload failures
- Custom subcategory CRUD — add, rename, archive, change bucket

**Demo at end of week:** Show it to a friend on your phone. They get what it does in 30 seconds.

---

## Week 6 — Ship it

**Goal:** Move from spreadsheet to Money Compass for real.

**Tasks:**
- Import the rest of 2026 spreadsheet data if needed: one-off SQL script or CSV importer
- Set up Vercel production deployment with custom domain
- Add basic error monitoring (Vercel logs + Sentry free tier)
- Write a one-page README in the repo for future-you (already started in `README.md` — update it)
- Use it for the rest of 2026 — log issues as you find them in `TODO.md`, don't fix until they pile up

**Demo at end of week:** You upload your monthly statements and the app handles them. The spreadsheet is no longer your primary tool.

---

## Risks

- Week 3 will overrun if you pick a hard PDF first. Use Wealthsimple's CSV export to start.
- Don't tune the categorization prompt for two weekends. Ship at 70% accuracy.
- Resist building "multi-account reconciliation" in v1. Duplicates are flagged as internal transfer manually.
- Two-factor auth is tempting. Skip it for personal v1.
- Don't theme the app for an hour every weekend. Pick shadcn defaults, ship.
