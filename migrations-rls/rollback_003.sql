-- Drops only kidease_app. Policies, the shadow role, table owners, and rows stay.
-- Safe to run more than once. Does not take table grants away from the current login.
begin;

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
    execute 'drop owned by kidease_app';
    execute 'drop role kidease_app';
  end if;
end $$;

commit;
