# Plan: Migrate off Supabase to Neon + Drizzle + iron-session

## Decisions from alignment

- Stay deployed on Vercel; DB moves to Neon (serverless Postgres), not a literal on-laptop DB.
- Data access: Drizzle ORM, using `@neondatabase/serverless` Pool/WebSocket driver (`drizzle-orm/neon-serverless`) for real multi-statement transactions (needed for the upload flow).
- Auth: minimal single-user auth via `iron-session` (encrypted cookie, no session table). No signup page — one user, password-only login.
- Storage: don't persist raw uploaded files at all. Parse in-memory, discard buffer, drop `uploads.storage_path` column. Remove Supabase Storage bucket/policies (`db/storage.sql`) entirely.
- RLS: dropped. Rely solely on existing app-level `user_id` filtering (already present in nearly every query). Keep `user_id` FK columns pointing at a new local `users` table (replaces `auth.users`) for schema integrity.
- Existing Supabase data must be migrated (not fresh start) — preserve the same user UUID so `user_id` FKs don't need rewriting.

## Current Supabase footprint (from audit)

- **Auth**: `@supabase/ssr` cookie sessions. Files: `proxy.ts` (session refresh/redirect), `lib/supabase/server.ts`, `lib/supabase/client.ts`, `lib/supabase/actions.ts` (signOut), `app/(auth)/login/actions.ts`, `app/(auth)/signup/actions.ts`, `app/auth/callback/route.ts`, `app/(app)/layout.tsx`.
- **DB queries** via `supabase.from(...)` in: `app/(app)/dashboard/page.tsx`, `app/(app)/tracker/page.tsx` + `actions.ts`, `app/(app)/review/page.tsx` + `actions.ts`, `app/(app)/spending-plan/page.tsx` + `actions.ts`, `app/(app)/settings/page.tsx` + `actions.ts`, `app/(app)/upload/actions.ts`.
- **Schema**: `db/schema.sql` (buckets, budget_settings, subcategories, uploads, transactions, merchant_rules — all FK to `auth.users(id)`, all RLS `auth.uid() = user_id`), `db/seed.sql`, `db/storage.sql` (statements bucket + path-based RLS), `db/migrations/001`, `002`.
- **package.json deps**: `@supabase/ssr` ^0.12.0, `@supabase/supabase-js` ^2.108.2.
- **Upload flow** (`app/(app)/upload/actions.ts`): uploads raw file to Supabase Storage `statements` bucket, inserts an `uploads` row with `storage_path`, then parses/inserts transactions.

## Steps

### Phase 1 — Provision Neon + Drizzle schema

1. Create Neon project (note: no `ca-central-1` region on Neon — pick closest, e.g. `us-east-1`, flag as a latency/data-residency trade-off).
2. Create `lib/db/schema.ts` — Drizzle schema mirroring `db/schema.sql` but: new `users` table (id uuid pk, email, password_hash, created_at) replacing `auth.users`; all other tables FK to `users.id`; drop all RLS; drop `uploads.storage_path`.
3. Create `drizzle.config.ts` + add `DATABASE_URL` env var (Neon connection string).
4. Run `drizzle-kit push` (or generate+migrate) to create schema on Neon. This replaces `db/schema.sql` + `db/migrations/*` as the source of truth going forward.

### Phase 2 — Migrate existing data (*depends on Phase 1*)

1. Pull the Supabase Postgres connection string + the existing `auth.users.id` UUID from the Supabase dashboard.
2. `pg_dump --data-only` (or `psql \copy ... TO csv`) per table: buckets, budget_settings, subcategories, uploads, transactions, merchant_rules.
3. Insert one row into the new `users` table using the same UUID as the old `auth.users.id` (avoids rewriting any `user_id` FK values).
4. Import each table's data into Neon in FK dependency order (users → buckets → budget_settings → subcategories → uploads → transactions → merchant_rules). Drop/null `storage_path` values on import since files won't be re-hosted.
5. Verify row counts match between Supabase and Neon per table.

### Phase 3 — Auth replacement (independent, can run parallel with Phase 1/2)

1. Add deps: `iron-session`, `bcryptjs`.
2. `lib/auth/session.ts` — `SessionData` type `{ userId: string }`, `getSession()`, `createSession(userId)`, `destroySession()`, `requireUser()` (mirrors current `supabase.auth.getUser()` + redirect pattern).
3. Rewrite `app/(auth)/login/actions.ts` + page: password-only (or email+password) form; looks up the single `users` row, `bcrypt.compare`, on success `createSession(user.id)`, redirect `/dashboard`.
4. Delete `app/(auth)/signup/*` and `app/auth/callback/route.ts` entirely — no signup/OAuth flow.
5. Rewrite `proxy.ts` — replace the Supabase cookie-refresh block with an iron-session cookie check; keep the same redirect shape (protect all routes except `/login`).
6. Replace `lib/supabase/actions.ts` `signOut()` with `lib/auth/actions.ts` `signOut()` calling `destroySession()` + redirect.
7. One-time user bootstrap: small seed script to insert the single `users` row with a bcrypt hash of a password (run once, not part of app runtime).

### Phase 4 — DB client + query call-site migration (*depends on Phase 1*; parallel with Phase 3)

1. `lib/db/client.ts` — Neon `Pool` (`@neondatabase/serverless`) wrapped by `drizzle-orm/neon-serverless`.
2. Delete `lib/supabase/client.ts`, `lib/supabase/server.ts`.
3. Rewrite each call site from `supabase.from(...)` to the Drizzle query builder:
   - `app/(app)/layout.tsx` → `requireUser()` from `lib/auth/session.ts`.
   - `app/(app)/dashboard/page.tsx` → `db.select()...leftJoin(...)` replacing joined selects across transactions/subcategories/buckets.
   - `app/(app)/tracker/page.tsx` + `actions.ts` → Drizzle insert/delete.
   - `app/(app)/review/page.tsx` + `actions.ts` → Drizzle select/update; merchant_rules upsert via `.onConflictDoUpdate()`.
   - `app/(app)/spending-plan/page.tsx` + `actions.ts` → Drizzle select/update.
   - `app/(app)/settings/page.tsx` + `actions.ts` → Drizzle select/update.
   - `app/(app)/upload/actions.ts` → replace auth check with `requireUser()`; **remove the Supabase Storage upload block entirely**; wrap the upload-row-insert + transactions-insert sequence in `db.transaction(async (tx) => {...})` (the neon-serverless driver supports real transactions, unlike the neon-http driver).
4. `lib/types.ts` — replace any Supabase-generated types with `typeof table.$inferSelect` per Drizzle table.

### Phase 5 — Storage & schema file cleanup (*depends on Phase 2 & 4*)

1. Delete `db/storage.sql`.
2. Retire `db/schema.sql` + `db/migrations/*` as legacy reference (historical record of what was applied to Supabase); Drizzle schema + drizzle-kit migrations become the source of truth going forward.
3. Confirm the `uploads` table has no storage-path column post-migration.

### Phase 6 — Dependency & doc cleanup (*depends on all above*)

1. `package.json`: remove `@supabase/ssr`, `@supabase/supabase-js`; add `drizzle-orm`, `@neondatabase/serverless`, `iron-session`, `bcryptjs`; add `drizzle-kit`, `@types/bcryptjs` to devDependencies.
2. Delete the `lib/supabase/` directory entirely.
3. Update `.env.example`: replace `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` with `DATABASE_URL`, `SESSION_SECRET`.
4. Update `CLAUDE.md` stack/conventions/file-layout sections (Supabase → Neon/Drizzle/iron-session; drop RLS references; `lib/supabase` → `lib/db` + `lib/auth`).

## Relevant files

- `lib/supabase/server.ts`, `lib/supabase/client.ts`, `lib/supabase/actions.ts` — delete, replaced by `lib/db/client.ts` + `lib/auth/session.ts` + `lib/auth/actions.ts`.
- `proxy.ts` — rewrite auth check block, keep redirect logic shape.
- `app/(app)/layout.tsx`, all `(app)/*/page.tsx` and `actions.ts` — swap Supabase query calls for Drizzle equivalents.
- `app/(auth)/login/actions.ts` — rewrite for password-only auth; `app/(auth)/signup/*`, `app/auth/callback/route.ts` — delete.
- `db/schema.sql`, `db/seed.sql`, `db/storage.sql`, `db/migrations/*` — superseded by `lib/db/schema.ts` + drizzle-kit migrations; `storage.sql` deleted outright.
- `package.json`, `.env.example`, `CLAUDE.md` — dependency and doc updates.

## Verification

1. `pnpm typecheck` and `pnpm lint` clean, no Supabase imports remain.
2. `grep -ri "supabase" app lib db` returns nothing (aside from historical/legacy files intentionally kept for reference, if any).
3. Manual: log in with the seeded single-user password, confirm signed cookie set, confirm protected routes redirect to `/login` when logged out and to `/dashboard` when logged in.
4. Manual: compare row counts per table between Supabase and Neon post-migration; spot check dashboard totals match pre-migration values.
5. Manual: upload a statement end-to-end — confirm no network call to Supabase Storage occurs, transactions/uploads rows are inserted correctly, and the review page's approve/merchant-rule-upsert flow still works.
6. Load-test sanity check on the Neon dashboard: confirm no "too many connections" errors under a few concurrent Vercel function invocations (validates Pool usage is scoped correctly per request).

## Further considerations

1. Neon has no `ca-central-1` region (data residency was a stated reason for Supabase's Canadian region) — nearest is likely `us-east-1`. Confirm this trade-off is acceptable before provisioning.
2. Keep the Supabase project alive (not deleted) for ~1-2 weeks after cutover as a rollback safety net, then delete once Neon is verified stable.
3. Bootstrapping the single user's password: decide whether the seed script takes the password via a one-off CLI arg/env var, or via an interactive prompt, to avoid ever committing it to a file.
