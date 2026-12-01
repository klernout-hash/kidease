-- security_events gets the detail column the audit helper writes.
-- Undo: migrations/down/0238_security_events_detail.sql
--
-- Every logSecurityEvent insert named detail, so on databases built before
-- this column the insert failed and the row was dropped. Staff-invite resends
-- are counted from these rows, so their caps saw nothing. detail stays
-- insert-only like every other column. Additive only.

alter table security_events add column if not exists detail text;

create or replace function security_events_immutable()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'security_events is insert-only';
  end if;

  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
      or new.at is distinct from old.at
      or new.kind is distinct from old.kind
      or new.daycare_id is distinct from old.daycare_id
      or new.ip is distinct from old.ip
      or new.user_agent is distinct from old.user_agent
      or new.meta is distinct from old.meta
      or new.detail is distinct from old.detail
    then
      raise exception 'security_events is insert-only';
    end if;
    -- Only clearing the account link is allowed. A new user id is not.
    if new.actor_user_id is not null and new.actor_user_id is distinct from old.actor_user_id then
      raise exception 'security_events is insert-only';
    end if;
    if new.target_user_id is not null and new.target_user_id is distinct from old.target_user_id then
      raise exception 'security_events is insert-only';
    end if;
  end if;

  return new;
end;
$$;

-- Decides one staff-invite resend: 'ok', 'wait', 'limited', or 'gone'.
-- Call it in the same statement that inserts the 'resent <invite id>' row.
-- The locks last until that row commits, so the next caller counts it.
-- VOLATILE: each query below takes a fresh snapshot after the locks.
create or replace function centre_invite_resend_slot(
  p_actor text,
  p_daycare text,
  p_invite text,
  p_hourly_max integer,
  p_daily_max integer,
  p_gap_ms integer
)
returns text
language plpgsql
volatile
as $$
declare
  invite_created timestamptz;
  last_resent timestamptz;
  hourly integer;
  daily integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('centre_invite_resend:daycare:' || p_daycare, 0));
  perform pg_advisory_xact_lock(hashtextextended('centre_invite_resend:actor:' || p_actor, 0));

  select created_at into invite_created
  from centre_invites
  where id = p_invite and daycare_id = p_daycare and status = 'pending' and expires_at > now();
  if not found then
    return 'gone';
  end if;

  select max(at) into last_resent
  from security_events
  where kind = 'employee_invite' and detail = 'resent ' || p_invite;
  if greatest(invite_created, last_resent) > now() - p_gap_ms * interval '1 millisecond' then
    return 'wait';
  end if;

  select
    (select count(*) from centre_invites
     where daycare_id = p_daycare and created_at > now() - interval '1 hour')
    + (select count(*) from security_events
       where kind = 'employee_invite' and daycare_id = p_daycare
         and detail like 'resent %' and at > now() - interval '1 hour')
  into hourly;
  select
    (select count(*) from centre_invites
     where invited_by = p_actor and created_at > now() - interval '24 hours')
    + (select count(*) from security_events
       where kind = 'employee_invite' and actor_user_id = p_actor
         and detail like 'resent %' and at > now() - interval '24 hours')
  into daily;
  if hourly >= p_hourly_max or daily >= p_daily_max then
    return 'limited';
  end if;
  return 'ok';
end;
$$;
