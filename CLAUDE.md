# Money Compass

Personal finance web app for Tolu Towoju. Replaces a 60+ line Excel spreadsheet (Conscious Spending Plan) with a web app that parses uploaded bank statements via Claude API and auto-categorizes transactions into a 4-bucket budget framework.

This is a v1 personal tool. Possibly a product later.

## Project status

Current week: **Week 1 — Foundation**

Update this section as you start each new week. See `docs/week-plan.md` for the full 6-week schedule.

## Stack & versions

- Next.js 15 (App Router), TypeScript strict mode
- Tailwind CSS + shadcn/ui (default theme — visual polish is Week 5, not now)
- Supabase: auth + Postgres + storage, Canadian region (`ca-central-1`)
- Claude API via `@anthropic-ai/sdk`, model: `claude-sonnet-4-6`
- Recharts for charts
- `pdf-parse` for PDF text extraction
- `papaparse` for CSVs, `xlsx` (SheetJS) for Excel
- Deployed on Vercel

## Code conventions

- React Server Components by default. Add `'use client'` only when needed (forms, charts, anything stateful).
- Use Server Actions for mutations. Don't expose write endpoints from `/api`.
- All database access goes through a typed Supabase client (`@supabase/ssr`). Generate types from the schema with `supabase gen types typescript`.
- Currency stored as `numeric(12,2)`. Format in UI via `Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' })`.
- Dates: `date` or `timestamptz` (UTC) in DB, formatted in user's local timezone in UI.
- Every table has RLS enabled. Every query implicitly filters by `user_id = auth.uid()` via Supabase client.
- Imports order: third-party → `@/...` aliases → relative. Use `@/` alias, not `../../../`.
- One component per file. Co-locate helpers in the same folder when only one component uses them.

## File layout

```
money-compass/
  app/
    (auth)/              # Login, signup (public)
    (app)/               # Protected app routes
      settings/
      spending-plan/
      tracker/
      upload/
      review/
      dashboard/
      layout.tsx         # Auth check, app shell
    api/                 # Only if a route can't be a server action
  components/
    ui/                  # shadcn primitives (auto-generated, don't hand-edit)
    [feature folders]
  lib/
    supabase/
      server.ts          # Server-side Supabase client
      client.ts          # Browser-side Supabase client
    anthropic/
      client.ts          # Claude API wrapper
      prompts/           # Parsing + categorization prompts
    parsing/
      pdf.ts
      csv.ts
      xlsx.ts
    types.ts             # Shared TS types
    utils/
      currency.ts
      date.ts
  db/
    schema.sql           # CREATE TABLE statements (run once)
    seed.sql             # Tolu's seed data (subcategories, budget settings)
    migrations/          # Future schema changes
  docs/
    spec.md
    week-plan.md
  TODO.md                # Scope-creep parking lot
```

## Database

- Schema in `db/schema.sql` — run once in Supabase SQL editor.
- Seed data in `db/seed.sql` — run after signing up to the app (replace `YOUR_USER_ID` with your real auth.users.id from the Supabase dashboard).
- 6 tables: `buckets` (global), `budget_settings`, `subcategories`, `transactions`, `uploads`, `merchant_rules`.
- `buckets` is read-only globally (4 rows, seeded with schema). All other tables are per-user via `user_id`.

## What NOT to do

These are the high-risk mistakes for v1. Read them every session.

- **Don't build features not in the current week's scope.** If you (Claude Code) see something tempting — note it in `TODO.md`, don't build it. Scope creep is the #1 risk for this project.
- **Don't tune the Claude API prompt for hours in Week 3.** Get to 70% accuracy and ship. Iterate on real statements, not synthetic test cases.
- **Don't write tests for v1.** Personal project. Tests come post-launch.
- **Don't add fancy theming before Week 5.** Use shadcn defaults. No custom colors, no themed components.
- **Don't restructure the database schema mid-week.** Plan schema changes, do them at week boundaries.
- **Don't add Plaid/Flinks integration.** v1 is upload-only.
- **Don't build multi-user features.** Solo user (Tolu) only.
- **Don't redact PII before sending to Claude API.** Tolu has explicitly accepted this trade-off for v1. Redaction is a post-launch concern.
- **Don't add account/transaction de-duplication logic across uploads.** v1 lets the user manually mark internal transfers. Cross-account reconciliation is v2.

## Working with Tolu

- Solo developer, evening/weekend cadence.
- Already familiar with Next.js + Supabase from a prior project (Dimos SMS reminder system).
- Communicates direct — prefers concrete "do this, then this" lists over long explanations.
- Tight timeline: usable by end of 2026 for 2026 budgeting.
- Uses Claude subscription, comfortable with Anthropic's data practices.

## Where to look first when starting a session

1. `CLAUDE.md` — this file (project context that doesn't change often)
2. `docs/week-plan.md` — which week are we on, what's the goal
3. `TODO.md` — open items from last session
4. Most recent commit message — what was just done

## Environment variables

`.env.local` should have:

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
```

Never commit `.env.local`. There is a `.env.example` checked into the repo as a template.
