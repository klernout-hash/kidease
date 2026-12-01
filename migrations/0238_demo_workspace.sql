-- Admin > Demo workspace. Kyle flags his own @kidease.ca demo accounts, then
-- loads or resets a fictional Winnipeg centre with a week of history.
-- Additive only: one int flag per table, default 0. No row changes.
-- Apply by hand (Neon SQL) before the code that reads these columns.
-- Undo: migrations/down/0238_demo_workspace.sql
--
-- daycares.is_demo already exists (0103). Public search, the sitemap, city
-- hubs, government counts and marketing sends must skip every row with
-- is_demo = 1, and so must anything that belongs to a demo account.

-- Fail fast instead of queueing behind a long query on busy tables (messages, attendance).
set lock_timeout = '5s';

alter table "user" add column if not exists is_demo int not null default 0;

alter table children add column if not exists is_demo int not null default 0;
alter table bookings add column if not exists is_demo int not null default 0;
alter table conversations add column if not exists is_demo int not null default 0;
alter table messages add column if not exists is_demo int not null default 0;
alter table tour_requests add column if not exists is_demo int not null default 0;
alter table lead_requests add column if not exists is_demo int not null default 0;
alter table daycare_waitlist add column if not exists is_demo int not null default 0;
alter table spot_offers add column if not exists is_demo int not null default 0;
alter table invoices add column if not exists is_demo int not null default 0;
alter table payments add column if not exists is_demo int not null default 0;
alter table daily_journals add column if not exists is_demo int not null default 0;
alter table attendance add column if not exists is_demo int not null default 0;
alter table child_check_events add column if not exists is_demo int not null default 0;
alter table absence_reports add column if not exists is_demo int not null default 0;
alter table listing_claims add column if not exists is_demo int not null default 0;
alter table safety_reports add column if not exists is_demo int not null default 0;
alter table reviews add column if not exists is_demo int not null default 0;
alter table centre_members add column if not exists is_demo int not null default 0;
alter table ece_certificates add column if not exists is_demo int not null default 0;

-- The outbound gate looks up demo recipients often. Keep that read small.
create index if not exists user_is_demo_idx on "user" (is_demo) where is_demo = 1;
create index if not exists daycares_is_demo_idx on daycares (is_demo) where is_demo = 1;
