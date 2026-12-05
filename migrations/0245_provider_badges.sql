-- KidEase badges (stage 1): the tier each centre holds.
-- Undo: migrations/down/0245_provider_badges.sql
--
-- One row per claimed centre, written by the daily badge check
-- (src/lib/server/badges.server.ts, run from the /api/ranking-market cron).
-- tier: 'none', 'rising' (Rising Star), 'gold' (Gold Star), 'elite' (Gold Star Elite).
-- at_risk_since: when the 14-day warning started; null when not at risk.
-- earned_at: when the current tier was set. Additive only: a new table,
-- no existing table or row is changed. Until this is applied the app shows
-- no badge and stores nothing.

create table if not exists provider_badges (
  daycare_id text primary key references daycares(id) on delete cascade,
  tier text not null default 'none',
  at_risk_since timestamptz,
  earned_at timestamptz,
  evaluated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint provider_badges_tier_chk check (tier in ('none', 'rising', 'gold', 'elite'))
);

create index if not exists provider_badges_tier_idx
  on provider_badges (tier)
  where tier <> 'none';
