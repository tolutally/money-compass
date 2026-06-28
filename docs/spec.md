# Money Compass — Product spec

## What it is

A personal finance web app that replaces the spreadsheet version of the Conscious Spending Plan. Upload bank statements (PDF or Excel/CSV), Claude parses and categorizes transactions, you review and approve, the app rolls everything up into the 4-bucket Conscious Spending framework with planned vs. actual tracking.

## Core principle

Replace the monthly grind of typing 50+ numbers into a spreadsheet with a 10-minute review session. The user's job is to approve categorizations, not to enter data.

## In scope for v1

- Single user (Tolu), email/password auth via Supabase
- One-time setup: net income, % allocations across 4 buckets, 60+ subcategories with planned amounts
- Upload bank statements — PDF or Excel/CSV — one at a time
- Claude API parses statements into transactions (date, description, amount, debit/credit)
- Claude API suggests a category for each transaction (one of the user's subcategories)
- Review table: accept, change, or mark as transfer/internal (not an expense)
- Merchant rules: once you categorize "LOBLAWS → Groceries," future statements pre-categorize the same merchant without an LLM call
- Monthly tracker view: planned vs actual per subcategory with variance and status indicators
- Yearly dashboard: bucket rollup, save+invest rate, KPI tiles, simple charts
- Mobile responsive (works on phone, no native app)

## Out of scope for v1

- Net worth / balance sheet tracking
- Investment account balance tracking
- Yearly review / reflection prompts
- Direct bank integration (Plaid / Flinks)
- Multi-user / household / sharing
- Native iOS / Android app
- Nigerian edition (port after Canadian v1 ships)
- Multi-currency conversion
- Account masking / PII stripping (revisit post-launch)
- Tests (this is a personal project)

## The four user moments

Every feature should support one of these. If it doesn't, cut it.

1. **Setup (once)**: user lands on the app, defines income + buckets + subcategories. ~15 minutes.
2. **Monthly review (~10 min/month)**: user uploads one or two statements, reviews 50–150 transactions, approves categorizations, sees the month's planned vs actual.
3. **Check-in (anytime)**: user opens the dashboard to see how the year is tracking. No data entry required.
4. **Adjust (rarely)**: user updates planned amounts or % allocations as life changes.

## Stack

- Frontend: Next.js 15 (App Router) on Vercel
- Database + Auth + Storage: Supabase (Canadian region)
- LLM: Claude API (`claude-sonnet-4-6`)
- Styling: Tailwind CSS + shadcn/ui
- Charts: Recharts
- PDF text extraction: `pdf-parse`
- CSV / Excel parsing: `papaparse`, `xlsx` (SheetJS)

## Privacy boundary

For v1, bank statement contents go to Anthropic's API. Anthropic doesn't train on API data. Statements are stored in Supabase Storage with row-level security. Tolu has explicitly accepted this trade-off.

If this ever ships to other users, add an account-number/name redaction step before sending to Claude — easy retrofit.

## Success criteria for v1

- Tolu stops maintaining the spreadsheet by Q2 2026 because the app is better
- Monthly review takes under 15 minutes
- Statement parsing is correct on >90% of transactions
- App is responsive enough to use on phone during commute
