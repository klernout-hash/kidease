-- Jurisdictions: one market per user and per daycare (docs/jurisdictions.md).
-- Apply by hand (Neon SQL), never via npm run db:migrate. Undo: migrations/down/0241_jurisdiction_markets.sql
-- Additive. Every existing daycare becomes 'CA' (they are all Canadian today).
-- Code ships with FEATURE_JURISDICTION_IN off and does not read these columns yet.
-- Safe to run more than once.

-- User legal market = country of residence (chosen at sign-up, editable in Account).
-- Separate from profiles.locale (language). Null = not chosen yet (geo is only a first guess).
alter table profiles add column if not exists residence_country text;
alter table profiles add column if not exists residence_subdivision text;
alter table profiles add column if not exists residence_country_at timestamptz;
alter table profiles drop constraint if exists profiles_residence_country_chk;
alter table profiles
  add constraint profiles_residence_country_chk
  check (residence_country is null or residence_country in ('CA', 'IN'));

-- Daycare market = its address country. Province stays in daycares.province.
alter table daycares add column if not exists country text not null default 'CA';
alter table daycares drop constraint if exists daycares_country_chk;
alter table daycares add constraint daycares_country_chk check (country in ('CA', 'IN'));
create index if not exists daycares_country_idx on daycares (country);

-- A daycare's market cannot change casually. Only an admin session that sets
--   set local kidease.market_change = 'approved';
-- inside the same transaction (after checking the verified address) can change it.
create or replace function daycares_country_lock() returns trigger as $$
begin
  if new.country is distinct from old.country
     and coalesce(current_setting('kidease.market_change', true), '') <> 'approved' then
    raise exception 'daycares.country is locked; admin market change required'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists daycares_country_lock_trg on daycares;
create trigger daycares_country_lock_trg
  before update of country on daycares
  for each row execute function daycares_country_lock();
