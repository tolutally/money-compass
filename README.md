# Money Compass

Personal finance web app. Conscious Spending Plan + bank statement parsing via Claude API.

## Quick start

```bash
pnpm install
cp .env.example .env.local      # fill in your values
pnpm dev
```

Open http://localhost:3000.

## First-time setup

1. Create a Supabase project in the Canadian region (`ca-central-1`)
2. In the Supabase SQL editor, run `db/schema.sql` once
3. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ANTHROPIC_API_KEY`
4. Run `pnpm dev`, sign up via the app
5. Find your user ID in the Supabase Auth dashboard
6. Edit `db/seed.sql` to replace `YOUR_USER_ID` with the real ID, then run it in the SQL editor
7. Refresh the app — you'll have your 62 subcategories with planned amounts

## Project docs

- `CLAUDE.md` — context for Claude Code (read at the start of every session)
- `docs/spec.md` — what this app is and isn't
- `docs/week-plan.md` — 6-week build schedule
- `TODO.md` — open items / parking lot for scope creep

## Stack

Next.js 15 · TypeScript · Supabase · Claude API · Tailwind · shadcn/ui · Recharts · Vercel
