-- Rollback for 002 then 001. Connect as the table owner (neondb_owner on Neon).
-- Safe to run more than once: every step is IF EXISTS. Data is never touched.
begin;

do $$
declare t text;
begin
  foreach t in array array[
    'bookings','children','child_care_people','child_profile_access','child_profile_shares',
    'child_pickup_checks','immunization_files','immunization_views','care_medications',
    'care_medication_logs','attendance','family_documents','family_document_shares'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists child_family_shadow_read on public.%I', t);
      execute format('alter table public.%I disable row level security', t);
    end if;
  end loop;
end $$;

drop index if exists public.rls_child_pickup_checks_child_idx;
drop index if exists public.rls_immunization_files_owner_idx;
drop index if exists public.rls_medications_booking_parent_idx;
drop index if exists public.rls_attendance_booking_parent_idx;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'kidease_child_family_shadow') then
    -- Removes every grant the role holds in this database (table, column, schema, function).
    execute 'drop owned by kidease_child_family_shadow';
  end if;
end $$;

drop function if exists kidease_rls.user_id();
drop schema if exists kidease_rls;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'kidease_child_family_shadow') then
    execute 'drop role kidease_child_family_shadow';
  end if;
end $$;

commit;
