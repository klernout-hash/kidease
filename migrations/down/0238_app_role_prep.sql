-- Undo 0238_app_role_prep.sql. Drops kidease_app only, exactly like
-- migrations-rls/rollback_003.sql. Policies, the shadow role, table owners,
-- grants held by the current login, and all rows stay. Safe to run twice.
-- If DATABASE_URL was ever pointed at kidease_app, point it back at the owner first.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'kidease_app') then
    if exists (
      select 1
      from pg_auth_members m
      join pg_roles granted on granted.oid = m.roleid
      join pg_roles member on member.oid = m.member
      where granted.rolname = 'kidease_app'
        and member.rolname = current_user
    ) then
      execute 'revoke kidease_app from current_user';
    end if;
    if exists (select 1 from pg_roles where rolname = 'kidease_child_family_shadow') then
      execute 'revoke kidease_child_family_shadow from kidease_app';
    end if;
    execute 'drop owned by kidease_app';
    execute 'drop role kidease_app';
  end if;
end $$;
