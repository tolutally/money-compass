-- ============================================================
-- Storage setup for Money Compass statement uploads
-- Creates `statements` bucket + RLS policies on storage.objects
-- ============================================================

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'statements',
  'statements',
  false,
  10485760,
  array[
    'application/pdf',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- RLS is already enabled on storage.objects in Supabase-managed projects.
-- Do not run ALTER TABLE here because the SQL editor role is not table owner.

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'statements_select_own'
  ) then
    create policy statements_select_own
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'statements'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'statements_insert_own'
  ) then
    create policy statements_insert_own
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'statements'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'statements_update_own'
  ) then
    create policy statements_update_own
      on storage.objects
      for update
      to authenticated
      using (
        bucket_id = 'statements'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'statements'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'statements_delete_own'
  ) then
    create policy statements_delete_own
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = 'statements'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
end
$$;

commit;
