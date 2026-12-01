-- Undo 0241_jurisdiction_markets.sql. Roll back the app code first.
drop trigger if exists daycares_country_lock_trg on daycares;
drop function if exists daycares_country_lock();
drop index if exists daycares_country_idx;
alter table daycares drop constraint if exists daycares_country_chk;
alter table daycares drop column if exists country;
alter table profiles drop constraint if exists profiles_residence_country_chk;
alter table profiles drop column if exists residence_country_at;
alter table profiles drop column if exists residence_subdivision;
alter table profiles drop column if exists residence_country;
